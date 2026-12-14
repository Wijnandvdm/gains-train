#!/usr/bin/env bash
# Build the Android app with one command:   scripts/build-app.sh
#   → frontend/android/app/build/outputs/bundle/release/gains-train-<version>.aab
#   An app bundle signed with your upload key, to upload in the Play Console. Google re-signs
#   it for phones (Play App Signing). Set up the key once, outside the repo:
#     mkdir -p ~/.android-keys
#     keytool -genkeypair -keystore ~/.android-keys/gains-train-upload.jks -alias upload \
#       -keyalg RSA -keysize 4096 -validity 10000
#   and tell Gradle where it is, in ~/.gradle/gradle.properties (chmod 600 it):
#     gainsTrainKeystore=/home/<you>/.android-keys/gains-train-upload.jks
#     gainsTrainKeystorePassword=<the password you chose>
#   Back the key file and its password up somewhere safe (a password manager): every update
#   has to be signed with it. Lost anyway? Google can reset it (Play Console → App integrity).
#
# An APK to install on your phone yourself:   scripts/build-app.sh --apk
#   → frontend/android/app/build/outputs/apk/debug/gains-train.apk
#
# Builds come from main. On another branch it asks first: switch to main and build, build the
# branch anyway (a "dirty" build, marked so in its copy's name), or stop. Main is pulled first,
# for the version bumps the release workflow commits there.
#
# The same app as the web version, wrapped with Capacitor (capacitorjs.com). The APK has
# everything inside (the exercise drawings too), so it works fully offline. The script checks
# and sets up what it needs first; each step does nothing when it's already done.
#
#   0. Branch      main, up to date with GitHub, or your choice (see above).
#   1-3.           Node 22, the packages and the exercise library: see scripts/setup-frontend.sh
#   4. Java 21     needed by Gradle. Checked only: install it yourself when asked
#                  (sudo apt install openjdk-21-jdk-headless).
#   5. Android SDK in $ANDROID_HOME (default ~/android-sdk): the command-line tools, the
#                  licences, and the Android platform the project compiles against (read from
#                  frontend/android/variables.gradle). Gradle fetches the build tools itself.
#   6. Build       the web app, copied into the Android project (cap sync), then packaged by
#                  Gradle.
#   7. Keep a copy every build is also kept in ~/repos/apk_versions (or $APK_DIR), named after
#                  when (APK) or which version (bundle) and from which commit it was built,
#                  e.g. gains-train-2026-09-26-1432-8d49cd4.apk, gains-train-1.0.0-8d49cd4.aab
#                  ("-dirty": uncommitted changes, or built from another branch than main).
#   8. Upload      a bundle (not a dirty one) can go straight to Google Play when you say so:
#                  a draft release on closed testing, to check and send for review in the Play
#                  Console. See "Uploading to Google Play" below.
#
# Uploading to Google Play: a draft release named after the version, on the track in
# $PLAY_TRACK (default "alpha", Play's name for closed testing), with the version's section of
# CHANGELOG.md as its notes ("What's new"; over Play's 500 characters, it asks for shorter
# ones). It needs (besides curl, openssl and jq: sudo apt install jq) a Google Cloud service
# account's JSON key at ~/.config/gains-train/play-upload.json (or the path in
# $PLAY_UPLOAD_KEY; chmod 600 it, never in the repo). In Play Console (Users and permissions)
# the service account has, for Gains Train only: release to production, release to testing
# tracks, and view app information. Try the key without building:
#   scripts/build-app.sh --check-upload     (lists the app's tracks; changes nothing in Play)
#
# Install on your phone: copy the APK over USB ("File transfer") and open it there; allow
# "Install unknown apps" for your file manager once. Installing a newer build over it keeps
# your data.
#
# Where things live:
#   frontend/capacitor.config.ts   the app id (permanent once on Google Play) and name
#   frontend/assets/logo.png       the logo: every icon (app, splash, browser tab, Play Store)
#                                  is made from it; after changing it: python3 scripts/make-icons.py
#   frontend/android/app/src/main/AndroidManifest.xml
#                                  no permissions, so no internet (nothing can leave the phone;
#                                  the build fails if one sneaks in, e.g. from a plugin) and
#                                  no Android cloud backup (data leaves only via Export backup)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
check_upload=false
case "${1:-}" in
  "") release=true ;;
  --apk) release=false ;;
  --check-upload) check_upload=true ;;
  *) echo "Usage: scripts/build-app.sh [--apk | --check-upload]" >&2 && exit 1 ;;
esac
export ANDROID_HOME="${ANDROID_HOME:-$HOME/android-sdk}"
# The command-line tools version to install when there's no SDK yet (developer.android.com/studio).
CMDLINE_TOOLS=16111833

say() { printf '\033[1;32m▸ %s\033[0m\n' "$*"; }
fail() {
  printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}

# --- Google Play (step 8): its publishing API, with curl, openssl and jq ---------------------
play_key="${PLAY_UPLOAD_KEY:-$HOME/.config/gains-train/play-upload.json}"
play_track="${PLAY_TRACK:-alpha}"
play_api="https://androidpublisher.googleapis.com/androidpublisher/v3/applications/io.github.wijnandvdm.gainstrain"
play_upload_api="${play_api/androidpublisher\/v3/upload/androidpublisher/v3}"

base64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

# Signs in as the service account: a JWT signed with its key, traded for an access token.
play_sign_in() {
  command -v jq >/dev/null || fail "jq is needed to upload to Google Play: sudo apt install jq"
  [ -f "$play_key" ] || fail "No Google Play key at $play_key: see the top of this script"
  local header claims signature
  header="$(printf '{"alg":"RS256","typ":"JWT"}' | base64url)"
  claims="$(jq -c --argjson now "$(date +%s)" '{
    iss: .client_email, aud: .token_uri, iat: $now, exp: ($now + 3600),
    scope: "https://www.googleapis.com/auth/androidpublisher"}' "$play_key" | base64url)"
  signature="$(printf '%s.%s' "$header" "$claims" |
    openssl dgst -sha256 -sign <(jq -r .private_key "$play_key") | base64url)"
  play_token="$(play_call POST "$(jq -r .token_uri "$play_key")" \
    --data-urlencode grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer \
    --data-urlencode "assertion=$header.$claims.$signature" | jq -r .access_token)"
}

# One request (<method> <url> [curl options]): prints the reply, or stops with Google's message.
play_call() {
  local method="$1" url="$2" reply status
  shift 2
  reply="$(curl -sS -w '\n%{http_code}' -X "$method" ${play_token:+-H "Authorization: Bearer $play_token"} "$@" "$url")" ||
    fail "Couldn't reach Google Play (offline?)"
  status="${reply##*$'\n'}"
  reply="${reply%$'\n'*}"
  if [ "$status" -ge 300 ]; then
    fail "Google Play said ($status): $(jq -r '.error.message? // .error_description? // .' <<<"$reply" 2>/dev/null || echo "$reply")"
  fi
  printf '%s' "$reply"
}

# A new edit (nothing changes in Play until it's committed), with the app's tracks listed.
play_open_edit() {
  play_edit="$play_api/edits/$(play_call POST "$play_api/edits" | jq -r .id)"
  play_tracks="$(play_call GET "$play_edit/tracks" | jq -r '[.tracks[].track] | join(", ")')"
}

# The version's section of CHANGELOG.md as plain text: "Added:", then "• …" per item.
changelog_notes() { # <version>
  awk -v head="## [$1]" '
    index($0, head) == 1 { inside = 1; next }
    inside && /^## \[/ { exit }
    !inside || /^[[:space:]]*$/ { next }
    /^### / { line[++n] = substr($0, 5) ":"; next }
    /^- / { line[++n] = "• " substr($0, 3); next }
    n { sub(/^[[:space:]]+/, ""); line[n] = line[n] " " $0 }
    END { for (i = 1; i <= n; i++) printf "%s%s", line[i], (i < n ? "\n" : "") }
  ' CHANGELOG.md
}

# Uploads the bundle as a draft release on $play_track.
play_upload() { # <bundle> <version>
  local notes version_code
  notes="$(changelog_notes "$2")"
  [ -n "$notes" ] || fail "CHANGELOG.md has no section for $2"
  while [ "${#notes}" -gt 500 ]; do
    printf '\nThe release notes from CHANGELOG.md (%s of max 500 characters):\n\n%s\n\n' "${#notes}" "$notes"
    read -r -p "Shorter notes for Google Play (one line; empty: don't upload): " notes
    [ -n "$notes" ] || return 0
  done
  say "Uploading to Google Play: $2, a draft on \"$play_track\""
  play_sign_in
  play_open_edit
  [[ ", $play_tracks, " == *", $play_track, "* ]] ||
    fail "No track \"$play_track\" (set PLAY_TRACK). The app's tracks: $play_tracks"
  version_code="$(play_call POST "${play_edit/$play_api/$play_upload_api}/bundles?uploadType=media" \
    -H "Content-Type: application/octet-stream" --data-binary "@$1" | jq -r .versionCode)"
  play_call PUT "$play_edit/tracks/$play_track" -H "Content-Type: application/json" \
    --data "$(jq -n --arg track "$play_track" --arg name "$2" --arg code "$version_code" \
      --arg notes "$notes" '{track: $track, releases: [{name: $name, versionCodes: [$code],
        status: "draft", releaseNotes: [{language: "en-US", text: $notes}]}]}')" >/dev/null
  play_call POST "$play_edit:commit" >/dev/null
  say "Uploaded: $2 (code $version_code) is a draft on \"$play_track\". Check it in Play Console (Test and release) and send it for review there."
}

if $check_upload; then
  play_sign_in
  play_open_edit
  play_call DELETE "$play_edit" >/dev/null # nothing changes in Play
  say "The Google Play key works. The app's tracks: $play_tracks (uploads go to \"$play_track\")"
  exit 0
fi

# 0. Branch: builds come from main; on another one, you choose.
off_main=false
branch="$(git rev-parse --abbrev-ref HEAD)"
if [ "$branch" != main ]; then
  [ -t 0 ] || fail "On branch $branch, not main: switch to main, or run this in a terminal to choose"
  printf '\033[1;33m! You are on branch %s, not main.\033[0m\n' "$branch"
  echo "  m  switch to main first, then build"
  echo "  d  build $branch anyway (a \"dirty\" build)"
  echo "  q  stop"
  read -r -p "Your choice [m/d/q]: " choice
  case "$choice" in
    m | M)
      git switch main || fail "Couldn't switch to main (changes that aren't committed in the way?)"
      ;;
    d | D) off_main=true ;;
    *) exit 1 ;;
  esac
fi
if ! $off_main; then
  # The release workflow commits the version bump to main on GitHub: get it first
  say "Getting the latest main"
  git pull --ff-only || fail "Couldn't update main from GitHub (offline, or local commits on main?)"
fi

# 1-3. Node, packages, exercise library
scripts/setup-frontend.sh

# 4. Java
java_major="$(java -version 2>&1 | sed -nE '1s/.*version "([0-9]+).*/\1/p')"
[ "${java_major:-0}" -ge 21 ] ||
  fail "Java 21 is needed to build the app: sudo apt install openjdk-21-jdk-headless"

# 5. Android SDK
sdkmanager="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
if [ ! -x "$sdkmanager" ]; then
  command -v unzip >/dev/null ||
    fail "unzip is needed to set up the Android SDK: sudo apt install unzip"
  say "Downloading the Android command-line tools into $ANDROID_HOME"
  tmp="$(mktemp -d)"
  curl -fsSL -o "$tmp/tools.zip" \
    "https://dl.google.com/android/repository/commandlinetools-linux-${CMDLINE_TOOLS}_latest.zip"
  unzip -q "$tmp/tools.zip" -d "$tmp"
  mkdir -p "$ANDROID_HOME/cmdline-tools"
  mv "$tmp/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
  rm -rf "$tmp"
fi
platform="$(sed -nE 's/.*compileSdkVersion = ([0-9]+).*/\1/p' frontend/android/variables.gradle)"
if [ ! -d "$ANDROID_HOME/platforms/android-$platform" ]; then
  say "Installing Android platform $platform (and accepting the SDK licences)"
  yes | "$sdkmanager" --licenses >/dev/null 2>&1 || true
  "$sdkmanager" "platforms;android-$platform" >/dev/null
fi

# The upload key, for release builds.
if $release; then
  gradle_props="$HOME/.gradle/gradle.properties"
  keystore="$(sed -nE 's/^gainsTrainKeystore=(.*)/\1/p' "$gradle_props" 2>/dev/null || true)"
  [ -n "$keystore" ] && [ -f "$keystore" ] ||
    fail "No upload key set up for release builds: see the top of scripts/build-app.sh"
  grep -q '^gainsTrainKeystorePassword=' "$gradle_props" ||
    fail "gainsTrainKeystorePassword is missing from $gradle_props: see the top of scripts/build-app.sh"
fi

# Capacitor's command-line tool shares anonymous usage data unless told otherwise.
scripts/frontend-run.sh npx cap telemetry off >/dev/null

# 6. Build
say "Building the web app"
scripts/frontend-run.sh npx tsc -b
scripts/frontend-run.sh npx vite build
scripts/frontend-run.sh npx cap sync android

# Every Gradle warning is shown (the progress lines are left out), so it's easy to see when
# an update (e.g. of Capacitor) makes one appear or go away.
# (A failing build still stops the script; only the filter may come up empty.)
gradle() {
  (cd frontend/android && ./gradlew --warning-mode all --console plain "$@") 2>&1 |
    { grep -vE '^> (Task|Configure)|^BUILD SUCCESSFUL|actionable tasks?:|^$' || true; }
}

# The app promises no internet access: stop if the finished app asks for it anyway (a new
# plugin can add permissions through its own manifest).
no_internet() { # <how to see the permissions>...
  if "$@" | grep -q "android.permission.INTERNET"; then
    fail "The app asks for internet access (a plugin added it?): $*"
  fi
}

if $release; then
  say "Building the app bundle for Google Play"
  gradle bundleRelease
  version="$(sed -nE 's/^def appVersion = "(.*)"/\1/p' frontend/android/app/build.gradle)"
  out=frontend/android/app/build/outputs/bundle/release
  built="$out/gains-train-$version.aab"
  mv "$out/app-release.aab" "$built"
  # aapt2 can't read a bundle, so check the manifest that went into it.
  manifest="$(find frontend/android/app/build/intermediates/bundle_manifest/release -name AndroidManifest.xml)"
  [ -n "$manifest" ] || fail "The bundle's manifest wasn't found to check its permissions (a Gradle update moved it?)"
  no_internet cat "$manifest"
  name="gains-train-$version"
else
  say "Building the APK"
  gradle assembleDebug
  out=frontend/android/app/build/outputs/apk/debug
  built="$out/gains-train.apk"
  mv "$out/app-debug.apk" "$built"
  aapt2="$(find "$ANDROID_HOME/build-tools" -name aapt2 | sort -V | tail -1)"
  no_internet "$aapt2" dump permissions "$built"
  name="gains-train-$(date +%Y-%m-%d-%H%M)"
fi
say "Done: $built ($(du -h "$built" | cut -f1))"

# 7. Keep a copy
versions="${APK_DIR:-$HOME/repos/apk_versions}"
mkdir -p "$versions"
commit="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ] || $off_main; then commit="$commit-dirty"; fi
copy="$versions/$name-$commit.${built##*.}"
cp "$built" "$copy"
say "Copy: $copy"

# 8. Upload to Google Play (only a clean bundle, and only when you say so)
if $release && [ -t 0 ] && [ -f "$play_key" ]; then
  if [[ "$commit" == *-dirty ]]; then
    echo "Not offering to upload to Google Play: this is a dirty build."
  else
    read -r -p "Upload to Google Play (a draft on \"$play_track\")? [y/N] " upload
    if [[ "$upload" == [yY]* ]]; then play_upload "$built" "$version"; fi
  fi
fi

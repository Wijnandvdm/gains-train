import 'fake-indexeddb/auto' // an in-memory IndexedDB for jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { setLibraryForTests } from '../data/library'
import { lazyPage } from '../routes'

// Role queries are slow in jsdom, and every screen step is several times slower with the whole
// suite running in parallel (a workout test step that takes 1s alone took over 5s there). The
// default 1s wait for elements to appear, and later 5s, made tests flaky. A passing test doesn't
// wait longer: a wait ends as soon as the element is there.
configure({ asyncUtilTimeout: 10_000 })

// The screens the app loads only when first opened (see routes.tsx) load here, before the tests:
// the first load of one, with the whole suite running, took over 10s, and the router keeps
// showing the old screen meanwhile, so a test waiting for the new one timed out.
beforeAll(() => Promise.all(Object.values(lazyPage).map((load) => load())), 60_000)

// jsdom doesn't lay out pages, so it has no scrollIntoView (every real browser does).
Element.prototype.scrollIntoView ??= () => {}

// The app never talks to a server: any network request in a test is a bug.
beforeEach(() => {
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    throw new Error(`Unexpected network request: ${String(input)}`)
  })
})

afterEach(async () => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers() // a test that faked the clock
  localStorage.clear()
  delete document.documentElement.dataset.theme // light or dark, as a test left it
  // Every test starts with an empty on-device database.
  await Promise.all(db.tables.map((table) => table.clear()))
  setLibraryForTests(null)
})

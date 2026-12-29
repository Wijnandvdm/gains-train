import { Navigate, type RouteObject } from 'react-router-dom'
import { AppLayout } from './components/AppLayout'
import { Spinner } from './components/Spinner'
import { ErrorPage } from './pages/ErrorPage'
import { ExerciseDetailPage } from './pages/ExerciseDetailPage'
import { ExercisesPage } from './pages/ExercisesPage'
import { HistoryPage } from './pages/HistoryPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { ProgressPage } from './pages/ProgressPage'
import { WorkoutDetailPage } from './pages/WorkoutDetailPage'
import { AddWorkoutPage } from './pages/AddWorkoutPage'
import { WorkoutPage } from './pages/WorkoutPage'

// Screens you rarely open (setup, settings, the routine editor, the privacy policy) load when first opened, so the
// app starts with just the everyday screens.
export const lazyPage = {
  setup: async () => ({ Component: (await import('./pages/SetupPage')).SetupPage }),
  routine: async () => ({ Component: (await import('./pages/RoutinePage')).RoutinePage }),
  settings: async () => ({ Component: (await import('./pages/SettingsPage')).SettingsPage }),
  privacy: async () => ({ Component: (await import('./pages/PrivacyPage')).PrivacyPage }),
}

// When something crashes: ErrorPage instead of React Router's developer message. A screen's
// error shows inside the app (header and tabs stay, to tap away); the outer one catches the rest.
export const routes: RouteObject[] = [
  {
    path: '/setup',
    lazy: lazyPage.setup,
    hydrateFallbackElement: <Spinner />,
    errorElement: <ErrorPage />,
  },
  {
    element: <AppLayout />,
    hydrateFallbackElement: <Spinner />,
    errorElement: <ErrorPage />,
    children: [
      {
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <Navigate to="/workout" replace /> },
          { path: 'workout', element: <WorkoutPage /> },
          { path: 'history', element: <HistoryPage /> },
          { path: 'history/new/:day', element: <AddWorkoutPage /> },
          { path: 'history/:workoutId', element: <WorkoutDetailPage /> },
          { path: 'exercises', element: <ExercisesPage /> },
          { path: 'exercises/:exerciseId', element: <ExerciseDetailPage /> },
          { path: 'progress', element: <ProgressPage /> },
          { path: 'routine', lazy: lazyPage.routine },
          { path: 'settings', lazy: lazyPage.settings },
          { path: 'privacy', lazy: lazyPage.privacy },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]

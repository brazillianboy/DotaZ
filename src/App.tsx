import { Navigate, Route, Routes } from 'react-router-dom'

import AppLayout from './components/AppLayout'
import AboutPage from './pages/AboutPage'
import ProtectedRoute from './components/ProtectedRoute'
import AuthConfirmPage from './pages/AuthConfirmPage'
import HistoryPage from './pages/HistoryPage'
import HeroPage from './pages/HeroPage'
import HeroesPage from './pages/HeroesPage'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import MatchBrowserPage from './pages/MatchBrowserPage'
import MatchPage from './pages/MatchPage'
import NotFoundPage from './pages/NotFoundPage'
import ProfilePage from './pages/ProfilePage'
import PublicPlayerPage from './pages/PublicPlayerPage'
import ProgressPage from './pages/ProgressPage'
import SteamCallbackPage from './pages/SteamCallbackPage'

/**
 * Маршрутизация приложения (Tasks 2–4, расширение Task 20A).
 * Публичные маршруты: `/`, `/about`, `/login`, `/register`, `/auth/confirm`, `/heroes`,
 * `/matches`, `/matches/esports`, `/matches/:matchId`, `/auth/steam/callback`. Приватные маршруты: `/history` и
 * `/profile` — только после подтверждения сессии (Task 4, Task 20A).
 */
export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<Navigate to="/login" replace />} />
        <Route path="auth/confirm" element={<AuthConfirmPage />} />
        <Route path="auth/steam/callback" element={<SteamCallbackPage />} />
        <Route path="heroes" element={<HeroesPage />} />
        <Route path="heroes/:heroId" element={<HeroPage />} />
        <Route path="players" element={<PublicPlayerPage />} />
        <Route path="players/:accountId" element={<PublicPlayerPage />} />
        <Route path="matches" element={<MatchBrowserPage key="public" kind="public" />} />
        <Route path="matches/esports" element={<MatchBrowserPage key="esports" kind="esports" />} />
        <Route path="matches/:matchId" element={<MatchPage />} />
        <Route
          path="history"
          element={
            <ProtectedRoute>
              <HistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="progress"
          element={
            <ProtectedRoute>
              <ProgressPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

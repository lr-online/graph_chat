import { Routes, Route, Navigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuthStore } from './stores/authStore'
import Login from './pages/Login'
import GraphCanvas from './pages/GraphCanvas'
import AdminDashboard from './pages/AdminDashboard'
import Navbar from './components/Navbar'
import { WebSocketProvider } from './contexts/WebSocketContext'

function App() {
  const { isAuthenticated, user } = useAuthStore()
  const [showClearConfirm, setShowClearConfirm] = useState(false)

  return (
    <WebSocketProvider>
      <div className="h-screen bg-gray-50 flex flex-col overflow-hidden">
        {isAuthenticated && (
          <Navbar
            onClearGraph={() => setShowClearConfirm(true)}
            graphEmpty={false}
          />
        )}
        <div className="flex-1 overflow-hidden">
          <Routes>
            <Route
              path="/login"
              element={!isAuthenticated ? <Login /> : <Navigate to="/" />}
            />
            <Route
              path="/"
              element={
                isAuthenticated ? (
                  <GraphCanvas
                    showClearConfirm={showClearConfirm}
                    setShowClearConfirm={setShowClearConfirm}
                  />
                ) : (
                  <Navigate to="/login" />
                )
              }
            />
            <Route
              path="/admin"
              element={
                isAuthenticated && user?.role === 'admin' ? (
                  <AdminDashboard />
                ) : (
                  <Navigate to="/" />
                )
              }
            />
          </Routes>
        </div>
      </div>
    </WebSocketProvider>
  )
}

export default App

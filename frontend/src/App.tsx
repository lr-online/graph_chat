import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import GraphCanvas from './pages/GraphCanvas';
import Login from './pages/Login';
import { WebSocketProvider } from './contexts/WebSocketContext';
import { Header } from './components/Header';
import { useAuthStore } from './stores/authStore';
import React from 'react';

// 受保护的路由组件
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuthStore();
  const location = useLocation();
  
  // 检查token和user是否都存在
  if (!token || !user) {
    console.log('ProtectedRoute: 未登录，跳转到登录页');
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  
  return <>{children}</>;
}

function App() {
  const { token } = useAuthStore();
  
  // Apply dark theme to the root element
  React.useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  return (
    <Routes>
      {/* 登录页面 */}
      <Route path="/login" element={
        token ? <Navigate to="/" replace /> : <Login />
      } />
      
      {/* 主应用（需要登录） */}
      <Route path="/*" element={
        <ProtectedRoute>
          <WebSocketProvider>
            <div className="h-screen w-screen flex flex-col bg-background text-foreground">
              <Header />
              <div className="flex flex-1 overflow-hidden">
                <Routes>
                  <Route path="/" element={<GraphCanvas showClearConfirm={false} setShowClearConfirm={() => {}} />} />
                </Routes>
              </div>
            </div>
          </WebSocketProvider>
        </ProtectedRoute>
      } />
    </Routes>
  )
}

export default App

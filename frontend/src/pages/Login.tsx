import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../stores/authStore'
import { toast } from 'react-hot-toast'

export default function Login() {
  const [isLogin, setIsLogin] = useState(true)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const { login, register } = useAuthStore()
  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      if (isLogin) {
        await login({ username, password })
        toast.success('登录成功！')
      } else {
        await register({ username, password })
        toast.success('注册成功！')
      }
      navigate('/')
    } catch (error) {
      // 错误已在API拦截器中处理
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0E1117' }}>
      {/* 背景装饰 - 柔光粒子效果 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-[#3DDC97] opacity-5 rounded-full blur-3xl"></div>
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-[#4B9EFF] opacity-5 rounded-full blur-3xl"></div>
      </div>

      {/* 登录卡片 */}
      <div className="relative z-10 w-full max-w-md mx-4">
        {/* Logo和标题 */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-6 rounded-2xl bg-gradient-to-br from-[#3DDC97] to-[#4B9EFF] opacity-90">
            <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>
          <h1 className="text-4xl font-semibold mb-2" style={{ 
            color: '#E0E0E0',
            fontFamily: 'Inter, Noto Sans, sans-serif',
            letterSpacing: '0.4px'
          }}>
            GraphChat
          </h1>
          <p className="text-base" style={{ color: 'rgba(224, 224, 224, 0.6)' }}>
            可视化思维空间
          </p>
        </div>

        {/* 表单容器 */}
        <div className="backdrop-blur-xl rounded-2xl p-8" style={{ 
          background: 'rgba(255, 255, 255, 0.05)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)'
        }}>
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* 用户名输入 */}
            <div className="space-y-2">
              <label className="block text-sm font-medium" style={{ 
                color: 'rgba(224, 224, 224, 0.8)',
                letterSpacing: '0.4px'
              }}>
                用户名
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3 rounded-lg outline-none transition-all duration-200"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#E0E0E0',
                  fontFamily: 'Inter, Noto Sans, sans-serif'
                }}
                placeholder="至少3个字符"
                required
                minLength={3}
                onFocus={(e) => e.target.style.borderColor = '#3DDC97'}
                onBlur={(e) => e.target.style.borderColor = 'rgba(255, 255, 255, 0.1)'}
              />
            </div>

            {/* 密码输入 */}
            <div className="space-y-2">
              <label className="block text-sm font-medium" style={{ 
                color: 'rgba(224, 224, 224, 0.8)',
                letterSpacing: '0.4px'
              }}>
                密码
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-lg outline-none transition-all duration-200"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#E0E0E0',
                  fontFamily: 'Inter, Noto Sans, sans-serif'
                }}
                placeholder="至少6个字符"
                required
                minLength={6}
                onFocus={(e) => e.target.style.borderColor = '#4B9EFF'}
                onBlur={(e) => e.target.style.borderColor = 'rgba(255, 255, 255, 0.1)'}
              />
            </div>

            {/* 提交按钮 */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-6 rounded-lg font-medium transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                background: loading ? 'rgba(192, 196, 204, 0.3)' : 'linear-gradient(135deg, #3DDC97 0%, #4B9EFF 100%)',
                color: '#FFFFFF',
                border: 'none',
                letterSpacing: '0.4px',
                fontFamily: 'Inter, Noto Sans, sans-serif'
              }}
              onMouseEnter={(e) => !loading && (e.currentTarget.style.transform = 'translateY(-2px)')}
              onMouseLeave={(e) => !loading && (e.currentTarget.style.transform = 'translateY(0)')}
            >
              {loading ? '处理中...' : (isLogin ? '进入思维空间' : '创建账号')}
            </button>
          </form>

          {/* 切换登录/注册 */}
          <div className="mt-6 text-center">
            <button
              onClick={() => setIsLogin(!isLogin)}
              className="text-sm transition-colors duration-200"
              style={{ 
                color: 'rgba(224, 224, 224, 0.6)',
                letterSpacing: '0.4px'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = '#3DDC97'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'rgba(224, 224, 224, 0.6)'}
            >
              {isLogin ? '没有账号？创建新账号' : '已有账号？返回登录'}
            </button>
          </div>
        </div>

        {/* 底部提示 */}
        <div className="mt-8 text-center text-xs" style={{ color: 'rgba(224, 224, 224, 0.4)' }}>
          <p>每次对话都是图谱中新的认知节点</p>
        </div>
      </div>
    </div>
  )
}

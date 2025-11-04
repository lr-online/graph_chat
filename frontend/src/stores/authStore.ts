import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { User, LoginRequest, RegisterRequest } from '../types'
import { authAPI } from '../services/api'

interface AuthState {
  user: User | null
  token: string | null
  isAuthenticated: boolean
  login: (credentials: LoginRequest) => Promise<void>
  register: (credentials: RegisterRequest) => Promise<void>
  logout: () => void
  setUser: (user: User) => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      isAuthenticated: false,

      login: async (credentials: LoginRequest) => {
        const data = await authAPI.login(credentials)
        const { access_token, user } = data
        authAPI.setToken(access_token)
        set({ user, token: access_token, isAuthenticated: true })
      },

      register: async (credentials: RegisterRequest) => {
        await authAPI.register(credentials)
        // 注册成功后自动登录
        await get().login(credentials)
      },

      logout: () => {
        authAPI.removeToken()
        set({ user: null, token: null, isAuthenticated: false })
      },

      setUser: (user: User) => {
        set({ user })
      },
    }),
    {
      name: 'graphchat-auth-storage',
    }
  )
)

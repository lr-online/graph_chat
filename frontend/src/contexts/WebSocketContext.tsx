import { createContext, useContext, useEffect, useRef, ReactNode } from 'react'
import { useAuthStore } from '../stores/authStore'
import { useGraphStore } from '../stores/graphStore'
import { WSMessage } from '../types'
import { toast } from 'react-hot-toast'

interface WebSocketContextType {
  send: (message: any) => void
  isConnected: boolean
}

const WebSocketContext = createContext<WebSocketContextType>({
  send: () => {},
  isConnected: false
})

export function WebSocketProvider({ children }: { children: ReactNode }) {
  const { token } = useAuthStore()
  const { handleWSMessage } = useGraphStore()
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimeoutRef = useRef<number>()
  const reconnectAttempts = useRef(0)
  const maxReconnectAttempts = 5

  const connect = () => {
    if (!token) {
      console.log('No token available, skipping WebSocket connection')
      return
    }

    // 构建WebSocket URL
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsHost = window.location.hostname
    const wsPort = import.meta.env.VITE_WS_PORT || '8000'
    const wsUrl = `${wsProtocol}//${wsHost}:${wsPort}/api/v1/ws/graph`

    console.log('Connecting to WebSocket:', wsUrl)

    const ws = new WebSocket(wsUrl)
    wsRef.current = ws

    ws.onopen = () => {
      console.log('WebSocket connected, sending auth message')
      
      // 连接建立后立即发送认证消息
      ws.send(JSON.stringify({
        type: 'auth',
        token: token
      }))
      
      reconnectAttempts.current = 0
      
      // 发送心跳
      const heartbeat = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send('ping')
        } else {
          clearInterval(heartbeat)
        }
      }, 30000)
    }

    ws.onmessage = (event) => {
      // 处理纯文本消息（如pong）
      const data = event.data
      if (data === 'pong') {
        return  // 忽略心跳响应
      }
      
      try {
        const message = JSON.parse(data) as WSMessage
        console.log('WebSocket message received:', message)
        
        // 处理认证成功消息
        if (message.type === 'auth_success') {
          console.log('WebSocket authenticated successfully')
          toast.success('实时连接已建立')
          return
        }
        
        // 处理所有其他消息（包括processing_status）
        handleWSMessage(message)
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error)
      }
    }

    ws.onerror = (error) => {
      console.error('WebSocket error:', error)
    }

    ws.onclose = (event) => {
      console.log('WebSocket disconnected', event.code, event.reason)
      wsRef.current = null

      // 1008 = 鉴权失败，跳转登录页
      if (event.code === 1008) {
        console.log('WebSocket认证失败，跳转登录页')
        toast.error('登录已过期，请重新登录')
        localStorage.removeItem('graphchat-auth-storage')
        window.location.href = '/login'
        return
      }

      // 自动重连
      if (reconnectAttempts.current < maxReconnectAttempts) {
        const delay = Math.min(1000 * Math.pow(2, reconnectAttempts.current), 30000)
        console.log(`Reconnecting in ${delay}ms... (attempt ${reconnectAttempts.current + 1}/${maxReconnectAttempts})`)
        
        reconnectTimeoutRef.current = setTimeout(() => {
          reconnectAttempts.current++
          connect()
        }, delay)
      } else {
        console.log('Max reconnect attempts reached')
        toast.error('WebSocket连接失败，请刷新页面')
      }
    }
  }

  useEffect(() => {
    connect()

    return () => {
      // 清理WebSocket连接
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
      }
    }
  }, [token])

  const send = (message: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message))
    } else {
      console.warn('WebSocket is not connected')
    }
  }

  const value = {
    send,
    isConnected: wsRef.current?.readyState === WebSocket.OPEN
  }

  return (
    <WebSocketContext.Provider value={value}>
      {children}
    </WebSocketContext.Provider>
  )
}

export const useWS = () => useContext(WebSocketContext)
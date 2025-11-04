import { useEffect, useRef, useCallback } from 'react'
import { useAuthStore } from '../stores/authStore'
import { WSMessage } from '../types'

interface UseWebSocketOptions {
  onMessage?: (message: WSMessage) => void
  onConnect?: () => void
  onDisconnect?: () => void
  onError?: (error: Event) => void
}

export function useWebSocket(options: UseWebSocketOptions = {}) {
  const { token } = useAuthStore()
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectTimeoutRef = useRef<NodeJS.Timeout>()
  const reconnectAttempts = useRef(0)
  const maxReconnectAttempts = 5

  const connect = useCallback(() => {
    if (!token) {
      console.log('No token available, skipping WebSocket connection')
      return
    }

    // 构建WebSocket URL（不包含token参数）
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
      }, 30000) // 每30秒发送一次心跳
    }

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as WSMessage
        console.log('WebSocket message received:', message)
        
        // 处理认证成功消息
        if (message.type === 'auth_success') {
          console.log('WebSocket authenticated successfully')
          options.onConnect?.()
          return
        }
        
        // 处理其他消息
        options.onMessage?.(message)
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error)
      }
    }

    ws.onerror = (error) => {
      console.error('WebSocket error:', error)
      options.onError?.(error)
    }

    ws.onclose = () => {
      console.log('WebSocket disconnected')
      options.onDisconnect?.()
      wsRef.current = null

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
      }
    }
  }, [token, options])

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
  }, [connect])

  const send = useCallback((message: any) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message))
    } else {
      console.warn('WebSocket is not connected')
    }
  }, [])

  return {
    send,
    isConnected: wsRef.current?.readyState === WebSocket.OPEN
  }
}
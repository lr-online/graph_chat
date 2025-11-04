import axios from 'axios'
import { toast } from 'react-hot-toast'
import {
  LoginRequest,
  RegisterRequest,
  User,
  CreateNodeRequest,
  Node,
  CreateEdgeRequest,
  Edge,
  GraphData,
  ApiResponse
} from '../types'

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1'

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

// 请求拦截器：自动添加token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('graphchat-auth-storage')
  if (token) {
    const { state } = JSON.parse(token)
    if (state?.token) {
      config.headers.Authorization = `Bearer ${state.token}`
    }
  }
  return config
})

// 响应拦截器：错误处理
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.detail || '请求失败'
    toast.error(message)
    return Promise.reject(error)
  }
)

export const authAPI = {
  login: async (credentials: LoginRequest): Promise<{ access_token: string; token_type: string; user: User }> => {
    const formData = new FormData()
    formData.append('username', credentials.username)
    formData.append('password', credentials.password)

    const response = await api.post('/auth/login', formData, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    })
    return response.data
  },

  register: async (credentials: RegisterRequest): Promise<User> => {
    const response = await api.post('/auth/register', credentials)
    return response.data
  },

  getCurrentUser: async (): Promise<User> => {
    const response = await api.get('/auth/me')
    return response.data
  },

  setToken: (token: string) => {
    localStorage.setItem('token', token)
  },

  removeToken: () => {
    localStorage.removeItem('token')
  },
}

export const messageAPI = {
  sendMessage: async (content: string, parentNodeId?: number): Promise<any> => {
    const response = await api.post('/ai/send-message', {
      content,
      parent_node_id: parentNodeId
    })
    return response.data
  },
}

export const graphAPI = {
  createNode: async (nodeData: Partial<Node>): Promise<Node> => {
    const response = await api.post('/graph/nodes', nodeData)
    return response.data
  },

  getNodes: async (skip = 0, limit = 100): Promise<{ nodes: Node[]; total: number }> => {
    const response = await api.get('/graph/nodes', { params: { skip, limit } })
    return response.data
  },

  getNode: async (id: number): Promise<Node> => {
    const response = await api.get(`/graph/nodes/${id}`)
    return response.data
  },

  updateNode: async (id: number, updates: Partial<Node>): Promise<Node> => {
    const response = await api.put(`/graph/nodes/${id}`, updates)
    return response.data
  },

  deleteNode: async (id: number): Promise<void> => {
    await api.delete(`/graph/nodes/${id}`)
  },

  createEdge: async (edgeData: Partial<Edge>): Promise<Edge> => {
    const response = await api.post('/graph/edges', edgeData)
    return response.data
  },

  getEdges: async (skip = 0, limit = 100): Promise<Edge[]> => {
    const response = await api.get('/graph/edges', { params: { skip, limit } })
    return response.data
  },

  deleteEdge: async (id: number): Promise<void> => {
    await api.delete(`/graph/edges/${id}`)
  },

  getGraph: async (): Promise<GraphData> => {
    const response = await api.get('/graph/graph')
    return response.data
  },

  // 清除图谱
  clearGraph: async (): Promise<any> => {
    const response = await api.delete('/graph/clear')
    return response.data
  },
}

export const attentionAPI = {
  // 记录注意力轨迹
  logAttention: async (nodeId: number, actionType: string, actionData?: any): Promise<any> => {
    const response = await api.post('/attention/log', {
      node_id: nodeId,
      action_type: actionType,
      action_data: actionData ? JSON.stringify(actionData) : null
    })
    return response.data
  },

  // 获取热门节点
  getHotNodes: async (days: number = 7, limit: number = 10): Promise<any> => {
    const response = await api.get('/attention/hot-nodes', {
      params: { days, limit }
    })
    return response.data
  },
}

export { api }

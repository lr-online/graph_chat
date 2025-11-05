import axios from 'axios'
import { toast } from 'react-hot-toast'
import {
  LoginRequest,
  RegisterRequest,
  User,
  Node,
  Edge,
  GraphData,
  AttentionLogCreateV3,
  NodeFeedbackRequest,
  ReasoningChainResponse,
  SemanticAnalysisResponse,
  AttentionHeatmapData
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
    const status = error.response?.status
    const message = error.response?.data?.detail || '请求失败'
    
    // 401未授权或403禁止访问 - 自动跳转登录页
    if (status === 401 || status === 403) {
      toast.error('登录已过期，请重新登录')
      // 清除token
      localStorage.removeItem('graphchat-auth-storage')
      // 跳转登录页
      window.location.href = '/login'
      return Promise.reject(error)
    }
    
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
  sendMessage: async (content: string, parentNodeId?: string): Promise<any> => {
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

  getNode: async (id: string): Promise<Node> => {
    const response = await api.get(`/graph/nodes/${id}`)
    return response.data
  },

  updateNode: async (id: string, updates: Partial<Node>): Promise<Node> => {
    const response = await api.put(`/graph/nodes/${id}`, updates)
    return response.data
  },

  deleteNode: async (id: string): Promise<void> => {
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

  deleteEdge: async (id: string): Promise<void> => {
    await api.delete(`/graph/edges/${id}`)
  },

  getGraph: async (): Promise<GraphData> => {
    const response = await api.get('/graph/graph')
    return response.data
  },

  getGraphTimeRange: async (): Promise<{ start_time: string | null; end_time: string | null }> => {
    const response = await api.get('/graph/time_range');
    return response.data;
  },

  getGraphReplay: async (timestamp: string): Promise<GraphData> => {
    const response = await api.get('/graph/replay', {
      params: { timestamp },
    });
    return response.data;
  },

  // 清除图谱
  clearGraph: async (): Promise<any> => {
    const response = await api.delete('/graph/clear')
    return response.data
  },

  // ===== v0.3 节点语义化API =====

  // 生成节点摘要
  generateSummary: async (nodeId: string): Promise<any> => {
    const response = await api.post(`/graph/nodes/${nodeId}/generate-summary`)
    return response.data
  },

  // 提取节点概念
  extractConcepts: async (nodeId: string): Promise<any> => {
    const response = await api.post(`/graph/nodes/${nodeId}/extract-concepts`)
    return response.data
  },

  // 更新推理来源
  updateReasoningSources: async (nodeId: string, sourceIds: string[]): Promise<any> => {
    const response = await api.post(`/graph/nodes/${nodeId}/update-reasoning-sources`, {
      source_node_ids: sourceIds
    })
    return response.data
  },

  // 获取相关节点
  getRelatedNodes: async (nodeId: string, limit: number = 5): Promise<any> => {
    const response = await api.get(`/graph/nodes/${nodeId}/related-nodes`, {
      params: { limit }
    })
    return response.data
  },

  // 批量语义更新
  bulkSemanticUpdate: async (nodeIds: string[]): Promise<any> => {
    const response = await api.post('/graph/nodes/bulk-semantic-update', {
      node_ids: nodeIds
    })
    return response.data
  },

}

export const attentionAPI = {
  // 记录注意力轨迹 (v0.3增强版)
  logAttentionV3: async (attentionData: AttentionLogCreateV3): Promise<any> => {
    const response = await api.post('/attention/log', attentionData)
    return response.data
  },

  // 批量记录注意力日志 (v0.3新增)
  bulkLogAttention: async (logs: AttentionLogCreateV3[]): Promise<any> => {
    const response = await api.post('/attention/logs/bulk-create', logs)
    return response.data
  },

  // 提交节点反馈 (v0.3新增)
  submitFeedback: async (feedback: NodeFeedbackRequest): Promise<any> => {
    const response = await api.post('/attention/feedback', feedback)
    return response.data
  },

  // 获取推理链 (v0.3新增)
  getReasoningChain: async (nodeId: string): Promise<ReasoningChainResponse> => {
    const response = await api.get(`/attention/reasoning-chain/${nodeId}`)
    return response.data
  },

  // 获取语义分析 (v0.3新增)
  getSemanticAnalysis: async (nodeId: string): Promise<SemanticAnalysisResponse> => {
    const response = await api.get(`/attention/semantic-analysis/${nodeId}`)
    return response.data
  },

  // 获取注意力热力图数据 (v0.3新增)
  getHeatmapData: async (timeWindowHours: number = 24): Promise<AttentionHeatmapData> => {
    const response = await api.get('/attention/heatmap-data', {
      params: { time_window_hours: timeWindowHours }
    })
    return response.data
  },

  // 获取注意力热力图 (v0.3新增)
  getAttentionHeatmap: async (): Promise<{ weights: Record<string, number> }> => {
    const response = await api.get('/attention/heatmap')
    return response.data
  },

  // 获取热门节点 (原有接口保持)
  getHotNodes: async (days: number = 7, limit: number = 10): Promise<any> => {
    const response = await api.get('/attention/hot-nodes', {
      params: { days, limit }
    })
    return response.data
  },
}

export { api }

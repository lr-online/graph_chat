// 注意力追踪服务
// 处理与后端注意力API的通信

import { AttentionWeight, AttentionLogCreate } from '../types'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1'

export class AttentionService {
  private token: string | null = null

  constructor() {
    // 从localStorage获取token
    this.token = localStorage.getItem('access_token')
  }

  private getHeaders() {
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.token}`
    }
  }

  /**
   * 记录用户注意力行为
   */
  async logAttention(logData: AttentionLogCreate): Promise<boolean> {
    try {
      const response = await fetch(`${API_BASE}/attention/log`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(logData)
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      return true
    } catch (error) {
      console.error('Failed to log attention:', error)
      return false
    }
  }

  /**
   * 获取指定节点的注意力权重
   */
  async getNodeAttentionWeight(nodeId: number): Promise<AttentionWeight | null> {
    try {
      const response = await fetch(`${API_BASE}/attention/weights/${nodeId}`, {
        method: 'GET',
        headers: this.getHeaders()
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()
      return {
        node_id: data.node_id,
        weight: data.weight,
        last_updated: data.last_updated
      }
    } catch (error) {
      console.error('Failed to get node attention weight:', error)
      return null
    }
  }

  /**
   * 获取用户所有节点的注意力权重
   */
  async getAllAttentionWeights(): Promise<AttentionWeight[]> {
    try {
      const response = await fetch(`${API_BASE}/attention/weights/all`, {
        method: 'GET',
        headers: this.getHeaders()
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()
      return data.map((item: any) => ({
        node_id: item.node_id,
        weight: item.weight,
        last_updated: item.last_updated
      }))
    } catch (error) {
      console.error('Failed to get all attention weights:', error)
      return []
    }
  }

  /**
   * 获取热门节点（高注意力节点）
   */
  async getHotNodes(limit: number = 10, timeWindowHours: number = 24): Promise<AttentionWeight[]> {
    try {
      const response = await fetch(
        `${API_BASE}/attention/hot-nodes?limit=${limit}&time_window_hours=${timeWindowHours}`,
        {
          method: 'GET',
          headers: this.getHeaders()
        }
      )

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json()
      return data.map((item: any) => ({
        node_id: item.node_id,
        weight: item.weight,
        last_updated: item.last_updated
      }))
    } catch (error) {
      console.error('Failed to get hot nodes:', error)
      return []
    }
  }

  /**
   * 批量更新注意力权重
   */
  async bulkUpdateWeights(updates: { node_id: number, weight_delta: number }[]): Promise<boolean> {
    try {
      const response = await fetch(`${API_BASE}/attention/weights/bulk-update`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(updates)
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      return true
    } catch (error) {
      console.error('Failed to bulk update weights:', error)
      return false
    }
  }

  /**
   * 获取每日注意力分析数据
   */
  async getDailyAttentionAnalytics(days: number = 7): Promise<any> {
    try {
      const response = await fetch(`${API_BASE}/attention/analytics/daily?days=${days}`, {
        method: 'GET',
        headers: this.getHeaders()
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      return await response.json()
    } catch (error) {
      console.error('Failed to get daily attention analytics:', error)
      return {}
    }
  }

  /**
   * 预定义的注意力行为类型及其权重增量
   */
  static readonly ACTION_WEIGHTS = {
    click: 1.0,
    hover: 0.3,
    focus: 0.8,
    expand: 0.5,
    collapse: 0.2,
    edit: 1.5,
    drag: 0.4,
    lock: 1.2,
    search_result: 0.6
  } as const

  /**
   * 获取注意力行为的权重增量
   */
  static getActionWeight(actionType: string): number {
    return this.ACTION_WEIGHTS[actionType as keyof typeof this.ACTION_WEIGHTS] || 0.5
  }

  /**
   * 便捷方法：记录点击节点
   */
  async logNodeClick(nodeId: number, additionalData?: Record<string, any>): Promise<boolean> {
    return this.logAttention({
      node_id: nodeId,
      action_type: 'click',
      action_data: additionalData
    })
  }

  /**
   * 便捷方法：记录节点悬停
   */
  async logNodeHover(nodeId: number, durationMs?: number): Promise<boolean> {
    return this.logAttention({
      node_id: nodeId,
      action_type: 'hover',
      action_data: { duration_ms: durationMs }
    })
  }

  /**
   * 便捷方法：记录节点编辑
   */
  async logNodeEdit(nodeId: number, editType: string): Promise<boolean> {
    return this.logAttention({
      node_id: nodeId,
      action_type: 'edit',
      action_data: { edit_type: editType }
    })
  }
}

// 单例导出
export const attentionService = new AttentionService()
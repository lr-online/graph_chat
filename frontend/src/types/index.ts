// 用户相关类型
export interface User {
  id: number
  username: string
  role?: string  // 用户角色：'user' 或 'admin'
  created_at: string
}

export interface LoginRequest {
  username: string
  password: string
}

export interface RegisterRequest {
  username: string
  password: string
}

export interface AuthResponse {
  access_token: string
  token_type: string
}

// 节点类型定义（分层结构）
export type NodeType =
  | 'user_message'        // 用户原始消息
  | 'ai_response'         // AI回复消息
  | 'condensed_message'   // 浓缩的消息节点
  | 'reference_message'   // 引用的外部消息
  | 'topic_node'          // 主题节点
  | 'summary_node'        // 总结节点

// 节点相关类型
export interface Node {
  id: number
  user_id: number
  type: NodeType
  content: string
  position_x: number
  position_y: number
  metadata: Record<string, any>
  created_at: string
  updated_at: string
}

export interface CreateNodeRequest {
  type: NodeType
  content: string
  position_x?: number
  position_y?: number
  metadata?: Record<string, any>
}

// 消息发送请求
export interface SendMessageRequest {
  content: string
  parent_node_id?: number  // 可选的父节点ID，AI会自动寻找最佳插入位置
}

// WebSocket消息类型
export interface WSMessage {
  type: 'graph_update' | 'node_added' | 'node_updated' | 'edge_added' | 'attention_update'
  data: any
  timestamp: string
}

export interface UpdateNodeRequest {
  content?: string
  position_x?: number
  position_y?: number
  metadata?: Record<string, any>
}

// 边相关类型
export interface Edge {
  id: number
  user_id: number
  from_node_id: number
  to_node_id: number
  relation_type: string
  metadata?: string
  created_at: string
}

export interface CreateEdgeRequest {
  from_node_id: number
  to_node_id: number
  relation_type: string
  metadata?: string
}

// 图谱数据类型
export interface GraphData {
  nodes: Node[]
  edges: Edge[]
}

// 注意力轨迹类型
export interface AttentionLog {
  id: number
  user_id: number
  node_id: number
  action_type: string
  action_data?: string
  timestamp: string
}

// API响应类型
export interface ApiResponse<T = any> {
  data?: T
  message?: string
  error?: string
}

// D3图谱数据类型
export interface D3Node extends Node {
  x?: number
  y?: number
  fx?: number | null
  fy?: number | null
  attentionWeight?: number  // 注意力权重
}

export interface D3Link extends Edge {
  source: number | D3Node
  target: number | D3Node
}

export interface D3Graph {
  nodes: D3Node[]
  links: D3Link[]
}

// 缩放变换类型
export interface ZoomTransform {
  x: number
  y: number
  k: number
}

// 注意力权重类型
export interface AttentionWeight {
  node_id: number
  weight: number
  last_updated?: string
}

// 注意力日志类型
export interface AttentionLogCreate {
  node_id: number
  action_type: 'click' | 'hover' | 'focus' | 'expand' | 'collapse' | 'edit' | 'drag' | 'lock' | 'search_result'
  action_data?: Record<string, any>
}

// 注意力热力图配置
export interface AttentionHeatmapConfig {
  enabled: boolean
  minWeight: number
  maxWeight: number
  colorScale: 'viridis' | 'plasma' | 'inferno' | 'magma'
  showLabels: boolean
}

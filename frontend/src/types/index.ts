// 用户相关类型
export interface User {
  id: string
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
  id: string
  user_id: string
  type: NodeType
  content: string
  summary?: string  // 节点摘要（v0.3新增）
  concepts?: string[]  // 概念关键词数组（v0.3新增）
  reasoning_sources?: string[]  // 推理来源节点ID数组（v0.3新增）
  attention_weight?: number  // 注意力权重（v0.3新增）
  metadata?: Record<string, any>  // 额外元数据
  created_at: string
  updated_at: string
}

export interface CreateNodeRequest {
  type: NodeType
  content: string
  summary?: string
  concepts?: string[]
  reasoning_sources?: string[]
  attention_weight?: number
  metadata?: Record<string, any>
}

// 消息发送请求
export interface SendMessageRequest {
  content: string
  parent_node_id?: string  // 可选的父节点ID，AI会自动寻找最佳插入位置
}

// WebSocket消息类型
export type WSMessageType =
  | 'graph_update'
  | 'node_added'
  | 'node_updated'
  | 'edge_added'
  | 'attention_update'
  | 'nodes_added'
  | 'graph_cleared'
  | 'auth_success'
  | 'processing_status'  // 处理状态消息

export interface WSMessage {
  type: WSMessageType
  data: any
  timestamp?: string
}

export interface UpdateNodeRequest {
  content?: string
  summary?: string
  concepts?: string[]
  reasoning_sources?: string[]
  attention_weight?: number
  metadata?: Record<string, any>
}

// 边相关类型
export interface Edge {
  id: string
  user_id: string
  from_node_id: string
  to_node_id: string
  relation_type: string
  metadata?: Record<string, any>  // 改为object类型，对应后端JSONB
  created_at: string
}

export interface CreateEdgeRequest {
  from_node_id: string
  to_node_id: string
  relation_type: string
  metadata?: Record<string, any>  // 改为object类型
}

// 图谱数据类型
export interface GraphData {
  nodes: Node[]
  edges: Edge[]
}

// 注意力轨迹类型
export interface AttentionLog {
  id: string
  user_id: string
  node_id: string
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
  attention_weight?: number  // 注意力权重
}

export interface D3Link extends Edge {
  source: string | D3Node
  target: string | D3Node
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
  node_id: string
  weight: number
  last_updated?: string
}

// 注意力日志类型
export interface AttentionLogCreate {
  node_id: string
  action_type: string
  action_data?: Record<string, any>
  weight_delta?: number
  action_metadata?: Record<string, any>
}

// 注意力热力图配置
export interface AttentionHeatmapConfig {
  enabled: boolean
  minWeight: number
  maxWeight: number
  colorScale: 'viridis' | 'plasma' | 'inferno' | 'magma'
  showLabels: boolean
}

// ===== v0.3 新增类型定义 =====

// 扩展注意力日志类型
export type AttentionLogCreateV3 = AttentionLogCreate

// 节点反馈类型
export interface NodeFeedbackRequest {
  node_id: string
  feedback_type: 'helpful' | 'unhelpful'
  comment?: string
}

// 推理链响应类型
export interface ReasoningChainResponse {
  node_id: string
  source_nodes: Array<{
    id: string
    type: NodeType
    content: string
    attention_weight: number
  }>
  reasoning_path: string[]
  confidence_score: number
}

// 语义分析响应类型
export interface SemanticAnalysisResponse {
  node_id: string
  summary?: string
  concepts: string[]
  semantic_score: number
}

// 注意力热力图数据类型
export interface AttentionHeatmapData {
  nodes: Array<{
    id: string
    type: NodeType
    content: string
    attention_weight: number
    semantic_score: number
  }>
  edges: Array<{
    id: string
    from_node_id: string
    to_node_id: string
    relation_type: string
    attention_flow: number
  }>
  attention_weights: Record<string, number>
  time_range: string
}

// 节点语义更新请求类型
export interface NodeSemanticUpdateRequest {
  summary?: string
  concepts?: string[]
  reasoning_sources?: string[]
}

// 批量语义更新请求类型
export interface BulkSemanticUpdateRequest {
  node_ids: string[]
}

import { create } from 'zustand'
import { Node, Edge, GraphData, WSMessage } from '../types'
import { graphAPI } from '../services/api'
import { D3Node, D3Link, D3Graph, ZoomTransform } from '../types'

interface GraphState {
  nodes: Node[]
  edges: Edge[]
  selectedNode: Node | null
  collapsedNodes: Set<number>  // 折叠的节点ID集合
  zoom: ZoomTransform
  isLoading: boolean
  d3Graph: D3Graph

  // 节点操作
  createNode: (node: Partial<Node>) => Promise<Node>
  updateNode: (id: number, updates: Partial<Node>) => Promise<void>
  deleteNode: (id: number) => Promise<void>

  // 边操作
  createEdge: (edge: Partial<Edge>) => Promise<Edge>
  deleteEdge: (id: number) => Promise<void>

  // 图谱操作
  loadGraph: () => Promise<void>
  clearGraph: () => Promise<void>
  setSelectedNode: (node: Node | null) => void
  toggleNodeCollapse: (nodeId: number) => void
  setZoom: (zoom: ZoomTransform) => void
  setD3Graph: (graph: D3Graph) => void
  
  // WebSocket更新
  handleWSMessage: (message: WSMessage) => void
}

export const useGraphStore = create<GraphState>((set, get) => ({
  nodes: [],
  edges: [],
  selectedNode: null,
  collapsedNodes: new Set(),
  zoom: { x: 0, y: 0, k: 1 },
  isLoading: false,
  d3Graph: { nodes: [], links: [] },

  createNode: async (nodeData) => {
    const newNode = await graphAPI.createNode(nodeData)
    const nodes = [...get().nodes, newNode]
    set({ nodes })
    return newNode
  },

  updateNode: async (id, updates) => {
    const updatedNode = await graphAPI.updateNode(id, updates)
    const nodes = get().nodes.map(node =>
      node.id === id ? updatedNode : node
    )
    set({ nodes })
  },

  deleteNode: async (id) => {
    await graphAPI.deleteNode(id)
    const nodes = get().nodes.filter(node => node.id !== id)
    const edges = get().edges.filter(
      edge => edge.from_node_id !== id && edge.to_node_id !== id
    )
    set({ nodes, edges })
  },

  createEdge: async (edgeData) => {
    const newEdge = await graphAPI.createEdge(edgeData)
    const edges = [...get().edges, newEdge]
    set({ edges })
    return newEdge
  },

  deleteEdge: async (id) => {
    await graphAPI.deleteEdge(id)
    const edges = get().edges.filter(edge => edge.id !== id)
    set({ edges })
  },

  loadGraph: async () => {
    set({ isLoading: true })
    try {
      const graphData = await graphAPI.getGraph()
      set({
        nodes: graphData.nodes || [],
        edges: graphData.edges || [],
        isLoading: false
      })
    } catch (error) {
      console.error('Failed to load graph:', error)
      // 加载失败时显示空图谱
      set({ isLoading: false, nodes: [], edges: [] })
    }
  },

  clearGraph: async () => {
    set({ isLoading: true })
    try {
      await graphAPI.clearGraph()
      set({ nodes: [], edges: [], selectedNode: null, isLoading: false })
    } catch (error) {
      console.error('Failed to clear graph:', error)
      set({ isLoading: false })
      throw error
    }
  },

  setSelectedNode: (node) => {
    set({ selectedNode: node })
  },

  toggleNodeCollapse: (nodeId: number) => {
    const collapsedNodes = new Set(get().collapsedNodes)
    if (collapsedNodes.has(nodeId)) {
      collapsedNodes.delete(nodeId)
    } else {
      collapsedNodes.add(nodeId)
    }
    set({ collapsedNodes })
  },

  setZoom: (zoom) => {
    set({ zoom })
  },

  setD3Graph: (graph) => {
    set({ d3Graph: graph })
  },

  handleWSMessage: (message: WSMessage) => {
    console.log('Handling WS message:', message)
    
    switch (message.type) {
      case 'nodes_added': {
        const { user_node, ai_node, edges: newEdgesData } = message.data
        const currentNodes = get().nodes
        const currentEdges = get().edges
        
        // 分别处理用户节点和AI节点（分阶段响应）
        const newNodes = [...currentNodes]
        
        // 安全获取用户ID
        const userId = (user_node?.user_id ?? ai_node?.user_id) || (newEdgesData?.[0] ? currentEdges.find(e => e.from_node_id === newEdgesData[0].from_node_id || e.to_node_id === newEdgesData[0].to_node_id)?.user_id : get().nodes[0]?.user_id)
        
        if (user_node) {
          newNodes.push(user_node)
        }
        
        if (ai_node) {
          newNodes.push(ai_node)
        }
        
        // 添加新边（可能有多条边或为空）
        if (newEdgesData && Array.isArray(newEdgesData) && newEdgesData.length > 0) {
          const newEdges = [
            ...currentEdges,
            ...newEdgesData.map((edge: any) => ({
              id: edge.id,
              user_id: userId,
              from_node_id: edge.from_node_id,
              to_node_id: edge.to_node_id,
              relation_type: edge.relation_type,
              edge_metadata: null,
              created_at: new Date().toISOString()
            }))
          ]
          
          set({ nodes: newNodes, edges: newEdges })
        } else {
          set({ nodes: newNodes })
        }
        break
      }
      
      case 'node_updated': {
        const updatedNode = message.data
        const nodes = get().nodes.map(node =>
          node.id === updatedNode.id ? { ...node, ...updatedNode } : node
        )
        set({ nodes })
        break
      }
      
      case 'edge_added': {
        const newEdge = message.data
        const edges = [...get().edges, newEdge]
        set({ edges })
        break
      }
      
      case 'graph_update': {
        // 完整的图谱更新
        get().loadGraph()
        break
      }
      
      case 'graph_cleared': {
        // 图谱已清除
        set({ nodes: [], edges: [], selectedNode: null })
        break
      }
      
      default:
        console.log('Unknown WS message type:', message.type)
    }
  },
}))

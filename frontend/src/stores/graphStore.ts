import { create } from 'zustand'
import { Node, Edge, WSMessage } from '../types'
import { graphAPI, attentionAPI } from '../services/api'
import { D3Graph, ZoomTransform } from '../types'

interface GraphState {
  nodes: Node[]
  edges: Edge[]
  selectedNode: Node | null
  collapsedNodes: Set<string>  // 折叠的节点ID集合
  zoom: ZoomTransform
  isLoading: boolean
  d3Graph: D3Graph
  isHeatmapVisible: boolean
  attentionWeights: Record<string, number>
  isReplayMode: boolean
  replayTimeRange: { start: string | null; end: string | null }
  replayTimestamp: string | null
  processingStatus: string | null  // AI处理状态

  // 节点操作
  createNode: (node: Partial<Node>) => Promise<Node>
  updateNode: (id: string, updates: Partial<Node>) => Promise<void>
  deleteNode: (id: string) => Promise<void>

  // 边操作
  createEdge: (edge: Partial<Edge>) => Promise<Edge>
  deleteEdge: (id: string) => Promise<void>

  // 图谱操作
  loadGraph: () => Promise<void>
  clearGraph: () => Promise<void>
  setSelectedNode: (node: Node | null) => void
  toggleNodeCollapse: (nodeId: string) => void
  setZoom: (zoom: ZoomTransform) => void
  setD3Graph: (graph: D3Graph) => void
  toggleHeatmap: () => Promise<void>
  enterReplayMode: () => Promise<void>
  exitReplayMode: () => void
  setReplayTimestamp: (timestamp: string) => Promise<void>
  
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
  isHeatmapVisible: false,
  attentionWeights: {},
  isReplayMode: false,
  replayTimeRange: { start: null, end: null },
  replayTimestamp: null,
  processingStatus: null,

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

  toggleNodeCollapse: (nodeId: string) => {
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

  toggleHeatmap: async () => {
    const isVisible = !get().isHeatmapVisible;
    if (isVisible) {
      try {
        const heatmapData = await attentionAPI.getAttentionHeatmap();
        set({ attentionWeights: heatmapData.weights, isHeatmapVisible: true });
      } catch (error) {
        console.error('Failed to load attention heatmap:', error);
        set({ isHeatmapVisible: false }); // Ensure state is correct on error
      }
    } else {
      set({ isHeatmapVisible: false });
    }
  },

  enterReplayMode: async () => {
    try {
      const range = await graphAPI.getGraphTimeRange();
      if (range.start_time && range.end_time) {
        set({
          isReplayMode: true,
          replayTimeRange: { start: range.start_time, end: range.end_time },
          replayTimestamp: range.end_time,
        });
        // Load the initial state at the end of the timeline
        await get().setReplayTimestamp(range.end_time);
      } else {
        // Handle case with no graph history
        set({ isReplayMode: true, replayTimeRange: { start: null, end: null }, replayTimestamp: null });
      }
    } catch (error) {
      console.error('Failed to enter replay mode:', error);
    }
  },

  exitReplayMode: () => {
    set({ isReplayMode: false, replayTimestamp: null });
    get().loadGraph(); // Reload the live graph state
  },

  setReplayTimestamp: async (timestamp: string) => {
    set({ replayTimestamp: timestamp, isLoading: true });
    try {
      const graphData = await graphAPI.getGraphReplay(timestamp);
      set({
        nodes: graphData.nodes || [],
        edges: graphData.edges || [],
        isLoading: false,
      });
    } catch (error) {
      console.error('Failed to load graph replay:', error);
      set({ isLoading: false });
    }
  },

  handleWSMessage: (message: WSMessage) => {
    if (get().isReplayMode) return; // Ignore WS messages in replay mode
    console.log('Handling WS message:', message)
    
    switch (message.type) {
      case 'nodes_added': {
        // 后端发送的格式是 { nodes: [], edges: [] }
        const { nodes: newNodes, edges: newEdges } = message.data;
        if (newNodes && Array.isArray(newNodes)) {
          set(state => ({
            nodes: [...state.nodes, ...newNodes],
            edges: newEdges && Array.isArray(newEdges) ? [...state.edges, ...newEdges] : state.edges,
          }));
        }
        break;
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
      
      case 'processing_status': {
        // AI处理状态更新
        console.log('Processing status update:', message)
        const statusData = message.data || message
        const statusMessage = statusData.message || statusData.status || '处理中...'
        
        console.log('Setting processingStatus:', statusMessage)
        set({ processingStatus: statusMessage })
        
        // 如果是完成状态，2秒后自动清除
        if (statusData.status === 'completed') {
          setTimeout(() => {
            console.log('Clearing processingStatus')
            set({ processingStatus: null })
          }, 2000)
        }
        break
      }
      
      default:
        console.log('Unknown WS message type:', message.type)
    }
  },
}))

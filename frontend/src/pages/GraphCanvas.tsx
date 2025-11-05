import { useState, useEffect, useCallback } from 'react'
import { useGraphStore } from '../stores/graphStore'
import GraphVisualization from '../components/GraphVisualization'
import MessageInput from '../components/MessageInput'
import { GraphSearch } from '../components/GraphSearch'
import { ContextMenu } from '../components/ContextMenu'
import { Minimap } from '../components/Minimap'
import { UserReview } from '../components/UserReview'
import { MarkdownRenderer } from '../components/MarkdownRenderer'
import { useWS } from '../contexts/WebSocketContext'
import { attentionService } from '../services/attentionService'
import { toast } from 'react-hot-toast'
import { D3Node, D3Link, ZoomTransform, AttentionHeatmapConfig } from '../types'
import { ATTENTION_HEATMAP_PRESETS } from '../utils/attentionColors'
import {
  Trash2,
  BarChart3,
  Settings,
  Layers,
  Target,
  ChevronRight,
  ChevronLeft
} from 'lucide-react'
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from '@/components/ui/drawer';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { HeatmapLegend } from '@/components/HeatmapLegend';
import { Button } from '@/components/ui/button';
import { TimelineSlider } from '@/components/TimelineSlider';
import { D3Graph } from '../types';

interface GraphCanvasProps {
  showClearConfirm: boolean
  setShowClearConfirm: (show: boolean) => void
}

export default function GraphCanvas({ showClearConfirm, setShowClearConfirm }: GraphCanvasProps) {
  const {
    nodes,
    edges,
    selectedNode,
    setSelectedNode,
    loadGraph,
    createEdge,
    clearGraph,
    collapsedNodes,
    toggleNodeCollapse,
    isHeatmapVisible,
    toggleHeatmap,
    isReplayMode,
    enterReplayMode,
    exitReplayMode,
  } = useGraphStore();
  const [d3Graph, setD3Graph] = useState<D3Graph>({ nodes: [], links: [] });
  
  const { send: sendWS, isConnected } = useWS()
  
  // 新增状态
  const [showUserReview, setShowUserReview] = useState(false)
  const [heatmapConfig, setHeatmapConfig] = useState<AttentionHeatmapConfig>(ATTENTION_HEATMAP_PRESETS.standard)
  const [currentTransform, setCurrentTransform] = useState<ZoomTransform>({ x: 0, y: 0, k: 1 })
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [contextMenu, setContextMenu] = useState<{
    show: boolean
    x: number
    y: number
    node: D3Node | null
  }>({
    show: false,
    x: 0,
    y: 0,
    node: null
  })

  const [expandedContent, setExpandedContent] = useState<Set<string>>(new Set())

  // 组件加载时获取图谱数据
  useEffect(() => {
    loadGraph()
  }, [])

  // 将后端数据转换为D3格式，过滤折叠的子节点
  const getVisibleNodes = () => {
    const visibleNodeIds = new Set<string>()
    const collapsedSet = collapsedNodes
    
    // 遍历所有节点
    nodes.forEach(node => {
      // 检查节点是否被折叠
      const isHidden = edges.some(edge => {
        const parentId = edge.from_node_id
        return edge.to_node_id === node.id && collapsedSet.has(parentId)
      })
      
      if (!isHidden) {
        visibleNodeIds.add(node.id)
      }
    })
    
    return nodes.filter(node => visibleNodeIds.has(node.id))
  }

  // 保持节点坐标稳定的辅助函数
  const getStableNodePosition = (nodeId: string): { x: number; y: number } => {
    // 使用节点ID作为种子，确保每个节点有固定的位置
    const seed = parseInt(nodeId.substring(0, 8), 16) // Use first part of UUID
    const x = ((seed % 800) / 800) * 800 + 200
    const y = (((seed / 800) % 600) / 600) * 600 + 100
    return { x, y }
  }

  const visibleNodes = getVisibleNodes()
  const displayNodes: D3Node[] = visibleNodes.map(node => {
    const position = getStableNodePosition(node.id)
    return {
      ...node,
      x: position.x,
      y: position.y,
    }
  })

  // 创建节点ID到节点对象的映射
  const nodeMap = new Map<string, D3Node>()
  displayNodes.forEach(node => {
    nodeMap.set(node.id, node)
  })

  const displayEdges: D3Link[] = edges
    .filter(edge => {
      // 只显示可见节点之间的边
      const visibleIds = new Set(visibleNodes.map(n => n.id))
      return visibleIds.has(edge.from_node_id) && visibleIds.has(edge.to_node_id)
    })
    .map(edge => ({
      ...edge,
      source: nodeMap.get(edge.from_node_id) || edge.from_node_id,
      target: nodeMap.get(edge.to_node_id) || edge.to_node_id,
    }))

  // 检查是否为空图谱
  const isEmpty = displayNodes.length === 0

  const handleSendMessage = (content: string) => {
    if (!isConnected) {
      toast.error('WebSocket未连接，请稍候...')
      return
    }
    
    // 通过WebSocket发送消息
    sendWS({
      type: 'send_message',
      content: content,
      parent_node_id: selectedNode?.id
    })
  }

  const handleNodeClick = async (node: D3Node) => {
    setSelectedNode(selectedNode?.id === node.id ? null : node)
    
    // 记录点击注意力
    try {
      await attentionService.logNodeClick(node.id)
    } catch (error) {
      console.error('Failed to log attention:', error)
    }
  }

  // 拖动节点记录注意力
  const handleNodeDragEnd = async (node: D3Node) => {
    try {
      await attentionService.logNodeDrag(node.id)
    } catch (error) {
      console.error('Failed to log drag attention:', error)
    }
  }
  
  const handleToggleCollapse = async (nodeId: string) => {
    toggleNodeCollapse(nodeId)
    
    // 记录折叠/展开注意力
    try {
      const actionType = collapsedNodes.has(nodeId) ? 'expand' : 'collapse'
      await attentionService.logAttention({
        node_id: nodeId,
        action_type: actionType
      })
    } catch (error) {
      console.error('Failed to log attention:', error)
    }
  }

  // 处理右键菜单
  const handleNodeRightClick = (event: React.MouseEvent, node: D3Node) => {
    event.preventDefault()
    setContextMenu({
      show: true,
      x: event.clientX,
      y: event.clientY,
      node
    })
  }

  const handleContextMenuAction = async (action: string, nodeId: string) => {
    try {
      switch (action) {
        case 'view':
          setSelectedNode(nodes.find(n => n.id === nodeId) || null)
          await attentionService.logNodeClick(nodeId)
          break
        case 'edit':
          toast('编辑功能开发中...', { icon: 'ℹ️' })
          break
        case 'create_link':
          toast('创建连线功能开发中...', { icon: 'ℹ️' })
          break
        case 'focus':
          const node = displayNodes.find(n => n.id === nodeId)
          if (node && node.x !== undefined && node.y !== undefined) {
            setCurrentTransform({
              x: -node.x * 0.5,
              y: -node.y * 0.5,
              k: 1.5
            })
          }
          break
        case 'ask_ai':
          // 基于当前节点创建新的对话
          const currentNode = displayNodes.find(n => n.id === nodeId)
          if (currentNode) {
            const message = `基于"${currentNode.summary || currentNode.content.substring(0, 50)}..."这个节点，我想进一步了解：`
            handleSendMessage(message)
          }
          break
        case 'generate_summary':
          // 为当前节点生成摘要
          toast('正在生成摘要...', { icon: '🤖' })
          // 这里可以调用graphAPI.generateSummary(nodeId)
          break
        case 'extract_concepts':
          // 为当前节点提取概念
          toast('正在提取概念...', { icon: '🔍' })
          // 这里可以调用graphAPI.extractConcepts(nodeId)
          break
        case 'delete':
          toast('删除节点功能开发中...', { icon: 'ℹ️' })
          break
      }
      
      // 记录操作注意力
      await attentionService.logAttention({
        node_id: nodeId,
        action_type: action
      })
    } catch (error) {
      console.error('Failed to execute context menu action:', error)
    }
  }

  const handleSearchNodeSelect = (node: D3Node) => {
    setSelectedNode(node)
    // 聚焦到选中的节点
    if (node.x !== undefined && node.y !== undefined) {
      setCurrentTransform({
        x: -node.x * 0.5,
        y: -node.y * 0.5,
        k: 1.5
      })
    }
  }

  // 稳定化的搜索结果处理函数
  const handleSearchResults = useCallback((results: any[]) => {
    setSearchResults(results)
  }, [])

  const handleClearGraph = async () => {
    try {
      await clearGraph()
      toast.success('图谱已清除')
      setShowClearConfirm(false)
    } catch (error) {
      console.error('Failed to clear graph:', error)
      toast.error('清除图谱失败')
    }
  }

  const handleNodeSelectById = (nodeId: string) => {
    const node = displayNodes.find(n => n.id === nodeId);
    if (node) {
      handleSearchNodeSelect(node);
    }
  };

  return (
    <div className="h-full w-full bg-gray-50 flex overflow-hidden">
      {/* 左侧工具栏 */}
      <div className="w-64 bg-white border-r border-gray-200 flex flex-col">
        {/* 搜索框 */}
        <div className="p-4 border-b border-gray-200">
          <GraphSearch
            nodes={displayNodes}
            edges={displayEdges}
            onNodeSelect={handleSearchNodeSelect}
            onSearchResults={handleSearchResults}
          />
        </div>
        
        {/* 功能按钮 */}
        <div className="p-4 space-y-3">
          <button
            onClick={() => setShowUserReview(!showUserReview)}
            className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg border transition-colors ${
              showUserReview
                ? 'bg-blue-50 text-blue-600 border-blue-200'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>复盘视图</span>
            <ChevronRight className={`w-4 h-4 ml-auto transition-transform ${showUserReview ? 'rotate-90' : ''}`} />
          </button>
          
          <button
            onClick={() => setHeatmapConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
            className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg border transition-colors ${
              heatmapConfig.enabled
                ? 'bg-red-50 text-red-600 border-red-200'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <Target className="w-4 h-4" />
            <span>热力图</span>
            <Settings className="w-4 h-4 ml-auto" />
          </button>
        </div>
        
        {/* 搜索结果统计 */}
        {searchResults.length > 0 && (
          <div className="px-4 py-2 border-t border-gray-200">
            <div className="text-sm text-gray-600">
              找到 {searchResults.length} 个结果
            </div>
          </div>
        )}
      </div>
      
      {/* 主内容区域 */}
      <div className="flex-1 flex flex-col">
        {/* 主画布区域 */}
        <div className="flex-1 relative overflow-hidden min-h-0">
          {isEmpty ? (
            /* 空状态提示 */
            <div className="h-full flex items-center justify-center">
              <div className="text-center max-w-md px-6">
                <div className="mb-6">
                  <svg className="mx-auto h-24 w-24 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                </div>
                <h3 className="text-xl font-semibold text-gray-900 mb-2">
                  开始你的思维图谱之旅
                </h3>
                <p className="text-gray-600 mb-6">
                  在下方输入框发送你的第一条消息，AI将帮助你构建知识图谱
                </p>
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-left">
                  <p className="font-medium text-blue-900 mb-2">💡 使用提示：</p>
                  <ul className="space-y-1 text-blue-800">
                    <li>• 发送消息与AI对话，自动生成节点</li>
                    <li>• 使用左侧搜索快速定位节点</li>
                    <li>• 右键点击节点查看更多操作</li>
                    <li>• 打开热力图查看注意力分布</li>
                    <li>• 使用复盘视图分析交互模式</li>
                  </ul>
                </div>
              </div>
            </div>
          ) : (
            <>
              <GraphVisualization
                nodes={displayNodes}
                links={displayEdges}
                onNodeClick={handleNodeClick}
                onNodeDragEnd={handleNodeDragEnd}
                onLinkCreate={async (source, target) => {
                  try {
                    await createEdge({
                      from_node_id: source.id,
                      to_node_id: target.id,
                      relation_type: '因果',
                    })
                    console.log('Successfully created link:', source.id, '->', target.id)
                  } catch (error) {
                    console.error('Failed to create link:', error)
                  }
                }}
              />
              
              {/* 小地图 */}
              <div className="absolute bottom-4 right-4 z-10">
                <Minimap
                  nodes={displayNodes}
                  links={displayEdges}
                  currentTransform={currentTransform}
                  onTransformChange={setCurrentTransform}
                  onNodeFocus={(nodeId) => {
                    const node = displayNodes.find(n => n.id === nodeId)
                    if (node) handleSearchNodeSelect(node)
                  }}
                />
              </div>
              
              {/* 统计信息 */}
              <div className="absolute top-4 left-4 bg-white bg-opacity-90 backdrop-blur-sm rounded-lg shadow-sm px-3 py-2 text-xs text-gray-600 border border-gray-200 z-10">
                <div className="flex items-center space-x-2">
                  <Layers className="w-3 h-3" />
                  <span>节点: {displayNodes.length}</span>
                  <span>•</span>
                  <span>边: {displayEdges.length}</span>
                  {heatmapConfig.enabled && (
                    <>
                      <span>•</span>
                      <Target className="w-3 h-3 text-red-500" />
                      <span>热力图</span>
                    </>
                  )}
                </div>
              </div>
            </>
          )}
          
          {/* 选中节点信息面板 */}
          {selectedNode && (
            <div className="absolute top-16 left-4 bg-white rounded-lg shadow-lg p-4 max-w-sm z-20 border border-gray-200">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-900">节点信息</h3>
                <button
                  onClick={() => setSelectedNode(null)}
                  className="text-gray-400 hover:text-gray-600 text-xl leading-none"
                >
                  ×
                </button>
              </div>
              <div className="space-y-2 text-sm">
                <div>
                  <span className="text-gray-600">类型:</span>
                  <span className="ml-2 text-gray-900">
                    {selectedNode.type === 'user_message' ? '用户消息' :
                     selectedNode.type === 'ai_response' ? 'AI回复' :
                     selectedNode.type === 'condensed_message' ? '浓缩消息' :
                     selectedNode.type === 'reference_message' ? '引用消息' :
                     selectedNode.type === 'topic_node' ? '主题节点' :
                     selectedNode.type === 'summary_node' ? '总结节点' : '未知'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-600">内容:</span>
                  <div className="mt-1">
                    <MarkdownRenderer
                      content={selectedNode.content}
                      className="text-gray-900"
                      maxLines={expandedContent.has(selectedNode.id) ? undefined : (selectedNode.content.length > 200 ? 6 : 4)}
                    />
                    {selectedNode.content.length > 200 && (
                      <button
                        onClick={() => {
                          const newExpanded = new Set(expandedContent)
                          if (newExpanded.has(selectedNode.id)) {
                            newExpanded.delete(selectedNode.id)
                          } else {
                            newExpanded.add(selectedNode.id)
                          }
                          setExpandedContent(newExpanded)
                        }}
                        className="mt-2 text-sm text-blue-600 hover:text-blue-800 underline"
                      >
                        {expandedContent.has(selectedNode.id) ? '收起内容' : '展开内容'}
                      </button>
                    )}
                  </div>
                </div>
                {heatmapConfig.enabled && selectedNode.attention_weight !== undefined && (
                  <div>
                    <span className="text-gray-600">注意力权重:</span>
                    <span className="ml-2 text-red-600 font-medium">
                      {selectedNode.attention_weight.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>
              
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => handleToggleCollapse(selectedNode.id)}
                  className="flex-1 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded flex items-center justify-center"
                >
                  {collapsedNodes.has(selectedNode.id) ? '展开' : '折叠'}
                </button>
                <button
                  onClick={(e) => handleNodeRightClick(e as any, selectedNode)}
                  className="px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded border border-gray-200"
                >
                  更多
                </button>
              </div>
            </div>
          )}
          
          {/* 右键菜单 */}
          {contextMenu.show && contextMenu.node && (
            <ContextMenu
              show={contextMenu.show}
              x={contextMenu.x}
              y={contextMenu.y}
              nodeId={contextMenu.node.id}
              nodeContent={contextMenu.node.content}
              nodeType={contextMenu.node.type}
              attentionWeight={contextMenu.node.attention_weight}
              onClose={() => setContextMenu({ ...contextMenu, show: false })}
              onAction={handleContextMenuAction}
            />
          )}
        </div>
        
        {/* 复盘视图面板 */}
        {showUserReview && (
          <div className="h-96 border-t border-gray-200 bg-white">
            <div className="flex items-center justify-between p-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">用户复盘视图</h3>
              <button
                onClick={() => setShowUserReview(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            </div>
            <div className="h-full">
              <UserReview />
            </div>
          </div>
        )}
        
        {/* 底部消息输入框 */}
        <div className="flex-shrink-0">
          <MessageInput
            onSend={handleSendMessage}
            loading={!isConnected}
            placeholder={isConnected ? "输入消息与AI对话..." : "连接中..."}
          />
        </div>
      </div>

      <div className="absolute top-4 right-4 flex flex-col gap-2 items-end">
        <GraphSearch
          onNodeSelect={handleNodeSelectById}
          onSearchResults={handleSearchResults}
        />
        <div className="flex items-center space-x-2 bg-white p-2 rounded-lg shadow-md">
          <Switch id="heatmap-mode" checked={isHeatmapVisible} onCheckedChange={toggleHeatmap} />
          <Label htmlFor="heatmap-mode">Heatmap</Label>
        </div>
        <Button onClick={isReplayMode ? exitReplayMode : enterReplayMode}>
          {isReplayMode ? 'Exit Replay' : 'Replay'}
        </Button>
        <HeatmapLegend />
      </div>
      
      <TimelineSlider />

      <div className="absolute bottom-4 left-4 flex gap-4">
        <MessageInput
          onSend={handleSendMessage}
          loading={!isConnected}
          placeholder={isConnected ? "输入消息与AI对话..." : "连接中..."}
        />
      </div>

      {/* 清除确认对话框 */}
      {showClearConfirm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4">
            <div className="flex items-start space-x-4">
              <div className="flex-shrink-0">
                <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center">
                  <Trash2 className="text-red-600" size={24} />
                </div>
              </div>
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  确认清除图谱？
                </h3>
                <p className="text-sm text-gray-600 mb-4">
                  此操作将永久删除您的所有图谱数据，包括：
                </p>
                <ul className="text-sm text-gray-600 space-y-1 mb-6">
                  <li>• 所有节点（{nodes.length} 个）</li>
                  <li>• 所有连线（{edges.length} 个）</li>
                  <li>• 所有注意力轨迹记录</li>
                </ul>
                <p className="text-sm font-medium text-red-600">
                  ⚠️ 此操作无法撤销！
                </p>
              </div>
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded-lg border border-gray-300"
              >
                取消
              </button>
              <button
                onClick={handleClearGraph}
                className="px-4 py-2 text-sm text-white bg-red-600 hover:bg-red-700 rounded-lg"
              >
                确认清除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

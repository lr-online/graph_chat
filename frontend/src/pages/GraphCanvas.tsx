import { useState, useEffect } from 'react'
import { useGraphStore } from '../stores/graphStore'
import GraphVisualization from '../components/GraphVisualization'
import MessageInput from '../components/MessageInput'
import { useWS } from '../contexts/WebSocketContext'
import { graphAPI, attentionAPI } from '../services/api'
import { toast } from 'react-hot-toast'
import { D3Node, D3Link } from '../types'
import { Trash2 } from 'lucide-react'

interface GraphCanvasProps {
  showClearConfirm: boolean
  setShowClearConfirm: (show: boolean) => void
}

export default function GraphCanvas({ showClearConfirm, setShowClearConfirm }: GraphCanvasProps) {
  const { nodes, edges, selectedNode, setSelectedNode, loadGraph, createEdge, clearGraph, collapsedNodes, toggleNodeCollapse } = useGraphStore()
  const { send: sendWS, isConnected } = useWS()

  // 组件加载时获取图谱数据
  useEffect(() => {
    loadGraph()
  }, [])

  // 将后端数据转换为D3格式，过滤折叠的子节点
  const getVisibleNodes = () => {
    const visibleNodeIds = new Set<number>()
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
  const getStableNodePosition = (nodeId: number): { x: number; y: number } => {
    // 使用节点ID作为种子，确保每个节点有固定的位置
    const seed = nodeId * 12345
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
  const nodeMap = new Map<number, D3Node>()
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
      await attentionAPI.logAttention(node.id, 'click')
    } catch (error) {
      console.error('Failed to log attention:', error)
    }
  }

  // 拖动节点不记录注意力，仅用于调整布局
  const handleNodeDragEnd = (node: D3Node) => {
    // 不做任何操作
  }
  
  const handleToggleCollapse = async (nodeId: number) => {
    toggleNodeCollapse(nodeId)
    
    // 记录折叠/展开注意力
    try {
      const actionType = collapsedNodes.has(nodeId) ? 'expand' : 'collapse'
      await attentionAPI.logAttention(nodeId, actionType)
    } catch (error) {
      console.error('Failed to log attention:', error)
    }
  }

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

  return (
    <div className="h-full w-full bg-gray-50 flex flex-col overflow-hidden">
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
                  <li>• 拖拽节点调整布局</li>
                  <li>• 点击节点查看详细信息</li>
                  <li>• 使用连线手柄创建节点间关联</li>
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
                    relation_type: '因果', // 默认关系类型
                  })
                  console.log('Successfully created link:', source.id, '->', target.id)
                } catch (error) {
                  console.error('Failed to create link:', error)
                }
              }}
            />
            
            {/* 统计信息（画布内左上角） */}
            <div className="absolute top-4 left-4 bg-white bg-opacity-90 backdrop-blur-sm rounded-lg shadow-sm px-3 py-2 text-xs text-gray-600 border border-gray-200">
              <div className="flex items-center space-x-2">
                <span>节点: {displayNodes.length}</span>
                <span>•</span>
                <span>边: {displayEdges.length}</span>
              </div>
            </div>
          </>
        )}
        
        {/* 选中节点信息面板（浮动） */}
        {selectedNode && (
          <div className="absolute top-16 left-4 bg-white rounded-lg shadow-lg p-4 max-w-sm z-10 border border-gray-200">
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
                <p className="mt-1 text-gray-900 break-words">{selectedNode.content}</p>
              </div>
            </div>
            
            {/* 节点操作按钮 */}
            <div className="mt-4">
              <button
                onClick={() => handleToggleCollapse(selectedNode.id)}
                className="w-full px-3 py-2 text-sm text-gray-700 hover:bg-gray-100 rounded flex items-center justify-center"
              >
                {collapsedNodes.has(selectedNode.id) ? '展开子节点' : '折叠子节点'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 底部消息输入框 */}
      <div className="flex-shrink-0">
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

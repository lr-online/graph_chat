// 小地图组件
// 提供图谱的缩略图视图和快速导航功能

import React, { useState, useEffect, useRef } from 'react'
import { 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Maximize2, 
  Minimize2, 
  Eye,
  Navigation,
  Layers,
  Grid3X3,
  Activity
} from 'lucide-react'
import { D3Node, D3Link, ZoomTransform } from '../types'

interface MinimapProps {
  nodes: D3Node[]
  links: D3Link[]
  width?: number
  height?: number
  currentTransform: ZoomTransform
  onTransformChange: (transform: ZoomTransform) => void
  onNodeFocus?: (nodeId: number) => void
  className?: string
}

export const Minimap: React.FC<MinimapProps> = ({
  nodes,
  links,
  width = 150,
  height = 150,
  currentTransform,
  onTransformChange,
  onNodeFocus,
  className
}) => {
  const [isExpanded, setIsExpanded] = useState(false)
  const [viewMode, setViewMode] = useState<'grid' | 'nodes' | 'heatmap'>('nodes')
  const [showNodes, setShowNodes] = useState(true)
  const [showEdges, setShowEdges] = useState(true)
  const [isDragging, setIsDragging] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // 计算图谱的边界框
  const getGraphBounds = () => {
    if (nodes.length === 0) {
      return { minX: 0, maxX: 1000, minY: 0, maxY: 1000 }
    }

    const xs = nodes.map(n => n.x || 0)
    const ys = nodes.map(n => n.y || 0)
    
    const padding = 100 // 增加边距
    
    return {
      minX: Math.min(...xs) - padding,
      maxX: Math.max(...xs) + padding,
      minY: Math.min(...ys) - padding,
      maxY: Math.max(...ys) + padding
    }
  }

  const bounds = getGraphBounds()
  const graphWidth = bounds.maxX - bounds.minX
  const graphHeight = bounds.maxY - bounds.minY

  // 计算缩放比例
  const scaleX = (width - 20) / graphWidth
  const scaleY = (height - 20) / graphHeight
  const scale = Math.min(scaleX, scaleY)

  // 计算当前视图在迷你图中的位置
  const getCurrentViewRect = () => {
    const containerWidth = width - 20
    const containerHeight = height - 20
    
    // 计算当前视图的边界
    const viewWidth = (width * currentTransform.k) / (graphWidth * scale)
    const viewHeight = (height * currentTransform.k) / (graphHeight * scale)
    
    // 转换当前视图中心点到迷你图坐标
    const viewCenterX = (0 - currentTransform.x) / (graphWidth * scale) + containerWidth / 2
    const viewCenterY = (0 - currentTransform.y) / (graphHeight * scale) + containerHeight / 2
    
    return {
      x: viewCenterX - viewWidth / 2,
      y: viewCenterY - viewHeight / 2,
      width: viewWidth,
      height: viewHeight
    }
  }

  const viewRect = getCurrentViewRect()

  // 处理小地图点击
  const handleMinimapClick = (event: React.MouseEvent) => {
    if (!svgRef.current || !onNodeFocus) return

    const rect = svgRef.current.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    // 转换为图谱坐标
    const graphX = bounds.minX + ((x - 10) / (width - 20)) * graphWidth / scale
    const graphY = bounds.minY + ((y - 10) / (height - 20)) * graphHeight / scale

    // 查找最近的节点
    let closestNode: D3Node | null = null
    let minDistance = Infinity

    nodes.forEach(node => {
      if (node.x !== undefined && node.y !== undefined) {
        const distance = Math.sqrt(
          Math.pow(node.x - graphX, 2) + Math.pow(node.y - graphY, 2)
        )
        if (distance < minDistance) {
          minDistance = distance
          closestNode = node
        }
      }
    })

    if (closestNode && minDistance < 50) {
      onNodeFocus(closestNode.id)
    }
  }

  // 处理拖拽视图
  const handleMouseDown = (event: React.MouseEvent) => {
    setIsDragging(true)
    event.preventDefault()
  }

  const handleMouseMove = (event: React.MouseEvent) => {
    if (!isDragging || !svgRef.current) return

    const rect = svgRef.current.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    // 计算移动的距离
    const deltaX = (x - (viewRect.x + viewRect.width / 2)) * (graphWidth / (width - 20)) / scale
    const deltaY = (y - (viewRect.y + viewRect.height / 2)) * (graphHeight / (height - 20)) / scale

    // 更新视图变换
    onTransformChange({
      ...currentTransform,
      x: currentTransform.x - deltaX,
      y: currentTransform.y - deltaY
    })
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  // 重置视图
  const resetView = () => {
    onTransformChange({
      x: 0,
      y: 0,
      k: 1
    })
  }

  // 缩放控制
  const zoomIn = () => {
    onTransformChange({
      ...currentTransform,
      k: Math.min(currentTransform.k * 1.5, 4)
    })
  }

  const zoomOut = () => {
    onTransformChange({
      ...currentTransform,
      k: Math.max(currentTransform.k / 1.5, 0.1)
    })
  }

  const toggleExpanded = () => {
    setIsExpanded(!isExpanded)
  }

  // 渲染节点
  const renderNodes = () => {
    if (!showNodes) return null

    return nodes.map(node => {
      if (node.x === undefined || node.y === undefined) return null

      const x = (node.x - bounds.minX) * scale + 10
      const y = (node.y - bounds.minY) * scale + 10

      // 根据视图模式设置节点样式
      let nodeColor = '#6b7280' // 默认灰色
      let nodeOpacity = 0.6

      switch (viewMode) {
        case 'nodes':
          // 根据节点类型着色
          switch (node.type) {
            case 'user_message':
              nodeColor = '#3b82f6'
              break
            case 'ai_response':
              nodeColor = '#10b981'
              break
            case 'condensed_message':
              nodeColor = '#8b5cf6'
              break
            case 'topic_node':
              nodeColor = '#ec4899'
              break
            default:
              nodeColor = '#6b7280'
          }
          nodeOpacity = 0.8
          break
        case 'heatmap':
          // 根据注意力权重着色
          const weight = node.attentionWeight || 0
          const intensity = Math.min(weight / 3, 1) // 归一化权重
          nodeColor = `rgba(239, 68, 68, ${intensity})` // 红色热力图
          nodeOpacity = intensity
          break
        case 'grid':
          nodeColor = '#374151'
          nodeOpacity = 0.7
          break
      }

      return (
        <circle
          key={node.id}
          cx={x}
          cy={y}
          r={Math.max(1, 3 - currentTransform.k * 0.5)} // 根据缩放调整节点大小
          fill={nodeColor}
          opacity={nodeOpacity}
          className="cursor-pointer hover:opacity-100"
          onClick={(e) => {
            e.stopPropagation()
            onNodeFocus?.(node.id)
          }}
        />
      )
    })
  }

  // 渲染边
  const renderEdges = () => {
    if (!showEdges) return null

    return links.map(edge => {
      const sourceNode = nodes.find(n => n.id === edge.source)
      const targetNode = nodes.find(n => n.id === edge.target)

      if (!sourceNode || !targetNode || 
          sourceNode.x === undefined || sourceNode.y === undefined ||
          targetNode.x === undefined || targetNode.y === undefined) {
        return null
      }

      const x1 = (sourceNode.x - bounds.minX) * scale + 10
      const y1 = (sourceNode.y - bounds.minY) * scale + 10
      const x2 = (targetNode.x - bounds.minX) * scale + 10
      const y2 = (targetNode.y - bounds.minY) * scale + 10

      return (
        <line
          key={edge.id}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke="#9ca3af"
          strokeWidth={0.5}
          opacity={0.3}
        />
      )
    })
  }

  return (
    <div 
      ref={containerRef}
      className={`relative bg-white border border-gray-200 rounded-lg shadow-lg transition-all duration-200 ${
        isExpanded ? 'p-4' : 'p-2'
      } ${className}`}
    >
      {/* 标题栏 */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-gray-600" />
          <span className="text-sm font-medium text-gray-700">小地图</span>
        </div>
        
        <button
          onClick={toggleExpanded}
          className="p-1 text-gray-500 hover:text-gray-700 rounded"
        >
          {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* 控制面板 */}
      <div className={`flex items-center gap-1 mb-3 ${isExpanded ? 'flex-wrap' : ''}`}>
        {/* 视图模式 */}
        <div className={`flex items-center gap-1 ${isExpanded ? 'mr-2' : ''}`}>
          <button
            onClick={() => setViewMode('nodes')}
            className={`p-1 rounded text-xs ${viewMode === 'nodes' ? 'bg-blue-100 text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
            title="节点视图"
          >
            <Layers className="w-3 h-3" />
          </button>
          <button
            onClick={() => setViewMode('heatmap')}
            className={`p-1 rounded text-xs ${viewMode === 'heatmap' ? 'bg-red-100 text-red-600' : 'text-gray-500 hover:text-gray-700'}`}
            title="热力图视图"
          >
            <Activity className="w-3 h-3" />
          </button>
          <button
            onClick={() => setViewMode('grid')}
            className={`p-1 rounded text-xs ${viewMode === 'grid' ? 'bg-gray-100 text-gray-600' : 'text-gray-500 hover:text-gray-700'}`}
            title="网格视图"
          >
            <Grid3X3 className="w-3 h-3" />
          </button>
        </div>

        {/* 图层控制 */}
        {isExpanded && (
          <div className="flex items-center gap-1">
            <button
              onClick={() => setShowNodes(!showNodes)}
              className={`px-2 py-1 text-xs rounded ${showNodes ? 'bg-blue-50 text-blue-600' : 'text-gray-500'}`}
            >
              节点
            </button>
            <button
              onClick={() => setShowEdges(!showEdges)}
              className={`px-2 py-1 text-xs rounded ${showEdges ? 'bg-blue-50 text-blue-600' : 'text-gray-500'}`}
            >
              边
            </button>
          </div>
        )}

        {/* 缩放控制 */}
        {isExpanded && (
          <div className="flex items-center gap-1 ml-auto">
            <button
              onClick={zoomIn}
              className="p-1 text-gray-500 hover:text-gray-700 rounded"
              title="放大"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
            <button
              onClick={zoomOut}
              className="p-1 text-gray-500 hover:text-gray-700 rounded"
              title="缩小"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              onClick={resetView}
              className="p-1 text-gray-500 hover:text-gray-700 rounded"
              title="重置视图"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      {/* 小地图画布 */}
      <div 
        className="relative border border-gray-200 rounded overflow-hidden bg-gray-50"
        style={{ width, height }}
      >
        <svg
          ref={svgRef}
          width={width}
          height={height}
          onClick={handleMinimapClick}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className="cursor-crosshair"
        >
          {/* 背景网格 */}
          {viewMode === 'grid' && (
            <defs>
              <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e5e7eb" strokeWidth="0.5" opacity="0.3"/>
              </pattern>
            </defs>
          )}
          {viewMode === 'grid' && (
            <rect width={width} height={height} fill="url(#grid)" />
          )}

          {/* 渲染边 */}
          {renderEdges()}

          {/* 渲染节点 */}
          {renderNodes()}

          {/* 当前视图指示器 */}
          {isDragging && (
            <rect
              x={viewRect.x}
              y={viewRect.y}
              width={viewRect.width}
              height={viewRect.height}
              fill="none"
              stroke="#3b82f6"
              strokeWidth="2"
              strokeDasharray="4,2"
              opacity={0.8}
            />
          )}
        </svg>

        {/* 节点数量指示 */}
        <div className="absolute bottom-1 left-1 bg-black bg-opacity-50 text-white text-xs px-2 py-1 rounded">
          {nodes.length} 节点
        </div>
      </div>

      {/* 统计信息 */}
      {isExpanded && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="text-center p-2 bg-gray-50 rounded">
            <div className="font-medium text-gray-900">{nodes.length}</div>
            <div className="text-gray-500">节点</div>
          </div>
          <div className="text-center p-2 bg-gray-50 rounded">
            <div className="font-medium text-gray-900">{links.length}</div>
            <div className="text-gray-500">连接</div>
          </div>
        </div>
      )}

      {/* 操作提示 */}
      {isExpanded && (
        <div className="mt-2 text-xs text-gray-500 text-center">
          点击导航 • 拖拽移动视图
        </div>
      )}
    </div>
  )
}
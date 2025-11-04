// 注意力热力图组件
// 显示节点注意力权重的热力图可视化

import React, { useState, useEffect } from 'react'
import { TrendingUp, Settings, Eye, Filter } from 'lucide-react'
import { AttentionWeight, AttentionHeatmapConfig } from '../types'
import { getAttentionColor, ATTENTION_HEATMAP_PRESETS } from '../utils/attentionColors'

interface AttentionHeatmapProps {
  data: AttentionWeight[]
  timeRange: '7d' | '30d' | '90d'
  className?: string
}

export const AttentionHeatmap: React.FC<AttentionHeatmapProps> = ({
  data,
  timeRange,
  className
}) => {
  const [config, setConfig] = useState<AttentionHeatmapConfig>(ATTENTION_HEATMAP_PRESETS.standard)
  const [hoveredNode, setHoveredNode] = useState<AttentionWeight | null>(null)
  const [sortBy, setSortBy] = useState<'weight' | 'recent'>('weight')
  const [showDetails, setShowDetails] = useState(false)

  // 排序和筛选数据
  const sortedData = [...data]
    .sort((a, b) => {
      if (sortBy === 'weight') {
        return b.weight - a.weight
      }
      // 按时间排序（假设有last_updated）
      const timeA = a.last_updated ? new Date(a.last_updated).getTime() : 0
      const timeB = b.last_updated ? new Date(b.last_updated).getTime() : 0
      return timeB - timeA
    })
    .slice(0, 20) // 只显示前20个

  // 计算权重范围用于颜色映射
  const weights = data.map(item => item.weight)
  const minWeight = Math.min(...weights, 0)
  const maxWeight = Math.max(...weights, 1)
  const avgWeight = weights.reduce((sum, w) => sum + w, 0) / weights.length

  const presetOptions = [
    { key: 'subtle', label: '温和模式', description: '柔和的颜色变化' },
    { key: 'standard', label: '标准模式', description: '适合一般使用' },
    { key: 'dramatic', label: '戏剧模式', description: '强烈的对比效果' },
    { key: 'disabled', label: '关闭热力图', description: '不使用颜色编码' }
  ]

  return (
    <div className={className}>
      {/* 控制面板 */}
      <div className="mb-6 p-4 bg-gray-50 rounded-lg">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-gray-900 flex items-center gap-2">
            <TrendingUp className="w-5 h-5" />
            注意力热力图
          </h3>
          
          <button
            onClick={() => setShowDetails(!showDetails)}
            className="flex items-center gap-2 px-3 py-1 text-sm bg-white border border-gray-300 rounded-md hover:bg-gray-50"
          >
            <Settings className="w-4 h-4" />
            设置
          </button>
        </div>

        {/* 统计信息 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600">{data.length}</div>
            <div className="text-sm text-gray-600">活跃节点</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-green-600">{avgWeight.toFixed(1)}</div>
            <div className="text-sm text-gray-600">平均权重</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-purple-600">{maxWeight.toFixed(1)}</div>
            <div className="text-sm text-gray-600">最高权重</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-orange-600">{Math.ceil(data.length * 0.2)}</div>
            <div className="text-sm text-gray-600">高关注节点</div>
          </div>
        </div>

        {/* 详细设置 */}
        {showDetails && (
          <div className="border-t border-gray-200 pt-4 space-y-4">
            {/* 预设方案 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                颜色方案
              </label>
              <div className="grid grid-cols-2 gap-2">
                {presetOptions.map((preset) => (
                  <button
                    key={preset.key}
                    onClick={() => setConfig(ATTENTION_HEATMAP_PRESETS[preset.key as keyof typeof ATTENTION_HEATMAP_PRESETS])}
                    className={`p-2 text-left border rounded-md ${
                      config === ATTENTION_HEATMAP_PRESETS[preset.key as keyof typeof ATTENTION_HEATMAP_PRESETS]
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-gray-300 hover:border-gray-400'
                    }`}
                  >
                    <div className="text-sm font-medium">{preset.label}</div>
                    <div className="text-xs text-gray-500">{preset.description}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 排序选项 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                排序方式
              </label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                <option value="weight">按权重排序</option>
                <option value="recent">按时间排序</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* 热力图网格 */}
      <div className="grid grid-cols-5 md:grid-cols-10 gap-2">
        {sortedData.map((node, index) => {
          const color = config.enabled 
            ? getAttentionColor(node.weight, minWeight, maxWeight, config.colorScale)
            : '#6b7280'
          
          const opacity = config.enabled 
            ? Math.max(0.3, Math.min(1.0, node.weight / maxWeight))
            : 1.0

          return (
            <div
              key={node.node_id}
              className="relative group cursor-pointer"
              onMouseEnter={() => setHoveredNode(node)}
              onMouseLeave={() => setHoveredNode(null)}
            >
              <div
                className="w-full h-16 rounded-md border-2 border-white shadow-sm transition-all duration-200 hover:scale-105 hover:shadow-md"
                style={{
                  backgroundColor: color,
                  opacity,
                  borderColor: node.weight > avgWeight ? '#3b82f6' : '#ffffff'
                }}
              />
              
              {/* 节点ID */}
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-xs font-medium text-white drop-shadow-sm">
                  {node.node_id}
                </span>
              </div>

              {/* 权重标签 */}
              {node.weight > avgWeight && (
                <div className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">
                  !
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* 图例 */}
      <div className="mt-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="text-sm text-gray-600">权重范围:</div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600">{minWeight.toFixed(1)}</span>
            <div className="w-24 h-4 bg-gradient-to-r from-blue-200 via-blue-400 to-blue-600 rounded"></div>
            <span className="text-sm text-gray-600">{maxWeight.toFixed(1)}</span>
          </div>
        </div>
        
        <div className="flex items-center gap-2 text-sm text-gray-600">
          <Eye className="w-4 h-4" />
          <span>高权重节点用蓝色边框标记</span>
        </div>
      </div>

      {/* 悬停提示 */}
      {hoveredNode && (
        <div className="fixed z-50 bg-white p-3 border border-gray-300 rounded-lg shadow-lg pointer-events-none"
             style={{
               left: '20px',
               top: '20px'
             }}>
          <div className="text-sm">
            <div className="font-medium text-gray-900">节点 #{hoveredNode.node_id}</div>
            <div className="text-gray-600">权重: {hoveredNode.weight.toFixed(2)}</div>
            {hoveredNode.last_updated && (
              <div className="text-gray-500 text-xs">
                最后更新: {new Date(hoveredNode.last_updated).toLocaleString()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 详细列表 */}
      <div className="mt-8">
        <h4 className="text-md font-medium text-gray-900 mb-3 flex items-center gap-2">
          <Filter className="w-4 h-4" />
          详细列表
        </h4>
        
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {sortedData.map((node) => (
            <div
              key={node.node_id}
              className="flex items-center justify-between p-3 bg-white border border-gray-200 rounded-md hover:border-gray-300"
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-4 h-4 rounded"
                  style={{
                    backgroundColor: config.enabled 
                      ? getAttentionColor(node.weight, minWeight, maxWeight, config.colorScale)
                      : '#6b7280'
                  }}
                />
                <span className="font-medium text-gray-900">节点 {node.node_id}</span>
              </div>
              
              <div className="flex items-center gap-4">
                <span className="text-sm text-gray-600">
                  权重: {node.weight.toFixed(2)}
                </span>
                {node.weight > avgWeight && (
                  <span className="px-2 py-1 text-xs bg-red-100 text-red-700 rounded-full">
                    高关注
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
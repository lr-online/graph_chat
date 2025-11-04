import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { D3Node, D3Link } from '../types'

interface GraphVisualizationProps {
  nodes: D3Node[]
  links: D3Link[]
  width?: number
  height?: number
  onNodeClick?: (node: D3Node) => void
  onNodeDragEnd?: (node: D3Node) => void
  onLinkCreate?: (source: D3Node, target: D3Node) => void
}

export default function GraphVisualization({
  nodes,
  links,
  width = 1200,
  height = 800,
  onNodeClick,
  onNodeDragEnd,
  onLinkCreate,
}: GraphVisualizationProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const simulationRef = useRef<d3.Simulation<D3Node, D3Link> | null>(null)
  const [linkingState, setLinkingState] = useState<{
    sourceNode: D3Node | null
    currentX: number
    currentY: number
  }>({
    sourceNode: null,
    currentX: 0,
    currentY: 0,
  })

  useEffect(() => {
    if (!svgRef.current) return

    const svg = d3.select(svgRef.current)
    svg.selectAll('*').remove() // 清除之前的内容

    // 创建缩放容器
    const container = svg
      .append('g')
      .attr('class', 'container')

    // 设置缩放行为
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        container.attr('transform', event.transform)
      })

    svg.call(zoom as any)

    // 计算节点尺寸（根据内容长度动态调整） - 需要在使用前定义
    const getNodeDimensions = (content: string) => {
      const maxCharsPerLine = 15  // 每行最多字符数
      const charWidth = 10  // 每个字符约10px
      const lineHeight = 20  // 行高
      const padding = 20  // 内边距
      
      const lines = Math.ceil(content.length / maxCharsPerLine)
      const actualLines = Math.min(lines, 4)  // 最多4行
      
      const width = Math.min(maxCharsPerLine * charWidth + padding * 2, 250)
      const height = actualLines * lineHeight + padding * 2
      
      return { width, height }
    }
    
    // 计算节点的最大半径（用于碰撞检测）
    const getNodeRadius = (content: string) => {
      const dims = getNodeDimensions(content)
      return Math.sqrt(dims.width * dims.width + dims.height * dims.height) / 2 + 20
    }

    // 创建力导向仿真
    const simulation = d3
      .forceSimulation<D3Node>(nodes)
      .force(
        'link',
        d3
          .forceLink<D3Node, D3Link>(links)
          .id((d) => d.id.toString())
          .distance(250)  // 进一步增加连线距离
      )
      .force('charge', d3.forceManyBody().strength(-1000))  // 更强的排斥力
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide()
        .radius((d: any) => getNodeRadius(d.content))  // 根据节点实际大小设置碰撞半径
        .strength(1)  // 碰撞力度设为最大
      )

    simulationRef.current = simulation

    // 渲染连线
    const link = container
      .append('g')
      .attr('class', 'links')
      .selectAll('line')
      .data(links)
      .join('line')
      .attr('stroke', '#999')
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', 2)

    // 渲染节点组（包含节点和标签）
    const nodeGroup = container
      .append('g')
      .attr('class', 'nodes')
      .selectAll('g')
      .data(nodes)
      .join('g')
      .attr('class', 'node-group')
      .call(
        d3
          .drag<SVGGElement, D3Node>()
          .on('start', (event, d) => {
            if (!event.active) simulation.alphaTarget(0.3).restart()
            d.fx = d.x
            d.fy = d.y
          })
          .on('drag', (event, d) => {
            d.fx = event.x
            d.fy = event.y
          })
          .on('end', (event, d) => {
            if (!event.active) simulation.alphaTarget(0)
            d.fx = null
            d.fy = null
            // 拖动结束时记录注意力
            onNodeDragEnd?.(d)
          })
      )
    // 节点背景（圆角矩形）
    nodeGroup
      .append('rect')
      .attr('width', (d) => getNodeDimensions(d.content).width)
      .attr('height', (d) => getNodeDimensions(d.content).height)
      .attr('x', (d) => -getNodeDimensions(d.content).width / 2)
      .attr('y', (d) => -getNodeDimensions(d.content).height / 2)
      .attr('rx', 12)
      .attr('ry', 12)
      .attr('fill', (d) => {
        switch (d.type) {
          case 'user_message':
            return '#3b82f6'  // 蓝色 - 用户消息
          case 'ai_response':
            return '#10b981'  // 绿色 - AI回复
          case 'condensed_message':
            return '#8b5cf6'  // 紫色 - 浓缩消息
          case 'reference_message':
            return '#f59e0b'  // 橙色 - 引用消息
          case 'topic_node':
            return '#ec4899'  // 粉色 - 主题节点
          case 'summary_node':
            return '#06b6d4'  // 青色 - 总结节点
          default:
            return '#6b7280'  // 灰色 - 默认
        }
      })
      .attr('stroke', '#fff')
      .attr('stroke-width', 2)
      .style('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation()
        onNodeClick?.(d)
      })

    // 节点文本（多行文本，自动换行）
    nodeGroup.each(function(d) {
      const group = d3.select(this)
      const maxCharsPerLine = 15
      const maxLines = 4
      
      // 按字符切分，每15个字符一行
      const lines: string[] = []
      for (let i = 0; i < d.content.length; i += maxCharsPerLine) {
        lines.push(d.content.substring(i, i + maxCharsPerLine))
      }
      
      // 限制最多4行
      const displayLines = lines.slice(0, maxLines)
      if (lines.length > maxLines) {
        displayLines[maxLines - 1] = displayLines[maxLines - 1].substring(0, maxCharsPerLine - 3) + '...'
      }
      
      const lineHeight = 20
      const startY = -(displayLines.length - 1) * lineHeight / 2
      
      displayLines.forEach((line, i) => {
        group.append('text')
          .text(line)
          .attr('text-anchor', 'middle')
          .attr('y', startY + i * lineHeight)
          .attr('fill', '#fff')
          .attr('font-size', '13px')
          .attr('pointer-events', 'none')
          .style('user-select', 'none')
      })
    })

    // 添加节点类型标签（左上角）
    nodeGroup
      .append('text')
      .attr('text-anchor', 'start')
      .attr('x', (d) => -getNodeDimensions(d.content).width / 2 + 8)
      .attr('y', (d) => -getNodeDimensions(d.content).height / 2 + 14)
      .attr('font-size', '10px')
      .attr('fill', 'rgba(255, 255, 255, 0.8)')
      .attr('font-weight', 'bold')
      .text((d) => {
        switch (d.type) {
          case 'user_message':
            return '用户'
          case 'ai_response':
            return 'AI'
          case 'condensed_message':
            return '浓缩'
          case 'reference_message':
            return '引用'
          case 'topic_node':
            return '主题'
          case 'summary_node':
            return '总结'
          default:
            return ''
        }
      })
      .attr('pointer-events', 'none')
      .style('user-select', 'none')

    // 添加连线拖拽手柄（右边的小圆点）
    nodeGroup
      .append('circle')
      .attr('class', 'link-handle')
      .attr('r', 6)
      .attr('cx', (d) => getNodeDimensions(d.content).width / 2 + 10)
      .attr('cy', 0)
      .attr('fill', '#fff')
      .attr('stroke', '#3b82f6')
      .attr('stroke-width', 2)
      .style('cursor', 'crosshair')
      .on('mousedown', (event, d) => {
        event.stopPropagation()
        const [x, y] = d3.pointer(event, svg.node())
        setLinkingState({
          sourceNode: d,
          currentX: x,
          currentY: y,
        })
      })

    // 临时连线（拖拽时显示）
    const tempLink = container
      .append('line')
      .attr('class', 'temp-link')
      .attr('stroke', '#3b82f6')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '5,5')
      .attr('opacity', 0)
      .style('pointer-events', 'none')

    // 更新仿真
    simulation.on('tick', () => {
      link
        .attr('x1', (d) => (d.source as D3Node).x!)
        .attr('y1', (d) => (d.source as D3Node).y!)
        .attr('x2', (d) => (d.target as D3Node).x!)
        .attr('y2', (d) => (d.target as D3Node).y!)

      nodeGroup.attr('transform', (d) => `translate(${d.x},${d.y})`)
    })

    // 处理鼠标移动事件（用于临时连线）
    svg.on('mousemove', (event) => {
      if (linkingState.sourceNode) {
        const [x, y] = d3.pointer(event, svg.node())
        setLinkingState(prev => ({
          ...prev,
          currentX: x,
          currentY: y,
        }))
      }
    })

    // 处理鼠标释放事件（用于完成连线）
    svg.on('mouseup', (event) => {
      if (linkingState.sourceNode) {
        const [x, y] = d3.pointer(event, svg.node())

        // 检测是否释放在节点上
        const targetNode = nodes.find((node) => {
          const distance = Math.sqrt(
            Math.pow((node.x || 0) - x, 2) + Math.pow((node.y || 0) - y, 2)
          )
          return distance < 30 // 节点半径 + 误差范围
        })

        if (targetNode && targetNode.id !== linkingState.sourceNode.id) {
          // 创建连线
          onLinkCreate?.(linkingState.sourceNode, targetNode)
        }

        // 重置连线状态
        setLinkingState({
          sourceNode: null,
          currentX: 0,
          currentY: 0,
        })
      }
    })

    // 更新临时连线
    if (linkingState.sourceNode) {
      tempLink
        .attr('opacity', 1)
        .attr('x1', linkingState.sourceNode.x)
        .attr('y1', linkingState.sourceNode.y)
        .attr('x2', linkingState.currentX)
        .attr('y2', linkingState.currentY)
    } else {
      tempLink.attr('opacity', 0)
    }

    // 清理函数
    return () => {
      simulation.stop()
      svg.on('mousemove', null)
      svg.on('mouseup', null)
    }
  }, [nodes, links, width, height, linkingState])

  return (
    <svg
      ref={svgRef}
      width="100%"
      height="100%"
      style={{ background: '#f9fafb', cursor: 'grab' }}
      className="w-full h-full"
    />
  )
}

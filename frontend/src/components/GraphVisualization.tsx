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
  const prevDataRef = useRef<{nodes: D3Node[], links: D3Link[]} | null>(null)
  const [linkingState, setLinkingState] = useState<{
    sourceNode: D3Node | null
    currentX: number
    currentY: number
  }>({
    sourceNode: null,
    currentX: 0,
    currentY: 0,
  })

  // 检查数据是否真正发生变化（基于节点和边的 ID）
  const dataHash = JSON.stringify({
    nodes: nodes.map(n => n.id).sort(),
    links: links.map(l => `${l.from_node_id}-${l.to_node_id}`).sort()
  })
  
  const prevHash = prevDataRef.current ? JSON.stringify({
    nodes: prevDataRef.current.nodes.map(n => n.id).sort(),
    links: prevDataRef.current.links.map(l => `${l.from_node_id}-${l.to_node_id}`).sort()
  }) : null
  
  const shouldUpdateGraph = dataHash !== prevHash

  useEffect(() => {
    if (!svgRef.current) return
    
    // 只在数据真正变化时更新图形
    if (!shouldUpdateGraph) {
      // 即使不更新图形，也要更新临时连线
      const svg = d3.select(svgRef.current)
      const container = svg.select('.container')
      const tempLink = container.select('.temp-link')
      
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
      return
    }

    const svg = d3.select(svgRef.current)
    const container = svg.selectAll('.container').data([null]).join('g').attr('class', 'container')

    // 设置缩放行为（只设置一次）
    if (svg.selectAll('.initialized').empty()) {
      const zoom = d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.1, 4])
        .on('zoom', (event) => {
          container.attr('transform', event.transform)
        })

      svg.call(zoom as any)
      svg.classed('initialized', true)
    }

    const getNodeDimensions = (content: string) => {
      const maxCharsPerLine = 15
      const charWidth = 10
      const lineHeight = 20
      const padding = 20
      
      const lines = Math.ceil(content.length / maxCharsPerLine)
      const actualLines = Math.min(lines, 4)
      
      const width = Math.min(maxCharsPerLine * charWidth + padding * 2, 250)
      const height = actualLines * lineHeight + padding * 2
      
      return { width, height }
    }
    
    const getNodeRadius = (content: string) => {
      const dims = getNodeDimensions(content)
      return Math.sqrt(dims.width * dims.width + dims.height * dims.height) / 2 + 20
    }

    // 创建或复用力导向仿真
    let simulation = simulationRef.current
    
    if (!simulation) {
      simulation = d3
        .forceSimulation<D3Node>(nodes)
        .force('link', d3.forceLink<D3Node, D3Link>(links).id((d) => d.id.toString()).distance(250))
        .force('charge', d3.forceManyBody().strength(-100))
        .force('center', d3.forceCenter(width / 2, height / 2))
        .force('collision', d3.forceCollide().radius((d: any) => getNodeRadius(d.content)).strength(1))
        .alpha(0.3)
      
      simulationRef.current = simulation
    }

    // 保存当前数据状态
    prevDataRef.current = { nodes, links }

    // 避免不必要的仿真重启 - 只在真正需要时重启
    const currentNodeCount = (simulation.nodes() || []).length
    const currentLinkCount = ((simulation.force('link') as any)?.links() || []).length
    
    if (currentNodeCount !== nodes.length || currentLinkCount !== links.length) {
      simulation.nodes(nodes)
      ;(simulation.force('link') as any).links(links)
      simulation.alpha(0.3).restart()
    }
    // 如果只是节点被选中，不重启仿真

    // 更新连线
    const link = container
      .selectAll('.links line')
      .data(links)
      .join('line')
      .attr('class', 'link-line')
      .attr('stroke', '#999')
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', 2)

    // 更新节点组
    const nodeGroup = container
      .selectAll('.node-group')
      .data(nodes, (d: any) => d.id)
      .join(
        enter => {
          const g = enter.append('g')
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
                  onNodeDragEnd?.(d)
                })
            )

          // 添加矩形背景
          g.append('rect')
          
          // 添加文本内容（只在 enter 时添加）
          g.each(function(d) {
            const group = d3.select(this)
            const lines: string[] = []
            for (let i = 0; i < d.content.length; i += 15) {
              lines.push(d.content.substring(i, i + 15))
            }
            const displayLines = lines.slice(0, 4)
            if (lines.length > 4) {
              displayLines[3] = displayLines[3].substring(0, 12) + '...'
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

          // 添加类型标签
          g.append('text')
            .attr('class', 'type-label')
            .attr('pointer-events', 'none')
            .style('user-select', 'none')

          // 添加连线手柄
          g.append('circle')
            .attr('class', 'link-handle')
            .style('cursor', 'crosshair')

          return g
        },
        update => update,
        exit => exit.remove()
      )

    // 更新矩形背景
    nodeGroup.select('rect')
      .attr('width', (d) => getNodeDimensions(d.content).width)
      .attr('height', (d) => getNodeDimensions(d.content).height)
      .attr('x', (d) => -getNodeDimensions(d.content).width / 2)
      .attr('y', (d) => -getNodeDimensions(d.content).height / 2)
      .attr('rx', 12)
      .attr('ry', 12)
      .attr('fill', (d) => {
        switch (d.type) {
          case 'user_message': return '#3b82f6'
          case 'ai_response': return '#10b981'
          case 'condensed_message': return '#8b5cf6'
          case 'reference_message': return '#f59e0b'
          case 'topic_node': return '#ec4899'
          case 'summary_node': return '#06b6d4'
          default: return '#6b7280'
        }
      })
      .attr('stroke', '#fff')
      .attr('stroke-width', 2)

    // 更新类型标签
    nodeGroup.select('.type-label')
      .text((d) => {
        switch (d.type) {
          case 'user_message': return '用户'
          case 'ai_response': return 'AI'
          case 'condensed_message': return '浓缩'
          case 'reference_message': return '引用'
          case 'topic_node': return '主题'
          case 'summary_node': return '总结'
          default: return ''
        }
      })
      .attr('text-anchor', 'start')
      .attr('x', (d) => -getNodeDimensions(d.content).width / 2 + 8)
      .attr('y', (d) => -getNodeDimensions(d.content).height / 2 + 14)
      .attr('font-size', '10px')
      .attr('fill', 'rgba(255, 255, 255, 0.8)')
      .attr('font-weight', 'bold')

    // 更新连线手柄
    nodeGroup.select('.link-handle')
      .attr('r', 6)
      .attr('cx', (d) => getNodeDimensions(d.content).width / 2 + 10)
      .attr('cy', 0)
      .attr('fill', '#fff')
      .attr('stroke', '#3b82f6')
      .attr('stroke-width', 2)

    // 临时连线
    const tempLink = container
      .selectAll('.temp-link')
      .data([null])
      .join('line')
      .attr('class', 'temp-link')
      .attr('stroke', '#3b82f6')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '5,5')
      .attr('opacity', 0)
      .style('pointer-events', 'none')

    // 仿真更新
    simulation.on('tick', () => {
      link
        .attr('x1', (d) => (d.source as D3Node).x!)
        .attr('y1', (d) => (d.source as D3Node).y!)
        .attr('x2', (d) => (d.target as D3Node).x!)
        .attr('y2', (d) => (d.target as D3Node).y!)

      nodeGroup.attr('transform', (d) => `translate(${d.x},${d.y})`)
    })

    // 事件处理
    const handleMouseMove = (event: any) => {
      if (linkingState.sourceNode) {
        const [x, y] = d3.pointer(event, svg.node())
        setLinkingState(prev => ({
          ...prev,
          currentX: x,
          currentY: y,
        }))
      }
    }

    const handleMouseUp = (event: any) => {
      if (linkingState.sourceNode) {
        const [x, y] = d3.pointer(event, svg.node())

        const targetNode = nodes.find((node) => {
          const distance = Math.sqrt(
            Math.pow((node.x || 0) - x, 2) + Math.pow((node.y || 0) - y, 2)
          )
          return distance < 30
        })

        if (targetNode && targetNode.id !== linkingState.sourceNode.id) {
          onLinkCreate?.(linkingState.sourceNode, targetNode)
        }

        setLinkingState({
          sourceNode: null,
          currentX: 0,
          currentY: 0,
        })
      }
    }

    // 清除旧的事件监听器
    svg.on('mousemove', null)
    svg.on('mouseup', null)
    
    // 添加新的事件监听器
    svg.on('mousemove', handleMouseMove)
    svg.on('mouseup', handleMouseUp)

    // 节点点击和连线手柄事件
    nodeGroup.select('rect')
      .style('cursor', 'pointer')
      .on('click', (event, d) => {
        event.stopPropagation()
        onNodeClick?.(d)
      })

    nodeGroup.select('.link-handle')
      .on('mousedown', (event, d) => {
        event.stopPropagation()
        const [x, y] = d3.pointer(event, svg.node())
        setLinkingState({
          sourceNode: d,
          currentX: x,
          currentY: y,
        })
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

    return () => {
      // 不停止仿真，只清除事件监听器
      svg.on('mousemove', null)
      svg.on('mouseup', null)
    }
  }, [shouldUpdateGraph, nodes, links, width, height, linkingState, onNodeClick, onNodeDragEnd, onLinkCreate])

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

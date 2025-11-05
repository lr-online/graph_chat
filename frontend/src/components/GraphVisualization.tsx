import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { useGraphStore } from '@/stores/graphStore';
import { D3Graph, D3Node, D3Link, NodeType } from '@/types';

interface GraphVisualizationProps {
  nodes: D3Node[]
  links: D3Link[]
  width?: number
  height?: number
  onNodeClick?: (node: D3Node) => void
  onNodeDragEnd?: (node: D3Node) => void
  onLinkCreate?: (source: D3Node, target: D3Node) => void
}

const NODE_RADIUS = 20;

function getNodeColor(nodeType: NodeType | string | undefined): string {
  switch (nodeType) {
    case 'user_message':
      return '#4285F4'; // Google Blue
    case 'ai_response':
      return '#34A853'; // Google Green
    case 'topic_node':
      return '#fbbc05'; // Google Yellow
    case 'summary_node':
      return '#ea4335'; // Google Red
    default:
      return '#7f8c8d'; // Asbestos
  }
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
  const { isHeatmapVisible, attentionWeights } = useGraphStore();

  // 检查数据是否真正发生变化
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
    
    if (!shouldUpdateGraph) {
      // 只更新临时连线
      const svg = d3.select(svgRef.current)
      const tempLink = svg.select('.temp-link')
      
      if (linkingState.sourceNode) {
        tempLink
          .attr('opacity', 1)
          .attr('x1', linkingState.sourceNode.x || 0)
          .attr('y1', linkingState.sourceNode.y || 0)
          .attr('x2', linkingState.currentX)
          .attr('y2', linkingState.currentY)
      } else {
        tempLink.attr('opacity', 0)
      }
      return
    }

    const svg = d3.select(svgRef.current)
    
    // 清理整个SVG并重新创建
    svg.selectAll('*').remove()
    
    const container = svg.append('g').attr('class', 'container')

    // 初始化缩放
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.1, 4])
      .on('zoom', (event) => {
        container.attr('transform', event.transform)
      })
    svg.call(zoom as any)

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

    // 创建力导向仿真
    let simulation = simulationRef.current
    
    if (!simulation) {
      simulation = d3
        .forceSimulation<D3Node>(nodes)
        .force('link', d3.forceLink<D3Node, D3Link>(links).id((d) => d.id).distance(250))
        .force('charge', d3.forceManyBody().strength(-100))
        .force('center', d3.forceCenter(width / 2, height / 2))
        .force('collision', d3.forceCollide().radius((d: any) => getNodeRadius(d.content)).strength(1))
        .alpha(0.3)
      
      simulationRef.current = simulation
    }

    // 更新数据
    prevDataRef.current = { nodes, links }
    simulation.nodes(nodes)
    ;(simulation.force('link') as any).links(links)
    simulation.alpha(0.3).restart()

    // 创建连线组
    const linksGroup = container.append('g').attr('class', 'links')
    
    const link = linksGroup
      .selectAll('line')
      .data(links)
      .join('line')
      .attr('class', 'link-line')
      .attr('stroke', '#999')
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', 2)

    // 创建节点组
    const nodesGroup = container.append('g').attr('class', 'nodes')
    
    const nodeGroup = nodesGroup
      .selectAll<SVGGElement, D3Node>('.node-group')
      .data(nodes, (d: any) => d.id)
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
            onNodeDragEnd?.(d)
          })
      )

    // 添加节点内容
    nodeGroup.each(function(d) {
      const group = d3.select(this)
      
      // 矩形背景
      const dims = getNodeDimensions(d.content)
      group.append('rect')
        .attr('width', dims.width)
        .attr('height', dims.height)
        .attr('x', -dims.width / 2)
        .attr('y', -dims.height / 2)
        .attr('rx', 12)
        .attr('ry', 12)
        .attr('fill', getNodeColor(d.type))
        .attr('stroke', '#fff')
        .attr('stroke-width', 2)
        .style('cursor', 'pointer')
        .on('click', (event) => {
          event.stopPropagation()
          onNodeClick?.(d)
        })
      
      // 文本内容 - 优先显示摘要
      const displayText = d.summary || d.content || ''
      const lines: string[] = []
      for (let i = 0; i < displayText.length; i += 15) {
        lines.push(displayText.substring(i, i + 15))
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

      // 类型标签
      group.append('text')
        .text(d.type === 'user_message' ? '用户' :
              d.type === 'ai_response' ? 'AI' : '')
        .attr('text-anchor', 'start')
        .attr('x', -dims.width / 2 + 8)
        .attr('y', -dims.height / 2 + 14)
        .attr('font-size', '10px')
        .attr('fill', 'rgba(255, 255, 255, 0.8)')
        .attr('font-weight', 'bold')
        .attr('pointer-events', 'none')
        .style('user-select', 'none')

      // 语义化分数标签 (如果有概念或推理来源)
      const hasSemanticData = (d.concepts && d.concepts.length > 0) || (d.reasoning_sources && d.reasoning_sources.length > 0)
      if (hasSemanticData) {
        group.append('text')
          .text('♣')  // 语义化标识
          .attr('text-anchor', 'end')
          .attr('x', dims.width / 2 - 8)
          .attr('y', -dims.height / 2 + 14)
          .attr('font-size', '10px')
          .attr('fill', 'rgba(255, 255, 255, 0.9)')
          .attr('pointer-events', 'none')
          .style('user-select', 'none')
      }

      // 连线手柄
      group.append('circle')
        .attr('class', 'link-handle')
        .attr('r', 6)
        .attr('cx', dims.width / 2 + 10)
        .attr('cy', 0)
        .attr('fill', '#fff')
        .attr('stroke', '#3b82f6')
        .attr('stroke-width', 2)
        .style('cursor', 'crosshair')
        .on('mousedown', (event) => {
          event.stopPropagation()
          const [x, y] = d3.pointer(event, svg.node())
          setLinkingState({
            sourceNode: d,
            currentX: x,
            currentY: y,
          })
        })
    })

    // 临时连线
    container
      .append('line')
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

    // 鼠标事件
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

    svg.on('mousemove', handleMouseMove)
    svg.on('mouseup', handleMouseUp)

    // 更新临时连线
    const tempLink = container.select('.temp-link')
    if (linkingState.sourceNode) {
      tempLink
        .attr('opacity', 1)
        .attr('x1', linkingState.sourceNode.x || 0)
        .attr('y1', linkingState.sourceNode.y || 0)
        .attr('x2', linkingState.currentX)
        .attr('y2', linkingState.currentY)
    } else {
      tempLink.attr('opacity', 0)
    }

    return () => {
      svg.on('mousemove', null)
      svg.on('mouseup', null)
    }
  }, [shouldUpdateGraph, nodes, links, width, height, linkingState, onNodeClick, onNodeDragEnd, onLinkCreate, isHeatmapVisible, attentionWeights])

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

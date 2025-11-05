import { useEffect, useRef } from 'react'
import * as d3 from 'd3'
import { useGraphStore } from '@/stores/graphStore';
import { D3Node, D3Link, NodeType } from '@/types';

interface GraphVisualizationProps {
  nodes: D3Node[]
  links: D3Link[]
  onNodeClick?: (node: D3Node) => void
  onNodeRightClick?: (event: MouseEvent, node: D3Node) => void
  onNodeDragEnd?: (node: D3Node) => void;
}

const NODE_RADIUS = 35;

function getNodeColor(nodeType: NodeType | string | undefined): string {
  switch (nodeType) {
    case 'user_message':
      return '#3DDC97'; // 用户消息 - 明绿
    case 'ai_response':
      return '#4B9EFF'; // AI回复 - 柔蓝
    case 'reference_message':
      return '#FFD166'; // 知识点 - 琥珀黄
    case 'topic_node':
      return '#9D4EDD'; // 主题节点 - 紫色
    case 'summary_node':
      return '#FF6B6B'; // 总结节点 - 红色
    default:
      return '#C0C4CC'; // 系统节点 - 浅灰
  }
}

export default function GraphVisualization({
  nodes,
  links,
  onNodeClick,
  onNodeRightClick,
  onNodeDragEnd,
}: GraphVisualizationProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const simulationRef = useRef<d3.Simulation<D3Node, D3Link> | null>(null);
  const { isHeatmapVisible, attentionWeights } = useGraphStore();

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const { width, height } = svg.node()!.getBoundingClientRect();

    // Define arrowheads for directed edges
    svg.append('defs').append('marker')
      .attr('id', 'arrowhead')
      .attr('viewBox', '-0 -5 10 10')
      .attr('refX', NODE_RADIUS + 9) // Position arrowhead at the edge of the node
      .attr('refY', 0)
      .attr('orient', 'auto')
      .attr('markerWidth', 8)
      .attr('markerHeight', 8)
      .attr('xoverflow', 'visible')
      .append('svg:path')
      .attr('d', 'M 0,-5 L 10 ,0 L 0,5')
      .attr('fill', 'rgba(255,255,255,0.15)')
      .style('stroke', 'none');

    const simulation = simulationRef.current || d3.forceSimulation<D3Node>()
      .force('link', d3.forceLink<D3Node, D3Link>().id(d => d.id).distance(180))  // 增加连线距离
      .force('charge', d3.forceManyBody().strength(-600))  // 增强排斥力，避免重叠
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collision', d3.forceCollide().radius(NODE_RADIUS + 20))  // 增大碰撞半径
      .force('x', d3.forceX(width / 2).strength(0.05))  // 温和的X轴引力
      .force('y', d3.forceY(height / 2).strength(0.05));  // 温和的Y轴引力

    simulationRef.current = simulation;

    // 先更新节点，再更新连接（确保节点已存在）
    simulation.nodes(nodes);
    
    // 安全地更新links，D3会自动查找节点
    try {
      (simulation.force('link') as d3.ForceLink<D3Node, D3Link>).links(links);
    } catch (error) {
      console.error('Error updating D3 links:', error);
      // 如果出错，清空links避免崩溃
      (simulation.force('link') as d3.ForceLink<D3Node, D3Link>).links([]);
    }

    const link = svg.selectAll('.link')
      .data(links, (d: any) => `${(d.source as D3Node).id}-${(d.target as D3Node).id}`)
      .join('line')
      .attr('class', 'link')
      .attr('stroke', (d: any) => {
        // 根据边的类型设置不同颜色
        const relationType = d.relation_type || '';
        if (relationType.includes('语义关联')) {
          return 'rgba(157, 78, 221, 0.4)'; // 紫色 - 语义边
        } else if (relationType.includes('追溯') || relationType.includes('对话延续')) {
          return 'rgba(255, 255, 255, 0.15)'; // 白色虚线 - 时序边
        } else if (relationType.includes('引出知识点')) {
          return 'rgba(255, 209, 102, 0.3)'; // 黄色 - 结构边
        }
        return 'rgba(255, 255, 255, 0.15)'; // 默认
      })
      .attr('stroke-opacity', 0.6)
      .attr('stroke-width', (d: any) => {
        // 语义边稍粗一些
        return d.relation_type?.includes('语义关联') ? 2 : 1.5;
      })
      .attr('stroke-dasharray', (d: any) => {
        // 时序边使用虚线
        return d.relation_type?.includes('追溯') || d.relation_type?.includes('对话延续') ? '5,5' : 'none';
      })
      .attr('marker-end', 'url(#arrowhead)');

    const node = svg.selectAll<SVGGElement, D3Node>('.node')
      .data(nodes, (d: D3Node) => d.id)
      .join('g')
      .attr('class', 'node')
      .call(d3.drag<SVGGElement, D3Node>()
        .on('start', dragstarted)
        .on('drag', dragged)
        .on('end', dragended));

    // Cleanup old elements before appending new ones
    node.selectAll('*').remove();

    const colorScale = d3.scaleSequential(d3.interpolateYlOrRd).domain([0, 1]);

    // Shape and Text Rendering Logic
    node.each(function (d) {
      const group = d3.select(this);
      const isUser = d.type === 'user_message';
      const nodeColor = isHeatmapVisible ? colorScale(attentionWeights[d.id] || 0) : getNodeColor(d.type);

      const PADDING = 15;
      const MAX_WIDTH = 200;  // 增加最大宽度
      const MAX_LINES = 3;  // 最多显示3行
      
      const text = group.append('text')
        .attr('text-anchor', 'middle')
        .style('font-size', '13px')
        .style('font-family', 'Inter, Noto Sans, sans-serif')
        .style('fill', '#E0E0E0')
        .style('pointer-events', 'none');
        
      // 优先显示summary，如果没有则截取content前100字符
      let displayText = d.summary || d.content || '';
      if (!d.summary && d.content && d.content.length > 100) {
        displayText = d.content.substring(0, 100) + '...';
      }
      
      const words = displayText.split(/\s+/);
      let line: string[] = [];
      const lines: string[] = [];
      
      words.forEach(word => {
        line.push(word);
        text.text(line.join(' '));
        if (text.node()!.getComputedTextLength() > MAX_WIDTH) {
          line.pop();
          if (lines.length < MAX_LINES - 1) {  // 限制行数
            lines.push(line.join(' '));
            line = [word];
          }
        }
      });
      
      if (line.length > 0 && lines.length < MAX_LINES) {
        lines.push(line.join(' '));
      }
      
      // 如果还有更多内容，最后一行加省略号
      if (words.length > lines.join(' ').split(/\s+/).length) {
        if (lines.length === MAX_LINES) {
          lines[lines.length - 1] = lines[lines.length - 1] + '...';
        }
      }

      const textHeight = lines.length * 16;
      const textWidth = Math.min(MAX_WIDTH, text.node()!.getComputedTextLength() + 5);

      text.selectAll('tspan').remove();
      text.text(null);

      lines.forEach((l, i) => {
        text.append('tspan')
          .attr('x', 0)
          .attr('y', (i - (lines.length - 1) / 2) * 16)
          .text(l);
      });

      const nodeWidth = textWidth + PADDING * 2;
      const nodeHeight = textHeight + PADDING * 2;

      // 根据节点类型使用不同的形状（符合UI设计规范）
      if (d.type === 'user_message') {
        // 用户消息 - 圆角矩形（表示"主观表述"）
        group.insert('rect', 'text')
          .attr('x', -nodeWidth / 2)
          .attr('y', -nodeHeight / 2)
          .attr('width', nodeWidth)
          .attr('height', nodeHeight)
          .attr('rx', 10)
          .attr('ry', 10)
          .attr('fill', nodeColor)
          .attr('stroke', 'rgba(61, 220, 151, 0.5)')
          .attr('stroke-width', 2);
      } else if (d.type === 'ai_response') {
        // AI回复 - 圆形（表示"客观推理"）
        const radius = Math.max(nodeWidth, nodeHeight) / 2 + 5;
        group.insert('circle', 'text')
          .attr('r', radius)
          .attr('fill', nodeColor)
          .attr('stroke', 'rgba(75, 158, 255, 0.5)')
          .attr('stroke-width', 2);
      } else if (d.type === 'reference_message') {
        // 知识点 - 小圆角矩形（更紧凑）
        group.insert('rect', 'text')
          .attr('x', -nodeWidth / 2)
          .attr('y', -nodeHeight / 2)
          .attr('width', nodeWidth)
          .attr('height', nodeHeight)
          .attr('rx', 6)
          .attr('ry', 6)
          .attr('fill', nodeColor)
          .attr('stroke', 'rgba(255, 209, 102, 0.5)')
          .attr('stroke-width', 1.5);
      } else {
        // 其他类型 - 默认圆形
        const radius = Math.max(nodeWidth, nodeHeight) / 2;
        group.insert('circle', 'text')
          .attr('r', radius)
          .attr('fill', nodeColor)
          .attr('stroke', 'rgba(255, 255, 255, 0.3)')
          .attr('stroke-width', 1);
      }
    });

    node.on('click', (event, d) => {
      onNodeClick?.(d);
      event.stopPropagation();
    });

    node.on('contextmenu', (event, d) => {
      onNodeRightClick?.(event, d);
      event.preventDefault();
    });

    simulation.on('tick', () => {
      link
        .attr('x1', d => (d.source as D3Node).x!)
        .attr('y1', d => (d.source as D3Node).y!)
        .attr('x2', d => (d.target as D3Node).x!)
        .attr('y2', d => (d.target as D3Node).y!);

      node.attr('transform', d => `translate(${d.x}, ${d.y})`);
    });

    function dragstarted(event: d3.D3DragEvent<SVGGElement, D3Node, any>, d: D3Node) {
      if (!event.active) simulation.alphaTarget(0.3).restart();
      d.fx = d.x;
      d.fy = d.y;
    }

    function dragged(event: d3.D3DragEvent<SVGGElement, D3Node, any>, d: D3Node) {
      d.fx = event.x;
      d.fy = event.y;
    }

    function dragended(event: d3.D3DragEvent<SVGGElement, D3Node, any>, d: D3Node) {
      if (!event.active) simulation.alphaTarget(0);
      d.fx = null;
      d.fy = null;
      onNodeDragEnd?.(d);
    }
    
    simulation.alpha(1).restart();

    return () => {
      // simulation.stop();
    };
  }, [nodes, links, isHeatmapVisible, attentionWeights, onNodeClick, onNodeRightClick, onNodeDragEnd]);

  return (
    <svg
      ref={svgRef}
      width="100%"
      height="100%"
      className="bg-transparent"
    />
  );
}

// 小地图组件
// 提供图谱的缩略图视图和快速导航功能

import React, { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import { D3Node } from '../types';

interface MinimapProps {
  nodes: D3Node[];
  width: number;
  height: number;
  viewBox: [number, number, number, number]; // [x, y, width, height]
  onNodeFocus: (nodeId: string) => void;
}

export const Minimap: React.FC<MinimapProps> = ({ nodes, width, height, viewBox, onNodeFocus }) => {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!ref.current) return;

    const svg = d3.select(ref.current);
    svg.selectAll('*').remove(); // Clear previous render

    const xScale = d3.scaleLinear().domain([0, width]).range([0, 150]);
    const yScale = d3.scaleLinear().domain([0, height]).range([0, 100]);

    // Draw nodes
    svg.selectAll('.minimap-node')
      .data(nodes)
      .enter()
      .append('circle')
      .attr('class', 'minimap-node')
      .attr('cx', d => xScale(d.x || 0))
      .attr('cy', d => yScale(d.y || 0))
      .attr('r', 2)
      .attr('fill', '#95a5a6')
      .on('click', (event, d) => onNodeFocus(d.id))
      .style('cursor', 'pointer');

    // Draw viewport rectangle
    svg.append('rect')
      .attr('class', 'minimap-viewport')
      .attr('x', xScale(viewBox[0]))
      .attr('y', yScale(viewBox[1]))
      .attr('width', xScale(viewBox[2]))
      .attr('height', yScale(viewBox[3]))
      .attr('fill', 'rgba(0, 119, 255, 0.2)')
      .attr('stroke', 'rgba(0, 119, 255, 0.7)')
      .attr('stroke-width', 1);

  }, [nodes, width, height, viewBox, onNodeFocus]);

  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-md overflow-hidden">
      <div className="px-3 py-1 bg-gray-50 border-b border-gray-200">
        <h3 className="text-xs font-semibold text-gray-600">Minimap</h3>
      </div>
      <svg ref={ref} width={150} height={100} viewBox="0 0 150 100"></svg>
    </div>
  );
};
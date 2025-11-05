import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Settings,
  BarChart3,
  Target,
  ChevronLeft,
  Flame,
} from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import GraphSearch from '@/components/GraphSearch';
import GraphVisualization from '@/components/GraphVisualization';
import { Minimap } from '@/components/Minimap';
import { ContextMenu } from '@/components/ContextMenu';
import { useGraphStore } from '@/stores/graphStore';
import { useWS } from '@/contexts/WebSocketContext';
import MessageInput from '@/components/MessageInput';
import { HeatmapLegend } from '@/components/HeatmapLegend';
import { TimelineSlider } from '@/components/TimelineSlider';
import { Sidebar } from '@/components/Sidebar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { D3Node, D3Link } from '@/types';
import { cn } from '@/lib/utils';

interface GraphCanvasProps {
  showClearConfirm: boolean;
  setShowClearConfirm: (show: boolean) => void;
}

export default function GraphCanvas({ showClearConfirm, setShowClearConfirm }: GraphCanvasProps) {
  const {
    nodes,
    edges,
    isLoading,
    loadGraph,
    isHeatmapVisible,
    toggleHeatmap,
    isReplayMode,
    enterReplayMode,
    exitReplayMode,
    processingStatus,
  } = useGraphStore();

  const [selectedNode, setSelectedNode] = useState<D3Node | null>(null);
  const [searchResults, setSearchResults] = useState<D3Node[]>([]);
  const [contextMenu, setContextMenu] = useState<{show: boolean, node: D3Node | null, position: {x: number, y: number}}>({show: false, node: null, position: {x: 0, y: 0}});
  const [collapsedNodes, setCollapsedNodes] = useState(new Set<string>());
  const [viewBox, setViewBox] = useState<[number, number, number, number]>([0, 0, 0, 0]);
  const [graphSize, setGraphSize] = useState({ width: 0, height: 0 });
  const [expandedContent, setExpandedContent] = useState<Set<string>>(new Set())
  const graphContainerRef = useRef<HTMLDivElement>(null);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  const { send: sendMessage, isConnected } = useWS();

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  useEffect(() => {
    const observer = new ResizeObserver(entries => {
      if (entries[0]) {
        const { width, height } = entries[0].contentRect;
        setGraphSize({ width, height });
      }
    });
    const container = graphContainerRef.current;
    if (container) {
      observer.observe(container);
    }
    return () => {
      if (container) {
        observer.unobserve(container);
      }
    };
  }, []);

  const handleSendMessage = (message: string) => {
    if (message.trim() !== '') {
      const parentNodeId = selectedNode ? selectedNode.id : null;
      sendMessage({
        type: 'send_message',
        content: message,
        parent_node_id: parentNodeId,
      });
    }
  };

  const displayNodes = React.useMemo(() => {
    if (searchResults.length > 0) {
      const searchResultIds = new Set(searchResults.map(n => n.id));
      return nodes.filter(n => searchResultIds.has(n.id));
    }
    return nodes;
  }, [nodes, searchResults]);

  const displayLinks: D3Link[] = React.useMemo(() => {
    // 创建所有节点ID的Set用于快速查找
    const allNodeIds = new Set(nodes.map(n => n.id));
    const visibleNodeIds = new Set(displayNodes.map(n => n.id));
    
    // 将Edge转换为D3Link格式，并过滤掉引用不存在节点的边
    return edges
      .filter(edge => {
        // 必须同时满足：1. 节点存在于总节点列表 2. 节点在可见节点列表
        const sourceExists = allNodeIds.has(edge.from_node_id);
        const targetExists = allNodeIds.has(edge.to_node_id);
        const sourceVisible = visibleNodeIds.has(edge.from_node_id);
        const targetVisible = visibleNodeIds.has(edge.to_node_id);
        
        if (!sourceExists || !targetExists) {
          console.warn(`Edge references non-existent nodes: ${edge.from_node_id} -> ${edge.to_node_id}`);
          return false;
        }
        
        return sourceVisible && targetVisible;
      })
      .map(edge => ({
        ...edge,
        source: edge.from_node_id,
        target: edge.to_node_id
      }));
  }, [edges, displayNodes, nodes]);
  
  const handleNodeSelectById = (nodeId: string) => {
    const node = displayNodes.find(n => n.id === nodeId);
    if (node) {
      setSelectedNode(node);
    }
  };

  const handleSearchResults = (results: { node: D3Node; score: number }[]) => {
    setSearchResults(results.map(r => r.node));
  };
  
  const handleSearchNodeSelect = (node: D3Node) => {
    setSelectedNode(node);
  };

  const handleNodeRightClick = (event: MouseEvent, node: D3Node) => {
    event.preventDefault();
    setContextMenu({ show: true, node, position: { x: event.clientX, y: event.clientY } });
  };
  
  const handleNodeDragEnd = (node: D3Node) => {
    // API call to update node position can be added here
  };
  
  const handleToggleCollapse = (nodeId: string) => {
    const newCollapsed = new Set(collapsedNodes);
    if (newCollapsed.has(nodeId)) {
      newCollapsed.delete(nodeId);
    } else {
      newCollapsed.add(nodeId);
    }
    setCollapsedNodes(newCollapsed);
  };
  
  const handleContextMenuAction = (action: string, nodeId: string) => {
    console.log(`Action: ${action} on node ${nodeId}`);
    setContextMenu({ ...contextMenu, show: false });
  };

  const isEmpty = nodes.length === 0;

  return (
    <div className="h-full w-full flex overflow-hidden" style={{ background: '#0E1117' }}>
      <Sidebar isCollapsed={isSidebarCollapsed} setIsCollapsed={setIsSidebarCollapsed}>
        <div className="p-4 flex flex-col h-full" style={{ background: 'rgba(14, 17, 23, 0.95)' }}>
          <div className="flex items-center justify-between pb-4">
            <h1 className="text-xl font-semibold" style={{ 
              color: '#E0E0E0',
              fontFamily: 'Inter, Noto Sans, sans-serif',
              letterSpacing: '0.4px'
            }}>
              GraphChat
            </h1>
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => setIsSidebarCollapsed(true)}
              className="hover:bg-white/5"
            >
              <ChevronLeft className="w-5 h-5" style={{ color: 'rgba(224, 224, 224, 0.6)' }} />
            </Button>
          </div>
          <div className="py-4" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
            <GraphSearch
              onNodeSelect={handleNodeSelectById}
              onSearchResults={handleSearchResults}
            />
          </div>
          <nav className="space-y-1 pt-4">
            <Button
              variant={isHeatmapVisible ? 'secondary' : 'ghost'}
              className="w-full justify-start text-base hover:bg-white/5"
              onClick={toggleHeatmap}
              style={{ 
                color: isHeatmapVisible ? '#3DDC97' : 'rgba(224, 224, 224, 0.8)',
                background: isHeatmapVisible ? 'rgba(61, 220, 151, 0.15)' : 'transparent'
              }}
            >
              <Flame className="w-4 h-4 mr-3" />
              热力模式
            </Button>
            <Button
              variant={isReplayMode ? 'secondary' : 'ghost'}
              className="w-full justify-start text-base hover:bg-white/5"
              onClick={isReplayMode ? exitReplayMode : enterReplayMode}
              style={{ 
                color: isReplayMode ? '#4B9EFF' : 'rgba(224, 224, 224, 0.8)',
                background: isReplayMode ? 'rgba(75, 158, 255, 0.15)' : 'transparent'
              }}
            >
              <BarChart3 className="w-4 h-4 mr-3" />
              复盘模式
            </Button>
          </nav>
          <div className="flex-1 min-h-0 pt-4 mt-4" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
            <ScrollArea className="h-full">
              {selectedNode ? (
                <div className="p-4">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold" style={{ color: '#E0E0E0' }}>节点详情</h3>
                    <button 
                      onClick={() => setSelectedNode(null)} 
                      className="hover:bg-white/5 p-1 rounded transition-colors"
                      style={{ color: 'rgba(224, 224, 224, 0.6)' }}
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  
                  <div className="space-y-4 text-sm">
                    {/* 摘要区 */}
                    {selectedNode.summary && (
                      <div className="p-3 rounded-lg" style={{ 
                        background: 'rgba(61, 220, 151, 0.1)',
                        border: '1px solid rgba(61, 220, 151, 0.2)'
                      }}>
                        <Label style={{ color: 'rgba(61, 220, 151, 0.8)', fontSize: '11px' }}>摘要</Label>
                        <p className="mt-1 font-medium" style={{ color: '#E0E0E0' }}>
                          {selectedNode.summary}
                        </p>
                      </div>
                    )}
                    
                    {/* 内容区 */}
                    <div>
                      <Label style={{ color: 'rgba(224, 224, 224, 0.6)', fontSize: '11px' }}>详细内容</Label>
                      <p className="mt-2 leading-relaxed" style={{ 
                        color: 'rgba(224, 224, 224, 0.9)', 
                        wordBreak: 'break-word',
                        whiteSpace: 'pre-wrap'
                      }}>
                        {selectedNode.content}
                      </p>
                    </div>
                    
                    {/* AI原文区（方案B的关键：溯源） */}
                    {selectedNode.metadata?.ai_source_text && (
                      <div className="mt-4">
                        <details className="group">
                          <summary className="cursor-pointer p-2 rounded-lg hover:bg-white/5 transition-colors" style={{
                            color: 'rgba(75, 158, 255, 0.8)',
                            border: '1px solid rgba(75, 158, 255, 0.2)'
                          }}>
                            <span className="text-xs font-medium">💬 查看AI完整回复</span>
                          </summary>
                          <div className="mt-2 p-3 rounded-lg" style={{
                            background: 'rgba(75, 158, 255, 0.05)',
                            border: '1px solid rgba(75, 158, 255, 0.1)',
                            maxHeight: '300px',
                            overflowY: 'auto'
                          }}>
                            <p className="text-xs leading-relaxed" style={{ 
                              color: 'rgba(224, 224, 224, 0.7)',
                              whiteSpace: 'pre-wrap'
                            }}>
                              {selectedNode.metadata.ai_source_text}
                            </p>
                          </div>
                        </details>
                      </div>
                    )}
                    
                    {/* 元信息 */}
                    <div className="pt-3 mt-3" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
                      <Label style={{ color: 'rgba(224, 224, 224, 0.5)', fontSize: '11px' }}>节点类型</Label>
                      <p className="capitalize mt-1" style={{ color: 'rgba(224, 224, 224, 0.7)', fontSize: '12px' }}>
                        {selectedNode.type.replace(/_/g, ' ')}
                      </p>
                      
                      {selectedNode.metadata?.auto_generated && (
                        <p className="mt-2 text-xs" style={{ color: 'rgba(255, 209, 102, 0.7)' }}>
                          🤖 AI自动生成
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 h-full flex items-center justify-center">
                  <div className="text-center text-sm" style={{ color: 'rgba(224, 224, 224, 0.4)' }}>
                    <p>点击节点查看详情</p>
                  </div>
                </div>
              )}
            </ScrollArea>
          </div>
        </div>
      </Sidebar>

      <main className="flex-1 flex flex-col overflow-hidden" style={{ background: '#0E1117' }}>
        <div className="flex-1 relative" ref={graphContainerRef}>
          {isEmpty ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-center">
                <div className="inline-flex items-center justify-center w-20 h-20 mb-6 rounded-full" style={{
                  background: 'rgba(61, 220, 151, 0.1)',
                  border: '2px solid rgba(61, 220, 151, 0.3)'
                }}>
                  <svg className="w-10 h-10" fill="none" stroke="#3DDC97" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                </div>
                <p className="text-xl font-medium mb-2" style={{ color: '#E0E0E0', letterSpacing: '0.4px' }}>
                  思维图谱为空
                </p>
                <p className="text-sm" style={{ color: 'rgba(224, 224, 224, 0.5)' }}>
                  发送消息开始构建你的知识网络
                </p>
              </div>
            </div>
          ) : (
            <>
              <GraphVisualization
                nodes={displayNodes}
                links={displayLinks}
                onNodeClick={handleSearchNodeSelect}
                onNodeRightClick={handleNodeRightClick}
                onNodeDragEnd={handleNodeDragEnd}
              />
              <div className="absolute bottom-4 right-4 z-10">
                <Minimap
                  nodes={displayNodes}
                  width={graphSize.width}
                  height={graphSize.height}
                  viewBox={viewBox}
                  onNodeFocus={handleNodeSelectById}
                />
              </div>
            </>
          )}

          <TimelineSlider />

        {contextMenu.show && contextMenu.node && (
          <ContextMenu
            show={true}
            x={contextMenu.position.x}
            y={contextMenu.position.y}
            nodeId={contextMenu.node.id}
            nodeContent={contextMenu.node.content}
            nodeType={contextMenu.node.type}
            attentionWeight={contextMenu.node.attention_weight}
            onAction={handleContextMenuAction}
            onClose={() => setContextMenu({ ...contextMenu, show: false })}
          />
        )}
        </div>
        <div className="flex-shrink-0 px-6 py-4" style={{ 
          background: 'rgba(14, 17, 23, 0.95)',
          borderTop: '1px solid rgba(255, 255, 255, 0.1)'
        }}>
          {/* AI处理状态提示 */}
          {processingStatus && (
            <div className="mb-3 px-4 py-2 rounded-lg flex items-center gap-2 animate-pulse" style={{
              background: 'rgba(75, 158, 255, 0.1)',
              border: '1px solid rgba(75, 158, 255, 0.2)'
            }}>
              <div className="w-2 h-2 rounded-full" style={{ background: '#4B9EFF' }}></div>
              <span className="text-sm" style={{ color: 'rgba(75, 158, 255, 0.9)' }}>
                {processingStatus}
              </span>
            </div>
          )}
          
          <MessageInput
            onSend={handleSendMessage}
            loading={!isConnected}
            placeholder={isConnected ? "在此继续思考..." : "连接中..."}
          />
        </div>
      </main>

      {showClearConfirm && (
        <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
           <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4">
             <h2 className="text-xl font-bold text-gray-900">Clear Graph</h2>
             <p className="mt-2 text-gray-600">Are you sure you want to delete all nodes and edges? This action cannot be undone.</p>
             <div className="mt-6 flex justify-end space-x-3">
               <Button variant="outline" onClick={() => setShowClearConfirm(false)}>Cancel</Button>
               <Button variant="destructive" onClick={() => { /* Implement clear logic */ setShowClearConfirm(false); }}>Clear Graph</Button>
             </div>
           </div>
        </div>
      )}
    </div>
  );
};

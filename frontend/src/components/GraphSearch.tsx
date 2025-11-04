// 图谱搜索组件
// 提供强大的搜索功能，包括内容搜索、类型过滤、权重筛选等

import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { 
  Search, 
  Filter, 
  X, 
  Clock, 
  Star, 
  TrendingUp, 
  Tag,
  Hash,
  ArrowRight,
  Zap
} from 'lucide-react'
import { D3Node, D3Link } from '../types'

interface SearchResult {
  node: D3Node
  relevanceScore: number
  matchType: 'content' | 'title' | 'type' | 'weight'
  highlights: string[]
}

interface GraphSearchProps {
  nodes: D3Node[]
  edges: D3Link[]
  onNodeSelect: (node: D3Node) => void
  onSearchResults: (results: SearchResult[]) => void
  className?: string
}

export const GraphSearch: React.FC<GraphSearchProps> = ({
  nodes,
  edges,
  onNodeSelect,
  onSearchResults,
  className
}) => {
  const [query, setQuery] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [results, setResults] = useState<SearchResult[]>([])
  const [filters, setFilters] = useState({
    nodeTypes: [] as string[],
    minWeight: 0,
    maxWeight: Infinity,
    dateRange: 'all' as 'all' | '7d' | '30d' | '90d'
  })
  const [showFilters, setShowFilters] = useState(false)
  const [searchHistory, setSearchHistory] = useState<string[]>([])

  // 搜索建议
  const suggestions = [
    { type: 'content', term: '工作', description: '搜索包含"工作"的内容' },
    { type: 'content', term: '学习', description: '搜索包含"学习"的内容' },
    { type: 'type', term: 'ai_response', description: 'AI回复节点' },
    { type: 'type', term: 'user_message', description: '用户消息节点' },
    { type: 'weight', term: 'high', description: '高权重节点' }
  ]

  // 节点类型选项
  const nodeTypeOptions = [
    { value: 'user_message', label: '用户消息', color: '#3b82f6' },
    { value: 'ai_response', label: 'AI回复', color: '#10b981' },
    { value: 'condensed_message', label: '浓缩消息', color: '#8b5cf6' },
    { type: 'reference_message', label: '引用消息', color: '#f59e0b' },
    { value: 'topic_node', label: '主题节点', color: '#ec4899' },
    { value: 'summary_node', label: '总结节点', color: '#06b6d4' }
  ]

  useEffect(() => {
    // 仅加载搜索历史，不自动初始化结果
    const savedHistory = localStorage.getItem('graph-search-history')
    if (savedHistory) {
      setSearchHistory(JSON.parse(savedHistory))
    }
  }, [])  // 仅在组件挂载时运行一次

  const performSearch = useCallback((searchQuery: string, searchNodes: D3Node[], searchFilters: typeof filters, searchHistory: string[]) => {
    if (!searchQuery.trim()) {
      setResults([])
      onSearchResults([])
      return
    }

    const searchTerms = searchQuery.toLowerCase().split(' ')
    const searchResults: SearchResult[] = []

    searchNodes.forEach(node => {
      let score = 0
      let matchType: SearchResult['matchType'] = 'content'
      const highlights: string[] = []

      // 内容匹配
      const contentLower = node.content.toLowerCase()
      searchTerms.forEach(term => {
        if (contentLower.includes(term)) {
          score += contentLower.split(term).length - 1
          if (!highlights.some(h => h.includes(term))) {
            highlights.push(term)
          }
        }
      })

      if (score > 0) {
        matchType = 'content'
      }

      // 类型匹配
      if (searchTerms.some(term => node.type.includes(term))) {
        score += 10
        matchType = 'type'
        highlights.push(node.type)
      }

      // 权重匹配
      if (searchTerms.includes('high') && (node.attentionWeight || 0) > 2) {
        score += 15
        matchType = 'weight'
        highlights.push('high-weight')
      } else if (searchTerms.includes('low') && (node.attentionWeight || 0) < 1) {
        score += 10
        matchType = 'weight'
        highlights.push('low-weight')
      }

      // 应用过滤器
      if (searchFilters.nodeTypes.length > 0 && !searchFilters.nodeTypes.includes(node.type)) {
        return
      }

      const nodeWeight = node.attentionWeight || 0
      if (nodeWeight < searchFilters.minWeight || nodeWeight > searchFilters.maxWeight) {
        return
      }

      if (score > 0) {
        searchResults.push({
          node,
          relevanceScore: score,
          matchType,
          highlights: [...new Set(highlights)]
        })
      }
    })

    // 按相关性排序
    const sortedResults = searchResults.sort((a, b) => b.relevanceScore - a.relevanceScore)

    setResults(sortedResults)
    onSearchResults(sortedResults)

    // 保存搜索历史
    if (searchQuery.trim() && !searchHistory.includes(searchQuery)) {
      const newHistory = [searchQuery, ...searchHistory.slice(0, 9)]
      setSearchHistory(newHistory)
      localStorage.setItem('graph-search-history', JSON.stringify(newHistory))
    }
  }, [nodes, onSearchResults])

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      performSearch(query, nodes, filters, searchHistory)
    }, 300)

    return () => clearTimeout(timeoutId)
  }, [query, performSearch, nodes, filters, searchHistory])

  const handleResultClick = (result: SearchResult) => {
    onNodeSelect(result.node)
    setIsOpen(false)
  }

  const clearSearch = () => {
    setQuery('')
    setResults([])
    onSearchResults([])
  }

  const clearHistory = () => {
    setSearchHistory([])
    localStorage.removeItem('graph-search-history')
  }

  const toggleFilter = (filterType: keyof typeof filters, value: any) => {
    if (filterType === 'nodeTypes') {
      setFilters(prev => ({
        ...prev,
        nodeTypes: prev.nodeTypes.includes(value)
          ? prev.nodeTypes.filter(t => t !== value)
          : [...prev.nodeTypes, value]
      }))
    } else {
      setFilters(prev => ({
        ...prev,
        [filterType]: value
      }))
    }
  }

  return (
    <div className={`relative ${className}`}>
      {/* 搜索输入框 */}
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Search className="h-4 w-4 text-gray-400" />
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsOpen(true)}
          placeholder="搜索节点内容、类型或权重..."
          className="w-full pl-10 pr-12 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
        />
        <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-3">
          {query && (
            <button
              onClick={clearSearch}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            onClick={() => setShowFilters(!showFilters)}
            className={`p-1 rounded hover:bg-gray-100 ${
              showFilters ? 'text-blue-600' : 'text-gray-400'
            }`}
          >
            <Filter className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 过滤器面板 */}
      {showFilters && (
        <div className="absolute top-full left-0 right-0 mt-2 p-4 bg-white border border-gray-200 rounded-lg shadow-lg z-50">
          <div className="space-y-4">
            {/* 节点类型过滤 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                节点类型
              </label>
              <div className="flex flex-wrap gap-2">
                {nodeTypeOptions.map(option => (
                  <button
                    key={option.value}
                    onClick={() => toggleFilter('nodeTypes', option.value)}
                    className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                      filters.nodeTypes.includes(option.value)
                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                        : 'border-gray-300 text-gray-700 hover:border-gray-400'
                    }`}
                  >
                    <span className="inline-block w-2 h-2 rounded-full mr-2" style={{ backgroundColor: option.color }} />
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 权重范围 */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                权重范围
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={filters.minWeight}
                  onChange={(e) => toggleFilter('minWeight', parseFloat(e.target.value) || 0)}
                  placeholder="最小值"
                  className="w-20 px-2 py-1 text-sm border border-gray-300 rounded"
                />
                <span className="text-gray-500">-</span>
                <input
                  type="number"
                  value={filters.maxWeight === Infinity ? '' : filters.maxWeight}
                  onChange={(e) => toggleFilter('maxWeight', parseFloat(e.target.value) || Infinity)}
                  placeholder="最大值"
                  className="w-20 px-2 py-1 text-sm border border-gray-300 rounded"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 搜索结果下拉框 */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-gray-200 rounded-lg shadow-lg max-h-96 overflow-y-auto z-50">
          {/* 搜索建议 */}
          {!query && searchHistory.length === 0 && (
            <div className="p-3 border-b border-gray-100">
              <div className="text-sm font-medium text-gray-700 mb-2 flex items-center gap-2">
                <Zap className="w-4 h-4 text-yellow-500" />
                搜索建议
              </div>
              <div className="space-y-1">
                {suggestions.map((suggestion, index) => (
                  <button
                    key={index}
                    onClick={() => setQuery(suggestion.term)}
                    className="w-full text-left px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded"
                  >
                    <div className="font-medium">{suggestion.term}</div>
                    <div className="text-xs text-gray-400">{suggestion.description}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 搜索历史 */}
          {!query && searchHistory.length > 0 && (
            <div className="p-3 border-b border-gray-100">
              <div className="flex items-center justify-between mb-2">
                <div className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  搜索历史
                </div>
                <button
                  onClick={clearHistory}
                  className="text-xs text-gray-500 hover:text-gray-700"
                >
                  清除
                </button>
              </div>
              <div className="space-y-1">
                {searchHistory.map((historyItem, index) => (
                  <button
                    key={index}
                    onClick={() => setQuery(historyItem)}
                    className="w-full text-left px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded flex items-center gap-2"
                  >
                    <Clock className="w-3 h-3" />
                    {historyItem}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 搜索结果 */}
          <div>
            {results.length > 0 ? (
              <div>
                <div className="px-3 py-2 text-xs text-gray-500 border-b border-gray-100">
                  找到 {results.length} 个结果
                </div>
                {results.map((result, index) => (
                  <button
                    key={result.node.id}
                    onClick={() => handleResultClick(result)}
                    className="w-full text-left px-3 py-3 hover:bg-gray-50 border-b border-gray-100 last:border-b-0"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="inline-block w-2 h-2 rounded-full bg-blue-500" />
                          <span className="text-sm font-medium text-gray-900">
                            节点 #{result.node.id}
                          </span>
                          <span className="text-xs text-gray-500">({result.node.type})</span>
                        </div>
                        <p className="text-sm text-gray-600 line-clamp-2">
                          {result.node.content}
                        </p>
                        {result.highlights.length > 0 && (
                          <div className="flex items-center gap-1 mt-2">
                            {result.highlights.map((highlight, i) => (
                              <span
                                key={i}
                                className="px-2 py-1 text-xs bg-yellow-100 text-yellow-800 rounded"
                              >
                                {highlight}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="ml-3 flex flex-col items-end gap-1">
                        <div className="flex items-center gap-1 text-xs text-gray-500">
                          <TrendingUp className="w-3 h-3" />
                          {result.relevanceScore}
                        </div>
                        {(result.node.attentionWeight || 0) > 0 && (
                          <div className="flex items-center gap-1 text-xs text-purple-600">
                            <Star className="w-3 h-3" />
                            {result.node.attentionWeight?.toFixed(1)}
                          </div>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : query ? (
              <div className="p-8 text-center text-gray-500">
                <Search className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                <div className="text-sm">未找到匹配的结果</div>
                <div className="text-xs text-gray-400 mt-1">
                  尝试使用不同的关键词或调整过滤条件
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* 结果统计 */}
      {results.length > 0 && !isOpen && (
        <div className="mt-2 text-sm text-gray-600">
          显示 {results.length} 个结果
        </div>
      )}
    </div>
  )
}
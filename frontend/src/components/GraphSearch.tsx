// 图谱搜索组件
// 提供强大的搜索功能，包括内容搜索、类型过滤、权重筛选等

import { useState, useRef, useEffect } from 'react'
import { Search, Loader2 } from 'lucide-react'
import { useGraphStore } from '@/stores/graphStore'
import { D3Node } from '@/types'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'

interface GraphSearchProps {
  onNodeSelect: (nodeId: string) => void;
  onSearchResults: (results: { node: D3Node; score: number }[]) => void;
}

export default function GraphSearch({ onNodeSelect, onSearchResults }: GraphSearchProps) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ node: D3Node; score: number }[]>([])
  const [loading, setLoading] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const { nodes } = useGraphStore();
  const searchRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsFocused(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setQuery(value)
    if (value.length > 2) {
      setLoading(true)
      // Simple search for now
      const searchResults = nodes
        .map(node => ({
          node,
          score: node.content.toLowerCase().includes(value.toLowerCase()) ? 1 : 0,
        }))
        .filter(result => result.score > 0)
        .sort((a, b) => b.score - a.score)

      setResults(searchResults)
      onSearchResults(searchResults)
      setLoading(false)
    } else {
      setResults([])
      onSearchResults([])
    }
  }

  const handleSelect = (node: D3Node) => {
    onNodeSelect(node.id)
    setIsFocused(false)
    setQuery('')
    setResults([])
    onSearchResults([])
  }

  return (
    <div className="relative w-full" ref={searchRef}>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5" style={{ color: 'rgba(224, 224, 224, 0.4)' }} />
        <input
          type="text"
          placeholder="搜索节点..."
          value={query}
          onChange={handleSearch}
          onFocus={() => setIsFocused(true)}
          className="w-full pl-10 pr-4 py-2 rounded-lg outline-none transition-all duration-200"
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            color: '#E0E0E0',
            fontFamily: 'Inter, Noto Sans, sans-serif',
            fontSize: '13px'
          }}
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 animate-spin" style={{ color: 'rgba(224, 224, 224, 0.4)' }} />}
      </div>

      {isFocused && query.length > 2 && (
        <div className="absolute top-full mt-2 w-full rounded-lg shadow-xl z-20 backdrop-blur-xl" style={{
          background: 'rgba(20, 24, 31, 0.95)',
          border: '1px solid rgba(255, 255, 255, 0.1)'
        }}>
          <ScrollArea className="max-h-60">
            {results.length > 0 ? (
              <ul>
                {results.map(({ node }) => (
                  <li key={node.id}>
                    <button
                      onClick={() => handleSelect(node)}
                      className="w-full text-left px-4 py-3 hover:bg-white/5 text-sm transition-colors"
                      style={{ color: '#E0E0E0' }}
                    >
                      <p className="font-medium truncate">{node.content}</p>
                      <p className="text-xs mt-1" style={{ color: 'rgba(224, 224, 224, 0.5)' }}>
                        {node.type.replace(/_/g, ' ')} • #{node.id.substring(0, 8)}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="p-4 text-sm text-center" style={{ color: 'rgba(224, 224, 224, 0.5)' }}>未找到结果</p>
            )}
          </ScrollArea>
        </div>
      )}
    </div>
  )
}
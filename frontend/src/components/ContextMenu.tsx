// 右键上下文菜单组件
// 为图谱节点提供便捷的操作菜单

import React, { useState, useEffect } from 'react'
import { 
  Edit3, 
  Trash2, 
  Eye, 
  EyeOff, 
  Link, 
  Star, 
  Share2, 
  Copy, 
  Flag,
  MessageCircle,
  Zap,
  Target,
  MoreHorizontal
} from 'lucide-react'

interface ContextMenuProps {
  show: boolean
  x: number
  y: number
  nodeId: number
  nodeContent: string
  nodeType: string
  attentionWeight?: number
  isBookmarked?: boolean
  onClose: () => void
  onAction: (action: string, nodeId: number) => void
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  show,
  x,
  y,
  nodeId,
  nodeContent,
  nodeType,
  attentionWeight = 0,
  isBookmarked = false,
  onClose,
  onAction
}) => {
  const [menuPosition, setMenuPosition] = useState({ x, y })

  useEffect(() => {
    if (show) {
      // 调整菜单位置防止超出屏幕
      const menuWidth = 220
      const menuHeight = 400
      const screenWidth = window.innerWidth
      const screenHeight = window.innerHeight
      
      let adjustedX = x
      let adjustedY = y
      
      if (x + menuWidth > screenWidth) {
        adjustedX = x - menuWidth
      }
      
      if (y + menuHeight > screenHeight) {
        adjustedY = y - menuHeight
      }
      
      setMenuPosition({ x: adjustedX, y: adjustedY })
    }
  }, [show, x, y])

  useEffect(() => {
    if (show) {
      const handleClickOutside = () => onClose()
      document.addEventListener('click', handleClickOutside)
      return () => document.removeEventListener('click', handleClickOutside)
    }
  }, [show, onClose])

  const menuItems = [
    {
      category: '查看',
      items: [
        { 
          action: 'view', 
          label: '查看详情', 
          icon: Eye, 
          shortcut: 'Enter' 
        },
        { 
          action: 'copy_content', 
          label: '复制内容', 
          icon: Copy, 
          shortcut: 'Ctrl+C' 
        }
      ]
    },
    {
      category: '编辑',
      items: [
        { 
          action: 'edit', 
          label: '编辑节点', 
          icon: Edit3, 
          shortcut: 'E' 
        },
        { 
          action: 'star', 
          label: isBookmarked ? '取消收藏' : '添加收藏', 
          icon: Star, 
          shortcut: 'S',
          active: isBookmarked
        }
      ]
    },
    {
      category: '组织',
      items: [
        { 
          action: 'create_link', 
          label: '创建连线', 
          icon: Link, 
          shortcut: 'L' 
        },
        { 
          action: 'focus', 
          label: '聚焦节点', 
          icon: Target, 
          shortcut: 'F' 
        },
        { 
          action: 'hide', 
          label: '隐藏节点', 
          icon: EyeOff, 
          shortcut: 'H' 
        }
      ]
    },
    {
      category: 'AI助手',
      items: [
        { 
          action: 'ask_ai', 
          label: '询问AI', 
          icon: MessageCircle, 
          shortcut: 'A' 
        },
        { 
          action: 'enhance', 
          label: '智能扩展', 
          icon: Zap, 
          shortcut: 'X' 
        },
        { 
          action: 'summarize', 
          label: '生成摘要', 
          icon: Flag, 
          shortcut: 'R' 
        }
      ]
    },
    {
      category: '分享',
      items: [
        { 
          action: 'share', 
          label: '分享节点', 
          icon: Share2, 
          shortcut: 'Ctrl+S' 
        }
      ]
    },
    {
      category: '危险操作',
      items: [
        { 
          action: 'delete', 
          label: '删除节点', 
          icon: Trash2, 
          shortcut: 'Del',
          danger: true
        }
      ]
    }
  ]

  const handleItemClick = (action: string) => {
    onAction(action, nodeId)
    onClose()
  }

  const getActionShortcut = (action: string): string => {
    const shortcuts: Record<string, string> = {
      'view': 'Enter',
      'edit': 'E',
      'copy_content': 'Ctrl+C',
      'star': 'S',
      'create_link': 'L',
      'focus': 'F',
      'hide': 'H',
      'ask_ai': 'A',
      'enhance': 'X',
      'summarize': 'R',
      'share': 'Ctrl+S',
      'delete': 'Del'
    }
    return shortcuts[action] || ''
  }

  if (!show) return null

  return (
    <div
      className="fixed z-50 bg-white rounded-lg shadow-xl border border-gray-200 py-2 min-w-[220px]"
      style={{
        left: menuPosition.x,
        top: menuPosition.y
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* 节点信息头部 */}
      <div className="px-4 py-2 border-b border-gray-100 bg-gray-50 rounded-t-lg">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-medium text-gray-900">
              节点 #{nodeId}
            </div>
            <div className="text-xs text-gray-500">
              {nodeType} • 权重: {attentionWeight.toFixed(1)}
            </div>
          </div>
          <MoreHorizontal className="w-4 h-4 text-gray-400" />
        </div>
        <div className="text-xs text-gray-600 mt-1 truncate max-w-[180px]">
          {nodeContent.length > 30 ? nodeContent.substring(0, 30) + '...' : nodeContent}
        </div>
      </div>

      {/* 菜单项目 */}
      <div className="py-2">
        {menuItems.map((category, categoryIndex) => (
          <div key={category.category}>
            {categoryIndex > 0 && <div className="border-t border-gray-100 my-1" />}
            <div className="px-2 py-1">
              <div className="text-xs font-medium text-gray-500 px-2 mb-1">
                {category.category}
              </div>
              {category.items.map((item) => {
                const Icon = item.icon
                const shortcut = getActionShortcut(item.action)
                
                return (
                  <button
                    key={item.action}
                    onClick={() => handleItemClick(item.action)}
                    className={`w-full flex items-center justify-between px-3 py-2 text-sm rounded-md transition-colors ${
                      item.danger
                        ? 'text-red-600 hover:bg-red-50'
                        : item.active
                        ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </div>
                    {shortcut && (
                      <span className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                        {shortcut}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* 底部快捷键提示 */}
      <div className="border-t border-gray-100 px-4 py-2 bg-gray-50 rounded-b-lg">
        <div className="text-xs text-gray-500">
          按 ESC 关闭菜单
        </div>
      </div>
    </div>
  )
}
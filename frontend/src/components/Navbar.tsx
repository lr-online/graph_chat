import { useState } from 'react'
import { useAuthStore } from '../stores/authStore'
import { LogOut, User, Trash2, ChevronDown } from 'lucide-react'

interface NavbarProps {
  onClearGraph?: () => void
  graphEmpty?: boolean
}

export default function Navbar({ onClearGraph, graphEmpty = false }: NavbarProps) {
  const { user, logout } = useAuthStore()
  const [showMenu, setShowMenu] = useState(false)

  return (
    <nav className="bg-white border-b border-gray-200 flex-shrink-0">
      <div className="px-6 py-3 flex justify-between items-center">
        <h1 className="text-xl font-bold text-gray-900">GraphChat</h1>

        <div className="relative">
          <button
            onClick={() => setShowMenu(!showMenu)}
            className="flex items-center space-x-2 text-sm text-gray-700 hover:text-gray-900 px-3 py-1.5 rounded hover:bg-gray-50"
          >
            <User size={16} />
            <span>{user?.username}</span>
            <ChevronDown size={14} />
          </button>

          {showMenu && (
            <>
              {/* 遮罩层 */}
              <div
                className="fixed inset-0 z-10"
                onClick={() => setShowMenu(false)}
              />
              
              {/* 下拉菜单 */}
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-20">
                <button
                  onClick={() => {
                    if (onClearGraph) {
                      onClearGraph()
                    }
                    setShowMenu(false)
                  }}
                  disabled={graphEmpty}
                  className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center space-x-2"
                >
                  <Trash2 size={14} />
                  <span>清除图谱</span>
                </button>
                
                <div className="border-t border-gray-100 my-1"></div>
                
                <button
                  onClick={() => {
                    logout()
                    setShowMenu(false)
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 flex items-center space-x-2"
                >
                  <LogOut size={14} />
                  <span>登出</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </nav>
  )
}

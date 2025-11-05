import React from 'react';
import { User, ChevronDown, Trash2, LogOut } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useGraphStore } from '@/stores/graphStore';
import { toast } from 'react-hot-toast';

export const Header: React.FC = () => {
  const { user, logout } = useAuthStore();
  const { clearGraph, nodes } = useGraphStore();
  const [showMenu, setShowMenu] = React.useState(false);
  const [showClearConfirm, setShowClearConfirm] = React.useState(false);

  const handleClearGraph = async () => {
    setShowClearConfirm(false);
    setShowMenu(false);
    
    try {
      await clearGraph();
      toast.success('图谱已清空');
    } catch (error) {
      toast.error('清空失败，请重试');
    }
  };

  return (
    <>
      <header className="flex-shrink-0" style={{ 
        background: 'rgba(14, 17, 23, 0.95)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
      }}>
        <div className="flex items-center justify-between h-14 px-6">
          {/* Logo和标题 */}
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{
              background: 'linear-gradient(135deg, #3DDC97 0%, #4B9EFF 100%)'
            }}>
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h1 className="text-lg font-semibold" style={{ 
              color: '#E0E0E0',
              fontFamily: 'Inter, Noto Sans, sans-serif',
              letterSpacing: '0.4px'
            }}>
              GraphChat
            </h1>
          </div>
          
          {/* 用户信息 */}
          <div className="relative">
            <button 
              onClick={() => setShowMenu(!showMenu)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all duration-200 hover:bg-white/5"
            >
              <User className="w-4 h-4" style={{ color: 'rgba(224, 224, 224, 0.6)' }} />
              <span className="text-sm" style={{ 
                color: 'rgba(224, 224, 224, 0.8)',
                fontFamily: 'Inter, Noto Sans, sans-serif'
              }}>
                {user?.username || 'Guest'}
              </span>
              <ChevronDown className="w-4 h-4" style={{ color: 'rgba(224, 224, 224, 0.5)' }} />
            </button>
            
            {/* 下拉菜单 */}
            {showMenu && (
              <div className="absolute right-0 mt-2 w-52 rounded-lg shadow-xl backdrop-blur-xl z-50" style={{
                background: 'rgba(20, 24, 31, 0.95)',
                border: '1px solid rgba(255, 255, 255, 0.1)'
              }}>
                <div className="py-1">
                  <div className="px-4 py-2" style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)' }}>
                    <p className="text-xs" style={{ color: 'rgba(224, 224, 224, 0.5)' }}>当前用户</p>
                    <p className="text-sm mt-1" style={{ color: '#E0E0E0' }}>{user?.username}</p>
                    <p className="text-xs mt-1" style={{ color: 'rgba(224, 224, 224, 0.4)' }}>
                      {nodes.length} 个节点
                    </p>
                  </div>
                  
                  {/* 清空图谱 */}
                  <button
                    onClick={() => {
                      setShowMenu(false);
                      setShowClearConfirm(true);
                    }}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-white/5 transition-colors flex items-center gap-2"
                    style={{ color: 'rgba(224, 224, 224, 0.8)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                    清空图谱
                  </button>
                  
                  {/* 退出登录 */}
                  <button
                    onClick={() => {
                      logout();
                      setShowMenu(false);
                    }}
                    className="w-full text-left px-4 py-2 text-sm hover:bg-white/5 transition-colors flex items-center gap-2"
                    style={{ color: 'rgba(224, 224, 224, 0.8)' }}
                  >
                    <LogOut className="w-4 h-4" />
                    退出登录
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 清空确认对话框 */}
      {showClearConfirm && (
        <div className="fixed inset-0 flex items-center justify-center z-50" style={{ background: 'rgba(0, 0, 0, 0.6)' }}>
          <div className="w-full max-w-md mx-4 rounded-xl p-6 backdrop-blur-xl" style={{
            background: 'rgba(20, 24, 31, 0.98)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5)'
          }}>
            <div className="flex items-start gap-4 mb-6">
              <div className="p-3 rounded-lg" style={{ background: 'rgba(239, 68, 68, 0.15)' }}>
                <Trash2 className="w-6 h-6" style={{ color: '#EF4444' }} />
              </div>
              <div>
                <h3 className="text-lg font-semibold mb-2" style={{ color: '#E0E0E0' }}>
                  清空思维图谱？
                </h3>
                <p className="text-sm" style={{ color: 'rgba(224, 224, 224, 0.6)' }}>
                  这将删除你的所有节点和连接。此操作不可恢复，请谨慎操作。
                </p>
                <p className="text-xs mt-2" style={{ color: 'rgba(239, 68, 68, 0.8)' }}>
                  当前有 {nodes.length} 个节点将被删除
                </p>
              </div>
            </div>
            
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200"
                style={{
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: 'rgba(224, 224, 224, 0.8)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)'}
              >
                取消
              </button>
              <button
                onClick={handleClearGraph}
                className="px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200"
                style={{
                  background: '#EF4444',
                  color: '#FFFFFF',
                  border: 'none'
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = '#DC2626'}
                onMouseLeave={(e) => e.currentTarget.style.background = '#EF4444'}
              >
                确认清空
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

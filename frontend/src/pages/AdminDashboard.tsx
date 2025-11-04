import { useState, useEffect } from 'react'
import { useAuthStore } from '../stores/authStore'
import { api } from '../services/api'
import { 
  BarChart3, 
  Users, 
  Activity, 
  Database,
  TrendingUp,
  Clock,
  Shield,
  AlertCircle
} from 'lucide-react'

interface DashboardStats {
  users: {
    total: number
    active_7d: number
    growth_rate: number
  }
  graphs: {
    total_nodes: number
    total_edges: number
    avg_nodes_per_user: number
    avg_graph_depth: number
  }
  attention: {
    total_logs: number
    logs_24h: number
    engagement_rate: number
  }
  hot_topics: Array<{
    topic: string
    count: number
  }>
  last_updated: string
}

interface SystemHealth {
  database: string
  timestamp: string
  status: string
  performance: {
    avg_response_time: string
    active_connections: number
    memory_usage: string
    cpu_usage: string
  }
}

export default function AdminDashboard() {
  const { user } = useAuthStore()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [health, setHealth] = useState<SystemHealth | null>(null)
  const [users, setUsers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (user?.role !== 'admin') {
      setError('需要管理员权限')
      setLoading(false)
      return
    }

    loadDashboardData()
  }, [user])

  const loadDashboardData = async () => {
    try {
      setLoading(true)
      
      // 并行加载数据
      const [statsRes, healthRes, usersRes] = await Promise.all([
        api.get('/admin/dashboard/stats'),
        api.get('/admin/system/health'),
        api.get('/admin/users?limit=10')
      ])

      setStats(statsRes.data)
      setHealth(healthRes.data)
      setUsers(usersRes.data)
    } catch (err: any) {
      setError(err.response?.data?.detail || '加载数据失败')
    } finally {
      setLoading(false)
    }
  }

  if (user?.role !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">权限不足</h2>
          <p className="text-gray-600">您需要管理员权限才能访问此页面</p>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-semibold text-gray-900 mb-2">加载失败</h2>
          <p className="text-gray-600 mb-4">{error}</p>
          <button
            onClick={loadDashboardData}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            重试
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full bg-gray-50 overflow-auto">
      <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8">
        {/* 页面标题 */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">管理后台</h1>
          <p className="mt-2 text-gray-600">系统概览和用户管理</p>
        </div>

        {/* 系统健康状态 */}
        {health && (
          <div className="mb-8">
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900">系统健康</h2>
                <div className={`px-3 py-1 rounded-full text-sm font-medium ${
                  health.status === 'healthy' 
                    ? 'bg-green-100 text-green-800' 
                    : 'bg-red-100 text-red-800'
                }`}>
                  {health.status === 'healthy' ? '正常' : '异常'}
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="text-center">
                  <div className="text-2xl font-bold text-blue-600">{health.performance.active_connections}</div>
                  <div className="text-sm text-gray-600">活跃连接</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-green-600">{health.performance.cpu_usage}</div>
                  <div className="text-sm text-gray-600">CPU使用率</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-purple-600">{health.performance.memory_usage}</div>
                  <div className="text-sm text-gray-600">内存使用率</div>
                </div>
                <div className="text-center">
                  <div className="text-2xl font-bold text-orange-600">{health.performance.avg_response_time}</div>
                  <div className="text-sm text-gray-600">平均响应时间</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 统计卡片 */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <Users className="h-8 w-8 text-blue-600" />
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">总用户数</dt>
                    <dd className="text-lg font-medium text-gray-900">{stats.users.total}</dd>
                  </dl>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex items-center text-sm">
                  <TrendingUp className="flex-shrink-0 h-4 w-4 text-green-500" />
                  <span className="ml-1 text-green-600">+{stats.users.growth_rate}%</span>
                  <span className="ml-1 text-gray-500">过去7天</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <Database className="h-8 w-8 text-green-600" />
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">图谱节点</dt>
                    <dd className="text-lg font-medium text-gray-900">{stats.graphs.total_nodes}</dd>
                  </dl>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex items-center text-sm">
                  <BarChart3 className="flex-shrink-0 h-4 w-4 text-blue-500" />
                  <span className="ml-1 text-gray-600">平均每用户 {stats.graphs.avg_nodes_per_user} 个节点</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <Activity className="h-8 w-8 text-purple-600" />
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">注意力日志</dt>
                    <dd className="text-lg font-medium text-gray-900">{stats.attention.total_logs}</dd>
                  </dl>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex items-center text-sm">
                  <Clock className="flex-shrink-0 h-4 w-4 text-orange-500" />
                  <span className="ml-1 text-gray-600">24小时内 {stats.attention.logs_24h} 条</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <Shield className="h-8 w-8 text-orange-600" />
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">活跃用户</dt>
                    <dd className="text-lg font-medium text-gray-900">{stats.users.active_7d}</dd>
                  </dl>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex items-center text-sm">
                  <span className="text-gray-600">过去7天内活跃</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 用户列表和热门话题 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* 最近用户 */}
          <div className="bg-white shadow rounded-lg">
            <div className="px-4 py-5 sm:p-6">
              <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">最近用户</h3>
              <div className="space-y-3">
                {users.map((user) => (
                  <div key={user.id} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-b-0">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 h-8 w-8">
                        <div className="h-8 w-8 rounded-full bg-blue-100 flex items-center justify-center">
                          <span className="text-sm font-medium text-blue-600">
                            {user.username.charAt(0).toUpperCase()}
                          </span>
                        </div>
                      </div>
                      <div className="ml-3">
                        <p className="text-sm font-medium text-gray-900">{user.username}</p>
                        <p className="text-sm text-gray-500">
                          {user.stats.nodes} 个节点 • {user.stats.edges} 条边
                        </p>
                      </div>
                    </div>
                    <div className="text-sm text-gray-500">
                      {user.role === 'admin' ? '管理员' : '用户'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 热门话题 */}
          {stats?.hot_topics && stats.hot_topics.length > 0 && (
            <div className="bg-white shadow rounded-lg">
              <div className="px-4 py-5 sm:p-6">
                <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4">热门话题</h3>
                <div className="space-y-2">
                  {stats.hot_topics.map((topic, index) => (
                    <div key={topic.topic} className="flex items-center justify-between">
                      <div className="flex items-center">
                        <span className="text-sm font-medium text-gray-500 w-6">#{index + 1}</span>
                        <span className="text-sm text-gray-900">{topic.topic}</span>
                      </div>
                      <span className="text-sm text-gray-500">{topic.count} 次</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
// 用户复盘视图组件
// 提供时间轴、热力图、注意力分析等功能

import React from 'react'
import { Calendar, TrendingUp, Eye, Activity, Clock, Target, BarChart3 } from "lucide-react"
import { AttentionHeatmap } from "./AttentionHeatmap"

export function UserReview() {
  return (
    <div className="h-full p-4 bg-white overflow-auto">
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-gray-900 mb-2">用户复盘分析</h2>
        <p className="text-gray-600">查看您的交互模式和注意力分布</p>
      </div>

      {/* 时间轴分析 */}
      <div className="mb-6">
        <h3 className="text-lg font-medium text-gray-900 mb-3 flex items-center gap-2">
          <Calendar className="w-5 h-5" />
          交互时间轴
        </h3>
        <div className="bg-gray-50 rounded-lg p-4 h-32 flex items-center justify-center text-gray-500">
          时间轴分析功能开发中...
        </div>
      </div>

      {/* 注意力热力图 */}
      <div className="mb-6">
        <h3 className="text-lg font-medium text-gray-900 mb-3 flex items-center gap-2">
          <Target className="w-5 h-5" />
          注意力热力图
        </h3>
        <div className="bg-gray-50 rounded-lg p-4 h-48">
          <AttentionHeatmap />
        </div>
      </div>

      {/* 统计概览 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-blue-50 rounded-lg p-4 text-center">
          <div className="text-2xl font-bold text-blue-600 mb-1">0</div>
          <div className="text-sm text-blue-800">交互次数</div>
        </div>
        <div className="bg-green-50 rounded-lg p-4 text-center">
          <div className="text-2xl font-bold text-green-600 mb-1">0h</div>
          <div className="text-sm text-green-800">使用时长</div>
        </div>
        <div className="bg-purple-50 rounded-lg p-4 text-center">
          <div className="text-2xl font-bold text-purple-600 mb-1">0</div>
          <div className="text-sm text-purple-800">专注度评分</div>
        </div>
        <div className="bg-orange-50 rounded-lg p-4 text-center">
          <div className="text-2xl font-bold text-orange-600 mb-1">0</div>
          <div className="text-sm text-orange-800">效率提升</div>
        </div>
      </div>
    </div>
  )
}
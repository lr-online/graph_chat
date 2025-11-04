#!/bin/bash

# GraphChat 开发环境启动脚本

set -e

echo "🚀 启动 GraphChat 开发环境..."

# 检查Docker是否安装
if ! command -v docker &> /dev/null; then
    echo "❌ Docker 未安装，请先安装 Docker"
    exit 1
fi

if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose 未安装，请先安装 Docker Compose"
    exit 1
fi

# 创建网络
echo "📡 创建 Docker 网络..."
docker network create graphchat-network 2>/dev/null || true

# 启动数据库和缓存服务
echo "💾 启动数据库和缓存服务..."
docker-compose up -d postgres redis

# 等待数据库启动
echo "⏳ 等待数据库启动..."
sleep 5

# 初始化数据库
echo "🗄️  初始化数据库..."
cd backend
if [ -d "alembic" ]; then
    # 创建初始迁移
    alembic revision --autogenerate -m "init"
    # 应用迁移
    alembic upgrade head
    echo "✅ 数据库初始化完成"
else
    echo "⚠️  Alembic 未找到，请手动设置数据库"
fi
cd ..

# 启动后端服务
echo "🔧 启动后端服务..."
docker-compose up -d backend

# 启动前端服务（开发模式）
echo "🎨 启动前端服务..."
cd frontend
npm install
npm run dev &
cd ..

echo ""
echo "✨ 开发环境启动完成！"
echo ""
echo "📍 服务地址："
echo "   前端开发服务器: http://localhost:3000"
echo "   后端 API 文档: http://localhost:8000/api/v1/docs"
echo "   PostgreSQL: localhost:5432"
echo "   Redis: localhost:6379"
echo ""
echo "💡 提示："
echo "   - 使用 Ctrl+C 停止所有服务"
echo "   - 使用 docker-compose logs 查看日志"
echo "   - 使用 docker-compose down 清理服务"
echo ""

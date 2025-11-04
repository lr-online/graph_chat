#!/bin/bash

# GraphChat 生产环境启动脚本

set -e

echo "🚀 启动 GraphChat 生产环境..."

# 检查 Docker 是否安装
if ! command -v docker &> /dev/null; then
    echo "❌ Docker 未安装"
    exit 1
fi

if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose 未安装"
    exit 1
fi

# 创建网络
echo "📡 创建 Docker 网络..."
docker network create graphchat-network 2>/dev/null || true

# 构建并启动所有服务
echo "🏗️  构建并启动所有服务..."
docker-compose -f docker-compose.yml up -d --build

echo ""
echo "✨ 生产环境启动完成！"
echo ""
echo "📍 服务地址："
echo "   前端: http://localhost:3000"
echo "   后端 API: http://localhost:8000"
echo ""
echo "💡 提示："
echo "   - 使用 docker-compose logs 查看日志"
echo "   - 使用 docker-compose down 停止所有服务"
echo ""

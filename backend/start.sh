#!/bin/bash

# 启动 GraphChat 后端服务

# 确保虚拟环境存在
if [ ! -d "../.venv" ]; then
    echo "错误: 虚拟环境不存在，请先运行 uv venv"
    exit 1
fi

# 激活虚拟环境
source ../.venv/bin/activate

# 设置 PYTHONPATH
export PYTHONPATH="${PYTHONPATH}:$(pwd)"

# 启动服务器
echo "启动 GraphChat 后端服务器..."
echo "API 文档: http://localhost:8000/api/v1/docs"
echo "按 Ctrl+C 停止服务"
echo ""

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

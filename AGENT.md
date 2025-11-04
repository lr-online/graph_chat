# GraphChat 项目 Agent 配置

## 项目概述

GraphChat 是一个基于图谱的可视化对话系统，支持用户通过图形界面进行知识图谱的构建、编辑和AI对话交互。系统采用前后端分离架构，后端使用 FastAPI + SQLAlchemy，前端使用 React + TypeScript。

## 技术栈

### 后端
- **框架**: FastAPI (Python)
- **数据库**: PostgreSQL + SQLAlchemy
- **缓存**: Redis
- **认证**: JWT + bcrypt
- **迁移**: Alembic
- **包管理**: uv

### 前端
- **框架**: React + TypeScript
- **构建工具**: Vite
- **样式**: Tailwind CSS
- **状态管理**: Zustand
- **HTTP客户端**: Axios

### 基础设施
- **容器化**: Docker + Docker Compose
- **版本控制**: Git

## 项目结构

```
graph_chat/
├── backend/                 # 后端代码
│   ├── app/
│   │   ├── api/v1/         # API路由
│   │   ├── core/           # 核心功能（配置、安全等）
│   │   ├── models/         # 数据模型
│   │   ├── schemas/        # Pydantic模型
│   │   └── services/       # 业务逻辑
│   ├── alembic/            # 数据库迁移
│   └── Dockerfile
├── frontend/                # 前端代码
│   ├── src/
│   │   ├── components/     # React组件
│   │   ├── pages/          # 页面组件
│   │   ├── services/       # API服务
│   │   ├── stores/         # 状态管理
│   │   └── types/          # TypeScript类型
│   └── Dockerfile
├── scripts/                 # 部署脚本
├── docker-compose.yml       # Docker编排
└── pyproject.toml          # Python项目配置
```

## 核心功能

1. **用户认证**: 注册、登录、JWT令牌管理
2. **图谱管理**: 创建、编辑、删除节点和边
3. **AI对话**: 基于图谱上下文的智能对话
4. **可视化**: 交互式图谱展示和编辑

## 开发环境设置

### 环境要求
- Python 3.12+
- Node.js 18+
- Docker & Docker Compose
- uv (Python包管理器)

### 快速启动

```bash
# 克隆项目
git clone <repository-url>
cd graph_chat

# 启动开发环境
./scripts/dev.sh
```

### 服务端口
- 前端开发服务器: http://localhost:3000
- 后端API: http://localhost:8000
- API文档: http://localhost:8000/api/v1/docs
- PostgreSQL: localhost:5432
- Redis: localhost:6379

## Agent 指令

### 回复语言
**必须永远使用中文回复**，无论用户使用什么语言提问，都要用中文回答。

### 代码规范
- 遵循 PEP 8 Python 代码规范
- 使用 TypeScript 严格模式
- 提交前运行代码格式化和 lint 检查

### 开发原则
- 优先使用现有代码结构和模式
- 保持前后端API接口的一致性
- 注重错误处理和用户体验
- 编写清晰的提交信息

### 数据库操作
- 使用 Alembic 进行数据库迁移
- 遵循 SQLAlchemy ORM 最佳实践
- 注意外键约束和数据完整性

### API 设计
- RESTful API 设计原则
- 使用 Pydantic 进行数据验证
- 统一的错误响应格式
- 完整的 API 文档

## 常见问题

### 数据库连接问题
检查 Docker 容器状态：
```bash
docker-compose ps
```

### 前端代理错误
确保后端服务正在运行：
```bash
curl http://localhost:8000/api/v1/docs
```

### 依赖安装问题
使用 uv 重新安装依赖：
```bash
cd backend && uv sync
cd ../frontend && npm install
```

## 贡献指南

1. Fork 项目
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交更改 (`git commit -m 'Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 创建 Pull Request

## 许可证

本项目采用 MIT 许可证。
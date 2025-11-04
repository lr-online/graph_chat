"""
GraphChat Backend - FastAPI Application
Main entry point for the application
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from app.api.v1 import auth, graph, ai, ws, attention, admin
from app.core.config import settings

# 创建FastAPI应用实例
app = FastAPI(
    title="GraphChat API",
    description="API for GraphChat - 网状思维图谱AI助手",
    version="0.1.0",
    openapi_url="/api/v1/openapi.json",
    docs_url="/api/v1/docs",
    redoc_url="/api/v1/redoc",
)

# 配置CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_HOSTS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
app.include_router(auth.router, prefix="/api/v1/auth", tags=["authentication"])
app.include_router(graph.router, prefix="/api/v1/graph", tags=["graph"])
app.include_router(ai.router, prefix="/api/v1/ai", tags=["ai"])
app.include_router(ws.router, prefix="/api/v1/ws", tags=["websocket"])
app.include_router(attention.router, prefix="/api/v1/attention", tags=["attention"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["admin"])

@app.get("/")
async def root():
    """根路径，返回API基本信息"""
    return {
        "message": "GraphChat API",
        "version": "0.1.0",
        "status": "running"
    }

@app.get("/health")
async def health_check():
    """健康检查接口"""
    return {"status": "healthy"}

if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info"
    )

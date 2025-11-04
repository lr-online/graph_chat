"""
注意力轨迹API路由
记录和分析用户操作轨迹
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime, timedelta
from app.database import get_db
from app.models.user import User
from app.models.attention_log import AttentionLog
from app.api.v1.auth import get_current_user

router = APIRouter()


class LogAttentionRequest(BaseModel):
    """记录注意力请求"""
    node_id: int = Field(..., description="节点ID")
    action_type: str = Field(..., description="操作类型：click/drag/expand/collapse/edit")
    action_data: Optional[str] = Field(None, description="操作数据（JSON字符串）")


class AttentionLogResponse(BaseModel):
    """注意力日志响应"""
    id: int
    user_id: int
    node_id: int
    action_type: str
    action_data: Optional[str]
    timestamp: datetime
    
    class Config:
        from_attributes = True


@router.post("/log", response_model=AttentionLogResponse)
async def log_attention(
    log_request: LogAttentionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    记录用户注意力轨迹
    
    Args:
        log_request: 注意力日志数据
        db: 数据库会话
        current_user: 当前登录用户
        
    Returns:
        AttentionLogResponse: 创建的日志记录
    """
    attention_log = AttentionLog(
        user_id=current_user.id,
        node_id=log_request.node_id,
        action_type=log_request.action_type,
        action_data=log_request.action_data
    )
    db.add(attention_log)
    db.commit()
    db.refresh(attention_log)
    return attention_log


@router.get("/recent", response_model=List[AttentionLogResponse])
async def get_recent_attention(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取最近的注意力轨迹
    
    Args:
        limit: 返回数量限制
        db: 数据库会话
        current_user: 当前登录用户
        
    Returns:
        List[AttentionLogResponse]: 注意力日志列表
    """
    logs = db.query(AttentionLog).filter(
        AttentionLog.user_id == current_user.id
    ).order_by(AttentionLog.timestamp.desc()).limit(limit).all()
    return logs


@router.get("/hot-nodes")
async def get_hot_nodes(
    days: int = 7,
    limit: int = 10,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取热门节点（基于注意力分析）
    
    Args:
        days: 统计天数
        limit: 返回数量限制
        db: 数据库会话
        current_user: 当前登录用户
        
    Returns:
        list: 热门节点列表（按注意力次数排序）
    """
    from sqlalchemy import func
    
    since_date = datetime.utcnow() - timedelta(days=days)
    
    # 统计每个节点的注意力次数
    hot_nodes = db.query(
        AttentionLog.node_id,
        func.count(AttentionLog.id).label('attention_count')
    ).filter(
        AttentionLog.user_id == current_user.id,
        AttentionLog.timestamp >= since_date
    ).group_by(
        AttentionLog.node_id
    ).order_by(
        func.count(AttentionLog.id).desc()
    ).limit(limit).all()
    
    # 返回节点ID和注意力次数
    return [
        {
            "node_id": node_id,
            "attention_count": count
        }
        for node_id, count in hot_nodes
    ]
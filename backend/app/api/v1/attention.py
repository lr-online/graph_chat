"""
注意力追踪API
处理用户行为记录和注意力权重管理
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models.user import User
from app.models.node import Node
from app.models.attention_log import AttentionLog
from app.models.attention_weight import AttentionWeight
from app.api.v1.auth import get_current_user
from app.schemas.attention import AttentionLogCreate, AttentionLogResponse, AttentionWeightUpdate, AttentionWeightsResponse
from datetime import datetime, timedelta
import json

router = APIRouter()


# 注意力行为类型权重映射
ACTION_WEIGHTS = {
    "click": 1.0,      # 点击
    "hover": 0.3,      # 悬停
    "focus": 0.8,      # 聚焦
    "expand": 0.5,     # 展开
    "collapse": 0.2,   # 折叠
    "edit": 1.5,       # 编辑
    "drag": 0.4,       # 拖拽
    "lock": 1.2,       # 标记重要
    "search_result": 0.6,  # 搜索结果
}


@router.post("/log", response_model=AttentionLogResponse)
async def log_attention_action(
    log_data: AttentionLogCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    记录用户注意力行为
    
    Args:
        log_data: 包含node_id, action_type, action_data等
        current_user: 当前用户
        db: 数据库会话
    """
    
    # 验证节点是否存在且属于当前用户
    node = db.query(Node).filter(
        Node.id == log_data.node_id,
        Node.user_id == current_user.id
    ).first()
    
    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")
    
    # 创建注意力日志记录
    attention_log = AttentionLog(
        user_id=current_user.id,
        node_id=log_data.node_id,
        action_type=log_data.action_type,
        action_data=json.dumps(log_data.action_data) if log_data.action_data else None
    )
    
    db.add(attention_log)
    db.flush()  # 获取ID但不提交
    
    # 更新注意力权重
    weight_delta = ACTION_WEIGHTS.get(log_data.action_type, 0.5)
    await update_attention_weight(
        user_id=current_user.id,
        node_id=log_data.node_id,
        weight_delta=weight_delta,
        db=db
    )
    
    db.commit()
    db.refresh(attention_log)
    
    return AttentionLogResponse(
        id=attention_log.id,
        node_id=attention_log.node_id,
        action_type=attention_log.action_type,
        timestamp=attention_log.timestamp.isoformat()
    )


@router.get("/weights/{node_id}", response_model=AttentionWeightsResponse)
async def get_node_attention_weight(
    node_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取指定节点的注意力权重
    """
    
    # 验证节点是否存在且属于当前用户
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()
    
    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")
    
    # 获取注意力权重
    weight_record = db.query(AttentionWeight).filter(
        AttentionWeight.user_id == current_user.id,
        AttentionWeight.node_id == node_id
    ).first()
    
    return AttentionWeightsResponse(
        node_id=node_id,
        weight=weight_record.weight if weight_record else 0.0,
        last_updated=weight_record.last_updated.isoformat() if weight_record else None
    )


@router.get("/weights/all", response_model=List[AttentionWeightsResponse])
async def get_all_attention_weights(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取当前用户所有节点的注意力权重
    """
    
    weight_records = db.query(AttentionWeight).filter(
        AttentionWeight.user_id == current_user.id
    ).all()
    
    return [
        AttentionWeightsResponse(
            node_id=w.node_id,
            weight=w.weight,
            last_updated=w.last_updated.isoformat()
        )
        for w in weight_records
    ]


@router.get("/hot-nodes", response_model=List[AttentionWeightsResponse])
async def get_hot_nodes(
    limit: int = 10,
    time_window_hours: int = 24,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取最近的热门节点（高注意力节点）
    """
    
    # 计算时间范围
    since_time = datetime.utcnow() - timedelta(hours=time_window_hours)
    
    # 查询最近的注意力日志，按节点聚合
    hot_nodes = db.query(
        AttentionLog.node_id,
        AttentionLog.action_type,
        db.func.count().label('action_count')
    ).filter(
        AttentionLog.user_id == current_user.id,
        AttentionLog.timestamp >= since_time
    ).group_by(
        AttentionLog.node_id,
        AttentionLog.action_type
    ).order_by(
        db.func.count().desc()
    ).limit(limit).all()
    
    # 获取对应的权重信息
    node_ids = [node[0] for node in hot_nodes]
    
    weight_records = db.query(AttentionWeight).filter(
        AttentionWeight.user_id == current_user.id,
        AttentionWeight.node_id.in_(node_ids)
    ).all()
    
    weight_map = {w.node_id: w.weight for w in weight_records}
    
    return [
        AttentionWeightsResponse(
            node_id=node_id,
            weight=weight_map.get(node_id, 0.0),
            last_updated=None  # 这个API不返回更新时间
        )
        for node_id in node_ids
    ]


@router.post("/weights/bulk-update", response_model=dict)
async def bulk_update_attention_weights(
    updates: List[AttentionWeightUpdate],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    批量更新注意力权重
    """
    
    updated_count = 0
    
    for update in updates:
        await update_attention_weight(
            user_id=current_user.id,
            node_id=update.node_id,
            weight_delta=update.weight_delta,
            db=db
        )
        updated_count += 1
    
    db.commit()
    
    return {
        "message": f"成功更新 {updated_count} 个节点的注意力权重",
        "updated_count": updated_count
    }


async def update_attention_weight(
    user_id: int,
    node_id: int,
    weight_delta: float,
    db: Session
):
    """
    内部函数：更新注意力权重
    
    Args:
        user_id: 用户ID
        node_id: 节点ID
        weight_delta: 权重变化量
        db: 数据库会话
    """
    
    # 查找现有权重记录
    weight_record = db.query(AttentionWeight).filter(
        AttentionWeight.user_id == user_id,
        AttentionWeight.node_id == node_id
    ).first()
    
    if weight_record:
        # 更新现有记录
        new_weight = max(0.0, weight_record.weight + weight_delta)  # 不小于0
        weight_record.weight = new_weight
        weight_record.last_updated = datetime.utcnow()
    else:
        # 创建新记录
        weight_record = AttentionWeight(
            user_id=user_id,
            node_id=node_id,
            weight=max(0.0, weight_delta),  # 不小于0
            last_updated=datetime.utcnow()
        )
        db.add(weight_record)
    
    db.flush()  # 刷新但不提交


@router.get("/analytics/daily", response_model=dict)
async def get_daily_attention_analytics(
    days: int = 7,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取每日注意力分析数据
    """
    
    since_time = datetime.utcnow() - timedelta(days=days)
    
    # 按日期和操作类型聚合数据
    daily_stats = db.query(
        db.func.date(AttentionLog.timestamp).label('date'),
        AttentionLog.action_type,
        db.func.count().label('count')
    ).filter(
        AttentionLog.user_id == current_user.id,
        AttentionLog.timestamp >= since_time
    ).group_by(
        db.func.date(AttentionLog.timestamp),
        AttentionLog.action_type
    ).order_by('date').all()
    
    # 转换结果
    result = {}
    for stat in daily_stats:
        date_str = stat.date.strftime('%Y-%m-%d')
        if date_str not in result:
            result[date_str] = {}
        result[date_str][stat.action_type] = stat.count
    
    return {
        "days": days,
        "data": result
    }
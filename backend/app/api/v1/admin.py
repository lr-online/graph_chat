"""
管理后台API
提供用户管理、系统统计、数据分析等功能
"""

import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, and_, or_
from typing import List, Optional, Dict, Any
from datetime import datetime, timedelta
from app.database import get_db
from app.models.user import User
from app.models.node import Node
from app.models.edge import Edge
from app.models.attention_log import AttentionLog
from app.models.attention_weight import AttentionWeight
from app.models.admin_log import AdminLog
from app.models.graph_compression_log import GraphCompressionLog
from app.api.v1.auth import get_current_user
import json

router = APIRouter()


def require_admin(current_user: User = Depends(get_current_user)):
    """检查用户是否为管理员"""
    if not current_user.is_admin():
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return current_user


@router.get("/dashboard/stats")
async def get_dashboard_stats(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取系统仪表盘统计信息"""
    
    # 用户统计
    total_users = db.query(User).count()
    active_users_7d = db.query(User).filter(
        User.id.in_(
            db.query(Node.user_id).filter(
                Node.created_at >= datetime.utcnow() - timedelta(days=7)
            ).distinct()
        )
    ).count()
    
    # 图谱统计
    total_nodes = db.query(Node).count()
    total_edges = db.query(Edge).count()
    avg_nodes_per_user = db.query(func.avg(Node.user_id.distinct())).scalar() or 0
    
    # 注意力统计
    total_attention_logs = db.query(AttentionLog).count()
    attention_logs_24h = db.query(AttentionLog).filter(
        AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=1)
    ).count()
    
    # 图谱深度分析
    depth_stats = db.query(
        Node.user_id,
        func.max(Node.id).label('max_node_id')
    ).group_by(Node.user_id).all()
    
    avg_graph_depth = len(depth_stats) / total_users if total_users > 0 else 0
    
    # 热门话题分析
    recent_nodes = db.query(Node).filter(
        Node.created_at >= datetime.utcnow() - timedelta(days=7)
    ).all()
    
    hot_topics = []
    if recent_nodes:
        from collections import Counter
        import re
        
        all_text = " ".join([node.content for node in recent_nodes])
        words = re.findall(r'\b[a-zA-Z]{3,}\b', all_text.lower())
        word_counts = Counter(words)
        
        # 过滤停用词
        stop_words = {'this', 'that', 'with', 'have', 'will', 'from', 'they', 'know', 'want', 'been', 'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long', 'make', 'many', 'over', 'such', 'take', 'than', 'them', 'well', 'were'}
        filtered_words = {word: count for word, count in word_counts.items() if word not in stop_words}
        
        hot_topics = [
            {"topic": word, "count": count}
            for word, count in sorted(filtered_words.items(), key=lambda x: x[1], reverse=True)[:10]
        ]
    
    return {
        "users": {
            "total": total_users,
            "active_7d": active_users_7d,
            "growth_rate": round((active_users_7d / total_users * 100) if total_users > 0 else 0, 1)
        },
        "graphs": {
            "total_nodes": total_nodes,
            "total_edges": total_edges,
            "avg_nodes_per_user": round(avg_nodes_per_user, 1),
            "avg_graph_depth": round(avg_graph_depth, 1)
        },
        "attention": {
            "total_logs": total_attention_logs,
            "logs_24h": attention_logs_24h,
            "engagement_rate": round((total_attention_logs / total_nodes) if total_nodes > 0 else 0, 1)
        },
        "hot_topics": hot_topics,
        "last_updated": datetime.utcnow().isoformat()
    }


@router.get("/users", response_model=List[Dict[str, Any]])
async def get_users_list(
    page: int = 1,
    limit: int = 20,
    search: Optional[str] = None,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取用户列表"""
    
    query = db.query(User)
    
    # 搜索过滤
    if search:
        query = query.filter(User.username.contains(search))
    
    # 分页
    offset = (page - 1) * limit
    users = query.offset(offset).limit(limit).all()
    
    # 获取每个用户的统计信息
    user_list = []
    for user in users:
        # 节点统计
        node_count = db.query(Node).filter(Node.user_id == user.id).count()
        
        # 最近活跃时间
        last_activity = db.query(AttentionLog.timestamp).filter(
            AttentionLog.user_id == user.id
        ).order_by(desc(AttentionLog.timestamp)).first()
        
        # 图谱规模
        edge_count = db.query(Edge).filter(Edge.user_id == user.id).count()
        
        user_list.append({
            "id": user.id,
            "username": user.username,
            "role": user.role,
            "created_at": user.created_at.isoformat(),
            "stats": {
                "nodes": node_count,
                "edges": edge_count,
                "last_activity": last_activity[0].isoformat() if last_activity else None
            }
        })
    
    return user_list


@router.get("/users/{user_id}")
async def get_user_details(
    user_id: uuid.UUID,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取用户详细信息"""
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    
    # 用户基本统计
    node_count = db.query(Node).filter(Node.user_id == user_id).count()
    edge_count = db.query(Edge).filter(Edge.user_id == user_id).count()
    
    # 活跃度分析
    activity_7d = db.query(AttentionLog).filter(
        and_(
            AttentionLog.user_id == user_id,
            AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=7)
        )
    ).count()
    
    activity_30d = db.query(AttentionLog).filter(
        and_(
            AttentionLog.user_id == user_id,
            AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=30)
        )
    ).count()
    
    # 节点类型分布
    node_type_stats = db.query(
        Node.type,
        func.count(Node.id).label('count')
    ).filter(
        Node.user_id == user_id
    ).group_by(Node.type).all()
    
    # 最近的注意力日志
    recent_attention = db.query(AttentionLog).filter(
        AttentionLog.user_id == user_id
    ).order_by(desc(AttentionLog.timestamp)).limit(10).all()
    
    return {
        "user": {
            "id": user.id,
            "username": user.username,
            "role": user.role,
            "created_at": user.created_at.isoformat()
        },
        "stats": {
            "total_nodes": node_count,
            "total_edges": edge_count,
            "activity_7d": activity_7d,
            "activity_30d": activity_30d,
            "node_type_distribution": {node_type: count for node_type, count in node_type_stats}
        },
        "recent_attention": [
            {
                "node_id": log.node_id,
                "action_type": log.action_type,
                "timestamp": log.timestamp.isoformat(),
                "action_data": json.loads(log.action_data) if log.action_data else None
            }
            for log in recent_attention
        ]
    }


@router.get("/users/{user_id}/graph")
async def get_user_graph(
    user_id: uuid.UUID,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取用户的图谱数据（用于复盘视图）"""
    
    # 验证用户存在
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="用户不存在")
    
    # 获取节点和边
    nodes = db.query(Node).filter(Node.user_id == user_id).all()
    edges = db.query(Edge).filter(Edge.user_id == user_id).all()
    
    # 按时间排序
    nodes.sort(key=lambda x: x.created_at)
    edges.sort(key=lambda x: x.created_at)
    
    # 获取注意力权重
    attention_weights = db.query(AttentionWeight).filter(
        AttentionWeight.user_id == user_id
    ).all()
    
    weight_map = {w.node_id: w.weight for w in attention_weights}
    
    # 转换为前端格式
    graph_data = {
        "nodes": [
            {
                "id": node.id,
                "type": node.type,
                "content": node.content,
                "attention_weight": weight_map.get(node.id, 0.0),
                "created_at": node.created_at.isoformat(),
                "metadata": node.node_metadata or {}
            }
            for node in nodes
        ],
        "edges": [
            {
                "id": edge.id,
                "from_node_id": edge.from_node_id,
                "to_node_id": edge.to_node_id,
                "relation_type": edge.relation_type,
                "created_at": edge.created_at.isoformat()
            }
            for edge in edges
        ]
    }
    
    return graph_data


@router.get("/attention-logs")
async def get_attention_logs(
    user_id: Optional[uuid.UUID] = None,
    action_type: Optional[str] = None,
    days: int = 7,
    page: int = 1,
    limit: int = 50,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取注意力日志"""
    
    query = db.query(AttentionLog).filter(
        AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=days)
    )
    
    # 过滤条件
    if user_id:
        query = query.filter(AttentionLog.user_id == user_id)
    
    if action_type:
        query = query.filter(AttentionLog.action_type == action_type)
    
    # 分页
    offset = (page - 1) * limit
    logs = query.order_by(desc(AttentionLog.timestamp)).offset(offset).limit(limit).all()
    
    # 获取用户名
    user_ids = list(set(log.user_id for log in logs))
    users = db.query(User).filter(User.id.in_(user_ids)).all()
    user_map = {user.id: user.username for user in users}
    
    return [
        {
            "id": log.id,
            "user_id": log.user_id,
            "username": user_map.get(log.user_id, "Unknown"),
            "node_id": log.node_id,
            "action_type": log.action_type,
            "timestamp": log.timestamp.isoformat(),
            "action_data": json.loads(log.action_data) if log.action_data else None
        }
        for log in logs
    ]


@router.get("/system/health")
async def get_system_health(
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取系统健康状态"""
    
    # 数据库连接状态
    db_status = "healthy"
    try:
        db.execute("SELECT 1")
    except Exception:
        db_status = "unhealthy"
    
    # 用户增长趋势（最近30天）
    user_growth = []
    for i in range(30):
        date = datetime.utcnow() - timedelta(days=i)
        day_start = date.replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        
        user_count = db.query(User).filter(
            and_(User.created_at >= day_start, User.created_at < day_end)
        ).count()
        
        user_growth.append({
            "date": day_start.strftime("%Y-%m-%d"),
            "new_users": user_count
        })
    
    user_growth.reverse()
    
    # 性能指标
    performance_metrics = {
        "avg_response_time": "150ms",  # 这里应该接入实际监控系统
        "active_connections": 12,
        "memory_usage": "65%",
        "cpu_usage": "23%"
    }
    
    return {
        "database": db_status,
        "timestamp": datetime.utcnow().isoformat(),
        "user_growth": user_growth,
        "performance": performance_metrics,
        "status": "healthy" if db_status == "healthy" else "degraded"
    }


@router.post("/admin-action")
async def log_admin_action(
    action_data: Dict[str, Any],
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """记录管理员操作日志"""
    
    admin_log = AdminLog(
        admin_id=current_admin.id,
        action=action_data.get("action", ""),
        target_user_id=uuid.UUID(action_data.get("target_user_id")) if action_data.get("target_user_id") else None,
        description=action_data.get("description", "")
    )
    
    db.add(admin_log)
    db.commit()
    
    return {"message": "操作日志记录成功", "log_id": admin_log.id}


@router.get("/admin-logs")
async def get_admin_logs(
    page: int = 1,
    limit: int = 20,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db)
):
    """获取管理员操作日志"""
    
    offset = (page - 1) * limit
    logs = db.query(AdminLog).order_by(desc(AdminLog.created_at)).offset(offset).limit(limit).all()
    
    # 获取用户名
    admin_ids = list(set(log.admin_id for log in logs))
    target_ids = [log.target_user_id for log in logs if log.target_user_id]
    
    all_user_ids = list(set(admin_ids + target_ids))
    users = db.query(User).filter(User.id.in_(all_user_ids)).all()
    user_map = {user.id: user.username for user in users}
    
    return [
        {
            "id": log.id,
            "admin_username": user_map.get(log.admin_id, "Unknown"),
            "action": log.action,
            "target_user_id": log.target_user_id,
            "target_username": user_map.get(log.target_user_id) if log.target_user_id else None,
            "description": log.description,
            "created_at": log.created_at.isoformat()
        }
        for log in logs
    ]
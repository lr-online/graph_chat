"""
注意力追踪API
处理用户行为记录和注意力权重管理
"""

import uuid
import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from app.database import get_db
from app.models.user import User
from app.models.node import Node
from app.models.attention_log import AttentionLog
from app.models.attention_weight import AttentionWeight
from app.api.v1.auth import get_current_user
from app.schemas.attention import (
    AttentionLogCreate, AttentionLogResponse, AttentionWeightUpdate, AttentionWeightsResponse,
    NodeFeedbackRequest, ReasoningChainResponse, SemanticAnalysisResponse, AttentionHeatmapData, AttentionHeatmapResponse
)
from datetime import datetime, timedelta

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
        action_metadata=log_data.action_metadata,
        weight_delta=log_data.weight_delta
    )
    
    db.add(attention_log)
    db.flush()  # 获取ID但不提交
    
    # 更新注意力权重
    weight_delta = log_data.weight_delta or ACTION_WEIGHTS.get(log_data.action_type, 0.5)
    
    await update_attention_weight(
        user_id=current_user.id,
        node_id=log_data.node_id,
        weight_delta=weight_delta,
        db=db
    )
    
    db.commit()
    db.refresh(attention_log)
    
    return attention_log


@router.get("/weights/{node_id}", response_model=AttentionWeightsResponse)
async def get_node_attention_weight(
    node_id: uuid.UUID,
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
    
    if not weight_record:
        return AttentionWeightsResponse(node_id=node_id, weight=0.0, last_updated=None)

    return weight_record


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
    
    return weight_records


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
    user_id: uuid.UUID,
    node_id: uuid.UUID,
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


# ===== v0.3 新增API接口 =====

@router.post("/feedback", response_model=dict)
async def submit_node_feedback(
    feedback: NodeFeedbackRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    提交节点反馈（v0.3新增）

    允许用户对AI回复节点进行反馈，影响后续注意力权重计算
    """
    # 验证节点是否存在且属于当前用户
    node = db.query(Node).filter(
        Node.id == feedback.node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")

    # 创建反馈类型的注意力日志
    feedback_action = f"feedback_{feedback.feedback_type}"
    weight_delta = 1.0 if feedback.feedback_type == "helpful" else -0.5

    attention_log = AttentionLog(
        user_id=current_user.id,
        node_id=feedback.node_id,
        action_type=feedback_action,
        weight_delta=weight_delta,
        action_metadata={
            "feedback_type": feedback.feedback_type,
            "comment": feedback.comment,
            "node_type": node.type
        }
    )

    db.add(attention_log)

    # 更新节点注意力权重
    await update_attention_weight(
        user_id=current_user.id,
        node_id=feedback.node_id,
        weight_delta=weight_delta,
        db=db
    )

    db.commit()

    return {
        "message": "反馈提交成功",
        "node_id": feedback.node_id,
        "feedback_type": feedback.feedback_type,
        "weight_delta": weight_delta
    }


@router.get("/reasoning-chain/{node_id}", response_model=ReasoningChainResponse)
async def get_reasoning_chain(
    node_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取节点的推理链（v0.3新增）

    显示AI生成该节点时参考的来源节点和推理路径
    """
    # 验证节点是否存在且属于当前用户
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")

    # 获取推理来源节点
    source_nodes = []
    reasoning_path = []

    if node.reasoning_sources:
        # 查询来源节点详情
        source_node_objects = db.query(Node).filter(
            Node.id.in_(node.reasoning_sources),
            Node.user_id == current_user.id
        ).all()

        source_nodes = [
            {
                "id": src_node.id,
                "type": src_node.type,
                "content": src_node.get_display_content(),
                "attention_weight": src_node.attention_weight or 0.0
            }
            for src_node in source_node_objects
        ]

        # 构建推理路径描述
        reasoning_path = [
            f"参考了 {len(source_nodes)} 个相关节点",
            f"主要参考类型: {', '.join(set(src['type'] for src in source_nodes))}",
            f"平均注意力权重: {sum(src['attention_weight'] for src in source_nodes) / len(source_nodes):.2f}" if source_nodes else "无来源节点"
        ]

    # 计算推理置信度（基于来源节点数量和注意力权重）
    confidence_score = min(len(source_nodes) * 0.2 + (node.attention_weight or 0.0) * 0.1, 1.0)

    return ReasoningChainResponse(
        node_id=node_id,
        source_nodes=source_nodes,
        reasoning_path=reasoning_path,
        confidence_score=confidence_score
    )


@router.get("/semantic-analysis/{node_id}", response_model=SemanticAnalysisResponse)
async def get_semantic_analysis(
    node_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取节点语义分析（v0.3新增）

    分析节点的语义完整度和概念提取结果
    """
    # 验证节点是否存在且属于当前用户
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")

    # 如果节点还没有语义分析结果，进行基础分析
    if not node.summary or not node.concepts:
        # 简单的关键词提取（实际项目中可以使用NLP库）
        content_lower = node.content.lower()
        # 移除常见停用词和标点
        stop_words = {'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were'}
        words = [word.strip('.,!?') for word in content_lower.split() if word.strip('.,!?') not in stop_words and len(word.strip('.,!?')) > 2]

        # 提取概念关键词（前5个最长的词作为概念）
        concepts = sorted(set(words), key=len, reverse=True)[:5]

        # 生成简单摘要（前50个字符）
        summary = node.content[:50] + "..." if len(node.content) > 50 else node.content

        # 更新节点语义信息
        node.summary = summary
        node.concepts = concepts
        db.commit()

    return SemanticAnalysisResponse(
        node_id=node_id,
        summary=node.summary,
        concepts=node.concepts or [],
        semantic_score=node.get_semantic_score()
    )


@router.get("/heatmap-data", response_model=AttentionHeatmapData)
async def get_attention_heatmap_data(
    time_window_hours: int = 24,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取注意力热力图数据（v0.3新增）

    返回指定时间窗口内的节点和注意力权重数据
    """
    since_time = datetime.utcnow() - timedelta(hours=time_window_hours)

    # 获取用户的所有节点
    nodes = db.query(Node).filter(Node.user_id == current_user.id).all()

    # 获取时间窗口内的注意力权重
    attention_weights = {}
    for node in nodes:
        # 计算基于日志的动态权重
        recent_logs = db.query(AttentionLog).filter(
            AttentionLog.user_id == current_user.id,
            AttentionLog.node_id == node.id,
            AttentionLog.timestamp >= since_time
        ).all()

        # 计算权重：基础权重 + 日志权重变化
        dynamic_weight = node.attention_weight or 0.0
        for log in recent_logs:
            dynamic_weight += log.weight_delta or 0.0

        attention_weights[node.id] = max(0.0, dynamic_weight)

    # 获取边数据
    # Assuming Edge model is available and imported
    # from app.models.edge import Edge
    # edges = db.query(Edge).filter(Edge.user_id == current_user.id).all()

    # 格式化节点数据
    nodes_data = [
        {
            "id": node.id,
            "type": node.type,
            "content": node.get_display_content(),
            "attention_weight": attention_weights.get(node.id, 0.0),
            "semantic_score": node.get_semantic_score()
        }
        for node in nodes
    ]

    # 格式化边数据
    # edges_data = [
    #     {
    #         "id": edge.id,
    #         "from_node_id": edge.from_node_id,
    #         "to_node_id": edge.to_node_id,
    #         "relation_type": edge.relation_type,
    #         "attention_flow": min(
    #             attention_weights.get(edge.from_node_id, 0.0),
    #             attention_weights.get(edge.to_node_id, 0.0)
    #         )  # 边的注意力流为两个节点中的较小值
    #     }
    #     for edge in edges
    # ]

    return AttentionHeatmapData(
        nodes=nodes_data,
        # edges=edges_data, # This line was commented out in the original file
        attention_weights=attention_weights,
        time_range=f"最近{time_window_hours}小时"
    )


@router.post("/logs/bulk-create", response_model=dict)
async def bulk_create_attention_logs(
    logs: List[AttentionLogCreate],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    批量创建注意力日志（v0.3新增）

    用于前端批量上报用户行为，提高性能
    """
    created_count = 0
    updated_nodes = set()

    for log_data in logs:
        # 验证节点权限
        node = db.query(Node).filter(
            Node.id == log_data.node_id,
            Node.user_id == current_user.id
        ).first()

        if not node:
            continue  # 跳过不存在或无权限的节点

        # 创建注意力日志
        attention_log = AttentionLog(
            user_id=current_user.id,
            node_id=log_data.node_id,
            action_type=log_data.action_type,
            weight_delta=log_data.weight_delta,
            action_metadata=log_data.action_metadata
        )

        db.add(attention_log)
        created_count += 1
        updated_nodes.add(log_data.node_id)

        # 更新节点注意力权重
        if log_data.weight_delta and log_data.weight_delta != 0.0:
            await update_attention_weight(
                user_id=current_user.id,
                node_id=log_data.node_id,
                weight_delta=log_data.weight_delta,
                db=db
            )

    db.commit()

    return {
        "message": f"成功创建 {created_count} 条注意力日志",
        "created_count": created_count,
        "updated_nodes": list(updated_nodes)
    }


@router.get("/heatmap", response_model=AttentionHeatmapResponse)
def get_attention_heatmap(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取当前用户的注意力热力图数据
    """
    weights = db.query(AttentionWeight).filter(AttentionWeight.user_id == current_user.id).all()
    
    heatmap_data = {weight.node_id: weight.weight for weight in weights}
    
    return AttentionHeatmapResponse(weights=heatmap_data)
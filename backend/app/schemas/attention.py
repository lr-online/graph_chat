"""
注意力追踪相关的数据模型
"""

import uuid
from pydantic import BaseModel
from typing import Optional, Dict, Any
from datetime import datetime


class AttentionLogCreate(BaseModel):
    """创建注意力日志的请求模型"""
    node_id: uuid.UUID
    action_type: str  # click, hover, focus, expand, collapse, edit, drag, feedback_helpful, feedback_unhelpful
    weight_delta: Optional[float] = 0.0  # 注意力权重变化量（v0.3新增）
    action_metadata: Optional[Dict[str, Any]] = None  # 扩展元数据（v0.3新增, 与模型对齐）


class AttentionLogResponse(BaseModel):
    """注意力日志响应模型"""
    id: uuid.UUID
    user_id: uuid.UUID
    node_id: uuid.UUID
    action_type: str
    weight_delta: Optional[float] = 0.0
    action_metadata: Optional[Dict[str, Any]] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AttentionWeightUpdate(BaseModel):
    """更新注意力权重的请求模型"""
    node_id: uuid.UUID
    weight_delta: float  # 权重变化量


class AttentionWeightsResponse(BaseModel):
    """注意力权重响应模型"""
    node_id: uuid.UUID
    weight: float
    last_updated: Optional[datetime] = None

    class Config:
        from_attributes = True


class AttentionAnalyticsResponse(BaseModel):
    """注意力分析响应模型"""
    days: int
    data: Dict[str, Dict[str, int]]  # 日期 -> 操作类型 -> 次数


class HotNodesResponse(BaseModel):
    """热门节点响应模型"""
    node_ids: list[uuid.UUID]
    weights: list[float]
    time_window_hours: int


class NodeFeedbackRequest(BaseModel):
    """节点反馈请求模型（v0.3新增）"""
    node_id: uuid.UUID
    feedback_type: str  # "helpful", "unhelpful"
    comment: Optional[str] = None  # 可选的反馈评论


class ReasoningChainResponse(BaseModel):
    """推理链响应模型（v0.3新增）"""
    node_id: uuid.UUID
    source_nodes: list  # 推理来源节点列表
    reasoning_path: list  # 推理路径描述
    confidence_score: float  # 推理置信度


class SemanticAnalysisResponse(BaseModel):
    """语义分析响应模型（v0.3新增）"""
    node_id: uuid.UUID
    summary: Optional[str] = None
    concepts: list = []
    semantic_score: float  # 语义完整度评分


class AttentionHeatmapData(BaseModel):
    """注意力热力图数据（v0.3新增）"""
    nodes: list  # 节点列表
    edges: list  # 边列表
    attention_weights: Dict[uuid.UUID, float]  # 节点ID -> 注意力权重
    time_range: str  # 时间范围描述


class AttentionHeatmapResponse(BaseModel):
    """注意力热力图响应模型"""
    weights: Dict[uuid.UUID, float]
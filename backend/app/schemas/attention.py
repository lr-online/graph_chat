"""
注意力追踪相关的数据模型
"""

from pydantic import BaseModel
from typing import Optional, Dict, Any
from datetime import datetime


class AttentionLogCreate(BaseModel):
    """创建注意力日志的请求模型"""
    node_id: int
    action_type: str  # click, hover, focus, expand, collapse, edit, drag, lock, search_result
    action_data: Optional[Dict[str, Any]] = None


class AttentionLogResponse(BaseModel):
    """注意力日志响应模型"""
    id: int
    node_id: int
    action_type: str
    timestamp: str


class AttentionWeightUpdate(BaseModel):
    """更新注意力权重的请求模型"""
    node_id: int
    weight_delta: float  # 权重变化量


class AttentionWeightsResponse(BaseModel):
    """注意力权重响应模型"""
    node_id: int
    weight: float
    last_updated: Optional[str] = None


class AttentionAnalyticsResponse(BaseModel):
    """注意力分析响应模型"""
    days: int
    data: Dict[str, Dict[str, int]]  # 日期 -> 操作类型 -> 次数


class HotNodesResponse(BaseModel):
    """热门节点响应模型"""
    node_ids: list
    weights: list
    time_window_hours: int
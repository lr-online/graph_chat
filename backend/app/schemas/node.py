"""
节点相关的Pydantic模型
用于API请求和响应数据验证
"""

import uuid
from typing import Optional, Dict, Any, Literal, List
from pydantic import BaseModel, Field
from datetime import datetime

# 节点类型定义
NodeType = Literal[
    "user_message",        # 用户原始消息
    "ai_response",         # AI回复消息
    "condensed_message",   # 浓缩的消息节点
    "reference_message",   # 引用的外部消息
    "topic_node",          # 主题节点
    "summary_node"         # 总结节点
]


class NodeBase(BaseModel):
    """节点基础模型"""
    type: NodeType = Field(..., description="节点类型")
    content: str = Field(..., min_length=1, description="节点内容")
    summary: Optional[str] = Field(None, description="节点摘要（v0.3新增）")
    concepts: Optional[List[str]] = Field(None, description="概念关键词数组（v0.3新增）")
    reasoning_sources: Optional[List[uuid.UUID]] = Field(None, description="推理来源节点ID数组（v0.3新增）")
    attention_weight: Optional[float] = Field(0.0, description="注意力权重（v0.3新增）")
    metadata: Optional[Dict[str, Any]] = Field(default=None, description="额外元数据")


class NodeCreate(NodeBase):
    """创建节点请求模型"""
    pass


class NodeUpdate(BaseModel):
    """更新节点请求模型"""
    content: Optional[str] = Field(None, description="节点内容")
    summary: Optional[str] = Field(None, description="节点摘要")
    concepts: Optional[List[str]] = Field(None, description="概念关键词数组")
    reasoning_sources: Optional[List[uuid.UUID]] = Field(None, description="推理来源节点ID数组")
    attention_weight: Optional[float] = Field(None, description="注意力权重")
    metadata: Optional[Dict[str, Any]] = Field(None, description="额外元数据")


class NodeResponse(BaseModel):
    """节点响应模型"""
    id: uuid.UUID
    user_id: uuid.UUID
    type: NodeType
    content: str
    summary: Optional[str] = None
    concepts: Optional[List[str]] = None
    reasoning_sources: Optional[List[uuid.UUID]] = None
    attention_weight: Optional[float] = 0.0
    metadata: Optional[Dict[str, Any]] = Field(None, validation_alias='node_metadata')
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class NodeList(BaseModel):
    """节点列表响应模型"""
    nodes: list[NodeResponse]
    total: int


class NodeWithEdges(NodeResponse):
    """包含关联边的节点模型"""
    outgoing_edges: list["EdgeResponse"] = []
    incoming_edges: list["EdgeResponse"] = []

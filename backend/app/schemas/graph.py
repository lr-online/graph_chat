import uuid
from typing import Optional, Dict, Any, Literal, List
from pydantic import BaseModel, Field
from datetime import datetime

# Node Schemas
NodeType = Literal[
    "user_message",
    "ai_response",
    "condensed_message",
    "reference_message",
    "topic_node",
    "summary_node"
]

class NodeBase(BaseModel):
    type: NodeType = Field(..., description="节点类型")
    content: str = Field(..., min_length=1, description="节点内容")
    summary: Optional[str] = Field(None, description="节点摘要（v0.3新增）")
    concepts: Optional[List[str]] = Field(None, description="概念关键词数组（v0.3新增）")
    reasoning_sources: Optional[List[uuid.UUID]] = Field(None, description="推理来源节点ID数组（v0.3新增）")
    attention_weight: Optional[float] = Field(0.0, description="注意力权重（v0.3新增）")
    metadata: Optional[Dict[str, Any]] = Field(default=None, description="额外元数据")

class NodeCreate(NodeBase):
    pass

class NodeUpdate(BaseModel):
    content: Optional[str] = Field(None, description="节点内容")
    summary: Optional[str] = Field(None, description="节点摘要")
    concepts: Optional[List[str]] = Field(None, description="概念关键词数组")
    reasoning_sources: Optional[List[uuid.UUID]] = Field(None, description="推理来源节点ID数组")
    attention_weight: Optional[float] = Field(None, description="注意力权重")
    metadata: Optional[Dict[str, Any]] = Field(None, description="额外元数据")

class NodeResponse(BaseModel):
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
        populate_by_name = True

class NodeList(BaseModel):
    """节点列表响应模型"""
    nodes: list[NodeResponse]
    total: int

# Edge Schemas
class EdgeBase(BaseModel):
    from_node_id: uuid.UUID = Field(..., description="起始节点ID")
    to_node_id: uuid.UUID = Field(..., description="目标节点ID")
    relation_type: str = Field(..., description="关系类型：因果/引用/主题相关")
    metadata: Optional[Dict[str, Any]] = Field(None, description="额外元数据（JSONB类型）")

class EdgeCreate(EdgeBase):
    pass

class EdgeUpdate(BaseModel):
    relation_type: Optional[str] = Field(None, description="关系类型")
    metadata: Optional[Dict[str, Any]] = Field(None, description="额外元数据（JSONB类型）")

class EdgeResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    from_node_id: uuid.UUID
    to_node_id: uuid.UUID
    relation_type: str
    metadata: Optional[Dict[str, Any]] = Field(None, validation_alias='edge_metadata')
    created_at: datetime
    class Config:
        from_attributes = True
        populate_by_name = True

# Graph Schemas
class GraphData(BaseModel):
    nodes: list[NodeResponse]
    edges: list[EdgeResponse]

class GraphTimeRangeResponse(BaseModel):
    start_time: Optional[datetime] = None
    end_time: Optional[datetime] = None

class GraphReplayResponse(GraphData):
    timestamp: datetime

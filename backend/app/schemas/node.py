"""
节点相关的Pydantic模型
用于API请求和响应数据验证
"""

from typing import Optional, Dict, Any, Literal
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
    metadata: Optional[Dict[str, Any]] = Field(default=None, description="额外元数据")


class NodeCreate(NodeBase):
    """创建节点请求模型"""
    pass


class NodeUpdate(BaseModel):
    """更新节点请求模型"""
    content: Optional[str] = Field(None, description="节点内容")
    metadata: Optional[Dict[str, Any]] = Field(None, description="额外元数据")


class NodeResponse(BaseModel):
    """节点响应模型"""
    id: int
    user_id: int
    type: NodeType
    content: str
    metadata: Optional[Dict[str, Any]] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
        
    @classmethod
    def model_validate(cls, obj, **kwargs):
        # 手动映射node_metadata到metadata
        if hasattr(obj, 'node_metadata'):
            obj_dict = {
                'id': obj.id,
                'user_id': obj.user_id,
                'type': obj.type,
                'content': obj.content,
                'metadata': obj.node_metadata,
                'created_at': obj.created_at,
                'updated_at': obj.updated_at
            }
            return super().model_validate(obj_dict, **kwargs)
        return super().model_validate(obj, **kwargs)


class NodeList(BaseModel):
    """节点列表响应模型"""
    nodes: list[NodeResponse]
    total: int


class NodeWithEdges(NodeResponse):
    """包含关联边的节点模型"""
    outgoing_edges: list["EdgeResponse"] = []
    incoming_edges: list["EdgeResponse"] = []

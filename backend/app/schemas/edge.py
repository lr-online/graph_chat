"""
边相关的Pydantic模型
用于API请求和响应数据验证
"""

import uuid
from typing import Optional
from pydantic import BaseModel, Field
from datetime import datetime


class EdgeBase(BaseModel):
    """边基础模型"""
    from_node_id: uuid.UUID = Field(..., description="起始节点ID")
    to_node_id: uuid.UUID = Field(..., description="目标节点ID")
    relation_type: str = Field(..., description="关系类型：因果/引用/主题相关")
    metadata: Optional[str] = Field(None, description="额外元数据")


class EdgeCreate(EdgeBase):
    """创建边请求模型"""
    pass


class EdgeUpdate(BaseModel):
    """更新边请求模型"""
    relation_type: Optional[str] = Field(None, description="关系类型")
    edge_metadata: Optional[str] = Field(None, description="额外元数据")


class EdgeResponse(BaseModel):
    """边响应模型"""
    id: uuid.UUID
    user_id: uuid.UUID
    from_node_id: uuid.UUID
    to_node_id: uuid.UUID
    relation_type: str
    metadata: Optional[str] = Field(None, validation_alias='edge_metadata')
    created_at: datetime

    class Config:
        from_attributes = True
        

class EdgeList(BaseModel):
    """边列表响应模型"""
    edges: list[EdgeResponse]
    total: int


# 解决循环引用问题
from app.schemas.node import NodeResponse


class GraphData(BaseModel):
    """完整图谱数据模型"""
    nodes: list[NodeResponse]
    edges: list[EdgeResponse]


EdgeResponse.model_rebuild()


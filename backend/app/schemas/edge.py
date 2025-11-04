"""
边相关的Pydantic模型
用于API请求和响应数据验证
"""

from typing import Optional
from pydantic import BaseModel, Field
from datetime import datetime


class EdgeBase(BaseModel):
    """边基础模型"""
    from_node_id: int = Field(..., description="起始节点ID")
    to_node_id: int = Field(..., description="目标节点ID")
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
    id: int
    user_id: int
    from_node_id: int
    to_node_id: int
    relation_type: str
    metadata: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True
        
    @classmethod
    def model_validate(cls, obj, **kwargs):
        # 手动映射edge_metadata到metadata
        if hasattr(obj, 'edge_metadata'):
            obj_dict = {
                'id': obj.id,
                'user_id': obj.user_id,
                'from_node_id': obj.from_node_id,
                'to_node_id': obj.to_node_id,
                'relation_type': obj.relation_type,
                'metadata': obj.edge_metadata,
                'created_at': obj.created_at
            }
            return super().model_validate(obj_dict, **kwargs)
        return super().model_validate(obj, **kwargs)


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


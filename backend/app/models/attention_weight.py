"""
注意力权重模型
用于跟踪每个节点的用户注意力权重
"""

import uuid
from sqlalchemy import Column, Float, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class AttentionWeight(Base):
    """注意力权重模型"""
    
    __tablename__ = 'attention_weights'
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey('users.id'), nullable=False, index=True)
    node_id = Column(UUID(as_uuid=True), ForeignKey('nodes.id'), nullable=False, index=True)
    weight = Column(Float, nullable=False, default=0.0, index=True)
    last_updated = Column(DateTime(timezone=True), server_default=func.now(), nullable=True)
    
    # 关系
    user = relationship("User", back_populates="attention_weights")
    node = relationship("Node", back_populates="attention_weights")
    
    # 复合索引
    __table_args__ = (
        Index('ix_attention_weights_user_node', 'user_id', 'node_id', unique=True),
    )
    
    def __repr__(self) -> str:
        return f"<AttentionWeight(user_id={self.user_id}, node_id={self.node_id}, weight={self.weight})>"
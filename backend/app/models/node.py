"""
节点模型
定义图谱节点表结构
"""

from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, JSON
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from app.database import Base


class Node(Base):
    """图谱节点模型"""
    __tablename__ = "nodes"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    type = Column(String(50), nullable=False, index=True)  # user_message, ai_response, condensed_message, reference_message, topic_node, summary_node
    content = Column(Text, nullable=False)  # 节点内容（文本）
    node_metadata = Column(JSON, default=dict)  # 额外元数据（扩展用）
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    # 关联关系
    user = relationship("User", back_populates="nodes")
    outgoing_edges = relationship(
        "Edge",
        foreign_keys="[Edge.from_node_id]",
        back_populates="from_node"
    )
    incoming_edges = relationship(
        "Edge",
        foreign_keys="[Edge.to_node_id]",
        back_populates="to_node"
    )

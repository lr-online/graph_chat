"""
节点模型
定义图谱节点表结构
"""

import uuid
from sqlalchemy import Column, String, Text, DateTime, ForeignKey, Float, ARRAY
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB, UUID
from app.database import Base


class Node(Base):
    """图谱节点模型"""
    __tablename__ = "nodes"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    type = Column(String(50), nullable=False, index=True)  # user_message, ai_response, condensed_message, reference_message, topic_node, summary_node
    content = Column(Text, nullable=False)  # 节点内容（文本）
    summary = Column(Text, nullable=True)  # 节点摘要（v0.3新增）
    concepts = Column(ARRAY(String), nullable=True)  # 概念关键词数组（v0.3新增）
    reasoning_sources = Column(ARRAY(UUID(as_uuid=True)), nullable=True)  # 推理来源节点ID数组（v0.3新增）
    attention_weight = Column(Float, nullable=True, default=0.0)  # 注意力权重（v0.3新增）
    node_metadata = Column(JSONB, default=dict)  # 额外元数据（避免与SQLAlchemy的metadata冲突）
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
    attention_logs = relationship("AttentionLog", back_populates="node", cascade="all, delete-orphan")
    attention_weights = relationship("AttentionWeight", back_populates="node", cascade="all, delete-orphan")
    
    def get_attention_weight(self, user_id: uuid.UUID) -> float:
        """获取指定用户对当前节点的注意力权重"""
        if not hasattr(self, '_attention_weights'):
            return 0.0
        
        weight_obj = next((w for w in self._attention_weights if w.user_id == user_id), None)
        return weight_obj.weight if weight_obj else 0.0
    
    def get_display_content(self) -> str:
        """获取显示内容（优先使用摘要，否则使用原始内容的前100字符）"""
        if self.summary:
            return self.summary
        return self.content[:100] + "..." if len(self.content) > 100 else self.content

    def add_concept(self, concept: str):
        """添加概念关键词"""
        if not self.concepts:
            self.concepts = []
        if concept not in self.concepts:
            self.concepts.append(concept)

    def add_reasoning_source(self, source_node_id: uuid.UUID):
        """添加推理来源节点"""
        if not self.reasoning_sources:
            self.reasoning_sources = []
        if source_node_id not in self.reasoning_sources:
            self.reasoning_sources.append(source_node_id)

    def get_semantic_score(self) -> float:
        """计算节点的语义完整度评分（0-1之间）"""
        score = 0.0
        if self.summary:
            score += 0.3
        if self.concepts and len(self.concepts) > 0:
            score += 0.3
        if self.reasoning_sources and len(self.reasoning_sources) > 0:
            score += 0.4
        return min(score, 1.0)

    def __repr__(self) -> str:
        return f"<Node(id={self.id}, type={self.type}, summary={self.summary[:30] if self.summary else None}, semantic_score={self.get_semantic_score():.2f})>"

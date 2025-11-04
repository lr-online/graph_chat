"""
用户注意力轨迹模型
记录用户的操作行为，用于AI分析和推荐
"""

import uuid
from sqlalchemy import Column, String, DateTime, ForeignKey, Float
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB, UUID
from app.database import Base


class AttentionLog(Base):
    """用户注意力轨迹模型"""
    __tablename__ = "attention_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    node_id = Column(UUID(as_uuid=True), ForeignKey("nodes.id"), nullable=False, index=True)
    action_type = Column(String(50), nullable=False, index=True)  # click, hover, expand, collapse, edit, drag, feedback_helpful, feedback_unhelpful
    action_data = Column(String(500), nullable=True)  # 额外操作数据（JSON字符串）
    weight_delta = Column(Float, nullable=True, default=0.0)  # 注意力权重变化量（v0.3新增）
    action_metadata = Column(JSONB, nullable=True)  # 扩展元数据（v0.3新增, 遵循README规划, 避免SQLAlchemy保留字冲突）
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # 关联关系
    user = relationship("User", back_populates="attention_logs")
    node = relationship("Node", back_populates="attention_logs")
    
    def get_action_description(self) -> str:
        """获取操作的描述性文本"""
        action_descriptions = {
            'click': '点击节点',
            'hover': '悬停节点',
            'expand': '展开节点',
            'collapse': '折叠节点',
            'edit': '编辑节点',
            'drag': '拖拽节点',
            'feedback_helpful': '标记为有帮助',
            'feedback_unhelpful': '标记为无帮助',
        }
        return action_descriptions.get(self.action_type, self.action_type)

    def __repr__(self) -> str:
        return f"<AttentionLog(user_id={self.user_id}, node_id={self.node_id}, action='{self.get_action_description()}', weight_delta={self.weight_delta})>"

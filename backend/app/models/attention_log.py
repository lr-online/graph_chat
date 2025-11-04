"""
用户注意力轨迹模型
记录用户的操作行为，用于AI分析和推荐
"""

from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from app.database import Base


class AttentionLog(Base):
    """用户注意力轨迹模型"""
    __tablename__ = "attention_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    node_id = Column(Integer, ForeignKey("nodes.id"), nullable=False, index=True)
    action_type = Column(String(50), nullable=False, index=True)  # click, drag, expand, collapse, edit
    action_data = Column(String(500), nullable=True)  # 额外操作数据（JSON字符串）
    timestamp = Column(DateTime(timezone=True), server_default=func.now())

    # 关联关系
    user = relationship("User", back_populates="attention_logs")
    node = relationship("Node", back_populates="attention_logs")
    
    def __repr__(self) -> str:
        return f"<AttentionLog(user_id={self.user_id}, node_id={self.node_id}, action_type={self.action_type})>"

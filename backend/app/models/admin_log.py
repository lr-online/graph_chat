"""
管理员操作日志模型
用于跟踪管理员在系统中的操作
"""

import uuid
from sqlalchemy import Column, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class AdminLog(Base):
    """管理员操作日志模型"""
    
    __tablename__ = 'admin_logs'
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    admin_id = Column(UUID(as_uuid=True), ForeignKey('users.id'), nullable=False, index=True)
    action = Column(Text, nullable=False)
    target_user_id = Column(UUID(as_uuid=True), ForeignKey('users.id'), nullable=True, index=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=True, index=True)
    
    # 关系
    admin = relationship("User", foreign_keys=[admin_id], back_populates="admin_logs")
    target_user = relationship("User", foreign_keys=[target_user_id])
    
    def __repr__(self) -> str:
        return f"<AdminLog(admin_id={self.admin_id}, action={self.action}, target_user_id={self.target_user_id})>"
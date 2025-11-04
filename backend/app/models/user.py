"""
用户模型
定义用户表结构
"""

import uuid
from sqlalchemy import Column, String, DateTime, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class User(Base):
    """用户模型"""
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String(50), unique=True, index=True, nullable=False)
    password_hash = Column(Text, nullable=False)
    role = Column(String(20), server_default='user', nullable=False)  # user or admin
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    # 关联关系
    nodes = relationship("Node", back_populates="user", cascade="all, delete-orphan")
    attention_logs = relationship("AttentionLog", back_populates="user", cascade="all, delete-orphan")
    attention_weights = relationship("AttentionWeight", back_populates="user", cascade="all, delete-orphan")
    admin_logs = relationship("AdminLog", foreign_keys="AdminLog.admin_id", back_populates="admin", cascade="all, delete-orphan")
    graph_compression_logs = relationship("GraphCompressionLog", back_populates="user", cascade="all, delete-orphan")
    
    def is_admin(self) -> bool:
        """检查是否为管理员"""
        return self.role == 'admin'
    
    def __repr__(self) -> str:
        return f"<User(id={self.id}, username={self.username}, role={self.role})>"

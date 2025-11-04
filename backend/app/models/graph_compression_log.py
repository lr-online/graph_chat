"""
图谱压缩日志模型
用于跟踪图谱重组和压缩操作
"""

from sqlalchemy import Column, Integer, Text, DateTime, ForeignKey, Index, JSON
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.database import Base


class GraphCompressionLog(Base):
    """图谱压缩日志模型"""
    
    __tablename__ = 'graph_compression_logs'
    
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey('users.id'), nullable=False, index=True)
    operation_type = Column(Text, nullable=False, index=True)  # aggregation, archive, summarize
    target_node_ids = Column(JSON, nullable=True)  # list of affected node IDs
    result_summary = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=True, index=True)
    
    # 关系
    user = relationship("User", back_populates="graph_compression_logs")
    
    def __repr__(self) -> str:
        return f"<GraphCompressionLog(user_id={self.user_id}, operation_type={self.operation_type})>"
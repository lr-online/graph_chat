"""
用户相关的Pydantic模型
用于API请求和响应数据验证
"""

import uuid
from typing import Optional
from pydantic import BaseModel, Field
from datetime import datetime


class UserBase(BaseModel):
    """用户基础模型"""
    username: str = Field(..., min_length=3, max_length=50, description="用户名")


class UserCreate(UserBase):
    """用户注册请求模型"""
    password: str = Field(..., min_length=6, max_length=128, description="密码")


class UserLogin(UserBase):
    """用户登录请求模型"""
    password: str = Field(..., description="密码")


class UserResponse(UserBase):
    """用户响应模型"""
    id: uuid.UUID
    created_at: datetime
    role: str

    class Config:
        from_attributes = True


class UserInDB(UserBase):
    """数据库用户模型（包含敏感信息）"""
    id: uuid.UUID
    password_hash: str
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    """JWT令牌模型"""
    access_token: str
    token_type: str = "bearer"


class TokenData(BaseModel):
    """令牌数据模型"""
    username: Optional[str] = None

"""
AI相关API路由
与OpenAI交互、智能推荐等
"""

import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import Optional
from app.database import get_db
from app.models.user import User
from app.models.node import Node
from app.models.edge import Edge
from app.api.v1.auth import get_current_user
from app.schemas.node import NodeResponse
from app.core.websocket import manager
from app.services.llm_service import llm_service

router = APIRouter()


class SendMessageRequest(BaseModel):
    """发送消息请求"""
    content: str = Field(..., min_length=1, description="消息内容")
    parent_node_id: Optional[uuid.UUID] = Field(None, description="父节点ID（可选）")


class SendMessageResponse(BaseModel):
    """发送消息响应"""
    user_node: NodeResponse
    ai_node: NodeResponse
    edge_id: uuid.UUID


@router.post("/send-message", response_model=SendMessageResponse)
async def send_message(
    request: SendMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    发送消息并获取AI回复
    
    流程：
    1. 创建用户消息节点
    2. AI自动寻找最佳插入位置
    3. 生成AI响应节点
    4. 创建节点间的连接
    5. 通过WebSocket推送图谱更新

    Args:
        request: 消息内容和可选的父节点ID
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        SendMessageResponse: 创建的节点和边信息
    """
    # 1. 获取父节点ID
    parent_node_id = request.parent_node_id

    # 2. 创建用户消息节点（位置由前端D3算法自动计算）
    user_node = Node(
        user_id=current_user.id,
        type="user_message",
        content=request.content,
        node_metadata=None
    )
    db.add(user_node)
    db.commit()
    db.refresh(user_node)

    # 3. 自动寻找父节点（如果没有指定）
    if not parent_node_id:
        # 优先选择最近的AI回复节点
        parent = db.query(Node).filter(
            Node.user_id == current_user.id,
            Node.type == "ai_response"
        ).order_by(Node.created_at.desc()).first()
        
        # 如果没有AI回复，选择最近的用户消息
        if not parent:
            parent = db.query(Node).filter(
                Node.user_id == current_user.id,
                Node.type == "user_message"
            ).order_by(Node.created_at.desc()).first()
        
        if parent:
            parent_node_id = parent.id

    # 4. 获取上下文节点（最近的10个节点用于AI理解上下文）
    context_nodes = db.query(Node).filter(
        Node.user_id == current_user.id
    ).order_by(Node.created_at.desc()).limit(10).all()

    # 5. 调用LLM生成回复
    ai_response_content = await llm_service.generate_response(
        user_message=request.content,
        context_nodes=context_nodes
    )
    
    # 6. 创建AI响应节点（位置由前端D3算法自动计算）
    ai_node = Node(
        user_id=current_user.id,
        type="ai_response",
        content=ai_response_content,
        node_metadata=None
    )
    db.add(ai_node)
    db.commit()
    db.refresh(ai_node)

    # 7. 创建边：用户消息 -> AI回复
    edge = Edge(
        user_id=current_user.id,
        from_node_id=user_node.id,
        to_node_id=ai_node.id,
        relation_type="因果",
        edge_metadata=None
    )
    db.add(edge)

    # 8. 创建：父节点 -> 用户消息（如果有父节点）
    if parent_node_id:
        parent_edge = Edge(
            user_id=current_user.id,
            from_node_id=parent_node_id,
            to_node_id=user_node.id,
            relation_type="对话延续",
            edge_metadata=None
        )
        db.add(parent_edge)
    
    db.commit()
    
    # 刷新边对象以获取ID
    if parent_node_id:
        db.refresh(parent_edge)

    # 通过WebSocket推送图谱更新
    await manager.broadcast_graph_update(
        user_id=current_user.id,
        update_type="nodes_added",
        data={
            "user_node": {
                "id": user_node.id,
                "user_id": user_node.user_id,
                "type": user_node.type,
                "content": user_node.content,
                "metadata": user_node.node_metadata or {},
                "created_at": user_node.created_at.isoformat(),
                "updated_at": user_node.updated_at.isoformat()
            },
            "ai_node": {
                "id": ai_node.id,
                "user_id": ai_node.user_id,
                "type": ai_node.type,
                "content": ai_node.content,
                "metadata": ai_node.node_metadata or {},
                "created_at": ai_node.created_at.isoformat(),
                "updated_at": ai_node.updated_at.isoformat()
            },
            "edge": {
                "id": edge.id,
                "from_node_id": edge.from_node_id,
                "to_node_id": edge.to_node_id,
                "relation_type": edge.relation_type
            }
        }
    )

    # 手动序列化返回数据
    return {
        "user_node": {
            "id": user_node.id,
            "user_id": user_node.user_id,
            "type": user_node.type,
            "content": user_node.content,
            "metadata": user_node.node_metadata or {},
            "created_at": user_node.created_at,
            "updated_at": user_node.updated_at
        },
        "ai_node": {
            "id": ai_node.id,
            "user_id": ai_node.user_id,
            "type": ai_node.type,
            "content": ai_node.content,
            "metadata": ai_node.node_metadata or {},
            "created_at": ai_node.created_at,
            "updated_at": ai_node.updated_at
        },
        "edge_id": edge.id
    }


@router.post("/recommend")
async def get_recommendations(
    current_node_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取AI推荐

    Args:
        current_node_id: 当前节点ID
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        dict: 推荐结果
    """
    # TODO: 实现智能推荐逻辑
    return {"recommendations": "AI recommend endpoint - TODO"}


@router.post("/summarize")
async def summarize_graph(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    生成图谱总结

    Args:
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        dict: 图谱总结
    """
    # TODO: 实现图谱总结逻辑
    return {"summary": "Graph summary endpoint - TODO"}

"""
图谱相关API路由
节点的增删改查、边的管理等
"""

from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import and_
from app.database import get_db
from app.models.user import User
from app.models.node import Node
from app.models.edge import Edge
from app.models.attention_log import AttentionLog
from app.api.v1.auth import get_current_user
from app.schemas.node import NodeCreate, NodeUpdate, NodeResponse, NodeList
from app.schemas.edge import EdgeCreate, EdgeResponse, GraphData
from app.core.websocket import manager

router = APIRouter()


@router.post("/nodes", response_model=NodeResponse, status_code=status.HTTP_201_CREATED)
async def create_node(
    node: NodeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    创建新节点

    Args:
        node: 节点数据
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        NodeResponse: 创建的节点信息
    """
    db_node = Node(
        user_id=current_user.id,
        type=node.type,
        content=node.content,
        node_metadata=node.metadata or {}
    )
    db.add(db_node)
    db.commit()
    db.refresh(db_node)
    return db_node


@router.get("/nodes", response_model=NodeList)
async def get_nodes(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取用户的图谱节点列表

    Args:
        skip: 跳过数量（分页）
        limit: 返回数量限制
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        NodeList: 节点列表和总数
    """
    nodes = db.query(Node).filter(Node.user_id == current_user.id).offset(skip).limit(limit).all()
    total = db.query(Node).filter(Node.user_id == current_user.id).count()
    return {"nodes": nodes, "total": total}


@router.get("/nodes/{node_id}", response_model=NodeResponse)
async def get_node(
    node_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取指定节点信息

    Args:
        node_id: 节点ID
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        NodeResponse: 节点信息
    """
    node = db.query(Node).filter(
        and_(Node.id == node_id, Node.user_id == current_user.id)
    ).first()

    if node is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Node not found"
        )
    return node


@router.put("/nodes/{node_id}", response_model=NodeResponse)
async def update_node(
    node_id: int,
    node_update: NodeUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    更新节点信息

    Args:
        node_id: 节点ID
        node_update: 更新数据
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        NodeResponse: 更新后的节点信息
    """
    node = db.query(Node).filter(
        and_(Node.id == node_id, Node.user_id == current_user.id)
    ).first()

    if node is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Node not found"
        )

    # 更新字段
    update_data = node_update.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(node, field, value)

    db.commit()
    db.refresh(node)
    return node


@router.delete("/nodes/{node_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_node(
    node_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    删除节点

    Args:
        node_id: 节点ID
        db: 数据库会话
        current_user: 当前登录用户
    """
    node = db.query(Node).filter(
        and_(Node.id == node_id, Node.user_id == current_user.id)
    ).first()

    if node is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Node not found"
        )

    # 删除相关的边
    db.query(Edge).filter(
        (Edge.from_node_id == node_id) | (Edge.to_node_id == node_id)
    ).delete()

    # 删除相关的注意力日志
    db.query(AttentionLog).filter(AttentionLog.node_id == node_id).delete()

    # 删除节点
    db.delete(node)
    db.commit()
    return None


@router.post("/edges", response_model=EdgeResponse, status_code=status.HTTP_201_CREATED)
async def create_edge(
    edge: EdgeCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    创建新边

    Args:
        edge: 边数据
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        EdgeResponse: 创建的边信息
    """
    # 检查两个节点是否存在且属于当前用户
    source_node = db.query(Node).filter(
        and_(Node.id == edge.from_node_id, Node.user_id == current_user.id)
    ).first()

    target_node = db.query(Node).filter(
        and_(Node.id == edge.to_node_id, Node.user_id == current_user.id)
    ).first()

    if not source_node or not target_node:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Source or target node not found"
        )

    # 检查是否已存在相同的边
    existing_edge = db.query(Edge).filter(
        and_(
            Edge.user_id == current_user.id,
            Edge.from_node_id == edge.from_node_id,
            Edge.to_node_id == edge.to_node_id,
            Edge.relation_type == edge.relation_type
        )
    ).first()

    if existing_edge:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Edge already exists"
        )

    db_edge = Edge(
        user_id=current_user.id,
        from_node_id=edge.from_node_id,
        to_node_id=edge.to_node_id,
        relation_type=edge.relation_type,
        metadata=edge.metadata
    )
    db.add(db_edge)
    db.commit()
    db.refresh(db_edge)
    return db_edge


@router.get("/edges", response_model=List[EdgeResponse])
async def get_edges(
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取用户的图谱边列表

    Args:
        skip: 跳过数量（分页）
        limit: 返回数量限制
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        List[EdgeResponse]: 边列表
    """
    edges = db.query(Edge).filter(Edge.user_id == current_user.id).offset(skip).limit(limit).all()
    return edges


@router.delete("/edges/{edge_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_edge(
    edge_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    删除边

    Args:
        edge_id: 边ID
        db: 数据库会话
        current_user: 当前登录用户
    """
    edge = db.query(Edge).filter(
        and_(Edge.id == edge_id, Edge.user_id == current_user.id)
    ).first()

    if edge is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Edge not found"
        )

    db.delete(edge)
    db.commit()
    return None


@router.get("/graph", response_model=GraphData)
async def get_graph(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取完整图谱数据（节点和边）

    Args:
        db: 数据库会话
        current_user: 当前登录用户

    Returns:
        GraphData: 完整图谱数据
    """
    nodes = db.query(Node).filter(Node.user_id == current_user.id).all()
    edges = db.query(Edge).filter(Edge.user_id == current_user.id).all()

    # 手动序列化以避免metadata字段问题
    nodes_data = [
        {
            "id": node.id,
            "user_id": node.user_id,
            "type": node.type,
            "content": node.content,
            "metadata": node.node_metadata or {},
            "created_at": node.created_at,
            "updated_at": node.updated_at
        }
        for node in nodes
    ]
    
    edges_data = [
        {
            "id": edge.id,
            "user_id": edge.user_id,
            "from_node_id": edge.from_node_id,
            "to_node_id": edge.to_node_id,
            "relation_type": edge.relation_type,
            "metadata": edge.edge_metadata,
            "created_at": edge.created_at
        }
        for edge in edges
    ]

    return {
        "nodes": nodes_data,
        "edges": edges_data
    }


@router.delete("/clear", status_code=status.HTTP_200_OK)
async def clear_graph(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    清除当前用户的所有图谱数据（危险操作）
    
    删除范围：
    - 所有节点
    - 所有边
    - 所有注意力日志
    
    Args:
        db: 数据库会话
        current_user: 当前登录用户
        
    Returns:
        dict: 删除统计信息
    """
    # 删除所有注意力日志
    attention_logs_count = db.query(AttentionLog).filter(
        AttentionLog.user_id == current_user.id
    ).delete()
    
    # 删除所有边
    edges_count = db.query(Edge).filter(
        Edge.user_id == current_user.id
    ).delete()
    
    # 删除所有节点
    nodes_count = db.query(Node).filter(
        Node.user_id == current_user.id
    ).delete()
    
    db.commit()
    
    # 通过WebSocket通知客户端清除图谱
    await manager.broadcast_graph_update(
        user_id=current_user.id,
        update_type="graph_cleared",
        data={}
    )
    
    return {
        "message": "Graph cleared successfully",
        "deleted": {
            "nodes": nodes_count,
            "edges": edges_count,
            "attention_logs": attention_logs_count
        }
    }

"""
图谱相关API路由
节点的增删改查、边的管理等
"""

import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import and_
from app.database import get_db
from app.models.user import User
from app.models.node import Node
from app.models.edge import Edge
from app.models.attention_log import AttentionLog
from app.models.attention_weight import AttentionWeight
from app.api.v1.auth import get_current_user
from app.schemas.graph import (
    GraphData,
    NodeCreate, NodeUpdate, NodeResponse, NodeList,
    EdgeCreate, EdgeUpdate, EdgeResponse,
    GraphTimeRangeResponse, GraphReplayResponse
)
from app.models.user import User
from app.api.v1.auth import get_current_user
from datetime import datetime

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
        summary=node.summary,
        concepts=node.concepts,
        reasoning_sources=node.reasoning_sources,
        attention_weight=node.attention_weight or 0.0,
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
    node_id: uuid.UUID,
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
    node_id: uuid.UUID,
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
    node_id: uuid.UUID,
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

    # 删除相关的注意力权重（必须在删除节点之前）
    db.query(AttentionWeight).filter(AttentionWeight.node_id == node_id).delete()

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
        edge_metadata=edge.metadata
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
    edge_id: uuid.UUID,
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

    return GraphData(nodes=nodes, edges=edges)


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
    # 删除所有注意力权重（必须在删除节点之前）
    attention_weights_count = db.query(AttentionWeight).filter(
        AttentionWeight.user_id == current_user.id
    ).delete()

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
    # await manager.broadcast_graph_update(
    #     user_id=current_user.id,
    #     update_type="graph_cleared",
    #     data={}
    # )
    
    return {
        "message": "Graph cleared successfully",
        "deleted": {
            "nodes": nodes_count,
            "edges": edges_count,
            "attention_logs": attention_logs_count,
            "attention_weights": attention_weights_count
        }
    }


@router.get("/time_range", response_model=GraphTimeRangeResponse)
def get_graph_time_range(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取图谱的起始和结束时间
    """
    first_node = db.query(Node).filter(Node.user_id == current_user.id).order_by(Node.created_at.asc()).first()
    last_node = db.query(Node).filter(Node.user_id == current_user.id).order_by(Node.created_at.desc()).first()

    if not first_node:
        return GraphTimeRangeResponse(start_time=None, end_time=None)

    return GraphTimeRangeResponse(
        start_time=first_node.created_at,
        end_time=last_node.created_at
    )


@router.get("/replay", response_model=GraphReplayResponse)
def get_graph_replay(
    timestamp: datetime,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    获取指定时间戳的图谱快照
    """
    nodes = db.query(Node).filter(
        Node.user_id == current_user.id,
        Node.created_at <= timestamp
    ).all()
    
    edges = db.query(Edge).filter(
        Edge.user_id == current_user.id,
        Edge.created_at <= timestamp
    ).all()

    return GraphReplayResponse(
        timestamp=timestamp,
        nodes=nodes,
        edges=edges
    )


# ===== v0.3 节点语义化API =====

@router.post("/nodes/{node_id}/generate-summary", response_model=dict)
async def generate_node_summary(
    node_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    为节点生成摘要（v0.3新增）

    使用简单的文本处理生成节点摘要，提高显示效率
    """
    # 验证节点权限
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")

    # 生成摘要逻辑
    content = node.content
    if len(content) <= 50:
        summary = content
    else:
        # 简单的摘要生成：取前50字符 + 省略号
        summary = content[:47] + "..."

        # 尝试在句子边界截断
        last_sentence_end = max(
            summary.rfind('。'),
            summary.rfind('！'),
            summary.rfind('？'),
            summary.rfind('. '),
            summary.rfind('! '),
            summary.rfind('? ')
        )

        if last_sentence_end > 30:  # 避免摘要太短
            summary = content[:last_sentence_end + 1] + "..."

    # 更新节点摘要
    node.summary = summary
    db.commit()

    return {
        "message": "摘要生成成功",
        "node_id": node_id,
        "summary": summary,
        "original_length": len(content),
        "summary_length": len(summary)
    }


@router.post("/nodes/{node_id}/extract-concepts", response_model=dict)
async def extract_node_concepts(
    node_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    为节点提取概念关键词（v0.3新增）

    使用简单的NLP方法提取节点中的关键概念
    """
    # 验证节点权限
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")

    # 概念提取逻辑
    content_lower = node.content.lower()

    # 移除常见停用词和标点
    stop_words = {
        'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
        'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
        'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those',
        '我', '你', '他', '她', '它', '我们', '你们', '他们', '这', '那', '的', '了', '着', '过',
        '在', '有', '和', '就', '都', '而', '及', '与', '着', '或', '一个', '没有', '很', '自己'
    }

    # 分词并过滤
    words = []
    for word in content_lower.split():
        clean_word = word.strip('.,!?:;"\'，。！？：；""''（）()')
        if len(clean_word) >= 2 and clean_word not in stop_words:
            words.append(clean_word)

    # 词频统计
    word_freq = {}
    for word in words:
        word_freq[word] = word_freq.get(word, 0) + 1

    # 提取概念：按词频和词长排序，取前8个
    concepts = sorted(word_freq.keys(),
                     key=lambda w: (word_freq[w], len(w)),
                     reverse=True)[:8]

    # 更新节点概念
    node.concepts = concepts
    db.commit()

    return {
        "message": "概念提取成功",
        "node_id": node_id,
        "concepts": concepts,
        "total_words": len(words),
        "unique_words": len(word_freq)
    }


@router.post("/nodes/{node_id}/update-reasoning-sources", response_model=dict)
async def update_node_reasoning_sources(
    node_id: uuid.UUID,
    source_node_ids: List[uuid.UUID],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    更新节点的推理来源（v0.3新增）

    设置AI节点引用的来源节点，用于构建推理链
    """
    # 验证目标节点权限
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="目标节点不存在")

    # 验证所有来源节点都属于当前用户
    if source_node_ids:
        source_count = db.query(Node).filter(
            Node.id.in_(source_node_ids),
            Node.user_id == current_user.id
        ).count()

        if source_count != len(source_node_ids):
            raise HTTPException(status_code=400, detail="部分来源节点不存在或无权限访问")

    # 更新推理来源
    node.reasoning_sources = source_node_ids
    db.commit()

    return {
        "message": "推理来源更新成功",
        "node_id": node_id,
        "reasoning_sources": source_node_ids,
        "sources_count": len(source_node_ids)
    }


@router.get("/nodes/{node_id}/related-nodes", response_model=dict)
async def get_related_nodes(
    node_id: uuid.UUID,
    limit: int = 5,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    获取节点的语义相关节点（v0.3新增）

    基于概念关键词找到语义相似的其他节点
    """
    # 验证节点权限
    node = db.query(Node).filter(
        Node.id == node_id,
        Node.user_id == current_user.id
    ).first()

    if not node:
        raise HTTPException(status_code=404, detail="节点不存在")

    related_nodes = []

    if node.concepts:
        # 查找包含相似概念的节点
        concept_set = set(node.concepts)

        # 查询其他节点
        other_nodes = db.query(Node).filter(
            Node.user_id == current_user.id,
            Node.id != node_id
        ).all()

        # 计算相似度
        node_similarities = []
        for other_node in other_nodes:
            if other_node.concepts:
                other_concept_set = set(other_node.concepts)
                # Jaccard相似度
                intersection = len(concept_set.intersection(other_concept_set))
                union = len(concept_set.union(other_concept_set))
                similarity = intersection / union if union > 0 else 0

                if similarity > 0.1:  # 相似度阈值
                    node_similarities.append({
                        'node': other_node,
                        'similarity': similarity,
                        'shared_concepts': list(concept_set.intersection(other_concept_set))
                    })

        # 按相似度排序，取前N个
        node_similarities.sort(key=lambda x: x['similarity'], reverse=True)
        related_nodes = node_similarities[:limit]

    # 格式化返回结果
    result = [
        {
            'id': item['node'].id,
            'type': item['node'].type,
            'content': item['node'].get_display_content(),
            'similarity': item['similarity'],
            'shared_concepts': item['shared_concepts'],
            'attention_weight': item['node'].attention_weight or 0.0
        }
        for item in related_nodes
    ]

    return {
        "node_id": node_id,
        "related_nodes": result,
        "total_found": len(related_nodes),
        "based_on_concepts": node.concepts or []
    }


@router.post("/nodes/bulk-semantic-update", response_model=dict)
async def bulk_update_nodes_semantic(
    node_ids: List[uuid.UUID],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    批量更新多个节点的语义信息（v0.3新增）

    为多个节点生成摘要和提取概念，提高处理效率
    """
    # 验证节点权限
    nodes = db.query(Node).filter(
        Node.id.in_(node_ids),
        Node.user_id == current_user.id
    ).all()

    if len(nodes) != len(node_ids):
        raise HTTPException(status_code=400, detail="部分节点不存在或无权限访问")

    updated_count = 0
    results = []

    for node in nodes:
        try:
            # 生成摘要
            if not node.summary:
                content = node.content
                if len(content) <= 50:
                    summary = content
                else:
                    summary = content[:47] + "..."
                    # 尝试在句子边界截断
                    last_sentence_end = max(
                        summary.rfind('。'),
                        summary.rfind('！'),
                        summary.rfind('？'),
                        summary.rfind('. '),
                        summary.rfind('! '),
                        summary.rfind('? ')
                    )
                    if last_sentence_end > 30:
                        summary = content[:last_sentence_end + 1] + "..."

                node.summary = summary

            # 提取概念
            if not node.concepts:
                content_lower = node.content.lower()
                stop_words = {
                    'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
                    'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
                    'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those',
                    '我', '你', '他', '她', '它', '我们', '你们', '他们', '这', '那', '的', '了', '着', '过',
                    '在', '有', '和', '就', '都', '而', '及', '与', '着', '或', '一个', '没有', '很', '自己'
                }

                words = []
                for word in content_lower.split():
                    clean_word = word.strip('.,!?:;"\'，。！？：；""''（）()')
                    if len(clean_word) >= 2 and clean_word not in stop_words:
                        words.append(clean_word)

                word_freq = {}
                for word in words:
                    word_freq[word] = word_freq.get(word, 0) + 1

                concepts = sorted(word_freq.keys(),
                                key=lambda w: (word_freq[w], len(w)),
                                reverse=True)[:8]

                node.concepts = concepts

            results.append({
                'node_id': node.id,
                'summary_generated': bool(node.summary),
                'concepts_extracted': bool(node.concepts),
                'semantic_score': node.get_semantic_score()
            })

            updated_count += 1

        except Exception as e:
            results.append({
                'node_id': node.id,
                'error': str(e)
            })

    db.commit()

    return {
        "message": f"批量语义更新完成，成功处理 {updated_count}/{len(node_ids)} 个节点",
        "updated_count": updated_count,
        "total_requested": len(node_ids),
        "results": results
    }



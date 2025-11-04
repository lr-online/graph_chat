"""
WebSocket相关API路由
实时图谱更新推送
"""

import uuid
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from app.core.websocket import manager
from app.core.security import verify_token
from app.api.v1.auth import get_user_by_username
from app.database import SessionLocal
from app.models.node import Node
from app.models.edge import Edge
from app.services.llm_service import llm_service
import asyncio
import json
from typing import Dict, Any

router = APIRouter()


@router.websocket("/graph")
async def websocket_graph_endpoint(websocket: WebSocket):
    """
    WebSocket端点用于实时图谱更新
    
    连接建立后，客户端需要发送认证消息：
    {"type": "auth", "token": "your-jwt-token"}
    """
    await websocket.accept()
    db = None
    user = None
    
    try:
        # 等待认证消息
        auth_message = await websocket.receive_text()
        auth_data = json.loads(auth_message)
        
        if auth_data.get('type') != 'auth' or 'token' not in auth_data:
            await websocket.close(code=1008, reason="Authentication required")
            return
        
        # 验证token
        token = auth_data['token']
        token_data = verify_token(token)
        
        # 获取用户（使用独立的数据库会话）
        db = SessionLocal()
        user = get_user_by_username(db, token_data.username)
        
        if not user:
            await websocket.close(code=1008, reason="User not found")
            return
        
        user_id = user.id
        db.close()  # 认证完成后关闭数据库连接
        db = None
        
        # 建立WebSocket连接
        manager.active_connections.setdefault(user_id, set()).add(websocket)
        print(f"User {user_id} connected via WebSocket")
        
        # 发送认证成功消息
        await websocket.send_json({"type": "auth_success", "message": "Authenticated"})
        
        # 保持连接，接收客户端消息
        while True:
            data = await websocket.receive_text()
            
            # 处理心跳
            if data == "ping":
                await websocket.send_text("pong")
                continue
            
            # 处理JSON消息
            try:
                message = json.loads(data)
                message_type = message.get('type')
                
                if message_type == 'send_message':
                    # 处理发送消息请求
                    await handle_send_message(websocket, user_id, message)
                    
            except json.JSONDecodeError:
                print(f"Invalid JSON message: {data}")
            except Exception as e:
                print(f"Error handling message: {e}")
                await websocket.send_json({
                    "type": "error",
                    "message": str(e)
                })
                
    except WebSocketDisconnect:
        if user:
            manager.disconnect(websocket, user.id if hasattr(user, 'id') else user_id if 'user_id' in locals() else 0)
            print(f"User disconnected")
    except Exception as e:
        print(f"WebSocket error: {e}")
        try:
            await websocket.close(code=1011, reason=str(e)[:100])
        except:
            pass
    finally:
        # 确保数据库连接被关闭
        if db:
            db.close()


async def handle_send_message(websocket: WebSocket, user_id: uuid.UUID, message: dict):
    """处理WebSocket发送消息请求 - 分阶段响应用户消息"""
    db = SessionLocal()
    try:
        content = message.get('content')
        parent_node_id_str = message.get('parent_node_id')
        parent_node_id = uuid.UUID(parent_node_id_str) if parent_node_id_str else None

        if not content:
            await websocket.send_json({
                "type": "error",
                "message": "Content is required"
            })
            return
        
        # 阶段1: 立即创建并推送用户消息节点
        user_node = Node(
            user_id=user_id,
            type="user_message",
            content=content,
            node_metadata=None
        )
        db.add(user_node)
        db.commit()
        db.refresh(user_node)
        
        # 阶段1.1: 自动寻找父节点
        if not parent_node_id:
            parent = db.query(Node).filter(
                Node.user_id == user_id,
                Node.type == "ai_response"
            ).order_by(Node.created_at.desc()).first()
            
            if not parent:
                parent = db.query(Node).filter(
                    Node.user_id == user_id,
                    Node.type == "user_message"
                ).order_by(Node.created_at.desc()).first()
            
            if parent:
                parent_node_id = parent.id
        
        # 阶段1.2: 如果有父节点，创建边连接
        parent_edge = None
        if parent_node_id:
            parent_edge = Edge(
                user_id=user_id,
                from_node_id=parent_node_id,
                to_node_id=user_node.id,
                relation_type="对话延续",
                edge_metadata=None
            )
            db.add(parent_edge)
            db.commit()
            db.refresh(parent_edge)
        
        # 立即推送用户消息（给用户即时反馈）
        await manager.broadcast_graph_update(
            user_id=user_id,
            update_type="nodes_added",
            data={
                "nodes": [node_to_dict(user_node)],
                "edges": [edge_to_dict(parent_edge)] if parent_edge else []
            }
        )
        
        # 阶段2: 异步处理AI回复（不阻塞用户界面）
        asyncio.create_task(
            generate_ai_response_async(user_id, user_node.id, parent_node_id, content)
        )
        
    except Exception as e:
        print(f"Error in handle_send_message: {e}")
        await websocket.send_json({
            "type": "error",
            "message": str(e)
        })
    finally:
        db.close()


async def generate_ai_response_async(user_id: uuid.UUID, user_node_id: uuid.UUID, parent_node_id: uuid.UUID | None, user_content: str):
    """异步生成AI回复"""
    db = SessionLocal()
    try:
        # 获取上下文节点
        context_nodes = db.query(Node).filter(
            Node.user_id == user_id
        ).order_by(Node.created_at.desc()).limit(10).all()
        
        # 调用LLM生成回复
        ai_response_content = await llm_service.generate_response(
            user_message=user_content,
            context_nodes=context_nodes
        )

        # 分析推理来源（基于上下文节点的相关性）
        reasoning_sources = []
        if context_nodes:
            # 简单的相关性分析：选择最近的3个节点作为推理来源
            for node in context_nodes[:3]:
                if node.id != user_node_id:  # 不包含用户刚发的消息
                    reasoning_sources.append(node.id)

        # 生成摘要（简单的文本摘要）
        summary = ai_response_content[:100] + "..." if len(ai_response_content) > 100 else ai_response_content

        # 提取关键词（去除markdown格式后的关键词提取）
        import re

        # 去除markdown格式
        clean_content = re.sub(r'\*\*.*?\*\*', '', ai_response_content)  # 去除粗体
        clean_content = re.sub(r'###*', '', clean_content)  # 去除标题
        clean_content = re.sub(r'```.*?```', '', clean_content, flags=re.DOTALL)  # 去除代码块
        clean_content = re.sub(r'`.*?`', '', clean_content)  # 去除行内代码
        clean_content = re.sub(r'\[.*?\]\(.*?\)', '', clean_content)  # 去除链接
        clean_content = re.sub(r'[^\w\s\u4e00-\u9fff]', ' ', clean_content)  # 去除标点，保留中文和英文

        # 分词并过滤
        stop_words = {
            'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
            'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
            'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those',
            '我', '你', '他', '她', '它', '我们', '你们', '他们', '这', '那', '的', '了', '着', '过',
            '在', '有', '和', '就', '都', '而', '及', '与', '着', '或', '一个', '没有', '很', '自己',
            '---', '###', '####', '#####', '######'
        }

        words = []
        for word in clean_content.lower().split():
            clean_word = word.strip()
            if len(clean_word) >= 2 and clean_word not in stop_words and not clean_word.isdigit():
                words.append(clean_word)

        # 词频统计，取最常见的关键词
        word_freq = {}
        for word in words:
            word_freq[word] = word_freq.get(word, 0) + 1

        concepts = sorted(word_freq.keys(), key=lambda w: word_freq[w], reverse=True)[:5]

        # 创建AI响应节点
        ai_node = Node(
            user_id=user_id,
            type="ai_response",
            content=ai_response_content,
            summary=summary,
            concepts=concepts,
            reasoning_sources=reasoning_sources,
            attention_weight=1.0,  # 新AI回复默认权重为1.0
            node_metadata={"response_length": len(ai_response_content)}
        )
        db.add(ai_node)
        db.commit()
        db.refresh(ai_node)
        
        # 创建边：用户消息 -> AI回复
        edge = Edge(
            user_id=user_id,
            from_node_id=user_node_id,
            to_node_id=ai_node.id,
            relation_type="因果",
            edge_metadata=None
        )
        db.add(edge)
        db.commit()
        db.refresh(edge)
        
        # 推送AI回复节点
        await manager.broadcast_graph_update(
            user_id=user_id,
            update_type="nodes_added",
            data={
                "nodes": [node_to_dict(ai_node)],
                "edges": [edge_to_dict(edge)]
            }
        )
        
        # ===== 智能节点创建 =====
        # 在AI回复生成后，自动触发智能操作
        await trigger_smart_operations_async(user_id, user_node_id, ai_node.id)

    except Exception as e:
        print(f"Error in generate_ai_response_async: {e}")
        # 可以考虑向用户发送错误通知
        await manager.send_personal_message({
            "type": "error",
            "message": "AI响应生成失败，请重试"
        }, user_id)
    finally:
        db.close()


async def trigger_smart_operations_async(user_id: uuid.UUID, user_node_id: uuid.UUID, ai_node_id: uuid.UUID):
    """异步触发智能节点创建操作"""
    db = SessionLocal()
    try:
        # 检查是否需要创建浓缩节点
        await check_and_create_condensed_nodes(db, user_id, ai_node_id)

        # 检查是否需要主题聚类
        await check_and_create_topic_clusters(db, user_id)

        # 检查是否需要分支总结
        await check_and_create_branch_summaries(db, user_id, ai_node_id)

    except Exception as e:
        print(f"Error in smart operations: {e}")
    finally:
        db.close()


async def check_and_create_condensed_nodes(db: Session, user_id: uuid.UUID, new_ai_node_id: uuid.UUID):
    """检查并创建浓缩节点"""
    try:
        # 获取新创建的AI节点
        new_ai_node = db.query(Node).filter(
            Node.id == new_ai_node_id,
            Node.user_id == user_id
        ).first()

        if not new_ai_node or not new_ai_node.concepts:
            return

        # 查找概念相似的其他AI节点
        similar_nodes = db.query(Node).filter(
            Node.user_id == user_id,
            Node.type == "ai_response",
            Node.id != new_ai_node_id,
            Node.concepts.isnot(None)
        ).all()

        # 找到有共同概念的节点
        related_nodes = []
        new_concepts = set(new_ai_node.concepts or [])

        for node in similar_nodes:
            node_concepts = set(node.concepts or [])
            common_concepts = new_concepts.intersection(node_concepts)
            if len(common_concepts) >= 1:  # 至少有1个共同概念
                related_nodes.append(node)

        # 如果找到至少2个相关节点，创建浓缩节点
        if len(related_nodes) >= 2:
            source_node_ids = [new_ai_node.id] + [node.id for node in related_nodes]

            # 检查是否已经存在类似的浓缩节点
            existing_condensed = db.query(Node).filter(
                Node.user_id == user_id,
                Node.type == "condensed_message",
                Node.reasoning_sources.contains([new_ai_node.id])
            ).first()

            if not existing_condensed:
                await create_condensed_node_async(db, user_id, source_node_ids)

    except Exception as e:
        print(f"Error in check_and_create_condensed_nodes: {e}")


async def check_and_create_topic_clusters(db: Session, user_id: uuid.UUID):
    """检查并创建主题聚类"""
    try:
        # 统计用户AI节点数量
        ai_nodes_count = db.query(Node).filter(
            Node.user_id == user_id,
            Node.type == "ai_response"
        ).count()

        # 每当AI节点数量达到阈值时，触发主题聚类
        if ai_nodes_count >= 5 and ai_nodes_count % 3 == 0:  # 每3个节点检查一次
            await create_topic_clusters_async(db, user_id)

    except Exception as e:
        print(f"Error in check_and_create_topic_clusters: {e}")


async def check_and_create_branch_summaries(db: Session, user_id: uuid.UUID, ai_node_id: uuid.UUID):
    """检查并创建分支总结"""
    try:
        # 获取最近的节点分支
        recent_nodes = db.query(Node).filter(
            Node.user_id == user_id,
            Node.created_at >= db.query(Node).filter(
                Node.id == ai_node_id
            ).first().created_at
        ).order_by(Node.created_at.desc()).limit(10).all()

        # 如果分支节点足够多，创建总结
        if len(recent_nodes) >= 5:
            branch_node_ids = [node.id for node in recent_nodes]
            await create_branch_summary_async(db, user_id, branch_node_ids)

    except Exception as e:
        print(f"Error in check_and_create_branch_summaries: {e}")


async def create_condensed_node_async(db: Session, user_id: uuid.UUID, source_node_ids: list[uuid.UUID]):
    """异步创建浓缩节点"""
    try:
        # 获取源节点
        source_nodes = db.query(Node).filter(
            Node.id.in_(source_node_ids),
            Node.user_id == user_id
        ).all()

        if len(source_nodes) < 2:
            return

        # 生成浓缩内容
        contents = [node.content for node in source_nodes]
        condensed_content = " ".join(contents[:3])
        if len(contents) > 3:
            condensed_content += f"...等{len(contents)}个相关节点"

        summary = f"浓缩了{len(source_nodes)}个相关节点"

        # 创建浓缩节点
        condensed_node = Node(
            user_id=user_id,
            type="condensed_message",
            content=condensed_content,
            summary=summary,
            reasoning_sources=source_node_ids,
            attention_weight=0.8,
            node_metadata={"source_count": len(source_node_ids), "auto_generated": True}
        )

        db.add(condensed_node)
        db.commit()
        db.refresh(condensed_node)

        # 创建连接边
        created_edges = []
        for source_id in source_node_ids:
            edge = Edge(
                user_id=user_id,
                from_node_id=source_id,
                to_node_id=condensed_node.id,
                relation_type="浓缩自",
                edge_metadata={"auto_condensed": True}
            )
            db.add(edge)
            created_edges.append(edge_to_dict(edge))

        db.commit()

        # 广播节点创建
        await manager.broadcast_graph_update(
            user_id,
            "nodes_added",
            {
                "nodes": [node_to_dict(condensed_node)],
                "edges": created_edges
            }
        )

        print(f"Auto-created condensed node for user {user_id} with {len(source_node_ids)} sources")

    except Exception as e:
        print(f"Error in create_condensed_node_async: {e}")


async def create_topic_clusters_async(db: Session, user_id: uuid.UUID):
    """异步创建主题聚类"""
    try:
        # 获取所有AI回复节点
        nodes = db.query(Node).filter(
            Node.user_id == user_id,
            Node.type == "ai_response",
            Node.concepts.isnot(None)
        ).all()

        if len(nodes) < 3:
            return

        # 简单的概念聚类
        clusters = {}

        for node in nodes:
            for concept in (node.concepts or [])[:2]:  # 只用前2个概念
                if concept not in clusters:
                    clusters[concept] = []
                clusters[concept].append(node.id)

        # 创建有效聚类
        created_topics = 0
        for topic_name, node_ids in clusters.items():
            if len(node_ids) >= 3:  # 至少3个节点才创建主题
                # 检查是否已存在该主题
                existing_topic = db.query(Node).filter(
                    Node.user_id == user_id,
                    Node.type == "topic_node",
                    Node.summary == topic_name
                ).first()

                if not existing_topic:
                    # 创建主题节点
                    topic_node = Node(
                        user_id=user_id,
                        type="topic_node",
                        content=f"# {topic_name}\n\n包含{len(node_ids)}个相关节点的主题",
                        summary=topic_name,
                        reasoning_sources=node_ids,
                        attention_weight=1.2,
                        node_metadata={"cluster_size": len(node_ids), "auto_generated": True}
                    )

                    db.add(topic_node)
                    db.commit()
                    db.refresh(topic_node)

                    # 创建连接边
                    created_edges = []
                    for node_id in node_ids:
                        edge = Edge(
                            user_id=user_id,
                            from_node_id=topic_node.id,
                            to_node_id=node_id,
                            relation_type="主题包含",
                            edge_metadata={"auto_clustered": True}
                        )
                        db.add(edge)
                        created_edges.append(edge_to_dict(edge))

                    db.commit()

                    # 广播主题节点
                    await manager.broadcast_graph_update(
                        user_id,
                        "nodes_added",
                        {
                           "nodes": [node_to_dict(topic_node)],
                           "edges": created_edges
                        }
                    )

                    created_topics += 1

        if created_topics > 0:
            print(f"Auto-created {created_topics} topic clusters for user {user_id}")

    except Exception as e:
        print(f"Error in create_topic_clusters_async: {e}")


async def create_branch_summary_async(db: Session, user_id: uuid.UUID, branch_node_ids: list[uuid.UUID]):
    """异步创建分支总结"""
    try:
        # 获取分支节点
        branch_nodes = db.query(Node).filter(
            Node.id.in_(branch_node_ids),
            Node.user_id == user_id
        ).all()

        if len(branch_nodes) < 3:
            return

        # 检查是否已存在该分支的总结
        existing_summary = db.query(Node).filter(
            Node.user_id == user_id,
            Node.type == "summary_node",
            Node.reasoning_sources.contains(branch_node_ids[:3])  # 检查前3个节点
        ).first()

        if existing_summary:
            return

        # 生成总结内容
        contents = [node.content for node in branch_nodes[:5]]
        summary_content = f"本分支包含{len(branch_nodes)}个节点，主要讨论了相关话题"

        # 创建总结节点
        summary_node = Node(
            user_id=user_id,
            type="summary_node",
            content=f"## 分支总结\n\n{summary_content}",
            summary="分支总结",
            reasoning_sources=branch_node_ids,
            attention_weight=1.5,
            node_metadata={"branch_size": len(branch_nodes), "auto_generated": True}
        )

        db.add(summary_node)
        db.commit()
        db.refresh(summary_node)

        # 创建总结连接边
        created_edges = []
        for node in branch_nodes:
            edge = Edge(
                user_id=user_id,
                from_node_id=node.id,
                to_node_id=summary_node.id,
                relation_type="总结自",
                edge_metadata={"auto_summarized": True}
            )
            db.add(edge)
            created_edges.append(edge_to_dict(edge))

        db.commit()

        # 广播总结节点
        await manager.broadcast_graph_update(
            user_id,
            "nodes_added",
            {
                "nodes": [node_to_dict(summary_node)],
                "edges": created_edges
            }
        )

        print(f"Auto-created branch summary for user {user_id} with {len(branch_nodes)} nodes")

    except Exception as e:
        print(f"Error in create_branch_summary_async: {e}")


def node_to_dict(node: Node) -> Dict[str, Any]:
    """将 Node 对象转换为字典，确保 UUID 可序列化"""
    node_type = node.type
    if hasattr(node_type, 'value'):
        node_type = node_type.value

    return {
        "id": str(node.id),
        "user_id": str(node.user_id),
        "type": node_type,
        "content": node.content,
        "summary": node.summary,
        "concepts": node.concepts,
        "reasoning_sources": [str(rs) for rs in node.reasoning_sources] if node.reasoning_sources else None,
        "attention_weight": node.attention_weight,
        "metadata": node.node_metadata,
        "created_at": node.created_at.isoformat() if node.created_at else None,
        "updated_at": node.updated_at.isoformat() if node.updated_at else None,
    }

def edge_to_dict(edge: Edge) -> Dict[str, Any]:
    """将 Edge 对象转换为字典，确保 UUID 可序列化"""
    return {
        "id": str(edge.id),
        "user_id": str(edge.user_id),
        "from_node_id": str(edge.from_node_id),
        "to_node_id": str(edge.to_node_id),
        "relation_type": edge.relation_type,
        "metadata": edge.edge_metadata,
        "created_at": edge.created_at.isoformat() if edge.created_at else None,
    }
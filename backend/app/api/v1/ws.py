"""
WebSocket相关API路由
实时图谱更新推送
"""

import uuid
import logging
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, BackgroundTasks
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.core.websocket import manager
from app.core.security import verify_token
from app.api.v1.auth import get_user_by_username
from app.database import SessionLocal
from app.models.node import Node
from app.models.edge import Edge
from app.services.llm_service import llm_service
import asyncio
import json
from typing import Dict, Any, List
import re
from sklearn.cluster import KMeans
import numpy as np

logger = logging.getLogger(__name__)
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
        logger.info(f"User {user_id} connected via WebSocket")
        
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
                logger.warning(f"Invalid JSON message: {data}")
            except Exception as e:
                logger.error(f"Error handling message: {e}")
                await websocket.send_json({
                    "type": "error",
                    "message": str(e)
                })
                
    except WebSocketDisconnect:
        if user:
            manager.disconnect(websocket, user.id if hasattr(user, 'id') else user_id if 'user_id' in locals() else 0)
            logger.info(f"User disconnected")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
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
        # 方案B：LLM提炼用户意图作为summary
        logger.info(f"提炼用户意图: {content[:50]}...")
        user_intent = await llm_service.extract_intent(content)
        
        user_node = Node(
            user_id=user_id,
            type="user_message",
            content=content,  # 保留完整原文
            summary=user_intent,  # LLM提炼的核心意图
            node_metadata={"original_input": content}
        )
        db.add(user_node)
        db.commit()
        db.refresh(user_node)
        
        logger.info(f"用户意图提炼完成: '{content[:30]}...' → '{user_intent}'")
        
        # 阶段1.1: 自动寻找上一次的用户消息节点（时序连接）
        if not parent_node_id:
            # 只连接到上一次用户消息，避免指向AI消息导致混乱
            parent = db.query(Node).filter(
                Node.user_id == user_id,
                Node.type == "user_message",
                Node.id != user_node.id  # 排除当前节点
            ).order_by(Node.created_at.desc()).first()
            
            if parent:
                parent_node_id = parent.id
        
        # 阶段1.2: 创建时序边（如果有父节点）
        parent_edge = None
        if parent_node_id:
            parent_edge = Edge(
                user_id=user_id,
                from_node_id=user_node.id,       # 从当前节点
                to_node_id=parent_node_id,        # 指向父节点（向上追溯）
                relation_type="追溯自",
                edge_metadata={"edge_type": "temporal", "auto_created": True}
            )
            db.add(parent_edge)
            db.commit()
            db.refresh(parent_edge)
            
            logger.info(f"创建时序边: {user_node.id} → {parent_node_id}")
        
        # 立即推送用户消息（给用户即时反馈）
        await manager.broadcast_graph_update(
            user_id=user_id,
            update_type="nodes_added",
            data={
                "nodes": [node_to_dict(user_node)],
                "edges": [edge_to_dict(parent_edge)] if parent_edge else []
            }
        )
        
        # 发送状态消息：开始处理
        await manager.send_personal_message({
            "type": "processing_status",
            "status": "thinking",
            "message": "正在思考回复..."
        }, user_id)
        
        # 阶段2: 异步处理AI回复（不阻塞用户界面）
        # 注意：必须传递user_node.id而不是其他ID
        asyncio.create_task(
            generate_ai_response_async(user_id, user_node.id, parent_node_id, content)
        )
        
    except Exception as e:
        logger.error(f"处理消息失败: {e}", exc_info=True)
        await websocket.send_json({
            "type": "error",
            "message": str(e)
        })
    finally:
        db.close()


async def generate_ai_response_async(user_id: uuid.UUID, user_node_id: uuid.UUID, parent_node_id: uuid.UUID | None, user_content: str):
    """异步生成AI回复并触发智能操作"""
    db = SessionLocal()
    try:
        logger.info(f"开始生成AI回复: {user_content[:50]}...")
        
        # 获取上下文节点
        context_nodes = db.query(Node).filter(
            Node.user_id == user_id
        ).order_by(Node.created_at.desc()).limit(10).all()
        
        logger.info(f"上下文节点数量: {len(context_nodes)}")
        
        # 调用LLM生成回复
        ai_response_content = await llm_service.generate_response(
            user_message=user_content,
            context_nodes=context_nodes
        )
        
        logger.info(f"AI回复生成完成，长度: {len(ai_response_content)}")
        logger.debug(f"AI回复内容: {ai_response_content[:200]}")
        
        # 发送状态：正在提取知识点
        await manager.send_personal_message({
            "type": "processing_status",
            "status": "extracting",
            "message": "正在提取知识点..."
        }, user_id)
        
        # ===== 方案B（纯知识图谱）：不创建AI回复节点，直接拆分成知识点 =====
        logger.info("开始提取知识点（方案B：纯知识图谱模式）...")
        knowledge_points = await llm_service.extract_knowledge_points(ai_response_content, max_points=7)
        
        # 验证user_node是否存在
        user_node = db.query(Node).filter(Node.id == user_node_id).first()
        if not user_node:
            logger.error(f"用户节点不存在: {user_node_id}")
            return
        
        if knowledge_points and len(knowledge_points) > 0:
            logger.info(f"提取到 {len(knowledge_points)} 个知识点，创建信息节点...")
            
            created_nodes = []
            created_edges = []
            
            for idx, point in enumerate(knowledge_points):
                # 创建知识点节点（核心改进：AI原文存储在metadata中）
                point_node = Node(
                    user_id=user_id,
                    type="reference_message",
                    content=point.get('content', ''),
                    summary=point.get('title', ''),
                    concepts=[point.get('title', '')],
                    reasoning_sources=[user_node_id],  # 来源于用户问题
                    attention_weight=0.8,
                    node_metadata={
                        "auto_generated": True,
                        "ai_source_text": ai_response_content,  # 【关键】完整AI原文
                        "user_question": user_content,  # 用户问题
                        "point_index": idx,
                        "extraction_timestamp": str(db.query(func.now()).scalar())
                    }
                )
                db.add(point_node)
                db.flush()
                
                # 创建边1：用户问题 -> 知识点（直接连接）
                user_to_point_edge = Edge(
                    user_id=user_id,
                    from_node_id=user_node_id,
                    to_node_id=point_node.id,
                    relation_type="引出知识点",
                    edge_metadata={"edge_type": "structural", "order": idx}
                )
                db.add(user_to_point_edge)
                created_edges.append(user_to_point_edge)
                
                created_nodes.append(point_node)
            
            db.commit()
            
            # 刷新所有对象
            for node in created_nodes:
                db.refresh(node)
            for edge in created_edges:
                db.refresh(edge)
            
            # 发送状态：正在分析关联
            await manager.send_personal_message({
                "type": "processing_status",
                "status": "analyzing",
                "message": f"正在分析 {len(created_nodes)} 个知识点的关联..."
            }, user_id)
            
            # ===== 使用LLM智能发现语义关联（更准确）=====
            logger.info("开始LLM语义关联分析...")
            
            # 获取用户的所有历史节点（用于跨对话关联）
            all_user_nodes = db.query(Node).filter(
                Node.user_id == user_id,
                Node.type.in_(["reference_message", "topic_node"])
            ).all()
            
            # 排除刚创建的节点，只保留历史节点
            historical_nodes = [n for n in all_user_nodes if n.id not in [cn.id for cn in created_nodes]]
            
            # 限制候选节点数量（最近的20个）
            candidate_nodes = sorted(historical_nodes, key=lambda n: n.created_at, reverse=True)[:20]
            
            # 准备节点信息给LLM
            new_nodes_info = [
                {
                    "id": str(node.id),
                    "title": node.summary or "",
                    "content": node.content or ""
                }
                for node in created_nodes
            ]
            
            candidate_nodes_info = [
                {
                    "id": str(node.id),
                    "title": node.summary or "",
                    "content": node.content or ""
                }
                for node in candidate_nodes
            ]
            
            semantic_edges = []
            
            if len(new_nodes_info) > 0:
                # 调用LLM发现语义关联
                relations = await llm_service.discover_semantic_relations(
                    new_nodes=new_nodes_info,
                    candidate_nodes=candidate_nodes_info,
                    max_relations=15
                )
                
                logger.info(f"LLM发现 {len(relations)} 条语义关联")
                
                # 创建ID映射（前8位 -> 完整UUID）
                id_map = {}
                for node in created_nodes + candidate_nodes:
                    id_map[str(node.id)[:8]] = node.id
                
                # 创建语义边
                for rel in relations:
                    from_id_short = rel.get('from_id', '')
                    to_id_short = rel.get('to_id', '')
                    reason = rel.get('reason', '语义相关')
                    
                    # 匹配完整UUID
                    from_id = id_map.get(from_id_short)
                    to_id = id_map.get(to_id_short)
                    
                    if from_id and to_id and from_id != to_id:
                        # 检查是否已存在相同的边（避免重复）
                        existing = db.query(Edge).filter(
                            Edge.from_node_id == from_id,
                            Edge.to_node_id == to_id,
                            Edge.relation_type == "语义关联"
                        ).first()
                        
                        if not existing:
                            is_cross_conversation = to_id in [n.id for n in candidate_nodes]
                            
                            semantic_edge = Edge(
                                user_id=user_id,
                                from_node_id=from_id,
                                to_node_id=to_id,
                                relation_type="语义关联",
                                edge_metadata={
                                    "edge_type": "semantic",
                                    "auto_discovered": True,
                                    "llm_generated": True,
                                    "cross_conversation": is_cross_conversation,
                                    "relation_reason": reason
                                }
                            )
                            db.add(semantic_edge)
                            semantic_edges.append(semantic_edge)
                            
                            # 获取节点标题用于日志
                            from_title = next((n.summary for n in created_nodes + candidate_nodes if n.id == from_id), "")
                            to_title = next((n.summary for n in created_nodes + candidate_nodes if n.id == to_id), "")
                            
                            if is_cross_conversation:
                                logger.info(f"🔗 跨对话关联: {from_title} → {to_title} ({reason})")
                            else:
                                logger.info(f"🔗 语义关联: {from_title} ↔ {to_title} ({reason})")
                        else:
                            logger.debug(f"跳过已存在的关联: {from_id_short} -> {to_id_short}")
            
            if semantic_edges:
                db.commit()
                for edge in semantic_edges:
                    db.refresh(edge)
                logger.info(f"自动发现 {len(semantic_edges)} 条语义关联")
            
            # 推送所有节点和边（一次性推送，减少闪烁）
            all_edges_to_push = created_edges + semantic_edges
            
            await manager.broadcast_graph_update(
                user_id=user_id,
                update_type="nodes_added",
                data={
                    "nodes": [node_to_dict(node) for node in created_nodes],
                    "edges": [edge_to_dict(edge) for edge in all_edges_to_push]
                }
            )
            
            logger.info(f"✅ 成功推送 {len(created_nodes)} 个知识点节点，{len(all_edges_to_push)} 条边")
            logger.info(f"📊 图谱结构: 用户问题 → {len(created_nodes)} 个知识点，{len(semantic_edges)} 条语义关联")
            
            # 发送状态：处理完成
            await manager.send_personal_message({
                "type": "processing_status",
                "status": "completed",
                "message": f"知识图谱已更新",
                "stats": {
                    "knowledge_points": len(created_nodes),
                    "semantic_relations": len(semantic_edges),
                    "total_edges": len(all_edges_to_push)
                }
            }, user_id)
        else:
            logger.warning(f"未提取到知识点，创建简单AI回复节点")
            # 如果无法提取知识点，创建简单的AI回复节点
            simple_ai_node = Node(
                user_id=user_id,
                type="ai_response",
                content=ai_response_content,
                summary=ai_response_content[:100] if len(ai_response_content) > 100 else ai_response_content,
                node_metadata={"simple_response": True}
            )
            db.add(simple_ai_node)
            
            simple_edge = None
            if user_node:
                simple_edge = Edge(
                    user_id=user_id,
                    from_node_id=user_node_id,
                    to_node_id=simple_ai_node.id,
                    relation_type="因果",
                    edge_metadata=None
                )
                db.add(simple_edge)
            
            db.commit()
            db.refresh(simple_ai_node)
            if simple_edge:
                db.refresh(simple_edge)
            
            await manager.broadcast_graph_update(
                user_id=user_id,
                update_type="nodes_added",
                data={
                    "nodes": [node_to_dict(simple_ai_node)],
                    "edges": [edge_to_dict(simple_edge)] if simple_edge else []
                }
            )
        
        # ===== 智能节点创建 (后台任务) =====
        # 在知识点创建后，可以触发主题聚类等智能操作
        # 注意：方案B中没有ai_node，这里暂时跳过
        # await trigger_smart_operations_async(user_id, user_node_id, None)

    except Exception as e:
        logger.error(f"AI响应生成严重错误: {e}", exc_info=True)
        
        # 发送错误通知给用户
        try:
            await manager.send_personal_message({
                "type": "error",
                "message": f"AI响应生成失败: {str(e)}"
            }, user_id)
        except:
            pass
    finally:
        db.close()


async def trigger_smart_operations_async(user_id: uuid.UUID, user_node_id: uuid.UUID, ai_node_id: uuid.UUID):
    """Asynchronously trigger and run smart operations."""
    logger.info(f"触发智能操作: user_id={user_id}")
    await check_and_create_topic_clusters(user_id)
    # await check_and_create_branch_summaries(user_id, ai_node_id)


def run_clustering(embeddings: np.ndarray, node_ids: List[uuid.UUID]):
    """Synchronous function to run CPU-bound clustering."""
    if len(embeddings) < 3:
        return {}

    # Determine the optimal number of clusters
    num_clusters = max(2, min(5, len(embeddings) // 3))
    
    kmeans = KMeans(n_clusters=num_clusters, random_state=0, n_init=10)
    kmeans.fit(embeddings)
    
    clusters = {i: [] for i in range(num_clusters)}
    for i, node_id in enumerate(node_ids):
        clusters[kmeans.labels_[i]].append(node_id)
        
    return clusters


async def check_and_create_topic_clusters(user_id: uuid.UUID):
    """Check for clustering opportunities and create topic nodes."""
    db = SessionLocal()
    try:
        ai_nodes_count = db.query(Node).filter(
            Node.user_id == user_id,
            Node.type == "ai_response"
        ).count()

        # Trigger clustering at certain thresholds
        if ai_nodes_count >= 5 and ai_nodes_count % 5 == 0:
            logger.info(f"达到阈值，开始聚类分析: user_id={user_id}")
            
            nodes_to_cluster = db.query(Node).filter(
                Node.user_id == user_id,
                Node.type == "ai_response"
            ).all()

            # Asynchronously get embeddings for all nodes
            embedding_tasks = [llm_service.get_embedding(node.content) for node in nodes_to_cluster if node.content]
            embeddings_list = await asyncio.gather(*embedding_tasks)
            
            # Filter out nodes where embedding failed
            valid_nodes_with_embeddings = [
                (nodes_to_cluster[i], emb) for i, emb in enumerate(embeddings_list) if emb is not None
            ]

            if len(valid_nodes_with_embeddings) < 3:
                return

            node_ids = [node.id for node, emb in valid_nodes_with_embeddings]
            embeddings = np.array([emb for node, emb in valid_nodes_with_embeddings])

            # Run the CPU-bound clustering in a separate thread
            clusters = await asyncio.to_thread(run_clustering, embeddings, node_ids)

            if not clusters:
                return

            created_topics = 0
            for cluster_id, node_ids in clusters.items():
                if len(node_ids) < 2:
                    continue

                # Get the content of the clustered nodes
                clustered_nodes = db.query(Node).filter(Node.id.in_(node_ids)).all()
                
                # Use LLM to generate a topic name for the cluster
                topic_prompt = "Generate a short, concise topic title (4-6 words) for a cluster of nodes with the following content:\n\n"
                for i, node in enumerate(clustered_nodes[:5]): # Use up to 5 nodes for the prompt
                    topic_prompt += f"{i+1}. {node.summary or node.content[:100]}\n"
                
                topic_name = await llm_service.generate_response(user_message=topic_prompt, context_nodes=[])

                # Create the topic node
                topic_node = Node(
                    user_id=user_id,
                    type="topic_node",
                    content=f"# {topic_name}",
                    summary=f"A cluster of {len(node_ids)} nodes related to '{topic_name}'",
                    reasoning_sources=node_ids,
                    attention_weight=1.2,
                    node_metadata={"cluster_size": len(node_ids), "auto_generated": True}
                )
                db.add(topic_node)
                db.commit()
                db.refresh(topic_node)

                # Create edges from the topic node to each node in the cluster
                new_edges = []
                for node_id in node_ids:
                    edge = Edge(
                        user_id=user_id,
                        from_node_id=topic_node.id,
                        to_node_id=node_id,
                        relation_type="主题包含",
                    )
                    db.add(edge)
                    new_edges.append(edge_to_dict(edge))
                db.commit()

                # Broadcast the new topic node and its edges
                await manager.broadcast_graph_update(
                    user_id,
                    "nodes_added",
                    {
                        "nodes": [node_to_dict(topic_node)],
                        "edges": new_edges
                    }
                )
                created_topics += 1

            if created_topics > 0:
                logger.info(f"自动创建 {created_topics} 个主题聚类节点")

    except Exception as e:
        logger.error(f"主题聚类失败: {e}", exc_info=True)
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
        logger.error(f"创建浓缩节点失败: {e}", exc_info=True)


async def check_and_create_branch_summaries(user_id: uuid.UUID, start_node_id: uuid.UUID):
    """Check for long branches and create summary nodes."""
    db = SessionLocal()
    try:
        # Traverse upwards from the start_node_id to find the branch
        branch_nodes = []
        current_node = db.query(Node).filter(Node.id == start_node_id).first()
        while current_node and len(branch_nodes) < 7: # Limit branch length for summarization
            branch_nodes.append(current_node)
            # Find the parent node (assuming a simple linear chain for now)
            parent_edge = db.query(Edge).filter(Edge.to_node_id == current_node.id).first()
            if not parent_edge:
                break
            current_node = db.query(Node).filter(Node.id == parent_edge.from_node_id).first()
        
        branch_nodes.reverse() # Order from oldest to newest

        if len(branch_nodes) >= 5: # Threshold for creating a summary
            logger.info(f"发现 {len(branch_nodes)} 个节点的分支，创建总结...")
            
            branch_content = "\n".join([f"- {node.content}" for node in branch_nodes])
            summary_prompt = f"Please provide a one-paragraph summary of the following conversation branch:\n\n{branch_content}"

            summary_text = await llm_service.generate_response(user_message=summary_prompt, context_nodes=[])
            
            summary_node = Node(
                user_id=user_id,
                type="summary_node",
                content=f"## Branch Summary\n\n{summary_text}",
                summary="Branch Summary",
                reasoning_sources=[node.id for node in branch_nodes],
                attention_weight=1.5,
                node_metadata={"branch_size": len(branch_nodes), "auto_generated": True}
            )
            db.add(summary_node)
            db.commit()
            db.refresh(summary_node)

            new_edges = []
            for node in branch_nodes:
                edge = Edge(
                    user_id=user_id,
                    from_node_id=node.id,
                    to_node_id=summary_node.id,
                    relation_type="总结自",
                )
                db.add(edge)
                new_edges.append(edge_to_dict(edge))
            db.commit()

            await manager.broadcast_graph_update(
                user_id,
                "nodes_added",
                {
                    "nodes": [node_to_dict(summary_node)],
                    "edges": new_edges
                }
            )
            logger.info(f"自动创建分支总结")

    except Exception as e:
        logger.error(f"创建分支总结失败: {e}", exc_info=True)
    finally:
        db.close()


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

        logger.info(f"自动创建浓缩节点，包含 {len(source_node_ids)} 个源节点")

    except Exception as e:
        logger.error(f"创建浓缩节点失败: {e}", exc_info=True)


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
                    logger.info(f"自动创建 {created_topics} 个主题节点")

    except Exception as e:
        logger.error(f"主题聚类失败: {e}", exc_info=True)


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
        
        logger.info(f"自动创建分支总结，包含 {len(branch_nodes)} 个节点")

    except Exception as e:
        logger.error(f"创建分支总结失败: {e}", exc_info=True)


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


# 旧的规则匹配函数已删除，现在使用LLM智能发现语义关联
"""
WebSocket相关API路由
实时图谱更新推送
"""

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from app.core.websocket import manager
from app.core.security import verify_token
from app.api.v1.auth import get_user_by_username
from app.database import SessionLocal
from app.models.node import Node
from app.models.edge import Edge
from app.services.llm_service import llm_service
import json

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


async def handle_send_message(websocket: WebSocket, user_id: int, message: dict):
    """处理WebSocket发送消息请求"""
    db = SessionLocal()
    try:
        content = message.get('content')
        parent_node_id = message.get('parent_node_id')
        
        if not content:
            await websocket.send_json({
                "type": "error",
                "message": "Content is required"
            })
            return
        
        # 1. 创建用户消息节点
        user_node = Node(
            user_id=user_id,
            type="user_message",
            content=content,
            node_metadata=None
        )
        db.add(user_node)
        db.commit()
        db.refresh(user_node)
        
        # 2. 自动寻找父节点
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
        
        # 3. 获取上下文节点
        context_nodes = db.query(Node).filter(
            Node.user_id == user_id
        ).order_by(Node.created_at.desc()).limit(10).all()
        
        # 4. 调用LLM生成回复
        ai_response_content = await llm_service.generate_response(
            user_message=content,
            context_nodes=context_nodes
        )
        
        # 5. 创建AI响应节点
        ai_node = Node(
            user_id=user_id,
            type="ai_response",
            content=ai_response_content,
            node_metadata=None
        )
        db.add(ai_node)
        db.commit()
        db.refresh(ai_node)
        
        # 6. 创建边：用户消息 -> AI回复
        edge = Edge(
            user_id=user_id,
            from_node_id=user_node.id,
            to_node_id=ai_node.id,
            relation_type="因果",
            edge_metadata=None
        )
        db.add(edge)
        
        # 7. 如果有父节点，创建：父节点 -> 用户消息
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
        
        # 8. 推送图谱更新给用户
        await manager.broadcast_graph_update(
            user_id=user_id,
            update_type="nodes_added",
            data={
                "user_node": {
                    "id": user_node.id,
                    "user_id": user_node.user_id,
                    "type": user_node.type,
                    "content": user_node.content,
                    "metadata": {},
                    "created_at": user_node.created_at.isoformat(),
                    "updated_at": user_node.updated_at.isoformat()
                },
                "ai_node": {
                    "id": ai_node.id,
                    "user_id": ai_node.user_id,
                    "type": ai_node.type,
                    "content": ai_node.content,
                    "metadata": {},
                    "created_at": ai_node.created_at.isoformat(),
                    "updated_at": ai_node.updated_at.isoformat()
                },
                "edges": [
                    {
                        "id": edge.id,
                        "from_node_id": edge.from_node_id,
                        "to_node_id": edge.to_node_id,
                        "relation_type": edge.relation_type
                    }
                ] + ([{
                    "id": parent_edge.id,
                    "from_node_id": parent_edge.from_node_id,
                    "to_node_id": parent_edge.to_node_id,
                    "relation_type": parent_edge.relation_type
                }] if parent_edge else [])
            }
        )
        
    except Exception as e:
        print(f"Error in handle_send_message: {e}")
        await websocket.send_json({
            "type": "error",
            "message": str(e)
        })
    finally:
        db.close()
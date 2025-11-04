"""
WebSocket连接管理
用于实时推送图谱更新
"""

from typing import Dict, Set
from fastapi import WebSocket
import json
from datetime import datetime


class ConnectionManager:
    """WebSocket连接管理器"""
    
    def __init__(self):
        # 用户ID -> WebSocket连接集合
        self.active_connections: Dict[int, Set[WebSocket]] = {}

    async def connect(self, websocket: WebSocket, user_id: int):
        """连接WebSocket"""
        await websocket.accept()
        if user_id not in self.active_connections:
            self.active_connections[user_id] = set()
        self.active_connections[user_id].add(websocket)
        print(f"User {user_id} connected. Total connections: {len(self.active_connections[user_id])}")

    def disconnect(self, websocket: WebSocket, user_id: int):
        """断开WebSocket连接"""
        if user_id in self.active_connections:
            self.active_connections[user_id].discard(websocket)
            if not self.active_connections[user_id]:
                del self.active_connections[user_id]
        print(f"User {user_id} disconnected")

    async def send_personal_message(self, message: dict, user_id: int):
        """向指定用户的所有连接发送消息"""
        if user_id in self.active_connections:
            message_data = {
                **message,
                "timestamp": datetime.utcnow().isoformat()
            }
            for connection in self.active_connections[user_id]:
                try:
                    await connection.send_json(message_data)
                except Exception as e:
                    print(f"Error sending message to user {user_id}: {e}")

    async def broadcast_graph_update(self, user_id: int, update_type: str, data: dict):
        """广播图谱更新"""
        message = {
            "type": update_type,
            "data": data
        }
        await self.send_personal_message(message, user_id)


# 全局连接管理器实例
manager = ConnectionManager()
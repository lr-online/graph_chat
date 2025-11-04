"""
基于注意力的AI上下文服务
根据用户的注意力权重动态选择和排序AI上下文
"""

from sqlalchemy.orm import Session
from typing import List, Dict, Any
from datetime import datetime, timedelta
from app.models.node import Node
from app.models.edge import Edge
from app.models.attention_weight import AttentionWeight
from app.models.attention_log import AttentionLog
import json


class AttentionContextService:
    """基于注意力的上下文服务"""
    
    def __init__(self, db: Session):
        self.db = db
    
    async def get_attention_aware_context(
        self, 
        user_id: int, 
        base_message: str, 
        parent_node_id: int = None,
        context_limit: int = 5
    ) -> Dict[str, Any]:
        """
        获取基于注意力的上下文
        
        Args:
            user_id: 用户ID
            base_message: 基础消息
            parent_node_id: 父节点ID
            context_limit: 上下文节点限制数量
        """
        
        # 1. 获取高注意力节点
        high_attention_nodes = await self._get_high_attention_nodes(
            user_id, limit=context_limit
        )
        
        # 2. 获取相关上下文节点
        related_context = await self._get_related_context(
            user_id, parent_node_id, base_message
        )
        
        # 3. 合并并排序上下文
        prioritized_context = await self._prioritize_context(
            user_id, high_attention_nodes, related_context
        )
        
        # 4. 生成上下文提示
        context_prompt = self._generate_context_prompt(prioritized_context)
        
        return {
            "context_nodes": prioritized_context,
            "context_prompt": context_prompt,
            "attention_summary": self._generate_attention_summary(prioritized_context),
            "recommendations": await self._generate_recommendations(user_id)
        }
    
    async def _get_high_attention_nodes(
        self, 
        user_id: int, 
        limit: int = 5
    ) -> List[Dict[str, Any]]:
        """获取高注意力节点"""
        
        # 获取最近7天内的高注意力权重节点
        recent_high_weights = self.db.query(AttentionWeight).filter(
            AttentionWeight.user_id == user_id,
            AttentionWeight.weight > 1.0,
            AttentionWeight.last_updated >= datetime.utcnow() - timedelta(days=7)
        ).order_by(AttentionWeight.weight.desc()).limit(limit).all()
        
        if not recent_high_weights:
            # 如果没有高权重节点，获取最近的交互节点
            return await self._get_recent_interaction_nodes(user_id, limit)
        
        # 获取对应的节点信息
        node_ids = [w.node_id for w in recent_high_weights]
        nodes = self.db.query(Node).filter(
            Node.id.in_(node_ids),
            Node.user_id == user_id
        ).all()
        
        # 构建结果
        result = []
        for node in nodes:
            weight_record = next(
                (w for w in recent_high_weights if w.node_id == node.id), 
                None
            )
            result.append({
                "node_id": node.id,
                "content": node.content,
                "type": node.type,
                "attention_weight": weight_record.weight if weight_record else 0.0,
                "relevance_reason": "高注意力权重",
                "created_at": node.created_at.isoformat()
            })
        
        return result
    
    async def _get_recent_interaction_nodes(
        self, 
        user_id: int, 
        limit: int = 5
    ) -> List[Dict[str, Any]]:
        """获取最近交互的节点"""
        
        recent_logs = self.db.query(AttentionLog).filter(
            AttentionLog.user_id == user_id,
            AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=3)
        ).order_by(AttentionLog.timestamp.desc()).limit(limit * 2).all()
        
        if not recent_logs:
            return []
        
        # 按节点聚合交互次数
        node_interactions = {}
        for log in recent_logs:
            if log.node_id not in node_interactions:
                node_interactions[log.node_id] = {
                    "count": 0,
                    "actions": []
                }
            node_interactions[log.node_id]["count"] += 1
            node_interactions[log.node_id]["actions"].append(log.action_type)
        
        # 获取最活跃的节点
        top_nodes = sorted(
            node_interactions.items(),
            key=lambda x: x[1]["count"],
            reverse=True
        )[:limit]
        
        # 获取节点信息
        node_ids = [node_id for node_id, _ in top_nodes]
        nodes = self.db.query(Node).filter(
            Node.id.in_(node_ids),
            Node.user_id == user_id
        ).all()
        
        result = []
        for node in nodes:
            interactions = node_interactions.get(node.id, {"count": 0, "actions": []})
            result.append({
                "node_id": node.id,
                "content": node.content,
                "type": node.type,
                "attention_weight": interactions["count"] * 0.5,  # 模拟权重
                "relevance_reason": f"最近交互 ({interactions['count']} 次)",
                "created_at": node.created_at.isoformat()
            })
        
        return result
    
    async def _get_related_context(
        self, 
        user_id: int, 
        parent_node_id: int = None,
        message: str = ""
    ) -> List[Dict[str, Any]]:
        """获取相关上下文节点"""
        
        related_nodes = []
        
        # 如果有父节点，获取父节点的邻居节点
        if parent_node_id:
            neighbors = self.db.query(Edge).filter(
                ((Edge.from_node_id == parent_node_id) | (Edge.to_node_id == parent_node_id)),
                Edge.user_id == user_id
            ).all()
            
            neighbor_ids = set()
            for edge in neighbors:
                neighbor_ids.add(edge.from_node_id if edge.to_node_id == parent_node_id else edge.to_node_id)
            
            if neighbor_ids:
                neighbor_nodes = self.db.query(Node).filter(
                    Node.id.in_(neighbor_ids),
                    Node.user_id == user_id
                ).all()
                
                for node in neighbor_nodes:
                    related_nodes.append({
                        "node_id": node.id,
                        "content": node.content,
                        "type": node.type,
                        "attention_weight": 1.0,  # 基础权重
                        "relevance_reason": "邻居节点",
                        "created_at": node.created_at.isoformat()
                    })
        
        # 基于消息内容相似性（简单的关键词匹配）
        message_words = set(message.lower().split())
        if message_words:
            all_nodes = self.db.query(Node).filter(
                Node.user_id == user_id,
                Node.type.in_(['user_message', 'ai_response'])
            ).limit(20).all()
            
            for node in all_nodes:
                node_words = set(node.content.lower().split())
                common_words = message_words.intersection(node_words)
                if len(common_words) >= 2:  # 至少2个共同词汇
                    similarity_score = len(common_words) / len(message_words.union(node_words))
                    related_nodes.append({
                        "node_id": node.id,
                        "content": node.content,
                        "type": node.type,
                        "attention_weight": similarity_score,
                        "relevance_reason": f"内容相似 ({len(common_words)} 个共同词)",
                        "created_at": node.created_at.isoformat()
                    })
        
        return related_nodes
    
    async def _prioritize_context(
        self, 
        user_id: int, 
        high_attention_nodes: List[Dict],
        related_nodes: List[Dict]
    ) -> List[Dict[str, Any]]:
        """合并并排序上下文节点"""
        
        # 合并所有节点
        all_nodes = high_attention_nodes + related_nodes
        
        # 去重（基于node_id）
        unique_nodes = {}
        for node in all_nodes:
            node_id = node["node_id"]
            if node_id not in unique_nodes or node["attention_weight"] > unique_nodes[node_id]["attention_weight"]:
                unique_nodes[node_id] = node
        
        # 按注意力权重排序
        sorted_nodes = sorted(
            unique_nodes.values(),
            key=lambda x: x["attention_weight"],
            reverse=True
        )
        
        return sorted_nodes[:5]  # 返回前5个最相关的节点
    
    def _generate_context_prompt(self, context_nodes: List[Dict]) -> str:
        """生成上下文提示"""
        
        if not context_nodes:
            return ""
        
        context_parts = []
        for i, node in enumerate(context_nodes):
            context_parts.append(
                f"{i+1}. [{node['type']}] {node['content'][:100]}... "
                f"(注意力权重: {node['attention_weight']:.2f}, 原因: {node['relevance_reason']})"
            )
        
        return f"""基于以下用户的注意力历史和相关内容，请考虑这些上下文信息来生成回答：

{chr(10).join(context_parts)}

请根据用户的思维模式和兴趣重点来调整回答风格和重点。"""
    
    def _generate_attention_summary(self, context_nodes: List[Dict]) -> Dict[str, Any]:
        """生成注意力摘要"""
        
        if not context_nodes:
            return {"total_nodes": 0, "avg_weight": 0, "top_types": [], "focus_areas": []}
        
        total_weight = sum(node["attention_weight"] for node in context_nodes)
        avg_weight = total_weight / len(context_nodes)
        
        # 统计节点类型
        type_counts = {}
        for node in context_nodes:
            type_counts[node["type"]] = type_counts.get(node["type"], 0) + 1
        
        # 获取最频繁的类型
        top_types = sorted(type_counts.items(), key=lambda x: x[1], reverse=True)[:3]
        
        # 识别关注区域（基于内容关键词）
        focus_keywords = self._extract_focus_keywords([node["content"] for node in context_nodes])
        
        return {
            "total_nodes": len(context_nodes),
            "avg_weight": round(avg_weight, 2),
            "top_types": [{"type": t, "count": c} for t, c in top_types],
            "focus_areas": focus_keywords[:5],  # 前5个关键词
            "attention_pattern": "高集中度" if avg_weight > 2.0 else "均衡分布" if avg_weight > 1.0 else "分散关注"
        }
    
    def _extract_focus_keywords(self, contents: List[str]) -> List[str]:
        """提取关注关键词"""
        
        # 简单的关键词提取（实际项目中可能需要使用NLP库）
        all_words = []
        for content in contents:
            # 去除标点符号并分词
            words = content.lower().replace(',', '').replace('.', '').replace('?', '').replace('!', '').split()
            # 过滤常见停用词
            stop_words = {'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'my', 'your', 'his', 'her', 'its', 'our', 'their'}
            words = [word for word in words if len(word) > 2 and word not in stop_words]
            all_words.extend(words)
        
        # 统计词频
        word_counts = {}
        for word in all_words:
            word_counts[word] = word_counts.get(word, 0) + 1
        
        # 返回最频繁的词
        return sorted(word_counts.keys(), key=lambda x: word_counts[x], reverse=True)
    
    async def _generate_recommendations(self, user_id: int) -> List[Dict[str, str]]:
        """生成个性化推荐"""
        
        recommendations = []
        
        # 获取用户最近的活动模式
        recent_logs = self.db.query(AttentionLog).filter(
            AttentionLog.user_id == user_id,
            AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=7)
        ).all()
        
        if not recent_logs:
            return [{
                "type": "exploration",
                "title": "开始探索",
                "description": "开始与AI对话，构建您的知识图谱"
            }]
        
        # 分析活动模式
        action_counts = {}
        for log in recent_logs:
            action_counts[log.action_type] = action_counts.get(log.action_type, 0) + 1
        
        # 基于活动模式生成推荐
        if action_counts.get('click', 0) > action_counts.get('edit', 0):
            recommendations.append({
                "type": "content_creation",
                "title": "深化讨论",
                "description": "您经常点击节点，可以尝试编辑和扩展相关内容"
            })
        
        if action_counts.get('expand', 0) > 2:
            recommendations.append({
                "type": "exploration",
                "title": "深度挖掘",
                "description": "您喜欢展开节点，可以尝试构建更复杂的知识关联"
            })
        
        # 默认推荐
        if len(recommendations) == 0:
            recommendations.append({
                "type": "organization",
                "title": "整理图谱",
                "description": "建议您整理和优化当前的知识结构"
            })
        
        return recommendations[:3]  # 返回最多3个推荐
    
    async def update_attention_based_on_response(
        self, 
        user_id: int, 
        node_id: int, 
        response_quality: str = "standard"
    ):
        """
        基于AI回答质量更新注意力权重
        
        Args:
            user_id: 用户ID
            node_id: 节点ID
            response_quality: 回答质量 (high, standard, low)
        """
        
        # 质量权重映射
        quality_weights = {
            "high": 2.0,
            "standard": 1.0,
            "low": 0.5
        }
        
        weight_delta = quality_weights.get(response_quality, 1.0)
        
        # 更新注意力权重
        weight_record = self.db.query(AttentionWeight).filter(
            AttentionWeight.user_id == user_id,
            AttentionWeight.node_id == node_id
        ).first()
        
        if weight_record:
            weight_record.weight += weight_delta
            weight_record.last_updated = datetime.utcnow()
        else:
            weight_record = AttentionWeight(
                user_id=user_id,
                node_id=node_id,
                weight=weight_delta,
                last_updated=datetime.utcnow()
            )
            self.db.add(weight_record)
        
        self.db.commit()
"""
图谱压缩服务
自动聚合相似节点、归档旧节点、生成总结节点
"""

from sqlalchemy.orm import Session
from sqlalchemy import and_, func, desc, or_
from typing import List, Dict, Any, Set, Tuple
from datetime import datetime, timedelta
from app.models.node import Node
from app.models.edge import Edge
from app.models.attention_weight import AttentionWeight
from app.models.graph_compression_log import GraphCompressionLog
import re
import json
from collections import defaultdict, Counter


class GraphCompressionService:
    """图谱压缩服务"""
    
    def __init__(self, db: Session):
        self.db = db
    
    async def compress_user_graph(
        self, 
        user_id: int, 
        compression_level: str = "standard"
    ) -> Dict[str, Any]:
        """
        对用户的图谱进行压缩整理
        
        Args:
            user_id: 用户ID
            compression_level: 压缩级别 (conservative, standard, aggressive)
        """
        
        compression_results = {
            "nodesAggregated": 0,
            "nodesArchived": 0,
            "summaryNodesCreated": 0,
            "edgesRemoved": 0,
            "operations": []
        }
        
        try:
            # 1. 节点聚合
            if compression_level in ["standard", "aggressive"]:
                aggregation_result = await self._aggregate_similar_nodes(user_id)
                compression_results["nodesAggregated"] = aggregation_result["nodes_count"]
                compression_results["operations"].append(aggregation_result)
            
            # 2. 旧节点归档
            if compression_level in ["aggressive"]:
                archive_result = await self._archive_inactive_nodes(user_id)
                compression_results["nodesArchived"] = archive_result["nodes_count"]
                compression_results["operations"].append(archive_result)
            
            # 3. 生成总结节点
            summary_result = await self._create_summary_nodes(user_id)
            compression_results["summaryNodesCreated"] = summary_result["nodes_count"]
            compression_results["operations"].append(summary_result)
            
            # 4. 清理冗余边
            edge_cleanup_result = await self._cleanup_redundant_edges(user_id)
            compression_results["edgesRemoved"] = edge_cleanup_result["edges_count"]
            compression_results["operations"].append(edge_cleanup_result)
            
            # 记录压缩操作日志
            await self._log_compression_operation(
                user_id, 
                "full_compression", 
                compression_results["operations"],
                f"压缩级别: {compression_level}"
            )
            
            return {
                "success": True,
                "results": compression_results,
                "message": f"压缩完成: 聚合了{compression_results['nodesAggregated']}个节点, "
                          f"归档了{compression_results['nodesArchived']}个节点, "
                          f"创建了{compression_results['summaryNodesCreated']}个总结节点"
            }
            
        except Exception as e:
            await self._log_compression_operation(
                user_id, 
                "compression_failed", 
                [],
                f"压缩失败: {str(e)}"
            )
            return {
                "success": False,
                "error": str(e)
            }
    
    async def _aggregate_similar_nodes(self, user_id: int) -> Dict[str, Any]:
        """聚合相似节点"""
        
        # 获取所有用户节点
        nodes = self.db.query(Node).filter(Node.user_id == user_id).all()
        
        if len(nodes) < 5:  # 节点太少，不进行聚合
            return {
                "operation": "aggregate_similar_nodes",
                "nodes_count": 0,
                "groups": []
            }
        
        # 基于内容相似性进行聚类
        node_groups = self._cluster_similar_nodes(nodes)
        
        aggregated_count = 0
        groups_info = []
        
        for group in node_groups:
            if len(group) >= 3:  # 至少3个节点才聚合
                # 创建聚合节点
                master_node = await self._create_aggregated_node(user_id, group)
                aggregated_count += len(group)
                
                groups_info.append({
                    "group_size": len(group),
                    "master_node_id": master_node.id,
                    "aggregated_node_ids": [node.id for node in group],
                    "common_keywords": self._extract_common_keywords([node.content for node in group])
                })
        
        return {
            "operation": "aggregate_similar_nodes",
            "nodes_count": aggregated_count,
            "groups": groups_info
        }
    
    def _cluster_similar_nodes(self, nodes: List[Node]) -> List[List[Node]]:
        """基于内容相似性聚类节点"""
        
        groups = []
        processed = set()
        
        for i, node1 in enumerate(nodes):
            if node1.id in processed:
                continue
            
            group = [node1]
            processed.add(node1.id)
            
            for j, node2 in enumerate(nodes[i+1:], i+1):
                if node2.id in processed:
                    continue
                
                similarity = self._calculate_content_similarity(node1.content, node2.content)
                if similarity > 0.6:  # 相似度阈值
                    group.append(node2)
                    processed.add(node2.id)
            
            if len(group) > 1:
                groups.append(group)
        
        return groups
    
    def _calculate_content_similarity(self, content1: str, content2: str) -> float:
        """计算内容相似性"""
        
        # 简单的关键词重叠计算
        words1 = set(self._extract_keywords(content1))
        words2 = set(self._extract_keywords(content2))
        
        if not words1 or not words2:
            return 0.0
        
        intersection = words1.intersection(words2)
        union = words1.union(words2)
        
        return len(intersection) / len(union) if union else 0.0
    
    def _extract_keywords(self, text: str) -> List[str]:
        """提取关键词"""
        
        # 去除标点符号并分词
        words = re.findall(r'\b[a-zA-Z]+\b', text.lower())
        
        # 过滤停用词
        stop_words = {
            'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
            'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had', 'do', 'does', 'did',
            'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those'
        }
        
        keywords = [word for word in words if len(word) > 2 and word not in stop_words]
        return keywords
    
    async def _create_aggregated_node(self, user_id: int, group: List[Node]) -> Node:
        """创建聚合节点"""
        
        # 生成聚合内容
        all_content = " ".join([node.content for node in group])
        common_keywords = self._extract_common_keywords([node.content for node in group])
        
        aggregated_content = f"聚合主题: {', '.join(common_keywords[:5])}" + "\\n\\n包含节点:" + "\\n".join([
            f"- [{node.type}] {node.content[:100]}..." for node in group
        ])
        
        # 创建聚合节点
        aggregated_node = Node(
            user_id=user_id,
            type="condensed_message",
            content=aggregated_content,
            node_metadata={
                "is_aggregated": True,
                "original_nodes": [node.id for node in group],
                "aggregation_type": "similarity_based",
                "created_by": "compression_service"
            }
        )
        
        self.db.add(aggregated_node)
        self.db.flush()
        
        # 重新连接边
        await self._reconnect_edges_for_aggregated_node(user_id, group, aggregated_node)
        
        # 删除原始节点
        for node in group:
            self.db.delete(node)
        
        self.db.commit()
        
        return aggregated_node
    
    def _extract_common_keywords(self, contents: List[str]) -> List[str]:
        """提取共同关键词"""
        
        all_keywords = []
        for content in contents:
            all_keywords.extend(self._extract_keywords(content))
        
        # 统计词频
        keyword_counts = Counter(all_keywords)
        
        # 返回最频繁的词
        return [word for word, count in keyword_counts.most_common(10)]
    
    async def _reconnect_edges_for_aggregated_node(self, user_id: int, group: List[Node], new_node: Node):
        """为聚合节点重新连接边"""
        
        group_node_ids = [node.id for node in group]
        
        # 找到所有与组内节点相连的边
        edges = self.db.query(Edge).filter(
            Edge.user_id == user_id,
            or_(
                Edge.from_node_id.in_(group_node_ids),
                Edge.to_node_id.in_(group_node_ids)
            )
        ).all()
        
        for edge in edges:
            # 更新边指向新的聚合节点
            if edge.from_node_id in group_node_ids:
                edge.from_node_id = new_node.id
            if edge.to_node_id in group_node_ids:
                edge.to_node_id = new_node.id
    
    async def _archive_inactive_nodes(self, user_id: int) -> Dict[str, Any]:
        """归档不活跃的节点"""
        
        # 查找30天前创建且最近7天无交互的节点
        cutoff_date = datetime.utcnow() - timedelta(days=30)
        inactive_cutoff = datetime.utcnow() - timedelta(days=7)
        
        inactive_nodes = self.db.query(Node).filter(
            and_(
                Node.user_id == user_id,
                Node.created_at < cutoff_date
            )
        ).all()
        
        archived_count = 0
        archived_nodes = []
        
        for node in inactive_nodes:
            # 检查最近是否有交互
            recent_attention = self.db.query(AttentionWeight).filter(
                and_(
                    AttentionWeight.user_id == user_id,
                    AttentionWeight.node_id == node.id,
                    AttentionWeight.last_updated >= inactive_cutoff
                )
            ).first()
            
            if not recent_attention:
                # 归档节点
                node.type = "archived"
                node.node_metadata = node.node_metadata or {}
                node.node_metadata["archived_at"] = datetime.utcnow().isoformat()
                node.node_metadata["original_type"] = node.type
                
                archived_count += 1
                archived_nodes.append(node.id)
        
        self.db.commit()
        
        return {
            "operation": "archive_inactive_nodes",
            "nodes_count": archived_count,
            "archived_node_ids": archived_nodes,
            "archive_criteria": "30天前创建且7天内无交互"
        }
    
    async def _create_summary_nodes(self, user_id: int) -> Dict[str, Any]:
        """创建总结节点"""
        
        # 按主题分组创建总结
        topic_summaries = await self._generate_topic_summaries(user_id)
        
        created_count = 0
        summary_info = []
        
        for topic, nodes in topic_summaries.items():
            if len(nodes) >= 3:  # 至少3个相关节点才创建总结
                summary_node = await self._create_topic_summary_node(user_id, topic, nodes)
                created_count += 1
                
                summary_info.append({
                    "topic": topic,
                    "related_nodes": [node.id for node in nodes],
                    "summary_node_id": summary_node.id
                })
        
        return {
            "operation": "create_summary_nodes",
            "nodes_count": created_count,
            "summaries": summary_info
        }
    
    async def _generate_topic_summaries(self, user_id: int) -> Dict[str, List[Node]]:
        """生成主题分组"""
        
        nodes = self.db.query(Node).filter(
            and_(
                Node.user_id == user_id,
                Node.type.in_(["user_message", "ai_response", "topic_node"])
            )
        ).all()
        
        # 按关键词分组
        topic_groups = defaultdict(list)
        
        for node in nodes:
            keywords = self._extract_keywords(node.content)
            for keyword in keywords[:3]:  # 取前3个关键词作为主题
                topic_groups[keyword].append(node)
        
        # 过滤太小的主题组
        significant_topics = {
            topic: node_list 
            for topic, node_list in topic_groups.items() 
            if len(node_list) >= 3
        }
        
        return significant_topics
    
    async def _create_topic_summary_node(self, user_id: int, topic: str, related_nodes: List[Node]) -> Node:
        """创建主题总结节点"""
        
        # 生成总结内容
        summary_content = f"主题总结: {topic.upper()}\\n\\n"
        summary_content += f"共涉及 {len(related_nodes)} 个相关节点:\\n"
        
        for node in related_nodes[:5]:  # 只显示前5个
            summary_content += f"- [{node.type}] {node.content[:100]}...\\n"
        
        if len(related_nodes) > 5:
            summary_content += f"- ...以及其他 {len(related_nodes) - 5} 个节点\\n"
        
        # 创建总结节点
        summary_node = Node(
            user_id=user_id,
            type="summary_node",
            content=summary_content,
            node_metadata={
                "topic": topic,
                "related_node_count": len(related_nodes),
                "related_node_ids": [node.id for node in related_nodes],
                "created_by": "compression_service"
            }
        )
        
        self.db.add(summary_node)
        self.db.flush()
        
        # 创建从总结节点到相关节点的边
        for node in related_nodes:
            summary_edge = Edge(
                user_id=user_id,
                from_node_id=summary_node.id,
                to_node_id=node.id,
                relation_type="summary",
                edge_metadata={"created_by": "compression_service"}
            )
            self.db.add(summary_edge)
        
        self.db.commit()
        
        return summary_node
    
    async def _cleanup_redundant_edges(self, user_id: int) -> Dict[str, Any]:
        """清理冗余边"""
        
        edges = self.db.query(Edge).filter(Edge.user_id == user_id).all()
        
        # 找出重复的边
        edge_key_map = {}
        redundant_edges = []
        
        for edge in edges:
            # 规范化边键 (较小的ID在前)
            key = tuple(sorted([edge.from_node_id, edge.to_node_id]))
            
            if key in edge_key_map:
                # 找到重复的边
                existing_edge = edge_key_map[key]
                
                # 保留信息更丰富的边（有关系类型和元数据的）
                if edge.relation_type != "unknown" or edge.edge_metadata:
                    redundant_edges.append(existing_edge)
                    edge_key_map[key] = edge
                else:
                    redundant_edges.append(edge)
            else:
                edge_key_map[key] = edge
        
        # 删除冗余边
        for edge in redundant_edges:
            self.db.delete(edge)
        
        self.db.commit()
        
        return {
            "operation": "cleanup_redundant_edges",
            "edges_count": len(redundant_edges),
            "removed_edges": [edge.id for edge in redundant_edges]
        }
    
    async def _log_compression_operation(
        self, 
        user_id: int, 
        operation_type: str, 
        operations_data: List[Dict],
        description: str = ""
    ):
        """记录压缩操作日志"""
        
        log_entry = GraphCompressionLog(
            user_id=user_id,
            operation_type=operation_type,
            target_node_ids=json.dumps(operations_data),
            result_summary=description
        )
        
        self.db.add(log_entry)
        self.db.commit()
    
    async def get_compression_recommendations(self, user_id: int) -> Dict[str, Any]:
        """获取压缩建议"""
        
        # 分析用户图谱现状
        total_nodes = self.db.query(Node).filter(Node.user_id == user_id).count()
        total_edges = self.db.query(Edge).filter(Edge.user_id == user_id).count()
        
        # 分析活跃度
        recent_logs = self.db.query(AttentionLog).filter(
            AttentionLog.user_id == user_id,
            AttentionLog.timestamp >= datetime.utcnow() - timedelta(days=7)
        ).count()
        
        # 分析节点分布
        node_types = self.db.query(Node.type, func.count(Node.id)).filter(
            Node.user_id == user_id
        ).group_by(Node.type).all()
        
        recommendations = []
        
        # 基于节点数量的建议
        if total_nodes > 50:
            recommendations.append({
                "type": "aggregation",
                "priority": "high",
                "description": f"检测到 {total_nodes} 个节点，建议进行节点聚合以提升可读性"
            })
        
        # 基于活跃度的建议
        if recent_logs < 5:
            recommendations.append({
                "type": "archiving",
                "priority": "medium", 
                "description": f"最近7天活跃度较低 ({recent_logs} 次交互)，建议归档不活跃节点"
            })
        
        # 基于节点类型的建议
        type_distribution = dict(node_types)
        if type_distribution.get('user_message', 0) > 20:
            recommendations.append({
                "type": "summarization",
                "priority": "medium",
                "description": "检测到较多用户消息，建议创建主题总结节点"
            })
        
        return {
            "current_stats": {
                "total_nodes": total_nodes,
                "total_edges": total_edges,
                "recent_activity": recent_logs,
                "node_type_distribution": type_distribution
            },
            "recommendations": recommendations
        }
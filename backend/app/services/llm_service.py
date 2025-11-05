"""
LLM服务
负责与LLM API交互，支持OpenAI兼容的接口
"""

from typing import List, Dict, Any, Optional
import httpx
import logging
import json_repair
from app.core.config import settings
from app.models.node import Node

logger = logging.getLogger(__name__)


class LLMService:
    """LLM服务类，包含语言模型和嵌入模型"""
    
    def __init__(self):
        self.api_key = settings.LLM_API_KEY
        self.base_url = settings.LLM_BASE_URL
        self.model = settings.LLM_MODEL
        self.max_tokens = settings.LLM_MAX_TOKENS
        self.jina_api_key = settings.JINA_API_KEY

    async def generate_response(
        self,
        user_message: str,
        context_nodes: Optional[List[Node]] = None
    ) -> str:
        """
        生成AI回复
        
        Args:
            user_message: 用户消息
            context_nodes: 上下文节点列表（用于提供背景信息）
        
        Returns:
            str: AI生成的回复
        """
        # 构建上下文
        messages = []
        
        # 系统提示
        system_prompt = """你是GraphChat的AI助手。你的任务是帮助用户构建和理解他们的思维图谱。

在回复时，请：
1. 基于用户消息和已有的图谱上下文提供有价值的回复
2. 保持简洁明了，适合在图谱节点中显示
3. 如果需要，可以建议创建新的关联节点
4. 帮助用户深化思考和拓展知识"""

        messages.append({
            "role": "system",
            "content": system_prompt
        })
        
        # 添加图谱上下文
        if context_nodes and len(context_nodes) > 0:
            context_text = "当前图谱上下文：\n"
            for node in context_nodes[-5:]:  # 最近的5个节点
                context_text += f"- [{node.type}] {node.content}\n"
            
            messages.append({
                "role": "system",
                "content": context_text
            })
        
        # 添加用户消息
        messages.append({
            "role": "user",
            "content": user_message
        })
        
        # 调用LLM API
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json"
                    },
                    json={
                        "model": self.model,
                        "messages": messages,
                        "max_tokens": self.max_tokens,
                        "temperature": 0.7,
                    },
                    timeout=30.0
                )
                
                response.raise_for_status()
                result = response.json()
                
                # 提取回复内容
                ai_response = result["choices"][0]["message"]["content"]
                return ai_response.strip()
                
        except httpx.HTTPStatusError as e:
            logger.error(f"LLM API HTTP错误: 状态码={e.response.status_code}, 详情={e.response.text[:200]}")
            return "抱歉，AI服务暂时不可用，请稍后再试。"
        except httpx.TimeoutException:
            logger.error("LLM API请求超时")
            return "抱歉，AI响应超时，请稍后再试。"
        except httpx.RequestError as e:
            logger.error(f"LLM API请求错误: {str(e)}")
            return "抱歉，无法连接到AI服务，请检查网络连接。"
        except (KeyError, IndexError) as e:
            logger.error(f"LLM API响应格式错误: {str(e)}")
            return "抱歉，AI响应格式异常，请联系管理员。"
        except Exception as e:
            logger.exception(f"LLM服务未预期错误: {str(e)}")
            return "抱歉，处理您的请求时出现了错误。"

    async def get_embedding(self, text: str) -> Optional[List[float]]:
        """
        获取文本的嵌入向量 (使用 Jina AI API)
        
        Args:
            text: 输入文本
        
        Returns:
            Optional[List[float]]: 文本的嵌入向量，失败返回None
        """
        if not self.jina_api_key:
            logger.warning("Jina API Key未配置，无法获取嵌入向量")
            return None
            
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    "https://api.jina.ai/v1/embeddings",
                    headers={
                        "Authorization": f"Bearer {self.jina_api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "input": [text],
                        "model": "jina-embeddings-v2-base-en",
                    },
                    timeout=30.0
                )
                response.raise_for_status()
                result = response.json()
                return result["data"][0]["embedding"]
        except httpx.HTTPStatusError as e:
            logger.error(f"Jina API HTTP错误: 状态码={e.response.status_code}")
            return None
        except httpx.TimeoutException:
            logger.error("Jina API请求超时")
            return None
        except (KeyError, IndexError) as e:
            logger.error(f"Jina API响应格式错误: {str(e)}")
            return None
        except Exception as e:
            logger.exception(f"获取嵌入向量时未预期错误: {str(e)}")
            return None

    async def extract_knowledge_points(
        self,
        ai_response: str,
        max_points: int = 7
    ) -> List[Dict[str, str]]:
        """
        从AI回复中提取关键知识点，用于生成子节点
        
        这是GraphChat的核心价值：将AI回复拆分成结构化的知识图谱
        
        Args:
            ai_response: AI的完整回复
            max_points: 最多提取的知识点数量
            
        Returns:
            List[Dict]: 知识点列表，每个包含 title 和 content
        """
        extraction_prompt = f"""你是一个知识结构化专家。请从下面的AI回复中精准提取关键知识点，将其拆分成独立的、可连接的知识节点。

AI回复内容：
{ai_response}

提取规则：
1. 如果是列表/编号要点，必须严格按原文拆分每一项
2. 每个知识点必须独立完整，可以单独理解
3. title必须是核心概念的准确名称（不要添加序号）
4. content是对该知识点的简洁说明
5. 保持原文的准确性，不要改变含义

请以JSON格式返回：
```json
{{
  "points": [
    {{"title": "知识点核心名称", "content": "简洁准确的说明"}},
    {{"title": "知识点核心名称", "content": "简洁准确的说明"}}
  ]
}}
```

严格要求：
- 最多提取{max_points}个知识点
- title控制在10字以内，必须准确
- content控制在60字以内
- 如果内容不适合拆分（如简短回答），返回空数组
- 只返回JSON，不要其他任何内容
- 保持原文的准确性和完整性"""

        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json"
                    },
                    json={
                        "model": self.model,
                        "messages": [
                            {"role": "system", "content": "你是一个知识结构化专家，擅长将文本拆分成结构化的知识点。"},
                            {"role": "user", "content": extraction_prompt}
                        ],
                        "max_tokens": 1000,
                        "temperature": 0.3,
                    },
                    timeout=30.0
                )
                
                response.raise_for_status()
                result = response.json()
                llm_output = result["choices"][0]["message"]["content"].strip()
                
                # 提取JSON部分
                import re
                
                # 尝试提取```json ... ```中的内容
                json_match = re.search(r'```json\s*\n(.*?)\n```', llm_output, re.DOTALL)
                if json_match:
                    json_str = json_match.group(1)
                else:
                    # 尝试直接解析
                    json_str = llm_output
                
                # 使用json-repair处理可能损坏的JSON
                data = json_repair.loads(json_str)
                points = data.get('points', []) if isinstance(data, dict) else []
                
                logger.info(f"成功提取 {len(points)} 个知识点")
                return points[:max_points]
                
        except Exception as e:
            logger.error(f"提取知识点失败: {str(e)}")
            return []

    async def discover_semantic_relations(
        self,
        new_nodes: List[Dict[str, str]],
        candidate_nodes: List[Dict[str, str]],
        max_relations: int = 10
    ) -> List[Dict[str, Any]]:
        """
        使用LLM智能发现节点间的语义关联
        
        Args:
            new_nodes: 新创建的知识点节点 [{"id": "...", "title": "...", "content": "..."}]
            candidate_nodes: 候选历史节点 [{"id": "...", "title": "...", "content": "..."}]
            max_relations: 最多返回的关联数量
            
        Returns:
            List[Dict]: [{"from_id": "...", "to_id": "...", "reason": "..."}]
        """
        # 构建节点信息
        new_nodes_text = "\n".join([
            f"[新{i+1}] ID:{n['id'][:8]} | {n['title']} - {n['content'][:40]}"
            for i, n in enumerate(new_nodes)
        ])
        
        candidate_nodes_text = "\n".join([
            f"[历史{i+1}] ID:{n['id'][:8]} | {n['title']} - {n['content'][:40]}"
            for i, n in enumerate(candidate_nodes)
        ])
        
        relation_prompt = f"""你是一个知识图谱专家。请分析下面的节点，找出它们之间的语义关联。

新节点（刚创建）：
{new_nodes_text}

候选历史节点（之前创建）：
{candidate_nodes_text}

请找出应该建立语义关联的节点对。语义关联包括：
1. 包含关系（如"积极主动的内涵"包含"积极主动"）
2. 从属关系（如"提示定律"从属于"习惯循环四定律"）
3. 对比关系（如"好习惯" vs "坏习惯"）
4. 因果关系（如"环境设计"导致"习惯养成"）
5. 补充关系（如"理论"和"实践"）

请以JSON格式返回：
```json
{{
  "relations": [
    {{
      "from_id": "新节点ID前8位",
      "to_id": "历史节点ID前8位或新节点ID",
      "reason": "关联原因（15字以内）"
    }}
  ]
}}
```

要求：
- 最多返回{max_relations}个关联
- 只返回确实有意义的关联（宁缺毋滥）
- reason要简洁明确
- 只返回JSON，不要其他内容"""

        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json"
                    },
                    json={
                        "model": self.model,
                        "messages": [
                            {"role": "system", "content": "你是一个知识图谱专家，擅长发现知识点之间的语义关联。"},
                            {"role": "user", "content": relation_prompt}
                        ],
                        "max_tokens": 800,
                        "temperature": 0.2,
                    },
                    timeout=30.0
                )
                
                response.raise_for_status()
                result = response.json()
                llm_output = result["choices"][0]["message"]["content"].strip()
                
                # 提取JSON
                import re
                
                json_match = re.search(r'```json\s*\n(.*?)\n```', llm_output, re.DOTALL)
                if json_match:
                    json_str = json_match.group(1)
                else:
                    json_str = llm_output
                
                # 使用json-repair处理可能损坏的JSON
                data = json_repair.loads(json_str)
                relations = data.get('relations', []) if isinstance(data, dict) else []
                
                logger.info(f"LLM发现 {len(relations)} 条语义关联")
                return relations[:max_relations]
                
        except Exception as e:
            logger.error(f"语义关联发现失败: {str(e)}")
            return []

    async def extract_intent(self, user_input: str) -> str:
        """
        提炼用户输入的核心意图
        
        Args:
            user_input: 用户的完整输入
            
        Returns:
            str: 简洁的核心意图（10字以内）
        """
        
        intent_prompt = f"""请将下面的用户输入提炼成简短的核心意图（10字以内）：

用户输入：
{user_input}

要求：
- 只返回核心意图，不要其他内容
- 保留关键词
- 去除冗余表述
- 适合作为图谱节点的标题

示例：
输入："高效能人士的7个习惯是什么？它们对个人成长有什么帮助？我想详细了解一下。"
输出："高效能人士的7个习惯"

输入："能不能介绍一下React框架的核心特性和优势？"
输出："React框架核心特性及优势"

现在请提炼："""

        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    f"{self.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {self.api_key}",
                        "Content-Type": "application/json"
                    },
                    json={
                        "model": self.model,
                        "messages": [
                            {"role": "system", "content": "你是一个意图提炼专家，擅长将冗长的问题提炼成简洁的核心意图。"},
                            {"role": "user", "content": intent_prompt}
                        ],
                        "max_tokens": 50,
                        "temperature": 0.3,
                    },
                    timeout=10.0
                )
                
                response.raise_for_status()
                result = response.json()
                intent = result["choices"][0]["message"]["content"].strip()
                
                # 去除引号
                intent = intent.strip('"\'""''')
                
                logger.info(f"意图提炼: {user_input[:30]}... → {intent}")
                return intent
                
        except Exception as e:
            logger.error(f"意图提炼失败: {str(e)}")
            # 失败时返回截断的原文
            return user_input[:15] + ('...' if len(user_input) > 15 else '')


# 全局LLM服务实例
llm_service = LLMService()
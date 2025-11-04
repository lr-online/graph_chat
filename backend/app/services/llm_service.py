"""
LLM服务
负责与LLM API交互，支持OpenAI兼容的接口
"""

from typing import List, Dict, Any, Optional
import httpx
from app.core.config import settings
from app.models.node import Node


class LLMService:
    """LLM服务类"""
    
    def __init__(self):
        self.api_key = settings.LLM_API_KEY
        self.base_url = settings.LLM_BASE_URL
        self.model = settings.LLM_MODEL
        self.max_tokens = settings.LLM_MAX_TOKENS
    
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
                
        except httpx.HTTPError as e:
            print(f"LLM API error: {e}")
            # 如果API调用失败，返回友好的错误信息
            return f"抱歉，我暂时无法回复。请稍后再试。（错误：{str(e)[:100]}）"
        except Exception as e:
            print(f"Unexpected error in LLM service: {e}")
            return "抱歉，处理您的请求时出现了错误。"


# 全局LLM服务实例
llm_service = LLMService()
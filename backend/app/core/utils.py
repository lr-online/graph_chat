"""
通用工具函数
"""

import json
from typing import Any


def serialize_json(data: Any) -> str:
    """
    将数据序列化为JSON字符串

    Args:
        data: 要序列化的数据

    Returns:
        str: JSON字符串
    """
    try:
        return json.dumps(data, ensure_ascii=False)
    except (TypeError, ValueError):
        return ""


def deserialize_json(json_str: str) -> Any:
    """
    将JSON字符串反序列化为对象

    Args:
        json_str: JSON字符串

    Returns:
        Any: 反序列化的对象
    """
    try:
        return json.loads(json_str) if json_str else {}
    except (TypeError, ValueError):
        return {}


def validate_relation_type(relation_type: str) -> bool:
    """
    验证关系类型是否有效

    Args:
        relation_type: 关系类型

    Returns:
        bool: 是否有效
    """
    valid_types = {"因果", "引用", "主题相关", "因果关系", "引用关系", "主题关联"}
    return relation_type in valid_types


def validate_node_type(node_type: str) -> bool:
    """
    验证节点类型是否有效

    Args:
        node_type: 节点类型

    Returns:
        bool: 是否有效
    """
    valid_types = {"input", "output", "ai_response", "user_input", "ai_output"}
    return node_type in valid_types


def validate_action_type(action_type: str) -> bool:
    """
    验证操作类型是否有效

    Args:
        action_type: 操作类型

    Returns:
        bool: 是否有效
    """
    valid_types = {
        "click", "drag", "expand", "collapse", "edit",
        "create_node", "delete_node", "create_edge", "delete_edge",
        "zoom", "pan"
    }
    return action_type in valid_types

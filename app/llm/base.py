"""大模型提供方协议定义：供 Orchestrator 编排调用，并支持在集成测试中注入替身实现。"""
from typing import AsyncIterator, Protocol

class Provider(Protocol):
    """大模型适配器抽象协议，统一流式对话、评分报告生成与答辩材料结构化接口。"""
    name: str  # 提供方标识名称（如 deepseek、demo）
    async def stream(self,messages:list[dict],context:dict) -> AsyncIterator[str]:
        """以异步流式方式逐段生成面试官/评委回复文本。"""
        ...
    async def score(self,context:dict) -> dict:
        """依据会话上下文生成结构化四维评分报告字典。"""
        ...
    async def structure_material(self,text:str) -> dict:
        """将答辩材料纯文本抽取为结构化主题、大纲与可能问题字典。"""
        ...
    async def close(self) -> None:
        """释放底层网络客户端连接资源。"""
        ...

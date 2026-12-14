"""环境配置模块：统一从环境变量与 .env 加载服务端配置，敏感密钥绝不返回给客户端。"""
from dataclasses import dataclass, field
from pathlib import Path
import os
import secrets
from dotenv import load_dotenv

# 项目根目录路径（用于定位 .env 与默认 data/ 目录）
ROOT = Path(__file__).resolve().parents[1]

@dataclass
class Settings:
    """应用全局配置类，集中管理数据库、JWT、模型与限流参数。"""
    database_path: str = str(ROOT / "data" / "honocareer.db")  # SQLite 数据库文件路径
    jwt_secret: str = ""  # JWT 签名密钥（长度至少 32 字符）
    access_ttl: int = 7200  # 访问令牌有效期（秒）
    refresh_ttl: int = 30 * 86400  # 刷新令牌有效期（秒，默认 30 天）
    llm_provider: str = "deepseek"  # 大模型提供方标识：deepseek 或 demo
    deepseek_api_key: str = field(default="", repr=False)  # DeepSeek API 密钥（隐藏 repr 防止打印泄露）
    deepseek_base_url: str = "https://api.deepseek.com"  # DeepSeek 接口基础地址
    deepseek_model: str = "deepseek-chat"  # 默认对话与评分模型名
    llm_timeout: float = 60.0  # 单次大模型请求超时时间（秒）
    registration_enabled: bool = True  # 是否允许新用户自助注册
    max_file_bytes: int = 10 * 1024 * 1024  # 上传文件最大体积（字节，默认 10MB）
    allowed_origins: tuple[str, ...] = ("http://localhost:8000", "http://127.0.0.1:8000")  # 允许跨域的来源列表
    worker_interval: float = 0.1  # 后台任务队列轮询间隔（秒）
    rate_limit: int = 60  # 单用户每分钟写请求限流阈值

    @classmethod
    def from_env(cls):
        """从根目录 .env 文件及系统环境变量构造 Settings 实例。"""
        load_dotenv(ROOT / ".env", override=False)
        return cls(
            database_path=os.getenv("DATABASE_PATH", cls.database_path),
            jwt_secret=os.getenv("JWT_SECRET", ""),
            access_ttl=int(os.getenv("ACCESS_TOKEN_TTL", "7200")),
            llm_provider=os.getenv("LLM_PROVIDER", "deepseek"),
            deepseek_api_key=os.getenv("DEEPSEEK_API_KEY", ""),
            deepseek_base_url=os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com"),
            deepseek_model=os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
            registration_enabled=os.getenv("REGISTRATION_ENABLED", "true").lower() == "true",
            allowed_origins=tuple(x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000").split(",") if x.strip()),
        )

    def prepare(self):
        """校验运行配置合法性，创建数据目录并在缺失时生成本地持久化 JWT 密钥。"""
        if self.llm_provider not in ("deepseek", "demo"):
            raise ValueError("LLM_PROVIDER must be deepseek or demo")
        path = Path(self.database_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        if not self.jwt_secret:
            secret_file = path.parent / ".jwt-secret"
            try:
                with secret_file.open("x", encoding="ascii") as handle:
                    handle.write(secrets.token_urlsafe(48))
            except FileExistsError:
                pass
            self.jwt_secret = secret_file.read_text(encoding="ascii").strip()
        if len(self.jwt_secret) < 32:
            raise ValueError("JWT_SECRET must contain at least 32 characters")

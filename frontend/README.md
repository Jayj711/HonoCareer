# HonoCareer 联调控制台（前端）

用于与 `backend/` 联调的极简网页：React 19 + Vite 7 + TypeScript + Tailwind CSS 4。
覆盖接口文档里的全部功能，可从注册一路走到「答辩/面试 → SSE 流式 → 报告 → 弱项 → 语音」。

## 启动

```bash
# 1. 先起后端（默认 127.0.0.1:8000）
cd backend
.venv/Scripts/python -m uvicorn app.main:app --port 8000

# 2. 再起前端（默认 5173，/api 与 /health 自动代理到后端）
cd frontend
npm install
npm run dev
```

打开 http://localhost:5173 ，在「账号与令牌」页注册或登录即可。

- 顶部「API 根地址」留空时走 Vite 代理；填 `http://127.0.0.1:8000` 则直连（后端已开 CORS）。
- 「请求日志」抽屉可看每次请求的 method / path / code / 耗时 / 请求体 / 响应体。
- 生产构建：`npm run build`（先 `tsc --noEmit` 类型检查），产物在 `dist/`。

## 页面与接口映射

| 页签 | 覆盖接口 |
| --- | --- |
| 账号与令牌 | 注册、登录、GET/PATCH `/users/me`、刷新令牌、登出 |
| 个人画像 | 增/查/改/删画像，`/profiles/matches`，`/profiles/{id}/resume-import` |
| 简历 | 上传、列表、详情、解析、修改解析结果、确认、删除 |
| 答辩材料 | 同上（pdf/docx/pptx） |
| 会话 | 创建（幂等键）、列表、详情、PATCH、结束出报告、删除 |
| 对话（SSE） | 发送消息、订阅事件流、Last-Event-ID 断点续传、录音转写、TTS 朗读 |
| 报告与弱项 | 拉取/轮询报告，四维评分，弱项标记与删除 |
| 长期记忆 | 记忆开关、记忆列表、清空 |
| 语音 ASR/TTS | 16kHz PCM 录音上传识别、文件上传识别、TTS 合成、`/speech/audio/{id}` 302 检查 |

## 已知约定

- 浏览器 MediaRecorder 的 webm 不被阿里云一句话识别接受，因此录音走 WebAudio 采集 + 线性重采样到 16kHz 单声道 Int16 PCM 再上传。
- SSE 用 `fetch` + `ReadableStream` 手工解析（`EventSource` 不能带 Authorization 头）。
- 后端每个 SSE 帧的 `data` 是信封结构 `{type, responseId, eventId, timestamp, data:{业务字段}}`，业务字段在 `data.data`。

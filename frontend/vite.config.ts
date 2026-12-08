import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// 开发期把 /api 代理到后端，避免跨域；同时后端也开了 CORS，
// 所以直接在页面里改 baseUrl 指向 http://127.0.0.1:8000 也能用。
const backend = 'http://127.0.0.1:8000'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
        // SSE 长连接：禁止中间层缓存（Vite 未导出 proxy 的 on() 类型，这里窄化断言）
        configure: (proxy) => {
          const p = proxy as unknown as {
            on(
              event: 'proxyRes',
              listener: (proxyRes: { headers: Record<string, string | string[]> }) => void,
            ): void
          }
          p.on('proxyRes', (proxyRes) => {
            proxyRes.headers['cache-control'] = 'no-cache'
          })
        },
      },
      // 后端健康检查在根路径，不在 /api 下；不代理会被 SPA 回退成 index.html
      '/health': { target: backend, changeOrigin: true },
    },
  },
})

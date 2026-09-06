/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

/** `/s/<32桁>` を公開ページに向ける。本番は vercel.json の rewrites が同じことをする */
const SHARE_PATH = /^\/s\/[0-9a-f]{32}(?:[?#]|$)/

/**
 * 開発サーバでも共有リンクの形のまま開けるようにする。
 *
 * これが無いと dev では public.html を直に開くことになり、公開ページが
 * URL から読むトークンが手に入らない。アドレス欄は /s/... のままにして、
 * 返す中身だけ差し替える。
 */
function shareRoute() {
  return {
    name: 'share-route',
    configureServer(server: { middlewares: { use: (fn: MiddlewareLike) => void } }) {
      server.middlewares.use((req, _res, next) => {
        if (req.url !== undefined && SHARE_PATH.test(req.url)) req.url = '/public.html'
        next()
      })
    },
  }
}

type MiddlewareLike = (
  req: { url?: string },
  res: unknown,
  next: () => void,
) => void

export default defineConfig({
  plugins: [tailwindcss(), solid(), shareRoute()],
  build: {
    // 公開ページは別の束。読み取り機の wasm も認証もここには載らない
    rollupOptions: { input: { main: 'index.html', public: 'public.html' } },
  },
  // Solid が本体とテストで二重に読み込まれるのを防ぐ。
  // これを外すと "computations created outside a createRoot" 系で落ちる。
  resolve: {
    conditions: ['development', 'browser'],
  },
  test: {
    // supabase/functions/*/lib は src/lib へのシンボリックリンクなので、
    // 既定の探索範囲のままだと同じテストを二重に拾ってしまう
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // 日付の表示は実行環境のタイムゾーンで変わる。どこで走らせても
    // 同じ結果になるように固定する
    env: { TZ: 'Asia/Tokyo' },
  },
})

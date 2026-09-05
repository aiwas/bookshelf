/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

export default defineConfig({
  plugins: [tailwindcss(), solid()],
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

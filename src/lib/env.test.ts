import { describe, expect, it } from 'vitest'
import { readSupabaseEnv } from './env.ts'

const valid = {
  VITE_SUPABASE_URL: 'https://othillaragkwkunkqhyr.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_xxxxxxxxxxxxxxxxxxxxxx',
}

describe('readSupabaseEnv', () => {
  it('揃っていれば読み出す', () => {
    expect(readSupabaseEnv(valid)).toEqual({
      url: 'https://othillaragkwkunkqhyr.supabase.co',
      publishableKey: 'sb_publishable_xxxxxxxxxxxxxxxxxxxxxx',
    })
  })

  it('前後の空白を落とす', () => {
    expect(readSupabaseEnv({ ...valid, VITE_SUPABASE_URL: '  https://x.supabase.co  ' }).url).toBe(
      'https://x.supabase.co',
    )
  })

  it('欠けている変数名をエラーに含める', () => {
    expect(() => readSupabaseEnv({ ...valid, VITE_SUPABASE_URL: undefined })).toThrow(
      /VITE_SUPABASE_URL/,
    )
    expect(() => readSupabaseEnv({ ...valid, VITE_SUPABASE_PUBLISHABLE_KEY: undefined })).toThrow(
      /VITE_SUPABASE_PUBLISHABLE_KEY/,
    )
  })

  it('空文字も欠けている扱いにする', () => {
    expect(() => readSupabaseEnv({ ...valid, VITE_SUPABASE_URL: '   ' })).toThrow(
      /VITE_SUPABASE_URL/,
    )
  })

  it('欠けている変数をまとめて知らせる', () => {
    // 1つ直して実行し直す、を繰り返さずに済むように
    const message = (() => {
      try {
        readSupabaseEnv({})
        return ''
      } catch (cause) {
        return String(cause)
      }
    })()

    expect(message).toContain('VITE_SUPABASE_URL')
    expect(message).toContain('VITE_SUPABASE_PUBLISHABLE_KEY')
  })

  it('URLとして読めない値を弾く', () => {
    expect(() => readSupabaseEnv({ ...valid, VITE_SUPABASE_URL: 'othillar.supabase.co' })).toThrow(
      /VITE_SUPABASE_URL/,
    )
  })
})

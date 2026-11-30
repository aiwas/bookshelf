export interface SupabaseEnv {
  url: string
  publishableKey: string
}

export const showRakutenProducts = import.meta.env.VITE_VERCEL_ENV === 'production'

/**
 * Supabase への接続情報を環境変数から読む。
 *
 * 値そのものは .env.local で管理し、リポジトリには置かない。
 * 欠けているものはまとめて知らせる（1つ直して実行し直す、を繰り返さずに済むように）。
 */
export function readSupabaseEnv(env: Record<string, string | undefined>): SupabaseEnv {
  const missing: string[] = []

  const read = (name: string): string => {
    const value = env[name]?.trim()
    if (!value) {
      missing.push(name)
      return ''
    }
    return value
  }

  const url = read('VITE_SUPABASE_URL')
  const publishableKey = read('VITE_SUPABASE_PUBLISHABLE_KEY')

  if (missing.length > 0) {
    throw new Error(
      `Supabase への接続情報が足りません: ${missing.join(', ')}。.env.local を確認してください`,
    )
  }

  if (!URL.canParse(url)) {
    throw new Error(`VITE_SUPABASE_URL が URL として読めません: ${url}`)
  }

  return { url, publishableKey }
}

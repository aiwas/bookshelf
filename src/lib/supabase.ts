import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'
import { readSupabaseEnv } from './env.ts'
import { ensureSession } from './session.ts'

export type Client = SupabaseClient<Database>

let client: Client | undefined

/**
 * Supabase クライアント。
 *
 * モジュールを読み込んだ時点ではなく、最初に必要になった時点で組み立てる。
 * 環境変数が無いだけでアプリ全体が起動しなくなるのを避けるため。
 */
export function getSupabase(): Client {
  if (client === undefined) {
    const env = readSupabaseEnv(import.meta.env as unknown as Record<string, string | undefined>)
    client = createClient<Database>(env.url, env.publishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // メールリンクで本アカウントへ昇格したときの戻り先を処理する
        detectSessionInUrl: true,
      },
    })
  }
  return client
}

/** サインイン済みの状態を用意する。未サインインなら匿名で入る */
export async function signIn() {
  return await ensureSession(getSupabase().auth)
}

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AccountDeps } from './account.ts'
import { accountStateOf, linkEmail, sendSignInLink } from './account.ts'
import type { Database } from './database.types.ts'
import { readSupabaseEnv } from './env.ts'
import { currentSession, ensureSession } from './session.ts'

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

/**
 * サインイン済みの状態を用意する。未サインインなら匿名で入る。
 *
 * 呼ぶのは本を登録する段になってから。起動時に呼ぶと、ただ開いただけの
 * 相手にまでアカウントと本棚の行ができてしまう。
 */
export async function signIn() {
  return await ensureSession(getSupabase().auth)
}

/** すでにサインインしているか。ここではアカウントを作らない */
export async function isSignedIn(): Promise<boolean> {
  return (await currentSession(getSupabase().auth)) !== null
}

/**
 * メールのリンクから戻ってくる先。
 *
 * Supabase のダッシュボードに登録した URL としか一致しないので、
 * 開いている場所をそのまま渡す。localhost と本番の両方を登録してある。
 */
function hereUrl(): string {
  return `${location.origin}/`
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseAccountDeps(): AccountDeps {
  const auth = () => getSupabase().auth

  return {
    state: async () => accountStateOf(await currentSession(auth())),
    email: async () => (await currentSession(auth()))?.user.email ?? null,

    link: (raw) =>
      linkEmail(raw, async (email) => {
        const { error } = await auth().updateUser({ email }, { emailRedirectTo: hereUrl() })
        return { error }
      }),

    signIn: (raw) =>
      sendSignInLink(raw, async (email) => {
        const { error } = await auth().signInWithOtp({
          email,
          options: {
            // 打ち間違えたメールに空のアカウントを生やさない。
            // 未登録はエラーで返り、そうと分かる文言に振り分けられる
            shouldCreateUser: false,
            emailRedirectTo: hereUrl(),
          },
        })
        return { error }
      }),

    signOut: async () => {
      await auth().signOut()
    },
  }
}

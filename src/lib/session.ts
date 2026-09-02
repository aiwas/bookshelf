interface AuthResult<S> {
  data: { session: S | null }
  error: { message: string } | null
}

/**
 * supabase.auth のうち、セッションの確保に必要な部分だけ。
 * 形を合わせてあるので、テストではフェイクを渡せる。
 */
export interface AnonymousAuth<S> {
  getSession(): Promise<AuthResult<S>>
  signInAnonymously(): Promise<AuthResult<S>>
}

/**
 * いま持っているセッション。無ければ null。
 *
 * ここではアカウントを作らない。ページを開いただけの相手（巡回してくる
 * ボットを含む）にまで匿名ユーザーと本棚の行を作らせないため、
 * サインインは本を登録する段になってから行う。
 *
 * 端末に残ったトークンが失効しているとエラーが返るが、それは
 * 「サインインしていない」と同じことなので投げずに null を返す。
 */
export async function currentSession<S>(auth: AnonymousAuth<S>): Promise<S | null> {
  const current = await auth.getSession()
  if (current.error !== null) return null
  return current.data.session
}

/**
 * セッションを必ず1つ用意する。無ければ匿名で入る。
 *
 * 匿名ユーザーには auth.users のトリガが本棚をひとつ作る。あとから
 * メールリンクで本アカウントへ昇格しても、蔵書はそのまま引き継がれる。
 */
export async function ensureSession<S>(auth: AnonymousAuth<S>): Promise<S> {
  const existing = await currentSession(auth)
  if (existing !== null) return existing

  const signedIn = await auth.signInAnonymously()
  if (signedIn.error !== null) {
    throw new Error(`匿名サインインに失敗しました: ${signedIn.error.message}`)
  }
  if (signedIn.data.session === null) {
    throw new Error('匿名サインインは成功しましたが、セッションが返りませんでした')
  }

  return signedIn.data.session
}

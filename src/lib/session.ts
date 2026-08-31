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
 * セッションを必ず1つ用意する。
 *
 * 起動した時点で書き込み先の本棚が要るので、未サインインなら匿名で入る。
 * 匿名ユーザーには auth.users のトリガが本棚をひとつ作る。あとから
 * メールリンクで本アカウントへ昇格しても、蔵書はそのまま引き継がれる。
 */
export async function ensureSession<S>(auth: AnonymousAuth<S>): Promise<S> {
  const current = await auth.getSession()

  // 端末に残ったトークンが失効している場合はエラーが返る。
  // その場合も匿名サインインで復帰できるので、ここでは投げない
  if (current.error === null && current.data.session !== null) {
    return current.data.session
  }

  const signedIn = await auth.signInAnonymously()
  if (signedIn.error !== null) {
    throw new Error(`匿名サインインに失敗しました: ${signedIn.error.message}`)
  }
  if (signedIn.data.session === null) {
    throw new Error('匿名サインインは成功しましたが、セッションが返りませんでした')
  }

  return signedIn.data.session
}

/**
 * 匿名アカウントを本アカウントへ昇格させる部分。
 *
 * 蔵書は匿名アカウントの上に乗っている。匿名のままだとブラウザの保存領域に
 * しか紐づかないので、別の端末から見られないうえ、使わないまま置くと
 * private.purge_stale_anonymous_users() が蔵書ごと片付けてしまう。
 * メールを1本結びつけると auth.users の行はそのままで is_anonymous だけが
 * 下りるので、蔵書を引き継いだまま後始末の対象から外れる。
 *
 * パスワードは持たせない。受け取るメールが同じなら守れる強さもほぼ同じで、
 * 保存と再設定と強度の面倒を見るぶんだけ増えるため。
 */

export type AccountState = 'guest' | 'anonymous' | 'permanent'

/** 画面が使う依存。差し替えられるようメソッドに切ってある */
export interface AccountDeps {
  state(): Promise<AccountState>
  /** 本アカウントなら登録済みのメール、そうでなければ null */
  email(): Promise<string | null>
  link(raw: string): Promise<AccountResult>
  signIn(raw: string): Promise<AccountResult>
  signOut(): Promise<void>
}

export interface SessionLike {
  user: { email?: string | null; is_anonymous?: boolean }
}

/**
 * いまのセッションを3つの状態に潰す。
 *
 * is_anonymous は匿名サインインを入れる前に発行されたトークンには無い。
 * その場合はメールの有無で決める。本アカウントには必ずメールが付く。
 */
export function accountStateOf(session: SessionLike | null): AccountState {
  if (session === null) return 'guest'

  const { is_anonymous: anonymous, email } = session.user
  if (anonymous === undefined) return email ? 'permanent' : 'anonymous'
  return anonymous ? 'anonymous' : 'permanent'
}

export type EmailCheck = 'empty' | 'invalid' | 'ok'

/**
 * 受け取れるかどうかだけを見る。厳密に詰めても、届くかどうかは
 * 実際に送ってみるまで分からない
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 打ちかけを咎めないため、空は invalid と分けている */
export function checkEmail(raw: string): EmailCheck {
  const value = normalizeEmail(raw)
  if (value === '') return 'empty'
  return EMAIL.test(value) ? 'ok' : 'invalid'
}

/** 大文字で打たれても同じ人として扱う */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export interface AuthError {
  code?: string
  message: string
}

export type AccountResult =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'taken' | 'unknown' | 'failed'; message: string }

/** supabase.auth の呼び出しを1つぶん。テストではフェイクを渡す */
export type AuthCall = (email: string) => Promise<{ error: AuthError | null }>

const INVALID: AccountResult = {
  ok: false,
  reason: 'invalid',
  message: 'メールアドレスの形が正しくありません',
}

/** すでに登録されているメールかどうかを、返ってきたエラーから見分ける */
function isEmailTaken(error: AuthError): boolean {
  if (error.code === 'email_exists' || error.code === 'user_already_exists') return true
  return /already (been )?(registered|exists)/i.test(error.message)
}

/** 未登録のメールでサインインしようとしたかどうか */
function isUnknownEmail(error: AuthError): boolean {
  if (error.code === 'otp_disabled') return true
  return /signups not allowed/i.test(error.message)
}

/**
 * いまのアカウントにメールを結びつける。確認メールが送られ、その中の
 * リンクを踏んで初めて昇格が済む。
 *
 * すでに他の誰かが使っているメールは taken として分けて返す。画面側で
 * 「サインインしてください」に振り分けるため。ここで通してしまうと、
 * 他人の本棚に相乗りする道ができてしまう。
 */
export async function linkEmail(raw: string, update: AuthCall): Promise<AccountResult> {
  if (checkEmail(raw) !== 'ok') return INVALID

  const { error } = await update(normalizeEmail(raw))
  if (error === null) return { ok: true }

  if (isEmailTaken(error)) {
    return {
      ok: false,
      reason: 'taken',
      message: 'このメールアドレスは既に使われています。サインインしてください',
    }
  }
  return { ok: false, reason: 'failed', message: `登録できませんでした: ${error.message}` }
}

/**
 * 登録済みのメールにサインイン用のリンクを送る。
 *
 * 呼び出し側は新規ユーザーを作らない設定で投げること。作る設定のままだと、
 * 打ち間違えたメールに空のアカウントが生えて、本人は空の本棚を見ることになる。
 */
export async function sendSignInLink(raw: string, send: AuthCall): Promise<AccountResult> {
  if (checkEmail(raw) !== 'ok') return INVALID

  const { error } = await send(normalizeEmail(raw))
  if (error === null) return { ok: true }

  if (isUnknownEmail(error)) {
    return {
      ok: false,
      reason: 'unknown',
      message: 'このメールアドレスは登録されていません',
    }
  }
  return { ok: false, reason: 'failed', message: `送れませんでした: ${error.message}` }
}

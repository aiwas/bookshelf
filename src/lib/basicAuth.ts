/**
 * Basic 認証の Authorization ヘッダを検める。
 *
 * 本番のサイトを、しばらくのあいだ自分以外に見せないための門。
 * Vercel 組み込みの Password Protection は有料プランでしか使えないので、
 * ルートの middleware.ts から呼んで自前で塞ぐ。
 *
 * 断っておくと、これは覗き見を止める門であって、まともなアクセス制御では
 * ない。合言葉は毎回そのまま送られるし、試行の回数も数えていない。
 * Supabase 側の入口はここを通らないので、蔵書を守っているのは今までどおり
 * RLS のほう。
 */

export interface BasicCredentials {
  user: string
  password: string
}

/** `Basic <base64>` の形。scheme は RFC 7617 のとおり大小を区別しない */
const BASIC = /^basic +(\S+)$/i

/**
 * ヘッダから user と password を取り出す。形が違えば null。
 *
 * 中身は UTF-8 として解く。atob が返すのは1バイト1文字の並びなので、
 * そのまま使うと ASCII の外が別の字に化ける。charset="UTF-8" を宣言して
 * 送らせている以上、受ける側も UTF-8 として組み直す。
 */
export function readBasicCredentials(header: string | null): BasicCredentials | null {
  const encoded = header?.match(BASIC)?.[1]
  if (encoded === undefined) return null

  let decoded: string
  try {
    const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
    decoded = new TextDecoder().decode(bytes)
  } catch {
    // base64 として読めない。壊れた値をそのまま合言葉として扱わない
    return null
  }

  // 区切りは最初の : だけ。user に : は入らないが、password には入りうる
  const at = decoded.indexOf(':')
  if (at === -1) return null

  return { user: decoded.slice(0, at), password: decoded.slice(at + 1) }
}

/**
 * 合言葉が合っているか。
 *
 * 空の user か password は、合っていても通さない。環境変数を空のまま
 * 置いたときに、空の合言葉で素通りする門ができるのを防ぐ。
 */
export function matchesBasicAuth(
  header: string | null,
  expected: BasicCredentials,
): boolean {
  if (expected.user === '' || expected.password === '') return false

  const given = readBasicCredentials(header)
  if (given === null) return false

  return given.user === expected.user && given.password === expected.password
}

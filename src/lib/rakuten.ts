/**
 * 楽天ウェブサービスに共通の作法。
 *
 * 書影（cover.ts）と書名検索（search.ts）が同じ資格情報と同じ呼び出し方を
 * 使うので、両方から見える場所に置いてある。片方だけ直して片方が
 * 403 で黙る、という壊れ方を避けるのが目的。
 */

/**
 * 楽天ウェブサービスの資格情報。
 *
 * アプリIDとアクセスキーは別物で、両方欠かせない。siteUrl はアプリ登録時に
 * 「許可するWebサイト」として届け出たURL。新しい楽天APIはブラウザからの
 * 呼び出しを前提にしていて、Referer と Origin の両方が無いと
 * REQUEST_CONTEXT_BODY_HTTP_REFERRER_MISSING で弾かれる。サーバから呼ぶ場合は
 * 自分で付けるしかない。
 */
export interface RakutenCredentials {
  applicationId: string
  accessKey: string
  /** アプリに登録した自分のサイトのURL。例: https://example.com */
  siteUrl: string
}

/** 3つ揃っていなければ呼んでも通らない。呼ぶ前に確かめる */
export function hasRakutenCredentials(credentials: RakutenCredentials): boolean {
  const { applicationId, accessKey, siteUrl } = credentials
  return applicationId !== '' && accessKey !== '' && siteUrl !== ''
}

/**
 * 資格情報を載せた問い合わせ先を組み立てる。
 *
 * formatVersion=2 を常に付ける。指定しないと Items の要素が
 * { "Item": {...} } で包まれてきて、扱いが1段深くなる。
 */
export function rakutenUrl(
  endpoint: string,
  credentials: RakutenCredentials,
  params: Record<string, string>,
): URL {
  const url = new URL(endpoint)
  url.searchParams.set('applicationId', credentials.applicationId)
  url.searchParams.set('accessKey', credentials.accessKey)
  url.searchParams.set('format', 'json')
  url.searchParams.set('formatVersion', '2')
  for (const [name, value] of Object.entries(params)) {
    url.searchParams.set(name, value)
  }
  return url
}

/** サーバから呼ぶときは Referer と Origin を自分で付ける */
export function rakutenHeaders(siteUrl: string): Record<string, string> {
  const origin = siteUrl.replace(/\/+$/, '')
  return { Referer: `${origin}/`, Origin: origin }
}

/** 応答の Items。formatVersion=2 なら中身がそのまま並ぶ */
export function rakutenItems(body: unknown): unknown[] {
  const items = (body as { Items?: unknown })?.Items
  return Array.isArray(items) ? items : []
}

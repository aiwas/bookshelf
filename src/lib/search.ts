import type { Book } from './book.ts'
import { fromRakutenItem } from './book.ts'
import { rakutenBookProduct } from './cover.ts'
import { booksFromNdlOpenSearch, ndlOpenSearchUrl } from './ndl.ts'
import type { RakutenCredentials } from './rakuten.ts'
import { hasRakutenCredentials, rakutenHeaders, rakutenItems, rakutenUrl } from './rakuten.ts'
import type { FetchLike } from './resolver.ts'

/**
 * 書名から候補を挙げる。
 *
 * 取得した候補から ISBN を選び、登録時に書誌を照会し直す。
 */
export type TitleSearch = (title: string) => Promise<TitleSearchBook[]>

export interface TitleSearchBook extends Book {
  purchaseUrl?: string | null
}

/** 画面が使う依存。差し替えられるよう1メソッドに切ってある */
export interface SearchDeps {
  search: TitleSearch
}

/** 空白は種類を問わず1つに詰める。全角スペースで区切って打たれることが多い */
const SPACES = /[\s　]+/g

/**
 * 打ち込まれた書名を問い合わせに使える形にする。使えなければ null。
 *
 * 一字も無いまま投げると、相手は全件検索として受け取って重い応答を返す。
 * 投げる前にここで止める。
 */
export function toSearchQuery(raw: string): string | null {
  const value = raw.replace(SPACES, ' ').trim()
  return value === '' ? null : value
}

/** 一画面に並べて選べるのはこのくらい。多すぎると選べない */
const DEFAULT_LIMIT = 20

/**
 * 初めて見るクエリだけ極端に遅い相手なので、ISBN 検索と同じく長めに取る。
 * 既定の5秒だと実在する本まで取りこぼす。
 */
const DEFAULT_TIMEOUT_MS = 20000

export interface TitleSearchOptions {
  fetch?: FetchLike
  timeoutMs?: number
  /** 差し替え可能にしてあるのはテストのため */
  createSignal?: (timeoutMs: number) => AbortSignal
  /** 受け取る件数の上限 */
  limit?: number
}

export class NdlTitleSearchHttpError extends Error {
  readonly status: number
  readonly retryAfter: string | null

  constructor(response: Response) {
    super(`書名で探せませんでした: 国会図書館サーチが ${response.status} を返しました`)
    this.status = response.status
    this.retryAfter = response.headers.get('Retry-After')
  }
}

/**
 * 国会図書館サーチで書名を引く。
 *
 * ISBN の無い本は登録できないので候補からは落ちるが、それは相手の収録の
 * 問題ではなくこちらの都合。落とすのは ndl.ts 側の役目にしてある。
 *
 * 見つからなかったときは空の配列、相手が不調なときは例外。書影で一度
 * 両方を静かに null にして、原因の切り分けに実機での往復を重ねている。
 */
export function ndlTitleSearch(options: TitleSearchOptions = {}): TitleSearch {
  const doFetch = options.fetch ?? ((url, init) => fetch(url, init))
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const createSignal = options.createSignal ?? ((ms: number) => AbortSignal.timeout(ms))
  const limit = options.limit ?? DEFAULT_LIMIT

  return async (title) => {
    const query = toSearchQuery(title)
    if (query === null) return []

    const url = ndlOpenSearchUrl({ title: query, cnt: String(limit) })
    const response = await doFetch(url, { signal: createSignal(timeoutMs) })
    if (!response.ok) throw new NdlTitleSearchHttpError(response)

    // cnt は相手への希望であって保証ではない。並べる件数はこちらで決める
    return booksFromNdlOpenSearch(await response.text()).slice(0, limit)
  }
}

const RAKUTEN_ENDPOINT = 'https://openapi.rakuten.co.jp/services/api/BooksBook/Search/20170404'
const RAKUTEN_MAX_HITS = 30
const RAKUTEN_TIMEOUT_MS = 5000

/** 資格情報が無い環境ではフォールバックに委ねる。 */
const noTitleSearch: TitleSearch = async () => []

/**
 * 楽天ブックスで書名を引く。
 *
 * 候補を人に選ばせる以上、並び順が意味を持つ。国会図書館サーチの
 * OpenSearch は書名の五十音順で返してくるため、「吾輩は猫である」のような
 * 該当の多い書名では先頭に無関係な本ばかりが並ぶ（実測 1288 件中の頭10件が
 * 別の本だった）。こちらは関連度で並ぶうえ書影も付いてくるので、
 * 候補を出すのはここを主にする。
 *
 * 反面、在庫の無い版は落ちる。絶版や旧版は国会図書館サーチで補う。
 */
export function rakutenTitleSearch(
  credentials: RakutenCredentials,
  options: TitleSearchOptions & { affiliateId?: string } = {},
): TitleSearch {
  if (!hasRakutenCredentials(credentials)) return noTitleSearch

  const doFetch = options.fetch ?? ((url, init) => fetch(url, init))
  const timeoutMs = options.timeoutMs ?? RAKUTEN_TIMEOUT_MS
  const createSignal = options.createSignal ?? ((ms: number) => AbortSignal.timeout(ms))
  const limit = Math.min(options.limit ?? DEFAULT_LIMIT, RAKUTEN_MAX_HITS)
  const affiliateId = options.affiliateId ?? ''

  return async (title) => {
    const query = toSearchQuery(title)
    if (query === null) return []

    const url = rakutenUrl(RAKUTEN_ENDPOINT, credentials, {
      title: query,
      hits: String(limit),
    })
    if (affiliateId !== '') url.searchParams.set('affiliateId', affiliateId)

    const response = await doFetch(url.toString(), {
      headers: rakutenHeaders(credentials.siteUrl),
      signal: createSignal(timeoutMs),
    }).catch(() => {
      throw new Error('楽天ブックスの書名検索に接続できませんでした')
    })
    if (!response.ok) {
      throw new Error(`書名で探せませんでした: 楽天が ${response.status} を返しました`)
    }

    const body: unknown = await response.json().catch(() => {
      throw new Error('楽天ブックスの書名検索の応答を読み取れませんでした')
    })
    const books: TitleSearchBook[] = []
    for (const item of rakutenItems(body)) {
      const book = fromRakutenItem(item)
      if (book === null) continue
      const product = rakutenBookProduct(item, affiliateId)
      if (product !== null) books.push({ ...book, ...product })
    }
    return books.slice(0, limit)
  }
}

export type TitleSearchFallbackReason = 'no_results' | 'error'

/**
 * 最初の検索で候補が得られたら、その並び順のまま返す。
 * 空振りや失敗なら、次の検索の結果またはエラーを返す。
 */
export function chainSearches(
  primary: TitleSearch,
  fallback: TitleSearch,
  onFallback?: (reason: TitleSearchFallbackReason) => void,
): TitleSearch {
  return async (title) => {
    let reason: TitleSearchFallbackReason = 'no_results'
    try {
      const books = await primary(title)
      if (books.length > 0) return books
    } catch (cause) {
      reason = 'error'
      console.warn(`書名の照会をひとつ飛ばしました: ${cause}`)
    }
    onFallback?.(reason)
    return fallback(title)
  }
}

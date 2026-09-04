import type { Book } from './book.ts'
import { fromRakutenItem } from './book.ts'
import { booksFromNdlOpenSearch } from './ndl.ts'
import type { RakutenCredentials } from './rakuten.ts'
import { hasRakutenCredentials, rakutenHeaders, rakutenItems, rakutenUrl } from './rakuten.ts'
import type { FetchLike } from './resolver.ts'

/**
 * 書名から候補を挙げる。
 *
 * ISBN から1冊を引く resolver とは別に置いている。あちらは「どこか1つが
 * 勝てば終わり」だが、こちらは候補を並べて人に選んでもらうのが目的で、
 * 早く打ち切ってはいけない。
 */
export type TitleSearch = (title: string) => Promise<Book[]>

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

const NDL_ENDPOINT = 'https://ndlsearch.ndl.go.jp/api/opensearch'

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

    const url = new URL(NDL_ENDPOINT)
    url.searchParams.set('title', query)
    url.searchParams.set('cnt', String(limit))

    const response = await doFetch(url.toString(), { signal: createSignal(timeoutMs) })
    if (!response.ok) {
      throw new Error(
        `書名で探せませんでした: 国会図書館サーチが ${response.status} を返しました`,
      )
    }

    // cnt は相手への希望であって保証ではない。並べる件数はこちらで決める
    return booksFromNdlOpenSearch(await response.text()).slice(0, limit)
  }
}

/** 書籍検索。title で部分一致が引ける */
const RAKUTEN_ENDPOINT =
  'https://openapi.rakuten.co.jp/services/api/BooksBook/Search/20170404'

/** 楽天が1回で返せる上限 */
const RAKUTEN_MAX_HITS = 30

/** 資格情報が無い環境でも画面が動くように。何も探さない */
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
  options: TitleSearchOptions = {},
): TitleSearch {
  if (!hasRakutenCredentials(credentials)) return noTitleSearch

  const doFetch = options.fetch ?? ((url, init) => fetch(url, init))
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const createSignal = options.createSignal ?? ((ms: number) => AbortSignal.timeout(ms))
  const limit = Math.min(options.limit ?? DEFAULT_LIMIT, RAKUTEN_MAX_HITS)

  return async (title) => {
    const query = toSearchQuery(title)
    if (query === null) return []

    const url = rakutenUrl(RAKUTEN_ENDPOINT, credentials, {
      title: query,
      hits: String(limit),
    })

    const response = await doFetch(url.toString(), {
      headers: rakutenHeaders(credentials.siteUrl),
      signal: createSignal(timeoutMs),
    })
    if (!response.ok) {
      throw new Error(`書名で探せませんでした: 楽天が ${response.status} を返しました`)
    }

    return rakutenItems(await response.json())
      .map(fromRakutenItem)
      .filter((book): book is Book => book !== null)
      .slice(0, limit)
  }
}

/**
 * 前から順に試して、最初に候補を出した相手の結果を使う。
 *
 * 混ぜない。並び順の質が相手によって違うので、つなぐと後ろ半分が
 * 関係のない本で埋まる。国会図書館サーチは五十音順に返してくるため、
 * 該当の多い書名では特にそうなる。
 *
 * 空振りしたときだけ次へ降りるので、楽天が答える限り国会図書館サーチには
 * 触らない。あちらは初めて見るクエリだと数秒かかるので、待たせずに済む。
 *
 * 落ちた相手は飛ばし、全部落ちたときだけ例外にする。相手の不調を
 * 「その本は無い」と伝えると、利用者は探すのをやめてしまう。
 */
export function chainSearches(...searches: readonly TitleSearch[]): TitleSearch {
  return async (title) => {
    const failures: unknown[] = []

    for (const search of searches) {
      try {
        const books = await search(title)
        if (books.length > 0) return books
      } catch (cause) {
        // 飛ばした理由は必ず残す。黙って次へ降りると、相手の不調が
        // 「候補が少ない」としてしか現れず、気づけない
        console.warn(`書名の照会をひとつ飛ばしました: ${cause}`)
        failures.push(cause)
      }
    }

    if (failures.length > 0 && failures.length === searches.length) throw failures[0]
    return []
  }
}

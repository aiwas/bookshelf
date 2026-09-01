import { fromOpenBd } from './book.ts'
import { fromNdlOpenSearch } from './ndl.ts'
import type { BookProvider } from './resolver.ts'
import { httpProvider } from './resolver.ts'

/**
 * 書誌を引ける相手の一覧。
 *
 * 足すときはここに httpProvider をひとつ書いて DEFAULT_PROVIDERS に並べる。
 * 抜くときは配列から外す。チェーン本体には手を入れない。
 */

/** 登録不要・応答が速い。流通中の書籍が中心で古書には弱い */
export const openBdProvider: BookProvider = httpProvider({
  name: 'openbd',
  url: (isbn13) => `https://api.openbd.jp/v1/get?isbn=${isbn13}`,
  parse: (body) => {
    // 未収録でも 200 が返り、中身が [null] になる
    const records: unknown = JSON.parse(body)
    return Array.isArray(records) ? fromOpenBd(records[0]) : null
  },
})

/**
 * 国内出版物をほぼ網羅。非営利なら申請不要。
 *
 * 初めて見るクエリだけ極端に遅い。実測した応答時間は以下のとおり。
 *
 *   実在する本・初回     1.6〜6.5秒
 *   実在する本・2回目    0.06秒（相手側のキャッシュに当たる）
 *   存在しないISBN・初回  12.8秒以上（曖昧検索へ落ちるため）
 *
 * openBD に無い本ほどここに頼ることになるので、既定の5秒では実在する本まで
 * 取りこぼしてフォールバックの意味が消える。20秒に引っかかるのは
 * 「どこにも無いISBN」がほとんどで、その場合は待っても結果は 404 で変わらない。
 * 待ち時間そのものを消すには解決を非同期に回す必要がある（PHASE 2）。
 */
export const ndlProvider: BookProvider = httpProvider({
  name: 'ndl',
  url: (isbn13) => `https://ndlsearch.ndl.go.jp/api/opensearch?isbn=${isbn13}`,
  // isbn= は完全一致フィルタではないため、探しているISBNを渡して照合させる
  parse: (body, isbn13) => fromNdlOpenSearch(body, isbn13),
  timeoutMs: 20000,
})

/** 前から順に試す。並び順がそのまま優先順位 */
export const DEFAULT_PROVIDERS: readonly BookProvider[] = [openBdProvider, ndlProvider]

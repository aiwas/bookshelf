import { fromOpenBd } from './book.ts'
import { fromNdlOpenSearch, ndlOpenSearchUrl } from './ndl.ts'
import type { BookProvider } from './resolver.ts'
import { httpProvider } from './resolver.ts'

/**
 * 書誌を引ける相手の一覧。
 *
 * 足すときはここに httpProvider をひとつ書いて DEFAULT_PROVIDERS に並べる。
 * 抜くときは配列から外す。チェーン本体には手を入れない。
 */

/** openBD の応答を共通形式へ変換する。現在の利用先は書影の取得 */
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
 * 国立国会図書館が作成した書誌を引く。
 *
 * 初めて見るクエリだけ極端に遅い。実測した応答時間は以下のとおり。
 *
 *   実在する本・初回     1.6〜6.5秒
 *   実在する本・2回目    0.06秒（相手側のキャッシュに当たる）
 *   存在しないISBN・初回  12.8秒以上（曖昧検索へ落ちるため）
 *
 * 既定の5秒では実在する本まで取りこぼすため、20秒まで待つ。
 */
export const ndlProvider: BookProvider = httpProvider({
  name: 'ndl',
  url: (isbn13) => ndlOpenSearchUrl({ isbn: isbn13 }),
  // isbn= は完全一致フィルタではないため、探しているISBNを渡して照合させる
  parse: (body, isbn13) => fromNdlOpenSearch(body, isbn13),
  timeoutMs: 20000,
})

/** 前から順に試す。並び順がそのまま優先順位 */
export const DEFAULT_PROVIDERS: readonly BookProvider[] = [ndlProvider]

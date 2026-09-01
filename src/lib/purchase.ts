import { maruzenJunkudoUrl } from './book.ts'
import type { FetchLike } from './resolver.ts'

/**
 * 丸善ジュンク堂に取扱があるかを確かめ、あれば商品ページのURLを返す。
 *
 * openBD の利用条件は「本の販促・紹介目的に限り使用できます」。公開する
 * 本棚に購入リンクを置くことでその条件を満たす形にしている。取扱の無い
 * ISBN は 404 を返すため、存在確認が取れたものだけを保存する。
 *
 * HEAD を使うのは礼儀の問題だけではない。取扱の無いISBNに GET を投げると
 * 応答に30秒近くかかるのに対し、HEAD なら同じ404が1秒未満で返ってくる。
 *
 * 購入リンクはあくまで付加情報なので、相手が不調でも例外を投げず null を返す。
 * ここで落ちて書誌の保存まで巻き添えにしては本末転倒。
 */
export async function findPurchaseUrl(
  isbn13: string,
  doFetch: FetchLike,
): Promise<string | null> {
  const url = maruzenJunkudoUrl(isbn13)
  try {
    const response = await doFetch(url, { method: 'HEAD' })
    return response.ok ? url : null
  } catch {
    return null
  }
}

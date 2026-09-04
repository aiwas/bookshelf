import type { RakutenCredentials } from './rakuten.ts'
import { hasRakutenCredentials, rakutenHeaders, rakutenItems, rakutenUrl } from './rakuten.ts'
import type { FetchLike } from './resolver.ts'

/**
 * ISBN から書影のURLを引く。見つからなければ null。
 *
 * 書誌チェーンとは別に置いている。チェーンは「どこか1つが勝つ」構造だが、
 * 書影はどこが勝ったかに関わらず埋めたいため。実際いまの典型は
 * 「openBD が書誌を返し、書影だけ無い」という形になっている。
 *
 * 供給元を差し替えられるようにしてあるのは、一度これで失敗しているから。
 * 国立国会図書館の書影APIは JPRO の規約改定に伴い 2026-03-31 で提供が
 * 終了した。次も同じことが起きうる前提で作る。
 */
export type CoverSource = (isbn13: string, doFetch: FetchLike) => Promise<string | null>

/** どこにも当たらなかったとき用。設定が無い環境でも動くようにする */
export const noCoverSource: CoverSource = async () => null

/** ISBN・JAN のどちらでも引ける横断検索。書影はこれで足りる */
const RAKUTEN_ENDPOINT =
  'https://openapi.rakuten.co.jp/services/api/BooksTotal/Search/20170404'

interface RakutenItem {
  isbn?: unknown
  smallImageUrl?: unknown
  mediumImageUrl?: unknown
  largeImageUrl?: unknown
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/**
 * 楽天ブックスから書影を引く。
 *
 * URLは返ってきたものをそのまま使う。末尾の _ex= でサイズを指定できるように
 * 見えるが、提供された形を変えずに使うほうが規約上の解釈が素直なので触らない。
 * そのぶん解像度は 200x200 の外接矩形どまりになる。
 *
 * 書影はあくまで付加情報なので、相手が不調でも例外を投げず null を返す。
 * ここで落ちて書誌の保存まで巻き添えにしては本末転倒。
 *
 * ただし「書影が無かった」と「こちらの投げ方が悪かった」は黙って同じ null に
 * しない。資格情報が欠けていたとき（400）や誤っていたとき（403）も静かに
 * null を返していたため、原因の切り分けに実機での往復を何度も要した。
 */
export function rakutenCoverSource(credentials: RakutenCredentials): CoverSource {
  if (!hasRakutenCredentials(credentials)) return noCoverSource

  return async (isbn13, doFetch) => {
    const url = rakutenUrl(RAKUTEN_ENDPOINT, credentials, { isbnjan: isbn13, hits: '1' })

    try {
      const response = await doFetch(url.toString(), {
        headers: rakutenHeaders(credentials.siteUrl),
      })
      if (!response.ok) {
        console.warn(`書影の取得に失敗しました: 楽天が ${response.status} を返しました`)
        return null
      }

      for (const item of rakutenItems(await response.json()) as RakutenItem[]) {
        // 頼んだ本と違うものが返ってきたら使わない
        if (textOf(item.isbn) !== isbn13) continue
        return (
          textOf(item.largeImageUrl) ??
          textOf(item.mediumImageUrl) ??
          textOf(item.smallImageUrl)
        )
      }
      return null
    } catch (cause) {
      console.warn(`書影の取得に失敗しました: ${cause}`)
      return null
    }
  }
}

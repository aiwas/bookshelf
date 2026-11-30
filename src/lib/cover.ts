import type { RakutenCredentials } from './rakuten.ts'
import { hasRakutenCredentials, rakutenHeaders, rakutenItems, rakutenUrl } from './rakuten.ts'
import type { FetchLike } from './resolver.ts'

export interface RakutenBookProduct {
  coverUrl: string | null
  purchaseUrl: string
}

interface ProductCacheRow {
  cover_url: string | null
  purchase_url: string | null
  rakuten_fetched_at?: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/** 取得元を確認できるキャッシュだけ使う。商品未収録の場合は翌日から再照会できる */
export function hasFreshRakutenLookup(row: ProductCacheRow, now = Date.now()): boolean {
  if (!row.rakuten_fetched_at) return false
  const age = now - Date.parse(row.rakuten_fetched_at)
  return age >= 0 && age < (row.purchase_url === null ? 1 : 60) * DAY_MS
}

export function visibleRakutenProduct(
  row: ProductCacheRow,
  now = Date.now(),
): RakutenBookProduct | null {
  if (!hasFreshRakutenLookup(row, now) || row.purchase_url === null) return null
  return { coverUrl: row.cover_url, purchaseUrl: row.purchase_url }
}

/** 楽天に登録した公開サイトからのリクエストに商品情報を返す */
export function matchesRakutenSite(origin: string | null, siteUrl: string): boolean {
  return origin !== null && origin === parseUrl(siteUrl)?.origin
}

/** ISBN・JAN のどちらでも引ける横断検索。書影はこれで足りる */
const RAKUTEN_ENDPOINT =
  'https://openapi.rakuten.co.jp/services/api/BooksTotal/Search/20170404'

interface RakutenItem {
  isbn?: unknown
  itemUrl?: unknown
  affiliateUrl?: unknown
  smallImageUrl?: unknown
  mediumImageUrl?: unknown
  largeImageUrl?: unknown
}

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

function httpsUrl(value: unknown, expectedHost: (hostname: string) => boolean): string | null {
  if (typeof value !== 'string') return null
  const url = parseUrl(value)
  return url?.protocol === 'https:' && expectedHost(url.hostname) ? value : null
}

const isProductHost = (hostname: string) => hostname === 'books.rakuten.co.jp'
const isAffiliateHost = (hostname: string) => hostname === 'hb.afl.rakuten.co.jp'
const isImageHost = (hostname: string) => hostname.endsWith('.rakuten.co.jp')

export function isRakutenPurchaseUrl(url: string | null): boolean {
  return httpsUrl(url, (hostname) => isProductHost(hostname) || isAffiliateHost(hostname)) !== null
}

/** 書影と購入リンクは同じ楽天商品から取得する。 */
export function rakutenBookProduct(item: unknown, affiliateId: string): RakutenBookProduct | null {
  if (item === null || typeof item !== 'object') return null
  const record = item as RakutenItem
  const purchaseUrl =
    (affiliateId !== '' ? httpsUrl(record.affiliateUrl, isAffiliateHost) : null) ??
    httpsUrl(record.itemUrl, isProductHost)
  if (purchaseUrl === null) return null

  const coverUrl =
    httpsUrl(record.largeImageUrl, isImageHost) ??
    httpsUrl(record.mediumImageUrl, isImageHost) ??
    httpsUrl(record.smallImageUrl, isImageHost)
  return { coverUrl, purchaseUrl }
}

/**
 * ISBN が一致する楽天商品の書影と購入リンクを、その商品の応答から取得する。
 * null は未収録、undefined は設定不足や通信失敗。失敗時は次の機会に再試行する。
 */
export function rakutenProductSource(credentials: RakutenCredentials, affiliateId = '') {
  return async (
    isbn13: string,
    doFetch: FetchLike,
  ): Promise<RakutenBookProduct | null | undefined> => {
    if (!hasRakutenCredentials(credentials)) return undefined

    const url = rakutenUrl(RAKUTEN_ENDPOINT, credentials, { isbnjan: isbn13, hits: '1' })
    if (affiliateId !== '') url.searchParams.set('affiliateId', affiliateId)

    try {
      const response = await doFetch(url.toString(), {
        headers: rakutenHeaders(credentials.siteUrl),
        signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) {
        console.warn(`楽天の商品情報を取得できませんでした: HTTP ${response.status}`)
        return undefined
      }

      for (const item of rakutenItems(await response.json()) as RakutenItem[]) {
        if (item?.isbn !== isbn13) continue
        const product = rakutenBookProduct(item, affiliateId)
        if (product !== null) return product
      }
      return null
    } catch {
      console.warn('楽天の商品情報を取得できませんでした')
      return undefined
    }
  }
}

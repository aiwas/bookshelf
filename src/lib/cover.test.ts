import { describe, expect, it, vi } from 'vitest'
import { matchesRakutenSite, rakutenProductSource, visibleRakutenProduct } from './cover.ts'
import rakuten from './__fixtures__/rakuten.json'

const ISBN = '9784048682206'
const CREDS = {
  applicationId: 'app-id',
  accessKey: 'access-key',
  siteUrl: 'https://shelf.example',
}
const LARGE =
  'https://thumbnail.image.rakuten.co.jp/@0_mall/book/cabinet/2206/9784048682206_1_4.jpg?_ex=200x200'
const PURCHASE = 'https://books.rakuten.co.jp/rb/12610886/'

function respondWith(body: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
}

describe('rakutenProductSource', () => {
  it('同じ商品の書影と購入リンクを組にして返す', async () => {
    const lookup = rakutenProductSource(CREDS)
    expect(await lookup(ISBN, respondWith(rakuten))).toEqual({
      coverUrl: LARGE,
      purchaseUrl: PURCHASE,
    })
  })

  it('アプリIDとアクセスキーと ISBN を問い合わせに載せる', async () => {
    const doFetch = vi.fn(respondWith(rakuten))
    await rakutenProductSource(CREDS)(ISBN, doFetch)

    const url = new URL(vi.mocked(doFetch).mock.calls[0][0] as string)
    // 片方でも欠けると楽天は 400 を返す。実際これで書影が入らなかった
    expect(url.searchParams.get('applicationId')).toBe('app-id')
    expect(url.searchParams.get('accessKey')).toBe('access-key')
    expect(url.searchParams.get('isbnjan')).toBe(ISBN)
    // 2 を指定すると Items の中身が入れ子なしで並ぶ
    expect(url.searchParams.get('formatVersion')).toBe('2')
  })

  it('登録したサイトを Referer と Origin で名乗る', async () => {
    const doFetch = vi.fn(respondWith(rakuten))
    await rakutenProductSource(CREDS)(ISBN, doFetch)

    // 両方無いと REQUEST_CONTEXT_BODY_HTTP_REFERRER_MISSING で弾かれる
    expect(vi.mocked(doFetch).mock.calls[0][1]?.headers).toEqual({
      Referer: 'https://shelf.example/',
      Origin: 'https://shelf.example',
    })
  })

  it('末尾のスラッシュが余分に付いていても整える', async () => {
    const doFetch = vi.fn(respondWith(rakuten))
    await rakutenProductSource({ ...CREDS, siteUrl: 'https://shelf.example//' })(ISBN, doFetch)

    expect(vi.mocked(doFetch).mock.calls[0][1]?.headers).toEqual({
      Referer: 'https://shelf.example/',
      Origin: 'https://shelf.example',
    })
  })

  it('大きいものが無ければ中・小の順に落とす', async () => {
    const item = { ...rakuten.Items[0], largeImageUrl: '', mediumImageUrl: '' }
    const body = { ...rakuten, Items: [item] }

    const product = await rakutenProductSource(CREDS)(ISBN, respondWith(body))
    expect(product?.coverUrl).toBe(item.smallImageUrl)
  })

  it('該当が無ければ null', async () => {
    const body = { Items: [], count: 0 }
    expect(await rakutenProductSource(CREDS)(ISBN, respondWith(body))).toBeNull()
  })

  it('別の本が返ってきたら使わない', async () => {
    const item = { ...rakuten.Items[0], isbn: '9784873115658' }
    const body = { ...rakuten, Items: [item] }

    expect(await rakutenProductSource(CREDS)(ISBN, respondWith(body))).toBeNull()
  })

  it('書影の無い本の商品リンクは返す', async () => {
    const item = {
      ...rakuten.Items[0],
      largeImageUrl: '',
      mediumImageUrl: '',
      smallImageUrl: '',
    }
    const body = { ...rakuten, Items: [item] }

    expect(await rakutenProductSource(CREDS)(ISBN, respondWith(body))).toEqual({
      coverUrl: null,
      purchaseUrl: PURCHASE,
    })
  })

  it('購入リンクが取れなければ書影も返さない', async () => {
    const item = { ...rakuten.Items[0], itemUrl: '' }
    const lookup = rakutenProductSource(CREDS)
    expect(await lookup(ISBN, respondWith({ Items: [item] }))).toBeNull()
  })

  it('アフィリエイトIDがあればAPIの返したリンクを使う', async () => {
    const affiliateUrl = 'https://hb.afl.rakuten.co.jp/hgc/partner/?pc=product'
    const item = { ...rakuten.Items[0], affiliateUrl }
    const doFetch = vi.fn(respondWith({ Items: [item] }))
    const product = await rakutenProductSource(CREDS, 'partner')(ISBN, doFetch)
    expect(product?.purchaseUrl).toBe(affiliateUrl)
    const url = new URL(String(doFetch.mock.calls[0][0]))
    expect(url.searchParams.get('affiliateId')).toBe('partner')
  })

  it('通信失敗を未収録と区別する', async () => {
    expect(await rakutenProductSource(CREDS)(ISBN, respondWith({}, 429))).toBeUndefined()

    const boom = (async () => {
      throw new Error('ECONNRESET')
    }) as unknown as typeof fetch
    expect(await rakutenProductSource(CREDS)(ISBN, boom)).toBeUndefined()
  })

  it('資格情報が片方でも欠けていれば問い合わせもしない', async () => {
    const doFetch = vi.fn(respondWith(rakuten))

    expect(
      await rakutenProductSource({ ...CREDS, applicationId: '' })(ISBN, doFetch),
    ).toBeUndefined()
    expect(await rakutenProductSource({ ...CREDS, accessKey: '' })(ISBN, doFetch)).toBeUndefined()
    expect(await rakutenProductSource({ ...CREDS, siteUrl: '' })(ISBN, doFetch)).toBeUndefined()
    expect(doFetch).not.toHaveBeenCalled()
  })
})

describe('visibleRakutenProduct', () => {
  const product = { cover_url: LARGE, purchase_url: PURCHASE }
  const cached = { ...product, rakuten_fetched_at: '2026-09-01T00:00:00Z' }

  it('期限内に楽天から取得したURLを表示する', () => {
    expect(visibleRakutenProduct(cached, Date.parse('2026-10-30T00:00:00Z'))).toEqual({
      coverUrl: LARGE,
      purchaseUrl: PURCHASE,
    })
  })

  it('旧キャッシュ、期限切れ、購入リンクがない書影を表示しない', () => {
    const now = Date.parse('2026-09-01T01:00:00Z')
    expect(visibleRakutenProduct(product, now)).toBeNull()
    expect(visibleRakutenProduct(cached, Date.parse('2026-10-31T00:00:00Z'))).toBeNull()
    expect(visibleRakutenProduct({ ...cached, purchase_url: null }, now)).toBeNull()
  })
})

it('商品情報は楽天に登録したサイトへの応答にだけ含める', () => {
  expect(matchesRakutenSite('https://shelf.example', CREDS.siteUrl)).toBe(true)
  expect(matchesRakutenSite('https://preview.example', CREDS.siteUrl)).toBe(false)
  expect(matchesRakutenSite(null, CREDS.siteUrl)).toBe(false)
})

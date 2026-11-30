import { describe, expect, it, vi } from 'vitest'
import openBd from './__fixtures__/openbd.json'
import rakuten from './__fixtures__/rakuten.json'
import { openBdCoverSource, rakutenCoverSource } from './cover.ts'

const ISBN = '9784048682206'
const CREDS = {
  applicationId: 'app-id',
  accessKey: 'access-key',
  siteUrl: 'https://shelf.example',
}
const LARGE =
  'https://thumbnail.image.rakuten.co.jp/@0_mall/book/cabinet/2206/9784048682206_1_4.jpg?_ex=200x200'

function respondWith(body: unknown, status = 200): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
}

describe('openBdCoverSource', () => {
  const record = openBd[0]
  const isbn13 = record.summary.isbn
  const coverUrl = `https://cover.openbd.jp/${isbn13}.jpg`
  const withCover = { ...record, summary: { ...record.summary, cover: coverUrl } }

  it('同じ ISBN の openBD 書影をそのまま返す', async () => {
    const doFetch = vi.fn(respondWith([withCover]))
    expect(await openBdCoverSource(isbn13, doFetch)).toBe(coverUrl)
    expect(doFetch).toHaveBeenCalledWith(`https://api.openbd.jp/v1/get?isbn=${isbn13}`, {
      signal: expect.any(AbortSignal),
    })
  })

  it('未収録、別の ISBN、または別の提供元の書影を除外する', async () => {
    expect(await openBdCoverSource(isbn13, respondWith([null]))).toBeNull()
    expect(await openBdCoverSource('9784873115658', respondWith([withCover]))).toBeNull()
    const otherCover = { ...record, summary: { ...record.summary, cover: LARGE } }
    expect(await openBdCoverSource(isbn13, respondWith([otherCover]))).toBeNull()
  })
})

describe('rakutenCoverSource', () => {
  it('いちばん大きい書影のURLを返す', async () => {
    const lookup = rakutenCoverSource(CREDS)
    expect(await lookup(ISBN, respondWith(rakuten))).toBe(LARGE)
  })

  it('アプリIDとアクセスキーと ISBN を問い合わせに載せる', async () => {
    const doFetch = vi.fn(respondWith(rakuten))
    await rakutenCoverSource(CREDS)(ISBN, doFetch)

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
    await rakutenCoverSource(CREDS)(ISBN, doFetch)

    // 両方無いと REQUEST_CONTEXT_BODY_HTTP_REFERRER_MISSING で弾かれる
    expect(vi.mocked(doFetch).mock.calls[0][1]?.headers).toEqual({
      Referer: 'https://shelf.example/',
      Origin: 'https://shelf.example',
    })
  })

  it('末尾のスラッシュが余分に付いていても整える', async () => {
    const doFetch = vi.fn(respondWith(rakuten))
    await rakutenCoverSource({ ...CREDS, siteUrl: 'https://shelf.example//' })(ISBN, doFetch)

    expect(vi.mocked(doFetch).mock.calls[0][1]?.headers).toEqual({
      Referer: 'https://shelf.example/',
      Origin: 'https://shelf.example',
    })
  })

  it('大きいものが無ければ中・小の順に落とす', async () => {
    const item = { ...rakuten.Items[0], largeImageUrl: '', mediumImageUrl: '' }
    const body = { ...rakuten, Items: [item] }

    expect(await rakutenCoverSource(CREDS)(ISBN, respondWith(body))).toBe(
      item.smallImageUrl,
    )
  })

  it('該当が無ければ null', async () => {
    const body = { Items: [], count: 0 }
    expect(await rakutenCoverSource(CREDS)(ISBN, respondWith(body))).toBeNull()
  })

  it('別の本が返ってきたら使わない', async () => {
    const item = { ...rakuten.Items[0], isbn: '9784873115658' }
    const body = { ...rakuten, Items: [item] }

    expect(await rakutenCoverSource(CREDS)(ISBN, respondWith(body))).toBeNull()
  })

  it('書影の無い本は null', async () => {
    const item = {
      ...rakuten.Items[0],
      largeImageUrl: '',
      mediumImageUrl: '',
      smallImageUrl: '',
    }
    const body = { ...rakuten, Items: [item] }

    expect(await rakutenCoverSource(CREDS)(ISBN, respondWith(body))).toBeNull()
  })

  it('相手が失敗しても投げずに null。書影のために書誌を巻き添えにしない', async () => {
    expect(await rakutenCoverSource(CREDS)(ISBN, respondWith({}, 429))).toBeNull()

    const boom = (async () => {
      throw new Error('ECONNRESET')
    }) as unknown as typeof fetch
    expect(await rakutenCoverSource(CREDS)(ISBN, boom)).toBeNull()
  })

  it('資格情報が片方でも欠けていれば問い合わせもしない', async () => {
    const doFetch = vi.fn(respondWith(rakuten))

    expect(await rakutenCoverSource({ ...CREDS, applicationId: '' })(ISBN, doFetch)).toBeNull()
    expect(await rakutenCoverSource({ ...CREDS, accessKey: '' })(ISBN, doFetch)).toBeNull()
    expect(await rakutenCoverSource({ ...CREDS, siteUrl: '' })(ISBN, doFetch)).toBeNull()
    expect(doFetch).not.toHaveBeenCalled()
  })
})

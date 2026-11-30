import { describe, expect, it, vi } from 'vitest'
import type { Book } from './book.ts'
import { chainSearches, ndlTitleSearch, rakutenTitleSearch, toSearchQuery } from './search.ts'
import titleSearch from './__fixtures__/ndl-title-search.xml?raw'
import rakutenSearch from './__fixtures__/rakuten-search.json'

function respondWith(body: string, status = 200): typeof fetch {
  return (async () => new Response(body, { status })) as unknown as typeof fetch
}

function respondWithJson(body: unknown, status = 200): typeof fetch {
  return respondWith(JSON.stringify(body), status)
}

const EMPTY = '<rss><channel></channel></rss>'

const CREDS = {
  applicationId: 'app-id',
  accessKey: 'access-key',
  siteUrl: 'https://shelf.example',
}

function book(isbn13: string, title = isbn13): Book {
  return {
    isbn13,
    title,
    authors: [],
    publisher: null,
    publishedYear: null,
    coverUrl: null,
    source: 'ndl',
  }
}

describe('toSearchQuery', () => {
  it('前後の空白を落とす', () => {
    expect(toSearchQuery('  リファクタリング  ')).toBe('リファクタリング')
  })

  it('語の間の空白は1つに詰める', () => {
    // 全角で打たれることのほうが多い。相手に渡す前に半角へ揃える
    expect(toSearchQuery('SQL　　アンチパターン')).toBe('SQL アンチパターン')
  })

  it('空なら null', () => {
    expect(toSearchQuery('')).toBeNull()
    expect(toSearchQuery('   ')).toBeNull()
    expect(toSearchQuery('　')).toBeNull()
  })
})

describe('ndlTitleSearch', () => {
  it('書名と件数を付けて問い合わせる', async () => {
    const doFetch = vi.fn(respondWith(titleSearch))
    await ndlTitleSearch({ fetch: doFetch, limit: 5 })('SQLアンチパターン')

    const url = new URL(vi.mocked(doFetch).mock.calls[0][0] as string)
    expect(`${url.origin}${url.pathname}`).toBe('https://ndlsearch.ndl.go.jp/api/opensearch')
    expect(url.searchParams.get('title')).toBe('SQLアンチパターン')
    expect(url.searchParams.get('cnt')).toBe('5')
    expect(url.searchParams.get('dpid')).toBe('iss-ndl-opac iss-ndl-opac-inprocess')
  })

  it('候補を書誌にして返す', async () => {
    const books = await ndlTitleSearch({ fetch: respondWith(titleSearch) })('SQL')

    expect(books.map((book) => book.isbn13)).toEqual(['9784873115894', '9784814400744'])
    expect(books[0]?.title).toBe('SQLアンチパターン')
  })

  it('見つからなければ空の配列', async () => {
    expect(await ndlTitleSearch({ fetch: respondWith(EMPTY) })('存在しない本')).toEqual([])
  })

  it('上限を超えて返ってきたら切り詰める', async () => {
    // cnt は相手への希望であって保証ではない
    const books = await ndlTitleSearch({ fetch: respondWith(titleSearch), limit: 1 })('SQL')
    expect(books).toHaveLength(1)
  })

  it('空の書名では問い合わせない', async () => {
    const doFetch = vi.fn(respondWith(titleSearch))
    expect(await ndlTitleSearch({ fetch: doFetch })('   ')).toEqual([])
    expect(doFetch).not.toHaveBeenCalled()
  })

  it('相手が不調なら例外にする', async () => {
    // 「見つからなかった」と「探せなかった」を同じ空配列にしない。
    // 書影で一度これをやって、原因の切り分けに実機での往復を重ねた
    await expect(ndlTitleSearch({ fetch: respondWith('', 503) })('SQL')).rejects.toThrow(/503/)
  })

  it('利用制限の応答からステータスと再試行の目安を引き継ぐ', async () => {
    const doFetch = vi.fn(
      async () => new Response(null, { status: 429, headers: { 'Retry-After': '60' } }),
    )

    await expect(ndlTitleSearch({ fetch: doFetch })('SQL')).rejects.toMatchObject({
      status: 429,
      retryAfter: '60',
    })
    expect(doFetch).toHaveBeenCalledTimes(1)
  })

  it('制限時間の signal を渡す', async () => {
    const signal = new AbortController().signal
    const createSignal = vi.fn((_timeoutMs: number) => signal)
    const doFetch = vi.fn(respondWith(titleSearch))

    await ndlTitleSearch({ fetch: doFetch, timeoutMs: 12345, createSignal })('SQL')

    expect(createSignal).toHaveBeenCalledWith(12345)
    expect(vi.mocked(doFetch).mock.calls[0][1]?.signal).toBe(signal)
  })
})

describe('rakutenTitleSearch', () => {
  it('資格情報が欠けていれば問い合わせない', async () => {
    const doFetch = vi.fn(respondWithJson(rakutenSearch))
    const search = rakutenTitleSearch({ ...CREDS, accessKey: '' }, { fetch: doFetch })

    expect(await search('吾輩は猫である')).toEqual([])
    expect(doFetch).not.toHaveBeenCalled()
  })

  it('資格情報と書名と件数を載せる', async () => {
    const doFetch = vi.fn(respondWithJson(rakutenSearch))
    await rakutenTitleSearch(CREDS, { fetch: doFetch, limit: 8 })('吾輩は猫である')

    const url = new URL(vi.mocked(doFetch).mock.calls[0][0] as string)
    expect(url.searchParams.get('applicationId')).toBe('app-id')
    expect(url.searchParams.get('accessKey')).toBe('access-key')
    expect(url.searchParams.get('title')).toBe('吾輩は猫である')
    expect(url.searchParams.get('hits')).toBe('8')
    // 指定しないと Items の要素が { "Item": {...} } で包まれてくる
    expect(url.searchParams.get('formatVersion')).toBe('2')
  })

  it('件数の上限は楽天の30件まで', async () => {
    const doFetch = vi.fn(respondWithJson(rakutenSearch))
    await rakutenTitleSearch(CREDS, { fetch: doFetch, limit: 100 })('猫')

    const url = new URL(vi.mocked(doFetch).mock.calls[0][0] as string)
    expect(url.searchParams.get('hits')).toBe('30')
  })

  it('Referer と Origin を付ける', async () => {
    const doFetch = vi.fn(respondWithJson(rakutenSearch))
    await rakutenTitleSearch(CREDS, { fetch: doFetch })('猫')

    expect(vi.mocked(doFetch).mock.calls[0][1]?.headers).toEqual({
      Referer: 'https://shelf.example/',
      Origin: 'https://shelf.example',
    })
  })

  it('書誌・書影・購入リンクを同じ商品から取り、返ってきた順に並べる', async () => {
    const books = await rakutenTitleSearch(CREDS, {
      fetch: respondWithJson(rakutenSearch),
    })('吾輩は猫である')

    expect(books.map((found) => found.isbn13)).toEqual([
      '9784101010014',
      '9784062856218',
      '9784062856225',
      '9784167158057',
    ])
    expect(books[0]).toMatchObject({
      source: 'rakuten',
      coverUrl: rakutenSearch.Items[0].largeImageUrl,
      purchaseUrl: rakutenSearch.Items[0].itemUrl,
    })
  })

  it('購入リンクのない商品は候補に含めない', async () => {
    const doFetch = respondWithJson({ Items: [{ ...rakutenSearch.Items[0], itemUrl: '' }] })
    const search = rakutenTitleSearch(CREDS, { fetch: doFetch })

    expect(await search('猫')).toEqual([])
  })

  it('設定があれば楽天が返したアフィリエイトリンクを使う', async () => {
    const affiliateUrl = 'https://hb.afl.rakuten.co.jp/hgc/partner/?pc=product'
    const doFetch = vi.fn(respondWithJson({ Items: [{ ...rakutenSearch.Items[0], affiliateUrl }] }))
    const search = rakutenTitleSearch(CREDS, { fetch: doFetch, affiliateId: 'partner' })

    expect((await search('猫'))[0]?.purchaseUrl).toBe(affiliateUrl)
    expect(new URL(String(doFetch.mock.calls[0][0])).searchParams.get('affiliateId')).toBe(
      'partner',
    )
  })

  it('相手が不調なら例外にする', async () => {
    const search = rakutenTitleSearch(CREDS, { fetch: respondWith('', 403) })
    await expect(search('猫')).rejects.toThrow(/403/)
  })

  it('空の書名では問い合わせない', async () => {
    const doFetch = vi.fn(respondWithJson(rakutenSearch))
    expect(await rakutenTitleSearch(CREDS, { fetch: doFetch })('  ')).toEqual([])
    expect(doFetch).not.toHaveBeenCalled()
  })
})

describe('chainSearches', () => {
  const fails = (message: string) => async () => {
    throw new Error(message)
  }

  it('最初に候補を出した相手の結果をそのまま使う', async () => {
    // 混ぜない。並び順の質が相手によって違うので、つなぐと後ろが荒れる
    const second = vi.fn(async () => [book('9784167158057')])
    const onFallback = vi.fn()
    const chained = chainSearches(async () => [book('9784101010014')], second, onFallback)

    expect((await chained('猫')).map((found) => found.isbn13)).toEqual(['9784101010014'])
    expect(second).not.toHaveBeenCalled()
    expect(onFallback).not.toHaveBeenCalled()
  })

  it('空振りしたら次へ降りる', async () => {
    const onFallback = vi.fn()
    const chained = chainSearches(
      async () => [],
      async () => [book('9784167158057')],
      onFallback,
    )
    expect((await chained('猫')).map((found) => found.isbn13)).toEqual(['9784167158057'])
    expect(onFallback).toHaveBeenCalledExactlyOnceWith('no_results')
  })

  it('落ちた相手は飛ばす。ただし黙っては飛ばさない', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const onFallback = vi.fn()
    const chained = chainSearches(
      fails('楽天が落ちた'),
      async () => [book('9784167158057')],
      onFallback,
    )

    expect((await chained('猫')).map((found) => found.isbn13)).toEqual(['9784167158057'])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('楽天が落ちた'))
    expect(onFallback).toHaveBeenCalledExactlyOnceWith('error')
    warn.mockRestore()
  })

  it('両方で検索に失敗したらフォールバック側のエラーを返す', async () => {
    const chained = chainSearches(fails('楽天が落ちた'), fails('NDLが落ちた'))
    await expect(chained('猫')).rejects.toThrow('NDLが落ちた')
  })

  it('最初に空振りし、フォールバックに失敗したら例外にする', async () => {
    const fallback = ndlTitleSearch({ fetch: respondWith('', 429) })
    const chained = chainSearches(async () => [], fallback)

    await expect(chained('猫')).rejects.toMatchObject({ status: 429 })
  })

  it('どこにも無ければ空の配列', async () => {
    const chained = chainSearches(
      async () => [],
      async () => [],
    )
    expect(await chained('存在しない本')).toEqual([])
  })
})

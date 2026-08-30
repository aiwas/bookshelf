import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROVIDERS, ndlProvider, openBdProvider } from './providers.ts'
import { createBookResolver } from './resolver.ts'
import openbdFixture from './__fixtures__/openbd.json'
import ndlXml from './__fixtures__/ndl-opensearch.xml?raw'

const ISBN = '9784274224546'

function ctxReturning(body: string, init?: ResponseInit) {
  return { fetch: vi.fn(async () => new Response(body, init)), signal: new AbortController().signal }
}

describe('openBdProvider', () => {
  it('実レスポンスから Book を組み立てる', async () => {
    const ctx = ctxReturning(JSON.stringify([openbdFixture[0]]))
    const book = await openBdProvider.lookup(ISBN, ctx)

    expect(ctx.fetch).toHaveBeenCalledWith(`https://api.openbd.jp/v1/get?isbn=${ISBN}`, {
      signal: ctx.signal,
    })
    expect(book?.title).toBe('リファクタリング : 既存のコードを安全に改善する')
    expect(book?.source).toBe('openbd')
  })

  it('未収録のときは [null] が返るので null にする', async () => {
    // openBD は未収録でも 200 を返し、中身が [null] になる
    expect(await openBdProvider.lookup(ISBN, ctxReturning('[null]'))).toBeNull()
  })

  it('本文が JSON でなければ例外にして記録に残す', async () => {
    await expect(openBdProvider.lookup(ISBN, ctxReturning('<html>502</html>'))).rejects.toThrow()
  })
})

describe('ndlProvider', () => {
  it('実レスポンスから Book を組み立てる', async () => {
    const ctx = ctxReturning(ndlXml)
    const book = await ndlProvider.lookup(ISBN, ctx)

    expect(ctx.fetch).toHaveBeenCalledWith(
      `https://ndlsearch.ndl.go.jp/api/opensearch?isbn=${ISBN}`,
      { signal: ctx.signal },
    )
    expect(book?.isbn13).toBe(ISBN)
    expect(book?.source).toBe('ndl')
  })

  it('探しているISBNを渡して照合させる', async () => {
    // NDL は無関係な本を混ぜて返すため、別のISBNで引くと一致せず null
    expect(await ndlProvider.lookup('9784873115658', ctxReturning(ndlXml))).toBeNull()
  })
})

describe('DEFAULT_PROVIDERS', () => {
  it('openBD を先に、国会図書館サーチを後に試す', () => {
    expect(DEFAULT_PROVIDERS.map((p) => p.name)).toEqual(['openbd', 'ndl'])
  })

  it('openBD が未収録でも国会図書館サーチが拾う', async () => {
    const fetchByUrl = vi.fn(async (url: string) =>
      url.includes('openbd') ? new Response('[null]') : new Response(ndlXml),
    )

    const result = await createBookResolver({
      providers: DEFAULT_PROVIDERS,
      fetch: fetchByUrl,
    }).resolve(ISBN)

    expect(result.book?.source).toBe('ndl')
    expect(result.attempts).toEqual([
      { provider: 'openbd', outcome: 'not-found' },
      { provider: 'ndl', outcome: 'found' },
    ])
  })

  it('openBD が落ちていても国会図書館サーチで完走する', async () => {
    const fetchByUrl = vi.fn(async (url: string) =>
      url.includes('openbd')
        ? new Response('', { status: 503, statusText: 'Service Unavailable' })
        : new Response(ndlXml),
    )

    const result = await createBookResolver({
      providers: DEFAULT_PROVIDERS,
      fetch: fetchByUrl,
    }).resolve(ISBN)

    expect(result.book?.isbn13).toBe(ISBN)
    expect(result.attempts[0].outcome).toBe('error')
  })

  it('プロバイダを1つ抜いても動く', async () => {
    const result = await createBookResolver({
      providers: DEFAULT_PROVIDERS.filter((p) => p.name !== 'openbd'),
      fetch: vi.fn(async () => new Response(ndlXml)),
    }).resolve(ISBN)

    expect(result.attempts.map((a) => a.provider)).toEqual(['ndl'])
    expect(result.book?.isbn13).toBe(ISBN)
  })
})

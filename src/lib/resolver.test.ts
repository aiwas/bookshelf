import { describe, expect, it, vi } from 'vitest'
import type { Book } from './book.ts'
import type { BookProvider } from './resolver.ts'
import { createBookResolver, httpProvider } from './resolver.ts'

const book: Book = {
  isbn13: '9784274224546',
  title: 'リファクタリング',
  authors: ['Martin Fowler'],
  publisher: 'オーム社',
  publishedYear: 2019,
  coverUrl: null,
  source: 'openbd',
}

/** 常に同じ結果を返す差し替え用プロバイダ */
function stub(
  name: Book['source'],
  result: Book | null | Error,
  spy = vi.fn(),
): BookProvider & { calls: typeof spy } {
  return {
    name,
    calls: spy,
    async lookup(isbn13) {
      spy(isbn13)
      if (result instanceof Error) throw result
      return result
    },
  }
}

const neverCalledFetch = (() => {
  throw new Error('fetch すべきでない')
}) as never

describe('createBookResolver', () => {
  it('最初に見つけたプロバイダで打ち止めにする', async () => {
    const second = stub('ndl', book)
    const resolver = createBookResolver({
      providers: [stub('openbd', book), second],
      fetch: neverCalledFetch,
    })

    const result = await resolver.resolve('9784274224546')

    expect(result.book).toEqual(book)
    expect(second.calls).not.toHaveBeenCalled()
    expect(result.attempts).toEqual([{ provider: 'openbd', outcome: 'found' }])
  })

  it('見つからなければ次のプロバイダに回す', async () => {
    const resolver = createBookResolver({
      providers: [stub('openbd', null), stub('ndl', book)],
      fetch: neverCalledFetch,
    })

    const result = await resolver.resolve('9784274224546')

    expect(result.book?.title).toBe('リファクタリング')
    expect(result.attempts.map((a) => a.outcome)).toEqual(['not-found', 'found'])
  })

  it('プロバイダが落ちてもチェーンは止まらない', async () => {
    const resolver = createBookResolver({
      providers: [stub('openbd', new Error('503 Service Unavailable')), stub('ndl', book)],
      fetch: neverCalledFetch,
    })

    const result = await resolver.resolve('9784274224546')

    expect(result.book).not.toBeNull()
    expect(result.attempts[0]).toEqual({
      provider: 'openbd',
      outcome: 'error',
      error: 'Error: 503 Service Unavailable',
    })
  })

  it('全滅したら null と全プロバイダの記録を返す', async () => {
    const resolver = createBookResolver({
      providers: [stub('openbd', null), stub('ndl', null)],
      fetch: neverCalledFetch,
    })

    const result = await resolver.resolve('9784274224546')

    expect(result.book).toBeNull()
    expect(result.attempts).toHaveLength(2)
  })

  it('プロバイダがゼロ個でも落ちない', async () => {
    const resolver = createBookResolver({ providers: [], fetch: neverCalledFetch })
    expect(await resolver.resolve('9784274224546')).toEqual({ book: null, attempts: [] })
  })

  it('別のISBNを返すプロバイダは信用しない', async () => {
    const wrong = { ...book, isbn13: '9784873115658' }
    const resolver = createBookResolver({
      providers: [stub('openbd', wrong), stub('ndl', book)],
      fetch: neverCalledFetch,
    })

    const result = await resolver.resolve('9784274224546')

    expect(result.attempts[0].outcome).toBe('error')
    expect(result.book?.isbn13).toBe('9784274224546')
  })

  it('ISBNとして読めない入力では問い合わせない', async () => {
    const only = stub('openbd', book)
    const resolver = createBookResolver({ providers: [only], fetch: neverCalledFetch })

    expect(await resolver.resolve('1920047028005')).toEqual({ book: null, attempts: [] })
    expect(only.calls).not.toHaveBeenCalled()
  })

  it('ISBN-10 を13桁に直してから問い合わせる', async () => {
    const only = stub('openbd', { ...book, isbn13: '9784873115658' })
    const resolver = createBookResolver({ providers: [only], fetch: neverCalledFetch })

    const result = await resolver.resolve('4-87311-565-5')

    expect(only.calls).toHaveBeenCalledWith('9784873115658')
    expect(result.book?.isbn13).toBe('9784873115658')
  })

  it('注入した fetch をプロバイダに渡す', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}'))
    let seen: unknown
    const provider: BookProvider = {
      name: 'openbd',
      async lookup(_isbn, ctx) {
        seen = ctx.fetch
        return null
      },
    }

    await createBookResolver({ providers: [provider], fetch: fetchSpy }).resolve('9784274224546')

    expect(seen).toBe(fetchSpy)
  })
})

describe('httpProvider', () => {
  const ctx = () => ({ fetch: vi.fn(), signal: new AbortController().signal })

  it('URL を組み立てて本文を parse に渡す', async () => {
    const c = ctx()
    c.fetch.mockResolvedValue(new Response('こんにちは'))
    const parse = vi.fn(() => book)

    const provider = httpProvider({
      name: 'openbd',
      url: (isbn) => `https://example.test/${isbn}`,
      parse,
    })
    const result = await provider.lookup('9784274224546', c)

    expect(c.fetch).toHaveBeenCalledWith('https://example.test/9784274224546', {
      signal: c.signal,
    })
    expect(parse).toHaveBeenCalledWith('こんにちは', '9784274224546')
    expect(result).toBe(book)
  })

  it('404 は「見つからない」として扱う', async () => {
    const c = ctx()
    c.fetch.mockResolvedValue(new Response('', { status: 404 }))

    const provider = httpProvider({ name: 'ndl', url: () => 'x', parse: () => book })
    expect(await provider.lookup('9784274224546', c)).toBeNull()
  })

  it('404 以外の失敗は例外にして呼び出し側に見せる', async () => {
    const c = ctx()
    // Google Books の日次クォータ超過。実際に返ってきた本物
    const quotaExceeded = new Response('{}', { status: 429, statusText: 'Too Many Requests' })
    c.fetch.mockResolvedValue(quotaExceeded)

    const provider = httpProvider({ name: 'google', url: () => 'x', parse: () => book })
    await expect(provider.lookup('9784274224546', c)).rejects.toThrow('429')
  })

  it('parse が null を返せばそのまま null', async () => {
    const c = ctx()
    c.fetch.mockResolvedValue(new Response('{}'))

    const provider = httpProvider({ name: 'openbd', url: () => 'x', parse: () => null })
    expect(await provider.lookup('9784274224546', c)).toBeNull()
  })
})

describe('プロバイダごとの制限時間', () => {
  const spySignal = () => vi.fn((_timeoutMs: number) => new AbortController().signal)

  it('指定が無ければ既定値を使う', async () => {
    const createSignal = spySignal()
    await createBookResolver({
      providers: [stub('openbd', null)],
      fetch: neverCalledFetch,
      timeoutMs: 5000,
      createSignal,
    }).resolve('9784274224546')

    expect(createSignal).toHaveBeenCalledWith(5000)
  })

  it('プロバイダが持つ制限時間を優先する', async () => {
    // 国会図書館サーチは初回クエリに6〜14秒かかることがある
    const createSignal = spySignal()
    const slow = { ...stub('ndl', null), timeoutMs: 20000 }

    await createBookResolver({
      providers: [slow],
      fetch: neverCalledFetch,
      timeoutMs: 5000,
      createSignal,
    }).resolve('9784274224546')

    expect(createSignal).toHaveBeenCalledWith(20000)
  })

  it('プロバイダごとに別々の制限時間を渡す', async () => {
    const createSignal = spySignal()
    await createBookResolver({
      providers: [stub('openbd', null), { ...stub('ndl', null), timeoutMs: 20000 }],
      fetch: neverCalledFetch,
      timeoutMs: 5000,
      createSignal,
    }).resolve('9784274224546')

    expect(createSignal.mock.calls.map((c) => c[0])).toEqual([5000, 20000])
  })
})

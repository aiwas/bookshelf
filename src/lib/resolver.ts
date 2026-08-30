import type { Book, BookSource } from './book.ts'
import { toIsbn13 } from './isbn.ts'

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>

export interface ProviderContext {
  fetch: FetchLike
  signal: AbortSignal
}

/**
 * 書誌を引ける相手ひとつぶん。
 *
 * チェーン本体はこの形しか知らないので、APIを足すのも外すのも
 * providers の配列をいじるだけで済む。
 */
export interface BookProvider {
  readonly name: BookSource
  lookup(isbn13: string, ctx: ProviderContext): Promise<Book | null>
}

export type AttemptOutcome = 'found' | 'not-found' | 'error'

/** どこに聞いて何が起きたかの記録。どのAPIが働いていないかを見るのに使う */
export interface Attempt {
  provider: BookSource
  outcome: AttemptOutcome
  error?: string
}

export interface ResolveResult {
  book: Book | null
  attempts: Attempt[]
}

export interface ResolverOptions {
  /** 前から順に試す。並び順がそのまま優先順位 */
  providers: readonly BookProvider[]
  fetch?: FetchLike
  /** 1プロバイダあたりの制限時間 */
  timeoutMs?: number
}

/**
 * HTTPで引くプロバイダを組み立てる。
 *
 * ほとんどのAPIは「URLを作る・叩く・本文を Book に潰す」でしかないので、
 * その3つを渡すだけで済むようにしてある。
 */
export function httpProvider(config: {
  name: BookSource
  url: (isbn13: string) => string
  parse: (body: string, isbn13: string) => Book | null
}): BookProvider {
  return {
    name: config.name,
    async lookup(isbn13, ctx) {
      const response = await ctx.fetch(config.url(isbn13), { signal: ctx.signal })

      // 404 は「その本を持っていない」だけなので次へ回す。
      // それ以外の失敗は相手側の不調なので、記録に残るよう例外にする
      if (response.status === 404) return null
      if (!response.ok) {
        throw new Error(`${config.name}: ${response.status} ${response.statusText}`)
      }

      return config.parse(await response.text(), isbn13)
    },
  }
}

/**
 * 複数のAPIを順に試して書誌を引く。
 *
 * ひとつでも見つかればそこで打ち止め。落ちたプロバイダがあっても
 * チェーンは止めず、何が起きたかは attempts に残す。
 */
export function createBookResolver(options: ResolverOptions) {
  const doFetch = options.fetch ?? ((url, init) => fetch(url, init))
  const timeoutMs = options.timeoutMs ?? 5000

  return {
    async resolve(input: string): Promise<ResolveResult> {
      const isbn13 = toIsbn13(input)
      const attempts: Attempt[] = []
      if (isbn13 === null) return { book: null, attempts }

      for (const provider of options.providers) {
        try {
          const book = await provider.lookup(isbn13, {
            fetch: doFetch,
            signal: AbortSignal.timeout(timeoutMs),
          })

          if (book === null) {
            attempts.push({ provider: provider.name, outcome: 'not-found' })
            continue
          }

          // 頼んだ本と違うものが返ってきたら使わない
          if (book.isbn13 !== isbn13) {
            attempts.push({
              provider: provider.name,
              outcome: 'error',
              error: `要求 ${isbn13} に対して ${book.isbn13} が返った`,
            })
            continue
          }

          attempts.push({ provider: provider.name, outcome: 'found' })
          return { book, attempts }
        } catch (cause) {
          attempts.push({ provider: provider.name, outcome: 'error', error: String(cause) })
        }
      }

      return { book: null, attempts }
    },
  }
}

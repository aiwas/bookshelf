// 書名から候補を挙げる。
//
// ISBN が手元にない本や、そもそもバーコードが読めない本のための入口。
// resolve-book-by-isbn と違って何も保存しない。ここで選ばれた1冊が ISBN として
// resolve-book-by-isbn に渡り、そちらが書誌を貯める。
//
// ./lib は ../../../src/lib へのシンボリックリンク。ブラウザ側と同じコードを
// そのまま動かす（相対importに拡張子が付いているのはこのため）。
import { matchesRakutenSite } from './lib/cover.ts'
import { hasRakutenCredentials } from './lib/rakuten.ts'
import type { TitleSearchFallbackReason } from './lib/search.ts'
import {
  chainSearches,
  NdlTitleSearchHttpError,
  ndlTitleSearch,
  rakutenTitleSearch,
  toSearchQuery,
} from './lib/search.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'Retry-After',
  Vary: 'Origin',
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', ...headers },
  })
}

// NDL はキャッシュにない検索の応答に時間がかかるため、既定の20秒まで待つ。
const searchNdl = ndlTitleSearch()

const siteUrl = Deno.env.get('RAKUTEN_SITE_URL') ?? ''
const rakutenCredentials = {
  applicationId: Deno.env.get('RAKUTEN_APP_ID') ?? '',
  accessKey: Deno.env.get('RAKUTEN_ACCESS_KEY') ?? '',
  siteUrl,
}
const rakutenConfigured = hasRakutenCredentials(rakutenCredentials)
const searchRakuten = rakutenTitleSearch(rakutenCredentials, {
  affiliateId: Deno.env.get('RAKUTEN_AFFILIATE_ID'),
})

type NdlSearchReason =
  | `rakuten_${TitleSearchFallbackReason}`
  | 'unregistered_origin'
  | 'rakuten_unconfigured'

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'POST してください' }, 405)

  let titleInput: unknown
  try {
    titleInput = (await req.json())?.title
  } catch {
    return json({ error: 'JSON として読めません' }, 400)
  }

  if (typeof titleInput !== 'string') {
    return json({ error: 'title を文字列で指定してください' }, 400)
  }

  const query = toSearchQuery(titleInput)
  if (query === null) return json({ error: '書名を入力してください' }, 400)

  try {
    let ndlReason: NdlSearchReason | undefined
    if (!matchesRakutenSite(req.headers.get('Origin'), siteUrl)) {
      ndlReason = 'unregistered_origin'
    } else if (!rakutenConfigured) {
      ndlReason = 'rakuten_unconfigured'
    }

    const search = ndlReason
      ? searchNdl
      : chainSearches(searchRakuten, searchNdl, (reason) => {
          ndlReason = `rakuten_${reason}`
        })
    const books = await search(query)
    console.log(
      JSON.stringify({
        event: 'title_search_result',
        provider: ndlReason ? 'ndl' : 'rakuten',
        result_count: books.length,
        cover_count: books.filter((book) => book.coverUrl !== null).length,
        ndl_reason: ndlReason,
      }),
    )
    return json({ books, query })
  } catch (cause) {
    const error = String(cause)
    console.warn('NDLの書名検索に失敗しました', error)
    if (cause instanceof NdlTitleSearchHttpError && cause.status === 429) {
      const headers: Record<string, string> = { 'Cache-Control': 'no-store' }
      if (cause.retryAfter !== null) headers['Retry-After'] = cause.retryAfter
      return json({ error, query }, 429, headers)
    }

    const timedOut = cause instanceof DOMException && cause.name === 'TimeoutError'
    return json({ error, query }, timedOut ? 504 : 502)
  }
})

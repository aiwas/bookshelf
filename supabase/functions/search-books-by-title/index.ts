// 書名から候補を挙げる。
//
// ISBN を持たない本や、そもそもバーコードが読めない本のための入口。
// resolve-book-by-isbn と違って何も保存しない。ここで選ばれた1冊が ISBN として
// resolve-book-by-isbn に渡り、そちらが書誌を貯める。
//
// ./lib は ../../../src/lib へのシンボリックリンク。ブラウザ側と同じコードを
// そのまま動かす（相対importに拡張子が付いているのはこのため）。
import { ndlTitleSearch, toSearchQuery } from './lib/search.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

const search = ndlTitleSearch({ timeoutMs: 8000 })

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
    return json({ books: await search(query), query })
  } catch (cause) {
    return json({ error: String(cause), query }, 502)
  }
})

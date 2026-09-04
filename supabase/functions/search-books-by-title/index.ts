// 書名から候補を挙げる。
//
// ISBN を持たない本や、そもそもバーコードが読めない本のための入口。
// resolve-book-by-isbn と違って何も保存しない。ここで選ばれた1冊が ISBN として
// resolve-book-by-isbn に渡り、そちらが書誌を貯める。
//
// 楽天ウェブサービスはアクセスキーを要るうえ、届け出たサイトの Referer と
// Origin が付いていないと 403 を返す。どちらもブラウザからは満たせないので、
// 書名検索はここを通すしかない。
//
// ./lib は ../../../src/lib へのシンボリックリンク。ブラウザ側と同じコードを
// そのまま動かす（相対importに拡張子が付いているのはこのため）。
import { chainSearches, ndlTitleSearch, rakutenTitleSearch, toSearchQuery } from './lib/search.ts'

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

/**
 * 楽天を先に引く。関連度で並ぶうえ書影も付いてくるので、候補として読みやすい。
 * 在庫の無い版は落ちるので、空振りしたときだけ国会図書館サーチへ降りる。
 * あちらは絶版も収録している代わりに書名の五十音順で返してくるため、
 * 主にすると該当の多い書名で先頭が無関係な本で埋まる。
 */
const search = chainSearches(
  rakutenTitleSearch({
    applicationId: Deno.env.get('RAKUTEN_APP_ID') ?? '',
    accessKey: Deno.env.get('RAKUTEN_ACCESS_KEY') ?? '',
    // 楽天のアプリに「許可するWebサイト」として届け出たURL
    siteUrl: Deno.env.get('RAKUTEN_SITE_URL') ?? '',
  }),
  // 待たせる相手なので、書影の取得より短めに切る。ここで諦めても
  // ISBN を打つ道は残っている
  ndlTitleSearch({ timeoutMs: 8000 }),
)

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

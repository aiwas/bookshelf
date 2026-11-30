// 閲覧リンクの本棚を配る。
//
// 他の2本と違って GET で受ける。読み取り専用で、同じトークンには誰にでも
// 同じものを返すので、Cache-Control を付けて CDN に任せられる。POST だと
// キャッシュが効かず、同じ本棚を何人が開いても毎回 DB まで行くことになる。
//
// **JWT を検証しない**（--no-verify-jwt で配る）。他人の本棚を眺めに来た
// だけの人に、匿名アカウントと本棚の行を作らせないため。書名検索と同じ理由。
//
// 読むのは public_shelf_items ビューだけ。items と books を直接引かないのは、
// 公開する列をビュー側で確定させてあるため。service_role は RLS を迂回する
// ので、ここで表を直接触ると、あとから books に増えた列がそのまま外に出る。
//
// ./lib は ../../../src/lib へのシンボリックリンク。ブラウザ側と同じコードを
// そのまま動かす（相対importに拡張子が付いているのはこのため）。
import { createClient } from '@supabase/supabase-js'

import type { Database } from './lib/database.types.ts'
import { isIsbn13 } from './lib/isbn.ts'
import { isExpired, readShareToken, toPublicShelf } from './lib/publicShelf.ts'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
}

/**
 * 同じトークンには誰にでも同じものを返す。本の増減がすぐ映らなくても
 * 困らない代わりに、配った先が一度に開いても DB まで来ないようにする。
 * 公開をやめたときの反映も、この長さだけ遅れる。
 */
const CACHE = 'public, max-age=60, s-maxage=300'

function json(body: unknown, status = 200, cache = false): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
      // 断った応答はキャッシュさせない。公開を始めた直後に、少し前の
      // 「ありません」を見せられると理由が分からない
      'Cache-Control': cache ? CACHE : 'no-store',
    },
  })
}

// service_role で入る。public_shelf_items は anon にも authenticated にも
// 開けていないため、この経路だけが読める
const admin = createClient<Database>(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
)
const approvedCoverIsbns = new Set(
  (Deno.env.get('OPENBD_APPROVED_ISBNS') ?? '').split(/[\s,]+/).filter(isIsbn13),
)

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'GET') return json({ error: 'GET してください' }, 405)

  const token = readShareToken(new URL(req.url).searchParams.get('token'))
  if (token === null) return json({ error: 'notFound' }, 404)

  try {
    const { data: share, error: shareError } = await admin
      .from('library_shares')
      .select('library_id, expires_at')
      .eq('token', token)
      .maybeSingle()

    if (shareError !== null) throw new Error(shareError.message)

    // 「そんなリンクは無い」と「期限が切れた」を分ける。読む人にとっては
    // どちらも見られないが、言い分けないと何が起きたのか分からない
    if (share === null) return json({ error: 'notFound' }, 404)
    if (isExpired(share.expires_at, new Date())) return json({ error: 'expired' }, 410)

    const [{ data: library, error: libraryError }, { data: rows, error: rowsError }] =
      await Promise.all([
        admin.from('libraries').select('name').eq('id', share.library_id).maybeSingle(),
        admin.from('public_shelf_items').select('*').eq('library_id', share.library_id),
      ])

    if (libraryError !== null) throw new Error(libraryError.message)
    if (rowsError !== null) throw new Error(rowsError.message)
    // リンクは外部キーで本棚を指しているので普通は欠けない
    if (library === null) return json({ error: 'notFound' }, 404)

    return json({ shelf: toPublicShelf(library.name, rows ?? [], approvedCoverIsbns) }, 200, true)
  } catch (cause) {
    // 読めなかったことを「本が無い」に潰さない。相手の不調が
    // 「蔵書が少ない」としか見えないと気づけない
    return json({ error: String(cause) }, 502)
  }
})

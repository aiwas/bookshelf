// ISBN から書誌を引いて books に貯める。
//
// この関数を挟む理由は4つ。CORS を気にしなくてよくなる／サービスロールの鍵を
// クライアントに置かずに済む／一度引いた書誌を全ユーザーで共有キャッシュできる／
// 提供元の規約変更や停止に1箇所で対応できる。
//
// ./lib は ../../../src/lib へのシンボリックリンク。ブラウザ側と同じコードを
// そのまま動かす（相対importに拡張子が付いているのはこのため）。
import { createClient } from '@supabase/supabase-js'

import type { Book } from './lib/book.ts'
import { openBdCoverSource, openBdCoverUrl } from './lib/cover.ts'
import type { Database } from './lib/database.types.ts'
import { toIsbn13 } from './lib/isbn.ts'
import { DEFAULT_PROVIDERS } from './lib/providers.ts'
import { findPurchaseUrl } from './lib/purchase.ts'
import { createBookResolver } from './lib/resolver.ts'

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

// service_role で入る。books には書き込みポリシーを作っていないため、
// RLS を迂回できるこの経路だけが書誌を保存できる
const admin = createClient<Database>(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false } },
)

const resolver = createBookResolver({ providers: DEFAULT_PROVIDERS })

type BookRow = Database['public']['Tables']['books']['Row']

/** 既定の1件として扱うのは isbn_version = 1 の行 */
async function findCached(isbn13: string) {
  const { data } = await admin
    .from('books')
    .select('*')
    .eq('isbn13', isbn13)
    .eq('isbn_version', 1)
    .maybeSingle()
  return data
}

/**
 * 書影を埋め直す。
 *
 * 書影は後から出てくることがある（刊行直後は無い、供給元が入れ替わる）。
 * キャッシュに使える書影がなければ openBD を引く。以前の提供元のURLは返さない。
 */
async function fillCover(row: BookRow): Promise<BookRow> {
  if (openBdCoverUrl(row.cover_url) !== null) return row

  const coverUrl = row.isbn13 === null ? null : await openBdCoverSource(row.isbn13, fetch)
  if (coverUrl === null) return { ...row, cover_url: null }

  const { data } = await admin
    .from('books')
    .update({ cover_url: coverUrl })
    .eq('id', row.id)
    .select('*')
    .single()
  return data ?? { ...row, cover_url: coverUrl }
}

async function save(book: Book, purchaseUrl: string | null, coverUrl: string | null) {
  const { data, error } = await admin
    .from('books')
    .insert({
      isbn13: book.isbn13,
      isbn_version: 1,
      title: book.title,
      authors: book.authors,
      publisher: book.publisher,
      published_year: book.publishedYear,
      cover_url: coverUrl,
      purchase_url: purchaseUrl,
      source: book.source,
    })
    .select('*')
    .single()

  if (error) {
    // 同じ ISBN を同時に引くと unique 制約でぶつかる。
    // 先に入れた側の行を返せばよい
    if (error.code === '23505') {
      const cached = await findCached(book.isbn13)
      return cached === null ? null : { ...cached, cover_url: openBdCoverUrl(cached.cover_url) }
    }
    throw new Error(`書誌の保存に失敗しました: ${error.message}`)
  }
  return data
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'POST してください' }, 405)

  let isbnInput: unknown
  try {
    isbnInput = (await req.json())?.isbn
  } catch {
    return json({ error: 'JSON として読めません' }, 400)
  }

  if (typeof isbnInput !== 'string') {
    return json({ error: 'isbn を文字列で指定してください' }, 400)
  }

  const isbn13 = toIsbn13(isbnInput)
  if (isbn13 === null) {
    return json({ error: `ISBN として読めません: ${isbnInput}` }, 400)
  }

  try {
    const cached = await findCached(isbn13)
    if (cached !== null) {
      return json({ book: await fillCover(cached), cached: true, attempts: [] })
    }

    const { book, attempts } = await resolver.resolve(isbn13)
    if (book === null) {
      // どこにも無い本。手入力で登録してもらう
      return json({ book: null, cached: false, attempts }, 404)
    }

    // 取扱の確認と書影の取得は互いに関係がないので並べて投げる。
    const [purchaseUrl, coverUrl] = await Promise.all([
      findPurchaseUrl(isbn13, fetch),
      openBdCoverSource(isbn13, fetch),
    ])
    const saved = await save(book, purchaseUrl, coverUrl)

    return json({ book: saved, cached: false, attempts })
  } catch (cause) {
    return json({ error: String(cause), isbn13 }, 502)
  }
})

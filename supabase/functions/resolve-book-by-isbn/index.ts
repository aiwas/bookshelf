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
import { rakutenCoverSource } from './lib/cover.ts'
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

// 書影の供給元。アプリIDが設定されていなければ何も引かない（その場合は
// openBD が書誌に添えてきた書影だけが残る）
const coverSource = rakutenCoverSource({
  applicationId: Deno.env.get('RAKUTEN_APP_ID') ?? '',
  accessKey: Deno.env.get('RAKUTEN_ACCESS_KEY') ?? '',
  // 楽天のアプリに「許可するWebサイト」として届け出たURL。値が変わったら
  // ここを直さないと 403 で弾かれるので、コードに埋めずに設定で持つ
  siteUrl: Deno.env.get('RAKUTEN_SITE_URL') ?? '',
})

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
 * すでに貯めてある行でも空なら引き直して、取れたら書き戻す。
 * 取れなくても静かに元の行を返す。
 */
async function fillCover(row: { id: string; isbn13: string | null; cover_url: string | null }) {
  if (row.cover_url !== null || row.isbn13 === null) return row

  const coverUrl = await coverSource(row.isbn13, fetch)
  if (coverUrl === null) return row

  const { data } = await admin
    .from('books')
    .update({ cover_url: coverUrl })
    .eq('id', row.id)
    .select('*')
    .single()
  return data ?? row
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
    if (error.code === '23505') return await findCached(book.isbn13)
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
    // 書誌に書影が添えられていた場合はそれを優先し、問い合わせない
    const [purchaseUrl, coverUrl] = await Promise.all([
      findPurchaseUrl(isbn13, fetch),
      book.coverUrl !== null ? Promise.resolve(book.coverUrl) : coverSource(isbn13, fetch),
    ])
    const saved = await save(book, purchaseUrl, coverUrl)

    return json({ book: saved, cached: false, attempts })
  } catch (cause) {
    return json({ error: String(cause), isbn13 }, 502)
  }
})

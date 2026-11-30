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
import type { RakutenBookProduct } from './lib/cover.ts'
import { hasFreshRakutenLookup, matchesRakutenSite, rakutenProductSource } from './lib/cover.ts'
import type { Database } from './lib/database.types.ts'
import { toIsbn13 } from './lib/isbn.ts'
import { DEFAULT_PROVIDERS } from './lib/providers.ts'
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

const siteUrl = Deno.env.get('RAKUTEN_SITE_URL') ?? ''
const lookupProduct = rakutenProductSource(
  {
    applicationId: Deno.env.get('RAKUTEN_APP_ID') ?? '',
    accessKey: Deno.env.get('RAKUTEN_ACCESS_KEY') ?? '',
    siteUrl,
  },
  Deno.env.get('RAKUTEN_AFFILIATE_ID') ?? '',
)

type BookRow = Database['public']['Tables']['books']['Row']

function productColumns(product: RakutenBookProduct | null | undefined) {
  return {
    cover_url: product?.coverUrl ?? null,
    purchase_url: product?.purchaseUrl ?? null,
    rakuten_fetched_at: product === undefined ? null : new Date().toISOString(),
  }
}

function bookForResponse(row: BookRow | null, showProduct: boolean) {
  if (row === null || (showProduct && hasFreshRakutenLookup(row))) return row
  return { ...row, ...productColumns(undefined) }
}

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
 * 商品情報の初回取得・更新。2本のURLと取得日時は1回の UPDATE で書き換える。
 */
async function refreshProduct(row: BookRow): Promise<BookRow> {
  if (row.isbn13 === null || hasFreshRakutenLookup(row)) return row

  const product = await lookupProduct(row.isbn13, fetch)
  if (product === undefined) return row

  const update = admin.from('books').update(productColumns(product)).eq('id', row.id)
  const { data, error } = await (
    row.rakuten_fetched_at === null
      ? update.is('rakuten_fetched_at', null)
      : update.eq('rakuten_fetched_at', row.rakuten_fetched_at)
  )
    .select('*')
    .maybeSingle()
  if (error !== null) {
    console.warn(`楽天の商品情報を保存できませんでした: ${error.code}`)
    return row
  }
  return data ?? (await findCached(row.isbn13)) ?? row
}

async function save(book: Book, product: RakutenBookProduct | null | undefined) {
  const { data, error } = await admin
    .from('books')
    .insert({
      isbn13: book.isbn13,
      isbn_version: 1,
      title: book.title,
      authors: book.authors,
      publisher: book.publisher,
      published_year: book.publishedYear,
      ...productColumns(product),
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
    const showProduct = matchesRakutenSite(req.headers.get('Origin'), siteUrl)
    const cached = await findCached(isbn13)
    if (cached !== null) {
      const row = showProduct ? await refreshProduct(cached) : cached
      return json({ book: bookForResponse(row, showProduct), cached: true, attempts: [] })
    }

    const { book, attempts } = await resolver.resolve(isbn13)
    if (book === null) {
      const status = attempts.some((attempt) => attempt.outcome === 'error') ? 502 : 404
      return json({ book: null, cached: false, attempts }, status)
    }

    const product = showProduct ? await lookupProduct(isbn13, fetch) : undefined
    const saved = await save(book, product)

    return json({ book: bookForResponse(saved, showProduct), cached: false, attempts })
  } catch (cause) {
    return json({ error: String(cause), isbn13 }, 502)
  }
})

import type { Client } from './supabase.ts'
import type { Book } from './book.ts'
import type { UpdateDeps } from './edit.ts'
import type { SearchDeps } from './search.ts'
import type { AddDeps, ListDeps, ResolveDeps, ResolvedBook } from './shelf.ts'

/**
 * 自分の本棚。まだ無ければ null。いまは1人1つなので最初の1件を使う。
 *
 * 無いことを異常として扱わないのは、読み取り側にとっては「空の本棚」と
 * 同じだから。端末にセッションが残っているのにサーバ側のアカウントが
 * 消えている場合もここに来る。書き込み側だけが、無いことを問題にする。
 */
export async function myLibraryId(client: Client): Promise<string | null> {
  const { data, error } = await client.from('libraries').select('id').limit(1).maybeSingle()
  if (error !== null) throw new Error(`本棚を読めませんでした: ${error.message}`)
  return data?.id ?? null
}

interface BookRow {
  id: string
  isbn13: string | null
  title: string
  authors: string[]
  publisher: string | null
  published_year: number | null
  cover_url: string | null
  purchase_url: string | null
}

function toResolvedBook(row: BookRow): ResolvedBook {
  return {
    id: row.id,
    isbn13: row.isbn13,
    title: row.title,
    authors: row.authors,
    publisher: row.publisher,
    publishedYear: row.published_year,
    coverUrl: row.cover_url,
    purchaseUrl: row.purchase_url,
  }
}

/** Edge Function は書誌が見つからないとき 404 を返す */
function statusOf(error: unknown): number | undefined {
  return (error as { context?: { status?: number } } | null)?.context?.status
}

export function resolveDeps(
  client: Client,
  onProgress?: ResolveDeps['onProgress'],
): ResolveDeps {
  return {
    onProgress,
    invoke: async (isbn13) => {
      const { data, error } = await client.functions.invoke<{ book: BookRow | null }>(
        'resolve-book-by-isbn',
        { body: { isbn: isbn13 } },
      )

      if (error !== null) {
        // 「どこにも無い本」は失敗ではない。手入力に回す
        if (statusOf(error) === 404) return null
        throw error
      }
      return data?.book ? toResolvedBook(data.book) : null
    },
  }
}

/**
 * 書名で候補を探す。
 *
 * サインインを要求しない。探すだけの人にアカウントと本棚の行を作りたくない
 * ので、Edge Function 側も JWT の検証を外してある。選んで登録する段で
 * ReviewScreen が匿名サインインを済ませる。
 */
export function searchDeps(client: Client): SearchDeps {
  return {
    search: async (title) => {
      const { data, error } = await client.functions.invoke<{ books: Book[] }>(
        'search-books-by-title',
        { body: { title } },
      )
      if (error !== null) throw new Error(`書名で探せませんでした: ${error.message}`)
      return data?.books ?? []
    },
  }
}

/**
 * 本棚の中身。所有と書誌を1回の問い合わせで取る。
 *
 * 1行の文字列リテラルのまま書く。連結すると supabase-js が列を読み取れず、
 * 戻り値の型が崩れる。
 */
const SHELF_SELECT =
  'id, status, added_at, memo, rating, location, tags, books(id, isbn13, title, authors, publisher, published_year, cover_url, purchase_url)'

export function listDeps(client: Client, libraryId: string): ListDeps {
  return {
    list: async () => {
      // RLS でも自分の本棚に絞られるが、本棚が複数になったときに
      // 黙って混ざらないよう明示しておく
      const { data, error } = await client
        .from('items')
        .select(SHELF_SELECT)
        .eq('library_id', libraryId)
      if (error !== null) throw new Error(`本棚を読めませんでした: ${error.message}`)
      return data
    },
  }
}

export function updateDeps(client: Client): UpdateDeps {
  return {
    update: async (itemId, patch) => {
      // 本棚の絞り込みは RLS が持つ。ここでは行だけを指す
      const { error } = await client.from('items').update(patch).eq('id', itemId)
      return { error: error === null ? null : { message: error.message } }
    },
  }
}

export function addDeps(client: Client): AddDeps {
  return {
    insert: async (libraryId, bookIds) => {
      const { error } = await client
        .from('items')
        .insert(bookIds.map((bookId) => ({ library_id: libraryId, book_id: bookId })))
      return { error: error === null ? null : { code: error.code, message: error.message } }
    },
  }
}

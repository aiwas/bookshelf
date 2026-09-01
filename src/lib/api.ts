import type { Client } from './supabase.ts'
import type { AddDeps, ResolveDeps, ResolvedBook } from './shelf.ts'

/** 自分の本棚。いまは1人1つなので最初の1件を使う */
export async function myLibraryId(client: Client): Promise<string> {
  const { data, error } = await client.from('libraries').select('id').limit(1).maybeSingle()
  if (error !== null) throw new Error(`本棚を読めませんでした: ${error.message}`)
  if (data === null) throw new Error('本棚が見つかりません。サインインし直してください')
  return data.id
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
        'resolve-book',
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

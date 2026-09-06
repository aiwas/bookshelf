import type { Client } from './supabase.ts'
import type { Book } from './book.ts'
import type { UpdateDeps } from './edit.ts'
import type { Library, LibraryStorage } from './library.ts'
import {
  normalizeLibraryName,
  pickActive,
  readActiveLibraryId,
  toLibraries,
  writeActiveLibraryId,
} from './library.ts'
import type { SearchDeps } from './search.ts'
import type { AddDeps, ListDeps, ResolveDeps, ResolvedBook } from './shelf.ts'

/**
 * 自分の本棚を全部。
 *
 * 冊数は items の埋め込み集計で一緒に取る。本棚ごとに数え直すと、棚の数だけ
 * 問い合わせが増える。RLS が自分の本棚に絞るので、条件は書かなくてよい。
 */
export async function listLibraries(client: Client): Promise<Library[]> {
  const { data, error } = await client
    .from('libraries')
    .select('id, name, created_at, items(count)')
  if (error !== null) throw new Error(`本棚を読めませんでした: ${error.message}`)
  return toLibraries(data)
}

/**
 * いま開いている本棚。まだ1つも無ければ null。
 *
 * 無いことを異常として扱わないのは、読み取り側にとっては「空の本棚」と
 * 同じだから。端末にセッションが残っているのにサーバ側のアカウントが
 * 消えている場合もここに来る。書き込み側だけが、無いことを問題にする。
 */
export async function activeLibrary(
  client: Client,
  storage: LibraryStorage,
): Promise<Library | null> {
  return pickActive(await listLibraries(client), readActiveLibraryId(storage))
}

/**
 * 本棚を増やす。
 *
 * insert ではなく create_library() を呼ぶ。libraries には insert ポリシーが
 * 無く、この関数だけが本棚を作れる。本アカウントに限る判定も、本棚と
 * 所有者の行をまとめて作るのも向こうが持っている。
 */
export async function createLibrary(client: Client, name: string): Promise<string> {
  const { data, error } = await client.rpc('create_library', { library_name: name })
  // DB 側は読める日本語で投げてくるので、そのまま見せる
  if (error !== null) throw new Error(error.message)

  // 集合を返す関数ではないので、返るのは行が1つ（生成された型の
  // SetofOptions も isSetofReturn: false になっている）。作った直後の冊数は
  // 数えるまでもなく0なので、呼び出し側は id だけ受け取って一覧を引き直す
  if (data === null) throw new Error('本棚を作れませんでした')
  return data.id
}

/**
 * 本棚を作って、そのまま開いた状態にする。
 *
 * 作った直後に別の本棚を見せられても困るので、2つの操作を離さない。
 * 呼ぶのは本棚の切り替えとアカウント画面の両方
 */
export async function addLibrary(
  client: Client,
  storage: LibraryStorage,
  name: string,
): Promise<string> {
  const id = await createLibrary(client, normalizeLibraryName(name))
  writeActiveLibraryId(storage, id)
  return id
}

/** 名前を変える。絞り込みは RLS（所有者だけ）が持つ */
export async function renameLibrary(client: Client, id: string, name: string): Promise<void> {
  const { error } = await client.from('libraries').update({ name }).eq('id', id)
  if (error !== null) throw new Error(`名前を変えられませんでした: ${error.message}`)
}

/**
 * この本棚の閲覧リンク。まだ発行していなければ null。
 *
 * 1本棚につき1本なので、行があれば公開中、無ければ非公開でよい。
 */
export async function readShareToken(client: Client, libraryId: string): Promise<string | null> {
  const { data, error } = await client
    .from('library_shares')
    .select('token')
    .eq('library_id', libraryId)
    .maybeSingle()
  if (error !== null) throw new Error(`公開の状態を読めませんでした: ${error.message}`)
  return data?.token ?? null
}

/**
 * 閲覧リンクを発行する。
 *
 * トークンは DB の既定値（uuid からハイフンを抜いた32桁）に任せる。
 * 匿名アカウントは RLS が弾く。期限は当面付けない
 */
export async function createShare(client: Client, libraryId: string): Promise<string> {
  const { data, error } = await client
    .from('library_shares')
    .insert({ library_id: libraryId })
    .select('token')
    .single()
  if (error !== null) throw new Error(`公開リンクを作れませんでした: ${error.message}`)
  return data.token
}

/** 閲覧リンクを失効させる。配ったURLは以後どれも開かなくなる */
export async function deleteShare(client: Client, libraryId: string): Promise<void> {
  const { error } = await client.from('library_shares').delete().eq('library_id', libraryId)
  if (error !== null) throw new Error(`公開をやめられませんでした: ${error.message}`)
}

/**
 * 本棚を蔵書ごと消す。
 *
 * items も library_shares も cascade で落ちる。最後の1つを消そうとしたときは
 * DB 側のトリガが読める日本語で断ってくる
 */
export async function deleteLibrary(client: Client, id: string): Promise<void> {
  const { error } = await client.from('libraries').delete().eq('id', id)
  if (error !== null) throw new Error(error.message)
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

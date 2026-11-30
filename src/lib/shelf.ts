import { hasFreshRakutenLookup, visibleRakutenProduct } from './cover.ts'

/** Edge Function が返す books の行を、画面で使う形にしたもの */
export interface ResolvedBook {
  id: string
  isbn13: string | null
  title: string
  authors: string[]
  publisher: string | null
  publishedYear: number | null
  coverUrl: string | null
  purchaseUrl: string | null
  rakutenChecked?: boolean
}

/** items.status。マイグレーションの check 制約と対で維持する */
export const SHELF_STATUSES = ['unread', 'reading', 'read', 'lent'] as const
export type ShelfStatus = (typeof SHELF_STATUSES)[number]

/** 本棚に並ぶ1冊。所有の事実（items）と書誌（books）を組にしたもの */
export interface ShelfEntry {
  itemId: string
  status: ShelfStatus
  addedAt: string
  /** 以下は本人だけのもの。公開ビューには出さない */
  memo: string | null
  rating: number | null
  location: string | null
  tags: string[]
  book: ResolvedBook
}

export interface ShelfBookRow {
  id: string
  isbn13: string | null
  title: string
  authors: string[]
  publisher: string | null
  published_year: number | null
  cover_url: string | null
  purchase_url: string | null
  rakuten_fetched_at?: string | null
}

export interface ShelfRow {
  id: string
  status: string
  added_at: string
  memo: string | null
  rating: number | null
  location: string | null
  tags: string[]
  books: ShelfBookRow | null
}

export interface ListDeps {
  list: () => Promise<ShelfRow[]>
  showRakutenProducts?: boolean
}

export function toResolvedBook(row: ShelfBookRow, showRakutenProducts: boolean): ResolvedBook {
  const product = showRakutenProducts ? visibleRakutenProduct(row) : null
  return {
    id: row.id,
    isbn13: row.isbn13,
    title: row.title,
    authors: row.authors,
    publisher: row.publisher,
    publishedYear: row.published_year,
    coverUrl: product?.coverUrl ?? null,
    purchaseUrl: product?.purchaseUrl ?? null,
    rakutenChecked: showRakutenProducts && hasFreshRakutenLookup(row),
  }
}

function toStatus(value: string): ShelfStatus {
  // DB 側に新しいステータスが増えても画面が壊れないように、
  // 知らない値は既定の「積読」に寄せる
  return (SHELF_STATUSES as readonly string[]).includes(value)
    ? (value as ShelfStatus)
    : 'unread'
}

/**
 * 本棚の中身を読み出す。
 *
 * 追加が新しい順に並べる。まとめて登録した本は added_at が同じになるので、
 * そのときだけ書名で並べて、読み込むたびに順番が変わらないようにする。
 */
export async function listShelf(deps: ListDeps): Promise<ShelfEntry[]> {
  const rows = await deps.list()

  const entries: ShelfEntry[] = []
  for (const row of rows) {
    // 外部キーがあるので普通は欠けないが、欠けた行を並べても何も見せられない
    if (row.books === null) continue
    entries.push({
      itemId: row.id,
      status: toStatus(row.status),
      addedAt: row.added_at,
      memo: row.memo,
      rating: row.rating,
      location: row.location,
      tags: row.tags,
      book: toResolvedBook(row.books, deps.showRakutenProducts === true),
    })
  }

  return entries.sort(
    (a, b) =>
      b.addedAt.localeCompare(a.addedAt) || a.book.title.localeCompare(b.book.title, 'ja'),
  )
}

export interface ScanResult {
  isbn13: string
  book: ResolvedBook | null
  /** 通信そのものが失敗した場合のみ。「見つからなかった」とは区別する */
  error?: string
}

export interface ResolveDeps {
  invoke: (isbn13: string) => Promise<ResolvedBook | null>
  onProgress?: (done: number, total: number) => void
}

/**
 * 読み取ったISBNをまとめて書誌に解決する。
 *
 * 1冊ずつ順に問い合わせる。まとめて並列に投げると、初めて見るクエリに
 * 十数秒かかる相手（国会図書館サーチ）に対して一斉に負荷をかけることになる。
 *
 * 見つからなかった本も結果に残す。黙って消すと何冊読んだのか分からなくなり、
 * 手入力に回すべき本も見えなくなる。
 */
export async function resolveScanned(
  isbns: readonly string[],
  deps: ResolveDeps,
): Promise<ScanResult[]> {
  const unique = [...new Set(isbns)]
  const results: ScanResult[] = []

  for (const isbn13 of unique) {
    try {
      results.push({ isbn13, book: await deps.invoke(isbn13) })
    } catch (cause) {
      // 1冊の失敗で残りの解決まで止めない
      results.push({ isbn13, book: null, error: String(cause) })
    }
    deps.onProgress?.(results.length, unique.length)
  }

  return results
}

interface InsertError {
  code?: string
  message: string
}

export interface AddDeps {
  insert: (
    libraryId: string,
    bookIds: readonly string[],
  ) => Promise<{ error: InsertError | null }>
}

export interface AddResult {
  added: number
  alreadyOwned: number
  failed: { bookId: string; message: string }[]
}

/** 一意制約違反。その本棚にその本が既にある */
const DUPLICATE = '23505'

/**
 * 選んだ本を本棚に追加する。
 *
 * まず全部まとめて入れる。重複が1冊でもあると挿入全体が落ちるので、
 * その場合だけ1冊ずつ入れ直して、追加できたものと既に持っていたものを
 * 切り分ける。重複が無ければ問い合わせは1回で済む。
 */
export async function addToShelf(
  libraryId: string,
  bookIds: readonly string[],
  deps: AddDeps,
): Promise<AddResult> {
  if (bookIds.length === 0) return { added: 0, alreadyOwned: 0, failed: [] }

  const bulk = await deps.insert(libraryId, bookIds)
  if (bulk.error === null) {
    return { added: bookIds.length, alreadyOwned: 0, failed: [] }
  }

  const result: AddResult = { added: 0, alreadyOwned: 0, failed: [] }
  for (const bookId of bookIds) {
    const { error } = await deps.insert(libraryId, [bookId])
    if (error === null) result.added += 1
    else if (error.code === DUPLICATE) result.alreadyOwned += 1
    else result.failed.push({ bookId, message: error.message })
  }
  return result
}

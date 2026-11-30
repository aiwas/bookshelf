/**
 * 閲覧リンクで外に出す本棚。
 *
 * 出すのは「その本棚がその本を持っている」という事実と、公開されている
 * 書誌だけ。メモ・評価・置き場所・ステータス・タグは出さない。どの列が
 * 出るかを決めているのは DB 側の public_shelf_items ビューで、ここは
 * その行を画面の形に直すだけ。列を足しても、ビューに書かない限り
 * この型には現れない。
 *
 * ブラウザ側と Edge Function の両方から使う。各関数の lib は src/lib への
 * シンボリックリンクなので、同じコードが Deno でも動く。
 */

import { visibleRakutenProduct } from './cover.ts'

/** public_shelf_items の1行。ビューの列はどれも null を許す */
export interface PublicShelfRow {
  added_at: string | null
  book_id: string | null
  isbn13: string | null
  title: string | null
  authors: string[] | null
  publisher: string | null
  published_year: number | null
  cover_url: string | null
  purchase_url: string | null
  rakuten_fetched_at?: string | null
}

/** 公開ページに並ぶ1冊 */
export interface PublicBook {
  id: string
  isbn13: string | null
  title: string
  authors: string[]
  publisher: string | null
  publishedYear: number | null
  coverUrl: string | null
  purchaseUrl: string | null
  addedAt: string
}

export interface PublicShelf {
  name: string
  count: number
  /** 最後に本が増えた日。1冊も無ければ null */
  updatedAt: string | null
  books: PublicBook[]
}

/**
 * `library_shares.token` の形。
 *
 * 既定値は uuid からハイフンを抜いた32桁の16進数
 * （`replace(gen_random_uuid()::text, '-', '')`）。形の違うものを
 * DB まで持っていかず、その場で断る。発行のしかたを変えるならここも変える。
 */
const TOKEN = /^[0-9a-f]{32}$/

/** URL から受け取ったトークン。形が違えば null */
export function readShareToken(raw: string | null): string | null {
  const token = raw?.trim() ?? ''
  return TOKEN.test(token) ? token : null
}

/**
 * 配る URL。入口は `/s/<token>` の1つだけ。
 *
 * 組み立てをここに置いてあるのは、発行する側（設定画面）と読む側
 * （公開ページ）で形がずれないようにするため。
 */
export function shareUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/s/${token}`
}

/**
 * 期限切れか。期限が無ければ切れない。
 *
 * 読めない値は切れているものとして扱う。判断がつかないものを「まだ有効」に
 * 倒すと、閉じたはずの本棚が開いてしまう。
 */
export function isExpired(expiresAt: string | null, now: Date): boolean {
  if (expiresAt === null) return false

  const at = new Date(expiresAt)
  if (Number.isNaN(at.getTime())) return true
  return at.getTime() <= now.getTime()
}

/**
 * ビューの行を公開ページの形に直す。
 *
 * 並びは本棚と同じで、追加が新しい順、同じ時刻なら書名順。まとめて登録した
 * 本は added_at が揃うので、そこを書名で固定しないと読み込むたびに順番が
 * 変わる。
 */
export function toPublicShelf(
  name: string,
  rows: readonly PublicShelfRow[],
  showRakutenProducts = false,
  now = Date.now(),
): PublicShelf {
  const books: PublicBook[] = []
  for (const row of rows) {
    // ビューの列はどれも null を許す。id か書名か登録日が欠けた行は、
    // 並べても何も見せられない
    if (row.book_id === null || row.title === null || row.added_at === null) continue

    const product = showRakutenProducts ? visibleRakutenProduct(row, now) : null
    books.push({
      id: row.book_id,
      isbn13: row.isbn13,
      title: row.title,
      authors: row.authors ?? [],
      publisher: row.publisher,
      publishedYear: row.published_year,
      coverUrl: product?.coverUrl ?? null,
      purchaseUrl: product?.purchaseUrl ?? null,
      addedAt: row.added_at,
    })
  }

  books.sort(
    (a, b) => b.addedAt.localeCompare(a.addedAt) || a.title.localeCompare(b.title, 'ja'),
  )

  return {
    name,
    count: books.length,
    updatedAt: books[0]?.addedAt ?? null,
    books,
  }
}

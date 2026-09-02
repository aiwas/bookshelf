import type { ShelfEntry, ShelfStatus } from './shelf.ts'

/** 落とす記号。長音符（ー）は語の一部なので含めない */
const NOISE = /[\s\-‐‑–—―−]/g

/**
 * 検索のために表記を揃える。
 *
 * NFKC で全角英数を半角に、半角カナを全角に寄せてから、小文字化して
 * 空白とハイフンを落とす。「ＴｙｐｅＳｃｒｉｐｔ」でも「typescript」でも、
 * ISBN をハイフン付きで打っても同じ本に当たるようにするため。
 */
export function normalizeForSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(NOISE, '')
}

export type StatusFilter = ShelfStatus | 'all'

export interface ShelfFilter {
  query: string
  status: StatusFilter
}

/** 1冊ぶんの検索対象。書名・著者・出版社・ISBN を一続きにしたもの */
function haystack(entry: ShelfEntry): string {
  const { title, authors, publisher, isbn13 } = entry.book
  return normalizeForSearch([title, ...authors, publisher ?? '', isbn13 ?? ''].join('\n'))
}

/**
 * 本棚を絞り込む。
 *
 * 数百冊が上限の想定なので、全件をメモリに持って毎回舐める。
 * 検索のためにサーバへ問い合わせない。
 */
export function filterShelf(
  entries: readonly ShelfEntry[],
  filter: ShelfFilter,
): ShelfEntry[] {
  const needle = normalizeForSearch(filter.query)
  return entries.filter((entry) => {
    if (filter.status !== 'all' && entry.status !== filter.status) return false
    return needle === '' || haystack(entry).includes(needle)
  })
}

export interface StatusCounts extends Record<ShelfStatus, number> {
  all: number
}

/** チップに出す件数。0冊のステータスも欠かさず数える */
export function countByStatus(entries: readonly ShelfEntry[]): StatusCounts {
  const counts: StatusCounts = { all: entries.length, unread: 0, reading: 0, read: 0, lent: 0 }
  for (const entry of entries) counts[entry.status] += 1
  return counts
}

/**
 * 書影の代わりに使うタイルの色。
 *
 * openBD からは書影の URL が取れないことが多いので、当面はタイトルの
 * 文字だけを置いた色板で代用する。同じ本がいつ見ても同じ色になるように、
 * タイトルから決まる値でパレットを引く。
 */
const TINTS = ['#dfe6e2', '#e6e3da', '#dde2e8', '#e8e0e0', '#e2e6da', '#e0e4e6'] as const

export function coverTint(title: string): string {
  let hash = 0
  for (const char of title) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return TINTS[hash % TINTS.length]
}

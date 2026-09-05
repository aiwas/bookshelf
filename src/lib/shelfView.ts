import type { ResolvedBook, ShelfEntry, ShelfStatus } from './shelf.ts'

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

/**
 * 表示に使う書影のURL。出せるものが無ければ null。
 *
 * いまの供給源は books に保存された書影（openBD 由来）だけ。収録率は低く、
 * 実測では9冊中1冊しか持っていない。
 *
 * 国立国会図書館の書影API（ndlsearch.ndl.go.jp/thumbnail/{isbn}.jpg）は
 * 収録率が高く一度は採用したが、JPRO の規約改定に伴い 2026-03-31 で
 * 提供が終了している。現在も ndlsearch 自身からの要求だけは通るため
 * 生きているように見えるが、それはNDLのサイト用に残っているだけで、
 * 外部から使う手段は無い。復活させないこと。
 *
 * 他の供給源を足すならここに書く。呼び出し側は読み込み失敗を拾って
 * 代わりの見た目に落とすので、URL が確実に生きている必要はない。
 */
export function coverSourceFor(book: ResolvedBook): string | null {
  return book.coverUrl
}

export const STATUS_LABELS: Record<ShelfStatus, string> = {
  unread: '積読',
  reading: '読書中',
  read: '読了',
  lent: '貸出中',
}

/**
 * 登録日を YYYY/MM/DD にする。
 *
 * added_at は UTC で入っているので、そのまま切ると日本の夜に登録した本が
 * 前日になる。読む人のいる土地で日付に直す。タイムゾーンを引数にしてあるのは
 * テストを実行環境に左右されないようにするため。
 */
export function formatAddedAt(
  iso: string,
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at)

  const of = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${of('year')}/${of('month')}/${of('day')}`
}

export const MAX_RATING = 5

/** 星の並び。塗るものを true にした MAX_RATING 個の配列 */
export function filledStars(rating: number | null): boolean[] {
  const filled = rating === null ? 0 : Math.min(Math.max(Math.trunc(rating), 0), MAX_RATING)
  return Array.from({ length: MAX_RATING }, (_, index) => index < filled)
}

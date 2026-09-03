import { isIsbn13 } from './isbn.ts'

export type BookSource = 'openbd' | 'ndl' | 'google' | 'manual'

/** 書誌。どのAPIから引いても最終的にこの形に潰す */
export interface Book {
  isbn13: string
  title: string
  authors: string[]
  publisher: string | null
  publishedYear: number | null
  coverUrl: string | null
  source: BookSource
}

/**
 * 丸善ジュンク堂の商品ページ。取扱のないISBNは404を返すため、
 * 実際に出すかどうかは呼び出し側で存在確認してから決める。
 */
export function maruzenJunkudoUrl(isbn13: string): string {
  return `https://www.maruzenjunkudo.co.jp/products/${isbn13}`
}

/**
 * 国立国会図書館の書影API。
 *
 * 非営利なら申請不要で使える。openBD の書影は収録率が低く（実測で9冊中1冊）、
 * Google Books は書影が無くても「image not available」の画像を返してくるため、
 * 国内の本ではここが実質唯一の供給源になる。
 *
 * 書影の無いISBNや取得できなかった場合は画像が表示されないだけなので、
 * 呼び出し側で読み込み失敗を拾って代わりの見た目に落とすこと。
 */
export function ndlThumbnailUrl(isbn13: string): string {
  return `https://ndlsearch.ndl.go.jp/thumbnail/${isbn13}.jpg`
}

/** 末尾の生没年。「, 1963-」「, 1867-1916」の形で付いてくる */
const LIFE_SPAN = /,\s*\d{4}\s*-\s*\d{0,4}\s*$/

/**
 * 目録形式の人名を読める形に直す。
 *
 * openBD も国会図書館サーチも「姓, 名, 生年-」という目録の書き方で返す。
 * 欧文は姓名を入れ替え、和文は続けて書く。
 */
export function normalizePersonName(raw: string): string | null {
  const value = raw.replace(LIFE_SPAN, '').trim()
  if (value === '') return null

  const parts = value.split(',').map((part) => part.trim()).filter(Boolean)
  if (parts.length < 2) return parts[0] ?? null

  const [family, given] = parts
  // ラテン文字を含むかどうかで、姓名のつなぎ方を変える
  return /[A-Za-z]/.test(value) ? `${given} ${family}` : `${family}${given}`
}

/** 「201911」「2012」のような文字列から発行年を取り出す */
function toYear(raw: unknown): number | null {
  if (typeof raw !== 'string') return null
  const matched = /^(\d{4})/.exec(raw)
  return matched ? Number(matched[1]) : null
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

interface OpenBdRecord {
  summary?: { isbn?: unknown; title?: unknown; publisher?: unknown; pubdate?: unknown; cover?: unknown }
  onix?: { DescriptiveDetail?: { Contributor?: unknown } }
}

/**
 * openBD のレコードを Book に潰す。未収録のISBNには null が返るため、
 * その場合はそのまま null を返して次のAPIへ回す。
 *
 * 著者は summary.author ではなく ONIX の Contributor を使う。summary 側は
 * 複数人をスペースで連結した1本の文字列で、人名中のスペースと区別がつかない。
 */
export function fromOpenBd(record: unknown): Book | null {
  if (record === null || typeof record !== 'object') return null

  const { summary, onix } = record as OpenBdRecord
  const isbn13 = textOf(summary?.isbn)
  const title = textOf(summary?.title)
  if (isbn13 === null || !isIsbn13(isbn13)) return null
  if (title === null) return null

  const contributors = onix?.DescriptiveDetail?.Contributor
  const authors = (Array.isArray(contributors) ? contributors : [])
    .map((c: unknown) => {
      const name = (c as { PersonName?: { content?: unknown } })?.PersonName?.content
      return typeof name === 'string' ? normalizePersonName(name) : null
    })
    .filter((name): name is string => name !== null)

  return {
    isbn13,
    title,
    authors,
    publisher: textOf(summary?.publisher),
    publishedYear: toYear(summary?.pubdate),
    coverUrl: textOf(summary?.cover),
    source: 'openbd',
  }
}

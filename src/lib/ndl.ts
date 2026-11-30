import type { Book } from './book.ts'
import { normalizePersonName } from './book.ts'
import { toIsbn13 } from './isbn.ts'

/** 国立国会図書館自身が作成した書誌（CC BY 4.0）に絞る */
export function ndlOpenSearchUrl(params: Record<string, string>): string {
  const query = new URLSearchParams({
    ...params,
    dpid: 'iss-ndl-opac iss-ndl-opac-inprocess',
  })
  return `https://ndlsearch.ndl.go.jp/api/opensearch?${query}`
}

/**
 * 国会図書館サーチ OpenSearch のレスポンスを Book に潰す。
 *
 * XML パーサを使わず正規表現で拾っている。この関数は Supabase Edge Function
 * （Deno）からも使うが、Deno には DOMParser が無く、依存を足したくないため。
 * 相手のスキーマは固定なので、必要な要素だけを取り出す形で足りる。
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(body.slice(2), 16))
    }
    if (body.startsWith('#')) {
      return String.fromCodePoint(Number(body.slice(1)))
    }
    return ENTITIES[body] ?? whole
  })
}

/** 属性は無視して、その要素の中身をすべて拾う */
function pickAll(xml: string, tag: string): string[] {
  const pattern = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g')
  return [...xml.matchAll(pattern)].map((m) => decodeEntities(m[1]).trim())
}

function pickFirst(xml: string, tag: string): string | null {
  return pickAll(xml, tag)[0] ?? null
}

/** item ひとつを Book にする。ISBN と題名が揃わなければ null */
function itemToBook(item: string): Book | null {
  // dc:identifier は ISBN 以外（NDLBibID, JPNO ...）も同じ要素名で並ぶため、
  // 型を見て ISBN のものだけを拾う
  const rawIsbn = /<dc:identifier[^>]*dcndl:ISBN[^>]*>([\s\S]*?)<\/dc:identifier>/.exec(item)?.[1]
  const isbn13 = rawIsbn ? toIsbn13(decodeEntities(rawIsbn)) : null
  if (isbn13 === null) return null

  const title = pickFirst(item, 'dc:title')
  if (title === null || title === '') return null

  const volume = pickFirst(item, 'dcndl:volume')
  const edition = pickFirst(item, 'dcndl:edition')
  const authors = pickAll(item, 'dc:creator')
    .map(normalizePersonName)
    .filter((name): name is string => name !== null)

  const issued = pickFirst(item, 'dcterms:issued') ?? pickFirst(item, 'dc:date')
  const year = issued ? /^(\d{4})/.exec(issued)?.[1] : undefined

  return {
    isbn13,
    title,
    ...(volume ? { volume } : {}),
    ...(edition ? { edition } : {}),
    authors,
    publisher: pickFirst(item, 'dc:publisher') || null,
    publishedYear: year ? Number(year) : null,
    coverUrl: null,
    source: 'ndl',
  }
}

/**
 * レスポンスに並んだ item を、返ってきた順に Book へ潰す。
 *
 * 書名で引くとISBNを持たない資料（論文、記事、電子化された古典）も混ざるが、
 * それらは登録に進めないのでここで落とす。同じ本が別レコードで返ることも
 * あるため、ISBNが同じものは先に出てきた1件に畳む。
 */
export function booksFromNdlOpenSearch(xml: string): Book[] {
  const seen = new Set<string>()
  const books: Book[] = []

  for (const item of pickAll(xml, 'item')) {
    const book = itemToBook(item)
    if (book === null || seen.has(book.isbn13)) continue
    seen.add(book.isbn13)
    books.push(book)
  }
  return books
}

/**
 * @param expectedIsbn13 探している本のISBN。渡すとそれに一致する item を選ぶ。
 *
 * isbn= は完全一致フィルタではなく、一致しない本が先頭に並ぶことがある。
 * 実際に未収録のISBNを投げたところ、ISBNを持たない本が1件目に来て、
 * 目的の本は3件目にいた。期待するISBNが分かっているなら必ず渡すこと。
 */
export function fromNdlOpenSearch(xml: string, expectedIsbn13?: string): Book | null {
  const books = booksFromNdlOpenSearch(xml)
  if (expectedIsbn13 === undefined) return books[0] ?? null
  return books.find((book) => book.isbn13 === expectedIsbn13) ?? null
}

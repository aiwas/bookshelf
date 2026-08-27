import type { Book } from './book'
import { normalizePersonName } from './book'
import { toIsbn13 } from './isbn'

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

export function fromNdlOpenSearch(xml: string): Book | null {
  // 複数の版が返ることがある。最初の item を採る
  const item = pickFirst(xml, 'item')
  if (item === null) return null

  // dc:identifier は ISBN 以外（NDLBibID, JPNO ...）も同じ要素名で並ぶため、
  // 型を見て ISBN のものだけを拾う
  const rawIsbn = /<dc:identifier[^>]*dcndl:ISBN[^>]*>([\s\S]*?)<\/dc:identifier>/.exec(item)?.[1]
  const isbn13 = rawIsbn ? toIsbn13(decodeEntities(rawIsbn)) : null
  if (isbn13 === null) return null

  const title = pickFirst(item, 'dc:title')
  if (title === null || title === '') return null

  const authors = pickAll(item, 'dc:creator')
    .map(normalizePersonName)
    .filter((name): name is string => name !== null)

  const issued = pickFirst(item, 'dcterms:issued') ?? pickFirst(item, 'dc:date')
  const year = issued ? /^(\d{4})/.exec(issued)?.[1] : undefined

  return {
    isbn13,
    title,
    authors,
    publisher: pickFirst(item, 'dc:publisher') || null,
    publishedYear: year ? Number(year) : null,
    // NDL の書影APIはリファラ制限があり、そのままでは表示できない
    coverUrl: null,
    source: 'ndl',
  }
}

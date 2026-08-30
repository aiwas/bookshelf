import type { Book } from './book.ts'

export type CsvValue = string | number | null | undefined

/** 引用符で囲む必要がある文字。RFC 4180 に前後の空白を足したもの */
const NEEDS_QUOTING = /[",\r\n]|^\s|\s$/

function escape(value: CsvValue): string {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (!NEEDS_QUOTING.test(text)) return text
  return `"${text.replaceAll('"', '""')}"`
}

/**
 * CSV に組み立てる。改行は CRLF（RFC 4180 と Excel に合わせる）。
 *
 * ファイルとして書き出すときは先頭に BOM を付ける。付けないと Excel が
 * UTF-8 と判定せず日本語が化ける。
 */
export function toCsv(headers: readonly string[], rows: readonly CsvValue[][]): string {
  const lines = [headers.map(escape).join(',')]
  for (const row of rows) {
    lines.push(row.map(escape).join(','))
  }
  return lines.join('\r\n')
}

const BOOK_COLUMNS = ['isbn13', 'title', 'authors', 'publisher', 'publishedYear', 'source'] as const

/**
 * 蔵書を CSV にする。
 *
 * 自分のデータをいつでも持ち出せる状態にしておきたいので、
 * 保存機能と同じ時期に用意する。
 */
export function booksToCsv(books: readonly Book[]): string {
  return toCsv(
    BOOK_COLUMNS,
    books.map((book) => [
      book.isbn13,
      book.title,
      book.authors.join(' / '),
      book.publisher,
      book.publishedYear,
      book.source,
    ]),
  )
}

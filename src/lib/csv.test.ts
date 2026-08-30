import { describe, expect, it } from 'vitest'
import { booksToCsv, toCsv } from './csv.ts'
import type { Book } from './book.ts'

describe('toCsv', () => {
  it('ヘッダと行を CRLF で並べる', () => {
    expect(toCsv(['a', 'b'], [['1', '2']])).toBe('a,b\r\n1,2')
  })

  it('行が無くてもヘッダは出す', () => {
    expect(toCsv(['a', 'b'], [])).toBe('a,b')
  })

  it('カンマを含む値を引用符で囲む', () => {
    expect(toCsv(['a'], [['x,y']])).toBe('a\r\n"x,y"')
  })

  it('引用符を二重にして囲む', () => {
    expect(toCsv(['a'], [['い"ろ"は']])).toBe('a\r\n"い""ろ""は"')
  })

  it('改行を含む値を引用符で囲む', () => {
    expect(toCsv(['a'], [['一行目\n二行目']])).toBe('a\r\n"一行目\n二行目"')
  })

  it('前後に空白がある値も引用符で囲む', () => {
    expect(toCsv(['a'], [[' x ']])).toBe('a\r\n" x "')
  })

  it('null と undefined は空文字にする', () => {
    expect(toCsv(['a', 'b'], [[null, undefined]])).toBe('a,b\r\n,')
  })

  it('数値はそのまま並べる', () => {
    expect(toCsv(['a'], [[2019]])).toBe('a\r\n2019')
  })

  it('ヘッダもエスケープの対象にする', () => {
    expect(toCsv(['a,b'], [])).toBe('"a,b"')
  })
})

const book: Book = {
  isbn13: '9784274224546',
  title: 'リファクタリング : 既存のコードを安全に改善する',
  authors: ['Martin Fowler', '児玉公信'],
  publisher: 'オーム社',
  publishedYear: 2019,
  coverUrl: null,
  source: 'openbd',
}

describe('booksToCsv', () => {
  it('列の順番と内容を固定する', () => {
    const csv = booksToCsv([book])
    const [header, row] = csv.split('\r\n')
    expect(header).toBe('isbn13,title,authors,publisher,publishedYear,source')
    expect(row).toBe(
      '9784274224546,リファクタリング : 既存のコードを安全に改善する,Martin Fowler / 児玉公信,オーム社,2019,openbd',
    )
  })

  it('著者が空でも列は残る', () => {
    const csv = booksToCsv([{ ...book, authors: [], publisher: null, publishedYear: null }])
    expect(csv.split('\r\n')[1]).toBe(
      '9784274224546,リファクタリング : 既存のコードを安全に改善する,,,,openbd',
    )
  })

  it('題名にカンマが入っていても壊れない', () => {
    const csv = booksToCsv([{ ...book, title: 'あれ, これ, それ' }])
    expect(csv.split('\r\n')[1]).toContain('"あれ, これ, それ"')
  })

  it('1冊も無ければヘッダだけを返す', () => {
    expect(booksToCsv([])).toBe('isbn13,title,authors,publisher,publishedYear,source')
  })
})

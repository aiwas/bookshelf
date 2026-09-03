import { describe, expect, it } from 'vitest'
import { fromOpenBd, maruzenJunkudoUrl, ndlThumbnailUrl, normalizePersonName } from './book.ts'
import openbd from './__fixtures__/openbd.json'

const [refactoring, readableCode] = openbd

describe('normalizePersonName', () => {
  it('欧文の姓名を入れ替える', () => {
    expect(normalizePersonName('Boswell, Dustin')).toBe('Dustin Boswell')
    expect(normalizePersonName('Karwin, Bill')).toBe('Bill Karwin')
  })

  it('和文は姓名を続けて書く', () => {
    expect(normalizePersonName('児玉, 公信')).toBe('児玉公信')
    expect(normalizePersonName('角, 征典')).toBe('角征典')
  })

  it('末尾の生没年を落とす', () => {
    expect(normalizePersonName('Fowler, Martin, 1963-')).toBe('Martin Fowler')
    expect(normalizePersonName('平澤, 章, 1961-')).toBe('平澤章')
    expect(normalizePersonName('山本, 陽平, 1975-')).toBe('山本陽平')
    expect(normalizePersonName('夏目, 漱石, 1867-1916')).toBe('夏目漱石')
  })

  it('区切りが無ければそのまま返す', () => {
    expect(normalizePersonName('柴田芳樹')).toBe('柴田芳樹')
    expect(normalizePersonName('  空白は落とす  ')).toBe('空白は落とす')
  })

  it('空文字は null', () => {
    expect(normalizePersonName('')).toBeNull()
    expect(normalizePersonName('   ')).toBeNull()
  })
})

describe('maruzenJunkudoUrl', () => {
  it('ISBN から商品ページのURLを作る', () => {
    expect(maruzenJunkudoUrl('9784873119045')).toBe(
      'https://www.maruzenjunkudo.co.jp/products/9784873119045',
    )
  })
})

describe('ndlThumbnailUrl', () => {
  it('ISBN から書影APIのURLを作る', () => {
    expect(ndlThumbnailUrl('9784048685191')).toBe(
      'https://ndlsearch.ndl.go.jp/thumbnail/9784048685191.jpg',
    )
  })
})

describe('fromOpenBd', () => {
  it('実レスポンスから Book を組み立てる', () => {
    expect(fromOpenBd(refactoring)).toEqual({
      isbn13: '9784274224546',
      title: 'リファクタリング : 既存のコードを安全に改善する',
      authors: ['Martin Fowler', '児玉公信', '友野晶夫', '平澤章'],
      publisher: 'オーム社',
      publishedYear: 2019,
      coverUrl: null,
      source: 'openbd',
    })
  })

  it('もう1件も同じ形に潰れる', () => {
    const book = fromOpenBd(readableCode)
    expect(book?.isbn13).toBe('9784873115658')
    expect(book?.authors).toEqual(['Dustin Boswell', 'Trevor Foucher', '角征典'])
    expect(book?.publishedYear).toBe(2012)
  })

  it('書影が空文字なら null にする', () => {
    // openBD は書影が無いとき cover に空文字を入れてくる
    expect(fromOpenBd(refactoring)?.coverUrl).toBeNull()
  })

  it('未収録のISBNには null が返るので、そのまま null を返す', () => {
    expect(fromOpenBd(null)).toBeNull()
  })

  it('ISBNとして読めないレコードは null', () => {
    expect(fromOpenBd({ summary: { isbn: '1920047028005', title: 'x' } })).toBeNull()
    expect(fromOpenBd({ summary: { isbn: '9784873115658' } })).toBeNull()
  })
})

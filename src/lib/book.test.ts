import { describe, expect, it } from 'vitest'
import { fromOpenBd, fromRakutenItem, maruzenJunkudoUrl, normalizePersonName } from './book.ts'
import openbd from './__fixtures__/openbd.json'
import rakutenSearch from './__fixtures__/rakuten-search.json'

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

describe('fromRakutenItem', () => {
  const [shincho, kodansha] = rakutenSearch.Items

  it('検索結果の1件を Book にする', () => {
    expect(fromRakutenItem(shincho)).toEqual({
      isbn13: '9784101010014',
      title: '吾輩は猫である改版',
      authors: ['夏目漱石'],
      publisher: '新潮社',
      publishedYear: 2003,
      coverUrl:
        'https://thumbnail.image.rakuten.co.jp/@0_mall/book/cabinet/0014/9784101010014.jpg?_ex=200x200',
      source: 'rakuten',
    })
  })

  it('著者は / で区切られて1本の文字列で来る', () => {
    expect(fromRakutenItem(kodansha)?.authors).toEqual(['夏目漱石', '佐野洋子'])
  })

  it('和文の人名に入っている空白は詰める', () => {
    // 楽天は「夏目 漱石」と姓名を割って返す。openBD 側と表記を揃える
    expect(fromRakutenItem({ ...shincho, author: '夏目　漱石' })?.authors).toEqual(['夏目漱石'])
  })

  it('欧文の人名の空白は残す', () => {
    expect(fromRakutenItem({ ...shincho, author: 'Bill Karwin/和田 卓人' })?.authors).toEqual([
      'Bill Karwin',
      '和田卓人',
    ])
  })

  it('発売日から発行年だけを取る', () => {
    expect(fromRakutenItem({ ...shincho, salesDate: '2017年07月21日頃' })?.publishedYear).toBe(
      2017,
    )
    expect(fromRakutenItem({ ...shincho, salesDate: '' })?.publishedYear).toBeNull()
  })

  it('大きい書影を選ぶ', () => {
    const item = { ...shincho, largeImageUrl: '', mediumImageUrl: 'https://example/m.jpg' }
    expect(fromRakutenItem(item)?.coverUrl).toBe('https://example/m.jpg')
  })

  it('ISBN でない商品は落とす', () => {
    // セット商品は ISBN ではなく JAN が入る。登録には使えない
    expect(fromRakutenItem({ ...shincho, isbn: '2100014676197' })).toBeNull()
    expect(fromRakutenItem({ ...shincho, isbn: '' })).toBeNull()
  })

  it('書名が無ければ null', () => {
    expect(fromRakutenItem({ ...shincho, title: '' })).toBeNull()
  })
})

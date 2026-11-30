import { describe, expect, it } from 'vitest'
import { booksFromNdlOpenSearch, fromNdlOpenSearch } from './ndl.ts'
import xml from './__fixtures__/ndl-opensearch.xml?raw'
import mixed from './__fixtures__/ndl-mixed.xml?raw'
import titleSearch from './__fixtures__/ndl-title-search.xml?raw'

/** item をひとつだけ持つ最小のレスポンスを組み立てる */
function wrap(inner: string) {
  return `<rss version="2.0"><channel><item>${inner}</item></channel></rss>`
}

describe('fromNdlOpenSearch', () => {
  it('実レスポンスから Book を組み立てる', () => {
    expect(fromNdlOpenSearch(xml)).toEqual({
      isbn13: '9784274224546',
      title: 'リファクタリング : 既存のコードを安全に改善する',
      edition: '第2版',
      authors: ['Martin Fowler', '児玉公信', '友野晶夫', '平澤章'],
      publisher: 'オーム社',
      publishedYear: 2019,
      coverUrl: null,
      source: 'ndl',
    })
  })

  it('ハイフン入りのISBNを13桁に揃える', () => {
    // NDL は 978-4-274-22454-6 の形で返してくる
    expect(fromNdlOpenSearch(xml)?.isbn13).toBe('9784274224546')
  })

  it('item が無ければ null', () => {
    expect(fromNdlOpenSearch('<rss><channel></channel></rss>')).toBeNull()
    expect(fromNdlOpenSearch('')).toBeNull()
  })

  it('ISBN が無い item は null', () => {
    expect(fromNdlOpenSearch(wrap('<dc:title>題名だけ</dc:title>'))).toBeNull()
  })

  it('題名が無い item は null', () => {
    expect(
      fromNdlOpenSearch(
        wrap('<dc:identifier xsi:type="dcndl:ISBN">978-4-274-22454-6</dc:identifier>'),
      ),
    ).toBeNull()
  })

  it('実体参照を戻す', () => {
    const book = fromNdlOpenSearch(
      wrap(
        '<dc:title>Q&amp;A &lt;入門&gt;</dc:title>' +
          '<dc:identifier xsi:type="dcndl:ISBN">978-4-274-22454-6</dc:identifier>',
      ),
    )
    expect(book?.title).toBe('Q&A <入門>')
  })

  it('複数の版が返ったときは最初の item を使う', () => {
    const two =
      '<rss><channel>' +
      '<item><dc:title>第1版</dc:title>' +
      '<dc:identifier xsi:type="dcndl:ISBN">978-4-274-22454-6</dc:identifier></item>' +
      '<item><dc:title>第2版</dc:title>' +
      '<dc:identifier xsi:type="dcndl:ISBN">978-4-87311-565-8</dc:identifier></item>' +
      '</channel></rss>'
    expect(fromNdlOpenSearch(two)?.title).toBe('第1版')
  })

  it('チェックディジットが壊れたISBNは null', () => {
    expect(
      fromNdlOpenSearch(
        wrap(
          '<dc:title>題名</dc:title>' +
            '<dc:identifier xsi:type="dcndl:ISBN">978-4-274-22454-7</dc:identifier>',
        ),
      ),
    ).toBeNull()
  })

  describe('NDL は無関係な本を混ぜて返してくる', () => {
    // isbn= は完全一致フィルタではない。実際に存在しないISBNを投げると
    // ISBN を持たない本や別の本が先頭に並び、目的の本は3件目にいた
    it('期待するISBNを渡すと、それに一致する item を選ぶ', () => {
      const book = fromNdlOpenSearch(mixed, '9781234567897')
      expect(book?.isbn13).toBe('9781234567897')
      expect(book?.title).toBe('Holocène pour mémoire')
    })

    it('期待するISBNが含まれていなければ null', () => {
      expect(fromNdlOpenSearch(mixed, '9784274224546')).toBeNull()
    })

    it('期待するISBNを渡さなければ、ISBNを持つ最初の item を使う', () => {
      // 先頭の item は ISBN を持たないので飛ばされる。2件目は ISBN-10 の
      // 071344391X で、13桁に変換されて返る
      expect(fromNdlOpenSearch(mixed)?.isbn13).toBe('9780713443912')
    })
  })
})

describe('booksFromNdlOpenSearch', () => {
  it('タイトルが同じでも巻次と版表示をそれぞれ取り出す', () => {
    const response = `<rss><channel>
      <item>
        <dc:title>大正學生愛妻家</dc:title>
        <dcndl:volume>5</dcndl:volume>
        <dc:identifier xsi:type="dcndl:ISBN">978-4-06-543700-1</dc:identifier>
      </item>
      <item>
        <dc:title>大正學生愛妻家</dc:title>
        <dcndl:volume>第5巻</dcndl:volume>
        <dcndl:edition>小冊子付き特装版</dcndl:edition>
        <dc:identifier xsi:type="dcndl:ISBN">978-4-06-543699-8</dc:identifier>
      </item>
    </channel></rss>`

    expect(booksFromNdlOpenSearch(response)).toMatchObject([
      { isbn13: '9784065437001', title: '大正學生愛妻家', volume: '5' },
      {
        isbn13: '9784065436998',
        title: '大正學生愛妻家',
        volume: '第5巻',
        edition: '小冊子付き特装版',
      },
    ])
  })

  it('書名で引いたレスポンスから候補を並べる', () => {
    expect(booksFromNdlOpenSearch(titleSearch)).toEqual([
      {
        isbn13: '9784873115894',
        title: 'SQLアンチパターン',
        authors: ['Bill Karwin', '和田卓人', '和田省二', '児島修'],
        publisher: 'オライリー・ジャパン',
        publishedYear: 2013,
        coverUrl: null,
        source: 'ndl',
      },
      {
        isbn13: '9784814400744',
        title: 'SQLアンチパターン : データベースプログラミングで陥りがちな失敗とその対策',
        authors: ['Bill Karwin', '和田卓人', '児島修'],
        publisher: 'オライリー・ジャパン',
        publishedYear: 2025,
        coverUrl: null,
        source: 'ndl',
      },
    ])
  })

  it('並び順は相手が返した順のまま', () => {
    expect(booksFromNdlOpenSearch(titleSearch).map((book) => book.publishedYear)).toEqual([
      2013, 2025,
    ])
  })

  it('ISBN を持たない item は落とす', () => {
    // 書名検索には論文や記事も混じる。ISBN が無ければ登録に進めない
    const titles = booksFromNdlOpenSearch(mixed).map((book) => book.title)
    expect(titles).not.toContain('Climate change and food security in Eastern Europe : scenario report')
  })

  it('同じISBNが2件あっても1件に畳む', () => {
    // NDL は同じ本を別レコードで返すことがある
    const found = booksFromNdlOpenSearch(mixed).filter(
      (book) => book.isbn13 === '9781234567897',
    )
    expect(found).toHaveLength(1)
    expect(found[0]?.title).toBe('Holocène pour mémoire')
  })

  it('1件も無ければ空の配列', () => {
    expect(booksFromNdlOpenSearch('<rss><channel></channel></rss>')).toEqual([])
    expect(booksFromNdlOpenSearch('')).toEqual([])
  })
})

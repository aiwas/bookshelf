import { describe, expect, it } from 'vitest'
import { fromNdlOpenSearch } from './ndl'
import xml from './__fixtures__/ndl-opensearch.xml?raw'

/** item をひとつだけ持つ最小のレスポンスを組み立てる */
function wrap(inner: string) {
  return `<rss version="2.0"><channel><item>${inner}</item></channel></rss>`
}

describe('fromNdlOpenSearch', () => {
  it('実レスポンスから Book を組み立てる', () => {
    expect(fromNdlOpenSearch(xml)).toEqual({
      isbn13: '9784274224546',
      title: 'リファクタリング : 既存のコードを安全に改善する',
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
})

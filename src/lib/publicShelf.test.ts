import { describe, expect, it } from 'vitest'
import { isExpired, readShareToken, shareUrl, toPublicShelf } from './publicShelf.ts'
import type { PublicShelfRow } from './publicShelf.ts'

function row(over: Partial<PublicShelfRow> = {}): PublicShelfRow {
  return {
    added_at: '2026-09-01T00:00:00Z',
    book_id: 'b1',
    isbn13: '9784873115658',
    title: 'リーダブルコード',
    authors: ['Dustin Boswell'],
    publisher: 'オライリー・ジャパン',
    published_year: 2012,
    cover_url: null,
    purchase_url: null,
    ...over,
  }
}

describe('readShareToken', () => {
  const token = 'a'.repeat(32)

  it('32桁の16進数だけを受け取る', () => {
    expect(readShareToken(token)).toBe(token)
    expect(readShareToken('0123456789abcdef0123456789abcdef')).toBe(
      '0123456789abcdef0123456789abcdef',
    )
  })

  it('形が違えば null', () => {
    // library_shares.token の既定は uuid からハイフンを抜いた32桁。
    // 形の違うものを DB まで持っていかない
    expect(readShareToken(null)).toBeNull()
    expect(readShareToken('')).toBeNull()
    expect(readShareToken('a'.repeat(31))).toBeNull()
    expect(readShareToken('a'.repeat(33))).toBeNull()
    expect(readShareToken('A'.repeat(32))).toBeNull()
    expect(readShareToken('../../etc/passwd')).toBeNull()
  })

  it('前後の空白は落とす', () => {
    // URL からコピーして貼った人が末尾に空白を連れてくることがある
    expect(readShareToken(` ${token} `)).toBe(token)
  })
})

describe('shareUrl', () => {
  const token = '0123456789abcdef0123456789abcdef'

  it('/s/<token> を組み立てる', () => {
    expect(shareUrl('https://books.example', token)).toBe(
      `https://books.example/s/${token}`,
    )
  })

  it('末尾の / は重ねない', () => {
    // location.origin は付かないが、手で組んだ値が渡ることもある
    expect(shareUrl('https://books.example/', token)).toBe(
      `https://books.example/s/${token}`,
    )
  })

  it('公開ページが読む形と一致する', () => {
    // 発行する側と読む側で形がずれると、配ったあとに気づくことになる
    const url = new URL(shareUrl('https://books.example', token))
    expect(readShareToken(url.pathname.split('/').at(-1) ?? null)).toBe(token)
  })
})

describe('isExpired', () => {
  const now = new Date('2026-09-06T12:00:00Z')

  it('期限が無ければ切れない', () => {
    expect(isExpired(null, now)).toBe(false)
  })

  it('期限を過ぎていれば切れている', () => {
    expect(isExpired('2026-09-06T11:59:59Z', now)).toBe(true)
  })

  it('期限より前なら切れていない', () => {
    expect(isExpired('2026-09-06T12:00:01Z', now)).toBe(false)
  })

  it('読めない値は切れているものとして扱う', () => {
    // 判断がつかないものを「まだ有効」に倒すと、閉じたはずの本棚が開く
    expect(isExpired('いつか', now)).toBe(true)
  })
})

describe('toPublicShelf', () => {
  it('本棚の名前と冊数を添える', () => {
    const shelf = toPublicShelf('わが家の本棚', [row(), row({ book_id: 'b2', title: '達人' })])

    expect(shelf.name).toBe('わが家の本棚')
    expect(shelf.count).toBe(2)
  })

  it('追加が新しい順に並べる', () => {
    const shelf = toPublicShelf('本棚', [
      row({ book_id: 'b1', title: '古い', added_at: '2026-09-01T00:00:00Z' }),
      row({ book_id: 'b2', title: '新しい', added_at: '2026-09-03T00:00:00Z' }),
    ])

    expect(shelf.books.map((book) => book.title)).toEqual(['新しい', '古い'])
  })

  it('同じ日に入った本は書名で並べる', () => {
    // まとめて登録すると added_at が揃う。読み込むたびに順番が変わらないように
    const shelf = toPublicShelf('本棚', [
      row({ book_id: 'b1', title: 'たかな' }),
      row({ book_id: 'b2', title: 'あさひ' }),
    ])

    expect(shelf.books.map((book) => book.title)).toEqual(['あさひ', 'たかな'])
  })

  it('最後に本が増えた日を返す', () => {
    const shelf = toPublicShelf('本棚', [
      row({ book_id: 'b1', added_at: '2026-09-01T00:00:00Z' }),
      row({ book_id: 'b2', added_at: '2026-09-03T00:00:00Z' }),
    ])

    expect(shelf.updatedAt).toBe('2026-09-03T00:00:00Z')
  })

  it('1冊も無ければ空の本棚として返す', () => {
    const shelf = toPublicShelf('本棚', [])

    expect(shelf.count).toBe(0)
    expect(shelf.books).toEqual([])
    expect(shelf.updatedAt).toBeNull()
  })

  it('ビューの列を画面の形に直し、承諾済みの openBD 書影を返す', () => {
    const coverUrl = 'https://cover.openbd.jp/9784873115658.jpg'
    const shelf = toPublicShelf(
      '本棚',
      [row({ cover_url: coverUrl, purchase_url: 'https://example.test/p' })],
      new Set(['9784873115658']),
    )

    expect(shelf.books[0]).toEqual({
      id: 'b1',
      isbn13: '9784873115658',
      title: 'リーダブルコード',
      authors: ['Dustin Boswell'],
      publisher: 'オライリー・ジャパン',
      publishedYear: 2012,
      coverUrl,
      purchaseUrl: 'https://example.test/p',
      addedAt: '2026-09-01T00:00:00Z',
    })
  })

  it('利用承諾が未確認の書影と、他の提供元から保存した書影は公開しない', () => {
    const openBd = row({ cover_url: 'https://cover.openbd.jp/9784873115658.jpg' })
    const rakuten = row({ cover_url: 'https://thumbnail.image.rakuten.co.jp/c.jpg' })

    expect(toPublicShelf('本棚', [openBd]).books[0]?.coverUrl).toBeNull()
    const approved = new Set(['9784873115658'])
    expect(toPublicShelf('本棚', [rakuten], approved).books[0]?.coverUrl).toBeNull()
  })

  it('ISBN の無い本も並べる', () => {
    // 手入力で作られた書誌。持ち主が公開すると決めた以上、一部だけ黙って
    // 消えるほうが筋が悪い
    const shelf = toPublicShelf('本棚', [row({ isbn13: null })])

    expect(shelf.books).toHaveLength(1)
    expect(shelf.books[0].isbn13).toBeNull()
  })

  it('著者が空でも落ちない', () => {
    const shelf = toPublicShelf('本棚', [row({ authors: null })])

    expect(shelf.books[0].authors).toEqual([])
  })

  it('見せるものが無い行は落とす', () => {
    // ビューの列はどれも null を許すので、id か書名が欠けた行は並べても
    // 何も見せられない
    const shelf = toPublicShelf('本棚', [
      row(),
      row({ book_id: null }),
      row({ title: null }),
      row({ added_at: null }),
    ])

    expect(shelf.books).toHaveLength(1)
    expect(shelf.count).toBe(1)
  })
})

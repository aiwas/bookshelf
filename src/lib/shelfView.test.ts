import { describe, expect, it } from 'vitest'
import type { ShelfEntry } from './shelf.ts'
import { countByStatus, coverTint, filterShelf, normalizeForSearch } from './shelfView.ts'

function entry(overrides: Partial<ShelfEntry> & Partial<ShelfEntry['book']> = {}): ShelfEntry {
  const { itemId, status, addedAt, ...book } = overrides as Record<string, unknown>
  return {
    itemId: (itemId as string) ?? 'item-1',
    status: (status as ShelfEntry['status']) ?? 'unread',
    addedAt: (addedAt as string) ?? '2026-09-01T00:00:00Z',
    book: {
      id: 'book-1',
      isbn13: '9784873115658',
      title: 'リーダブルコード',
      authors: ['ダスティン・ボズウェル'],
      publisher: 'オライリー・ジャパン',
      publishedYear: 2012,
      coverUrl: null,
      purchaseUrl: null,
      ...book,
    },
  }
}

describe('normalizeForSearch', () => {
  it('全角の英数字を半角に揃える', () => {
    expect(normalizeForSearch('ＴｙｐｅＳｃｒｉｐｔ')).toBe('typescript')
  })

  it('大文字と小文字の違いを無くす', () => {
    expect(normalizeForSearch('SQL')).toBe(normalizeForSearch('sql'))
  })

  it('空白とハイフンを落とす', () => {
    expect(normalizeForSearch('978-4-8731 1565-8')).toBe('9784873115658')
  })

  it('半角カナを全角に揃える', () => {
    expect(normalizeForSearch('ｺｰﾄﾞ')).toBe('コード')
  })
})

describe('filterShelf', () => {
  const readable = entry({ itemId: 'i1', title: 'リーダブルコード' })
  const pragmatic = entry({
    itemId: 'i2',
    status: 'read',
    title: '達人プログラマー',
    authors: ['David Thomas', 'Andrew Hunt'],
    publisher: 'オーム社',
    isbn13: '9784274226298',
  })
  const shelf = [readable, pragmatic]

  it('絞り込みが空なら全部返す', () => {
    expect(filterShelf(shelf, { query: '  ', status: 'all' })).toEqual(shelf)
  })

  it('書名の一部で絞り込める', () => {
    expect(filterShelf(shelf, { query: 'ダブル', status: 'all' })).toEqual([readable])
  })

  it('著者名で絞り込める', () => {
    expect(filterShelf(shelf, { query: 'hunt', status: 'all' })).toEqual([pragmatic])
  })

  it('出版社で絞り込める', () => {
    expect(filterShelf(shelf, { query: 'オーム社', status: 'all' })).toEqual([pragmatic])
  })

  it('ISBNはハイフン付きで打っても当たる', () => {
    expect(filterShelf(shelf, { query: '978-4-274-22629-8', status: 'all' })).toEqual([pragmatic])
  })

  it('ステータスで絞り込める', () => {
    expect(filterShelf(shelf, { query: '', status: 'read' })).toEqual([pragmatic])
  })

  it('ステータスと語の両方を満たすものだけ残す', () => {
    expect(filterShelf(shelf, { query: 'リーダブル', status: 'read' })).toEqual([])
  })

  it('ISBNのない本でも語で絞り込める', () => {
    const handwritten = entry({ itemId: 'i3', isbn13: null, title: '自費出版の本' })
    expect(filterShelf([handwritten], { query: '自費', status: 'all' })).toEqual([handwritten])
  })
})

describe('countByStatus', () => {
  it('すべてと各ステータスの件数を数える', () => {
    const shelf = [
      entry({ itemId: 'i1', status: 'unread' }),
      entry({ itemId: 'i2', status: 'unread' }),
      entry({ itemId: 'i3', status: 'read' }),
      entry({ itemId: 'i4', status: 'lent' }),
    ]

    expect(countByStatus(shelf)).toEqual({ all: 4, unread: 2, reading: 0, read: 1, lent: 1 })
  })

  it('空の本棚でも全ステータスが0で揃う', () => {
    expect(countByStatus([])).toEqual({ all: 0, unread: 0, reading: 0, read: 0, lent: 0 })
  })
})

describe('coverTint', () => {
  it('同じタイトルには必ず同じ色を返す', () => {
    expect(coverTint('リーダブルコード')).toBe(coverTint('リーダブルコード'))
  })

  it('タイトルが違えば色も散らばる', () => {
    const titles = ['リーダブルコード', '達人プログラマー', 'SQLアンチパターン', 'Webを支える技術']
    expect(new Set(titles.map(coverTint)).size).toBeGreaterThan(1)
  })

  it('空のタイトルでも色を返す', () => {
    expect(coverTint('')).toMatch(/^#[0-9a-f]{6}$/)
  })
})

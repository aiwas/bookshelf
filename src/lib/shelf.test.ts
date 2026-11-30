import { describe, expect, it, vi } from 'vitest'
import { addToShelf, listShelf, resolveScanned } from './shelf.ts'
import type { ResolvedBook, ShelfRow } from './shelf.ts'

const READABLE_ISBN = '9784873115658'
const PRAGMATIC_ISBN = '9784274226298'

const READABLE: ResolvedBook = {
  id: 'book-1',
  isbn13: READABLE_ISBN,
  title: 'リーダブルコード',
  authors: ['Dustin Boswell'],
  publisher: 'オーム社',
  publishedYear: 2012,
  coverUrl: null,
  purchaseUrl: 'https://www.maruzenjunkudo.co.jp/products/9784873115658',
}
const PRAGMATIC: ResolvedBook = { ...READABLE, id: 'book-2', isbn13: PRAGMATIC_ISBN, title: '達人プログラマー' }

describe('resolveScanned', () => {
  it('読み取ったISBNの順に結果を並べる', async () => {
    const invoke = vi.fn(async (isbn: string) =>
      isbn === READABLE_ISBN ? READABLE : PRAGMATIC,
    )

    const results = await resolveScanned([READABLE_ISBN, PRAGMATIC_ISBN], { invoke })

    expect(results.map((r) => r.isbn13)).toEqual([READABLE_ISBN, PRAGMATIC_ISBN])
    expect(results[0].book?.title).toBe('リーダブルコード')
  })

  it('見つからなかった本も結果に残す', async () => {
    // 取りこぼしを黙って消すと、何冊読んだのか分からなくなる
    const results = await resolveScanned(['9784000000000'], { invoke: async () => null })

    expect(results).toHaveLength(1)
    expect(results[0].book).toBeNull()
    expect(results[0].error).toBeUndefined()
  })

  it('1冊が失敗しても他の解決は続ける', async () => {
    const invoke = vi.fn(async (isbn: string) => {
      if (isbn === READABLE_ISBN) throw new Error('502 Bad Gateway')
      return PRAGMATIC
    })

    const results = await resolveScanned([READABLE_ISBN, PRAGMATIC_ISBN], { invoke })

    expect(results[0].error).toContain('502')
    expect(results[1].book?.title).toBe('達人プログラマー')
  })

  it('進捗を1冊ずつ知らせる', async () => {
    const onProgress = vi.fn()
    await resolveScanned([READABLE_ISBN, PRAGMATIC_ISBN], {
      invoke: async () => READABLE,
      onProgress,
    })

    expect(onProgress.mock.calls).toEqual([
      [1, 2],
      [2, 2],
    ])
  })

  it('同じISBNが混ざっていても1回しか問い合わせない', async () => {
    const invoke = vi.fn(async () => READABLE)
    const results = await resolveScanned([READABLE_ISBN, READABLE_ISBN], { invoke })

    expect(invoke).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(1)
  })
})

describe('addToShelf', () => {
  const ok = () => ({ error: null })
  const duplicate = () => ({ error: { code: '23505', message: 'duplicate key' } })

  it('本棚に無い本だけを追加する', async () => {
    const insert = vi.fn(async () => ok())
    const result = await addToShelf('lib-1', ['book-1', 'book-2'], { insert })

    expect(insert).toHaveBeenCalledWith('lib-1', ['book-1', 'book-2'])
    expect(result).toEqual({ added: 2, alreadyOwned: 0, failed: [] })
  })

  it('1冊もなければ問い合わせない', async () => {
    const insert = vi.fn(async () => ok())
    expect(await addToShelf('lib-1', [], { insert })).toEqual({
      added: 0,
      alreadyOwned: 0,
      failed: [],
    })
    expect(insert).not.toHaveBeenCalled()
  })

  it('重複が混ざっていたら1冊ずつ入れ直して切り分ける', async () => {
    // まとめて入れると重複1冊で全部巻き添えになるため
    const insert = vi.fn(async (_libraryId: string, bookIds: readonly string[]) => {
      if (bookIds.length > 1) return duplicate()
      return bookIds[0] === 'book-2' ? duplicate() : ok()
    })

    const result = await addToShelf('lib-1', ['book-1', 'book-2', 'book-3'], { insert })

    expect(result).toEqual({ added: 2, alreadyOwned: 1, failed: [] })
  })

  it('重複以外の失敗はその本のIDを添えて残す', async () => {
    const insert = vi.fn(async (_libraryId: string, bookIds: readonly string[]) => {
      if (bookIds.length > 1) return { error: { code: '42501', message: 'permission denied' } }
      return bookIds[0] === 'book-2'
        ? { error: { code: '42501', message: 'permission denied' } }
        : ok()
    })

    const result = await addToShelf('lib-1', ['book-1', 'book-2'], { insert })

    expect(result.added).toBe(1)
    expect(result.failed).toEqual([{ bookId: 'book-2', message: 'permission denied' }])
  })
})

describe('listShelf', () => {
  function row(overrides: Partial<ShelfRow> = {}): ShelfRow {
    return {
      id: 'item-1',
      status: 'unread',
      added_at: '2026-09-01T00:00:00Z',
      memo: null,
      rating: null,
      location: null,
      tags: [],
      books: {
        id: 'book-1',
        isbn13: READABLE_ISBN,
        title: 'リーダブルコード',
        authors: ['Dustin Boswell'],
        publisher: 'オーム社',
        published_year: 2012,
        cover_url: null,
        purchase_url: null,
      },
      ...overrides,
    }
  }

  it('items と books を組にして返す', async () => {
    const shelf = await listShelf({ list: async () => [row()] })

    expect(shelf).toEqual([
      {
        itemId: 'item-1',
        status: 'unread',
        addedAt: '2026-09-01T00:00:00Z',
        memo: null,
        rating: null,
        location: null,
        tags: [],
        book: { ...READABLE, purchaseUrl: null, rakutenChecked: false },
      },
    ])
  })

  it('メモや評価も一緒に持ってくる', async () => {
    const list = async () => [
      row({ memo: '4章から再読', rating: 4, location: 'リビング上段', tags: ['技術書'] }),
    ]

    const [entry] = await listShelf({ list })
    expect(entry).toMatchObject({
      memo: '4章から再読',
      rating: 4,
      location: 'リビング上段',
      tags: ['技術書'],
    })
  })

  it('追加が新しい順に並べる', async () => {
    const list = async () => [
      row({ id: 'old', added_at: '2026-08-01T00:00:00Z' }),
      row({ id: 'new', added_at: '2026-09-01T00:00:00Z' }),
    ]

    const shelf = await listShelf({ list })
    expect(shelf.map((e) => e.itemId)).toEqual(['new', 'old'])
  })

  it('同時に追加された本は書名順にする', async () => {
    const at = '2026-09-01T00:00:00Z'
    const list = async () => [
      row({ id: 'i1', added_at: at, books: { ...row().books!, title: '達人プログラマー' } }),
      row({ id: 'i2', added_at: at, books: { ...row().books!, title: 'あるじゃん' } }),
    ]

    const shelf = await listShelf({ list })
    expect(shelf.map((e) => e.book.title)).toEqual(['あるじゃん', '達人プログラマー'])
  })

  it('書誌の取れなかった行は落とす', async () => {
    const shelf = await listShelf({ list: async () => [row({ books: null })] })
    expect(shelf).toEqual([])
  })

  it('見たことのないステータスは積読として扱う', async () => {
    const shelf = await listShelf({ list: async () => [row({ status: 'donated' })] })
    expect(shelf[0].status).toBe('unread')
  })
})

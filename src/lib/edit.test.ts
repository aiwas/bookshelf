import { describe, expect, it, vi } from 'vitest'
import type { ShelfEntry } from './shelf.ts'
import { editsOf, hasChanges, saveItem, toItemPatch } from './edit.ts'

function entry(over: Partial<ShelfEntry> = {}): ShelfEntry {
  return {
    itemId: 'item-1',
    status: 'unread',
    addedAt: '2026-09-01T00:00:00Z',
    memo: null,
    rating: null,
    location: null,
    tags: [],
    ...over,
    book: {
      id: 'book-1',
      isbn13: '9784873115658',
      title: 'リーダブルコード',
      authors: ['著者'],
      publisher: 'オーム社',
      publishedYear: 2012,
      coverUrl: null,
      purchaseUrl: null,
    },
  }
}

describe('editsOf', () => {
  it('未記入の項目は空文字にして、入力欄にそのまま渡せる形にする', () => {
    expect(editsOf(entry())).toEqual({
      status: 'unread',
      rating: null,
      memo: '',
      location: '',
    })
  })

  it('入っている値はそのまま持ってくる', () => {
    const source = entry({ status: 'read', rating: 4, memo: '4章から', location: '寝室' })
    expect(editsOf(source)).toEqual({
      status: 'read',
      rating: 4,
      memo: '4章から',
      location: '寝室',
    })
  })
})

describe('toItemPatch', () => {
  const base = { status: 'read', rating: 3, memo: '面白い', location: '居間' } as const

  it('編集した内容をそのまま送れる形にする', () => {
    expect(toItemPatch(base)).toEqual({
      status: 'read',
      rating: 3,
      memo: '面白い',
      location: '居間',
    })
  })

  it('前後の空白は落とす', () => {
    expect(toItemPatch({ ...base, memo: '  面白い  ', location: ' 居間 ' })).toMatchObject({
      memo: '面白い',
      location: '居間',
    })
  })

  it('空になった欄は null にする。空文字をDBに溜めない', () => {
    expect(toItemPatch({ ...base, memo: '   ', location: '' })).toMatchObject({
      memo: null,
      location: null,
    })
  })

  it('範囲の外の評価は付いていないものとして扱う', () => {
    // items.rating は 1〜5 の check 制約付き。落とさずに送ると保存ごと失敗する
    expect(toItemPatch({ ...base, rating: 0 }).rating).toBeNull()
    expect(toItemPatch({ ...base, rating: 6 }).rating).toBeNull()
    expect(toItemPatch({ ...base, rating: null }).rating).toBeNull()
  })
})

describe('hasChanges', () => {
  const source = entry({ status: 'read', rating: 4, memo: '4章から', location: '寝室' })

  it('何も触っていなければ false', () => {
    expect(hasChanges(source, editsOf(source))).toBe(false)
  })

  it('未記入のままでも false', () => {
    const blank = entry()
    expect(hasChanges(blank, editsOf(blank))).toBe(false)
  })

  it('項目をひとつでも変えれば true', () => {
    expect(hasChanges(source, { ...editsOf(source), status: 'lent' })).toBe(true)
    expect(hasChanges(source, { ...editsOf(source), rating: 5 })).toBe(true)
    expect(hasChanges(source, { ...editsOf(source), memo: '再読した' })).toBe(true)
    expect(hasChanges(source, { ...editsOf(source), location: '書斎' })).toBe(true)
  })

  it('前後に空白を足しただけなら変更とみなさない', () => {
    expect(hasChanges(source, { ...editsOf(source), memo: ' 4章から ' })).toBe(false)
  })
})

describe('saveItem', () => {
  it('整えた内容で更新する', async () => {
    const update = vi.fn(async () => ({ error: null }))
    await saveItem('item-1', { status: 'read', rating: 4, memo: ' 良い ', location: '' }, { update })

    expect(update).toHaveBeenCalledWith('item-1', {
      status: 'read',
      rating: 4,
      memo: '良い',
      location: null,
    })
  })

  it('保存に失敗したら理由を添えて投げる', async () => {
    const update = async () => ({ error: { message: 'permission denied' } })
    await expect(
      saveItem('item-1', { status: 'read', rating: null, memo: '', location: '' }, { update }),
    ).rejects.toThrow(/permission denied/)
  })
})

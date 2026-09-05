import { describe, expect, it, vi } from 'vitest'
import {
  MAX_LIBRARY_NAME,
  canCreateLibrary,
  checkLibraryName,
  normalizeLibraryName,
  pickActive,
  readActiveLibraryId,
  toLibraries,
  writeActiveLibraryId,
} from './library.ts'
import type { LibraryRow } from './library.ts'

function row(over: Partial<LibraryRow> & Pick<LibraryRow, 'id' | 'created_at'>): LibraryRow {
  return { name: 'わたしの本棚', items: [{ count: 0 }], ...over }
}

describe('toLibraries', () => {
  it('作成順に並べる', () => {
    // 最初に作られた本棚が常に先頭。並びが読み込むたびに変わると、
    // 「いつもの位置」で選べなくなる
    const rows = [
      row({ id: 'b', created_at: '2026-09-02T00:00:00Z', name: '技術書' }),
      row({ id: 'a', created_at: '2026-09-01T00:00:00Z' }),
      row({ id: 'c', created_at: '2026-09-03T00:00:00Z', name: '積読タワー' }),
    ]
    expect(toLibraries(rows).map((library) => library.id)).toEqual(['a', 'b', 'c'])
  })

  it('同じ時刻に作られてもidで並びを固定する', () => {
    const rows = [
      row({ id: 'b', created_at: '2026-09-01T00:00:00Z' }),
      row({ id: 'a', created_at: '2026-09-01T00:00:00Z' }),
    ]
    expect(toLibraries(rows).map((library) => library.id)).toEqual(['a', 'b'])
  })

  it('埋め込みの集計から冊数を取り出す', () => {
    const rows = [row({ id: 'a', created_at: '2026-09-01T00:00:00Z', items: [{ count: 12 }] })]
    expect(toLibraries(rows)[0].count).toBe(12)
  })

  it('集計が付いてこなければ0冊として扱う', () => {
    // 数えられなかったことと0冊であることは違うが、ここで区別しても
    // 見せ方が変わらない。冊数のために一覧を出さないほうが困る
    const rows = [
      row({ id: 'a', created_at: '2026-09-01T00:00:00Z', items: [] }),
      row({ id: 'b', created_at: '2026-09-02T00:00:00Z', items: null }),
      row({ id: 'c', created_at: '2026-09-03T00:00:00Z', items: undefined }),
    ]
    expect(toLibraries(rows).map((library) => library.count)).toEqual([0, 0, 0])
  })
})

describe('pickActive', () => {
  const libraries = toLibraries([
    row({ id: 'a', created_at: '2026-09-01T00:00:00Z' }),
    row({ id: 'b', created_at: '2026-09-02T00:00:00Z', name: '技術書' }),
  ])

  it('覚えている本棚がまだあればそれを開く', () => {
    expect(pickActive(libraries, 'b')?.id).toBe('b')
  })

  it('何も覚えていなければ最初の本棚を開く', () => {
    expect(pickActive(libraries, null)?.id).toBe('a')
  })

  it('覚えている本棚が消えていれば最初の本棚に落とす', () => {
    // 別の端末で消された本棚を指したまま開いても、空白を見せない
    expect(pickActive(libraries, 'gone')?.id).toBe('a')
  })

  it('本棚が1つも無ければ null', () => {
    // まだ一度もサインインしていない人がここに来る
    expect(pickActive([], 'a')).toBeNull()
  })
})

describe('checkLibraryName', () => {
  it('文字が入っていれば ok', () => {
    expect(checkLibraryName('わが家の本棚')).toBe('ok')
    expect(checkLibraryName('  技術書  ')).toBe('ok')
  })

  it('空のうちは咎めない', () => {
    // 打ちかけを赤くしない。メールや ISBN の欄と同じ扱い
    expect(checkLibraryName('')).toBe('empty')
    expect(checkLibraryName('   ')).toBe('empty')
  })

  it('長すぎれば too-long', () => {
    expect(checkLibraryName('あ'.repeat(MAX_LIBRARY_NAME))).toBe('ok')
    expect(checkLibraryName('あ'.repeat(MAX_LIBRARY_NAME + 1))).toBe('too-long')
  })

  it('前後の空白は長さに数えない', () => {
    expect(checkLibraryName(` ${'あ'.repeat(MAX_LIBRARY_NAME)} `)).toBe('ok')
  })
})

describe('normalizeLibraryName', () => {
  it('前後の空白を落とす', () => {
    expect(normalizeLibraryName('  わが家の本棚 ')).toBe('わが家の本棚')
  })
})

describe('canCreateLibrary', () => {
  it('本アカウントだけが本棚を増やせる', () => {
    expect(canCreateLibrary('permanent')).toBe(true)
  })

  it('匿名とサインイン前は増やせない', () => {
    // 匿名の本棚は端末にしか紐づかず、使わないまま置くと消える。
    // そこに複数の本棚をぶら下げさせない
    expect(canCreateLibrary('anonymous')).toBe(false)
    expect(canCreateLibrary('guest')).toBe(false)
  })
})

describe('開いている本棚の記憶', () => {
  /** localStorage の代わり。書き込みで例外を投げる版も作れる */
  function storage(initial: Record<string, string> = {}, broken = false) {
    const values = new Map(Object.entries(initial))
    return {
      getItem: vi.fn((key: string) => {
        if (broken) throw new Error('保存領域を使えません')
        return values.get(key) ?? null
      }),
      setItem: vi.fn((key: string, value: string) => {
        if (broken) throw new Error('保存領域を使えません')
        values.set(key, value)
      }),
      values,
    }
  }

  it('書いたものを読み出せる', () => {
    const store = storage()
    writeActiveLibraryId(store, 'a')
    expect(readActiveLibraryId(store)).toBe('a')
  })

  it('何も書いていなければ null', () => {
    expect(readActiveLibraryId(storage())).toBeNull()
  })

  it('保存領域が使えなくても落ちない', () => {
    // プライベートブラウズや保存を切っている端末では読み書きが例外を投げる。
    // 覚えられないだけで、本棚は開ける必要がある
    const store = storage({}, true)
    expect(() => writeActiveLibraryId(store, 'a')).not.toThrow()
    expect(readActiveLibraryId(store)).toBeNull()
  })
})

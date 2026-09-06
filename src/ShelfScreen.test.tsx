import { fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'solid-js'
import { describe, expect, it, vi } from 'vitest'
import ShelfScreen from './ShelfScreen.tsx'
import type { ShelfDeps } from './ShelfScreen.tsx'
import type { Library } from './lib/library.ts'
import type { ShelfEntry } from './lib/shelf.ts'

function entry(
  itemId: string,
  title: string,
  over: Partial<ShelfEntry> = {},
  book: Partial<ShelfEntry['book']> = {},
): ShelfEntry {
  return {
    itemId,
    status: 'unread',
    addedAt: '2026-09-01T00:00:00Z',
    memo: null,
    rating: null,
    location: null,
    tags: [],
    ...over,
    book: {
      id: `book-${itemId}`,
      isbn13: '9784873115658',
      title,
      authors: ['著者'],
      publisher: 'オーム社',
      publishedYear: 2012,
      coverUrl: null,
      purchaseUrl: null,
      ...book,
    },
  }
}

const COVER = 'https://cover.openbd.jp/9784873115658.jpg'

const SHELF = [
  entry('i1', 'リーダブルコード'),
  entry('i2', '達人プログラマー', { status: 'read' }),
  entry('i3', 'SQLアンチパターン', { status: 'lent' }),
]

function library(id: string, name: string, count: number, day = '01'): Library {
  return { id, name, createdAt: `2026-09-${day}T00:00:00Z`, count }
}

/** 使い始めの人と同じ状態。本棚は1つだけ */
const ONE = [library('l1', 'わたしの本棚', 3)]
const TWO = [library('l1', 'わたしの本棚', 3), library('l2', '技術書', 48, '02')]

function deps(overrides: Partial<ShelfDeps> = {}): ShelfDeps {
  return {
    libraries: async () => ONE,
    activeId: () => null,
    activate: () => {},
    list: async () => SHELF,
    create: async () => 'l9',
    state: async () => 'permanent',
    ...overrides,
  }
}

const noop = () => {}

function show(over: Partial<ComponentProps<typeof ShelfScreen>> = {}) {
  return render(() => (
    <ShelfScreen
      onScan={noop}
      onManual={noop}
      onAccount={noop}
      onOpen={noop}
      onSettings={noop}
      deps={deps()}
      {...over}
    />
  ))
}

describe('ShelfScreen', () => {
  it('本棚の本を並べる', async () => {
    show()

    expect(await screen.findByText('リーダブルコード')).toBeInTheDocument()
    expect(screen.getByText('達人プログラマー')).toBeInTheDocument()
    expect(screen.getByText('SQLアンチパターン')).toBeInTheDocument()
  })

  it('打った語で絞り込む', async () => {
    show()

    await screen.findByText('リーダブルコード')
    await userEvent.type(screen.getByRole('searchbox'), 'SQL')

    expect(screen.getByText('SQLアンチパターン')).toBeInTheDocument()
    expect(screen.queryByText('リーダブルコード')).not.toBeInTheDocument()
  })

  it('ステータスのチップで絞り込む', async () => {
    show()

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByRole('button', { name: /読了/ }))

    expect(screen.getByText('達人プログラマー')).toBeInTheDocument()
    expect(screen.queryByText('リーダブルコード')).not.toBeInTheDocument()
  })

  it('チップに件数を出す', async () => {
    show()

    expect(await screen.findByRole('button', { name: 'すべて 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '積読 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '貸出中 1' })).toBeInTheDocument()
  })

  describe('1冊も無いとき', () => {
    const blank = deps({ list: async () => [] })

    it('次にやることだけを置く', async () => {
      show({ deps: blank })

      expect(await screen.findByText(/まだ1冊も登録されていません/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'スキャンをはじめる' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'ISBNを入力' })).toBeInTheDocument()
    })

    it('絞る先が無いので絞り込みは出さない', async () => {
      show({ deps: blank })

      await screen.findByText(/まだ1冊も登録されていません/)
      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /すべて/ })).not.toBeInTheDocument()
      // やることは下の2つのボタンに寄せる
      expect(screen.queryByRole('button', { name: 'スキャンする' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '本を登録する' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '設定' })).not.toBeInTheDocument()
    })

    it('スキャンをはじめるで読み取りに進む', async () => {
      const onScan = vi.fn()
      show({ deps: blank, onScan })

      await userEvent.click(await screen.findByRole('button', { name: 'スキャンをはじめる' }))
      expect(onScan).toHaveBeenCalled()
    })

    it('ISBNを入力で手入力に進む', async () => {
      // カメラの無い端末のための道。スキャン画面を経由させない
      const onManual = vi.fn()
      show({ deps: blank, onManual })

      await userEvent.click(await screen.findByRole('button', { name: 'ISBNを入力' }))
      expect(onManual).toHaveBeenCalled()
    })

    it('登録済みの人がサインインで入れる', async () => {
      // 別の端末で作った本棚は、この画面から開く
      const onAccount = vi.fn()
      show({ deps: blank, onAccount })

      await userEvent.click(await screen.findByRole('button', { name: '登録済みの方はサインイン' }))
      expect(onAccount).toHaveBeenCalled()
    })

    it('本棚が2つ以上あれば、空でも切り替えられる', async () => {
      // 作りたての2つ目は必ず0冊。ここで切り替えを消すと戻れなくなる
      show({ deps: deps({ libraries: async () => TWO, list: async () => [] }) })

      await screen.findByText(/まだ1冊も登録されていません/)
      expect(screen.getByRole('button', { name: 'わたしの本棚' })).toBeInTheDocument()
    })

    it('読み込みに失敗したときは空だと言わない', async () => {
      // 読めなかっただけかもしれない。空だと言い切ると、あるはずの本が
      // 消えたように見える
      const list = async () => {
        throw new Error('permission denied')
      }
      show({ deps: deps({ list }) })

      await waitFor(() => expect(screen.getByText(/permission denied/)).toBeInTheDocument())
      expect(screen.queryByText(/まだ1冊も登録されていません/)).not.toBeInTheDocument()
    })
  })

  it('絞り込んだ結果が空なら本棚が空だとは言わない', async () => {
    show()

    await screen.findByText('リーダブルコード')
    await userEvent.type(screen.getByRole('searchbox'), '園芸')

    expect(screen.getByText(/見つかりませんでした/)).toBeInTheDocument()
    expect(screen.queryByText(/まだ1冊も登録されていません/)).not.toBeInTheDocument()
  })

  describe('匿名のまま蔵書があるとき', () => {
    const risky = deps({ state: async () => 'anonymous' })

    it('この端末にしか無いことを知らせる', async () => {
      // 設定画面は自分から見に行かない。消えうることは本棚の側から伝える
      show({ deps: risky })

      expect(await screen.findByText(/この端末にだけ保存されています/)).toBeInTheDocument()
    })

    it('その帯からアカウント画面へ行ける', async () => {
      const onAccount = vi.fn()
      show({ deps: risky, onAccount })

      await userEvent.click(await screen.findByText(/この端末にだけ保存されています/))
      expect(onAccount).toHaveBeenCalled()
    })

    it('本アカウントなら出さない', async () => {
      show()

      await screen.findByText('リーダブルコード')
      expect(screen.queryByText(/この端末にだけ保存されています/)).not.toBeInTheDocument()
    })

    it('1冊も無ければ出さない', async () => {
      // 失うものが無いし、空状態の画面が既にサインインの入口を持っている
      show({ deps: deps({ list: async () => [], state: async () => 'anonymous' }) })

      await screen.findByText(/まだ1冊も登録されていません/)
      expect(screen.queryByText(/この端末にだけ保存されています/)).not.toBeInTheDocument()
    })
  })

  describe('本棚が1つだけのとき', () => {
    it('切り替えを出さず、今までどおり「本棚」と書く', async () => {
      // 使い始めたばかりの人は必ずここに来る。増えるまで手順を増やさない
      show()

      await screen.findByText('リーダブルコード')
      expect(screen.getByText('本棚')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'わたしの本棚' })).not.toBeInTheDocument()
    })
  })

  describe('本棚が2つ以上あるとき', () => {
    const two = () => deps({ libraries: async () => TWO })

    async function openSwitcher(over: Partial<ShelfDeps> = {}) {
      show({ deps: { ...two(), ...over } })
      await screen.findByText('リーダブルコード')
      await userEvent.click(screen.getByRole('button', { name: 'わたしの本棚' }))
      return screen.getByRole('dialog', { name: '本棚を選ぶ' })
    }

    it('開いている本棚の名前を出す', async () => {
      show({ deps: two() })

      expect(await screen.findByRole('button', { name: 'わたしの本棚' })).toBeInTheDocument()
    })

    it('覚えている本棚を開く', async () => {
      const list = vi.fn(async () => SHELF)
      show({ deps: { ...two(), activeId: () => 'l2', list } })

      expect(await screen.findByRole('button', { name: '技術書' })).toBeInTheDocument()
      expect(list).toHaveBeenCalledWith('l2')
    })

    it('覚えている本棚が消えていれば先頭に落とす', async () => {
      // 別の端末で消したときにここへ来る
      const list = vi.fn(async () => SHELF)
      show({ deps: { ...two(), activeId: () => 'gone', list } })

      expect(await screen.findByRole('button', { name: 'わたしの本棚' })).toBeInTheDocument()
      expect(list).toHaveBeenCalledWith('l1')
    })

    it('本棚を冊数つきで並べて、開いているものに印を付ける', async () => {
      await openSwitcher()

      expect(screen.getByRole('button', { name: 'わたしの本棚 3冊' })).toHaveAttribute(
        'aria-current',
        'true',
      )
      expect(screen.getByRole('button', { name: '技術書 48冊' })).toHaveAttribute(
        'aria-current',
        'false',
      )
    })

    it('選び直すと、その本棚を読んで覚える', async () => {
      const activate = vi.fn()
      const list = vi.fn(async () => SHELF)
      await openSwitcher({ activate, list })

      await userEvent.click(screen.getByRole('button', { name: '技術書 48冊' }))

      expect(activate).toHaveBeenCalledWith('l2')
      expect(list).toHaveBeenLastCalledWith('l2')
      expect(await screen.findByRole('button', { name: '技術書' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('選び直すと絞り込みを持ち越さない', async () => {
      await openSwitcher()
      await userEvent.type(screen.getByRole('searchbox'), 'SQL')
      await userEvent.click(screen.getByRole('button', { name: '技術書 48冊' }))

      expect(await screen.findByRole('searchbox')).toHaveValue('')
    })

    it('歯車からその本棚の設定へ進む', async () => {
      const onSettings = vi.fn()
      show({ deps: two(), onSettings })
      await screen.findByText('リーダブルコード')
      await userEvent.click(screen.getByRole('button', { name: 'わたしの本棚' }))

      await userEvent.click(screen.getByRole('button', { name: '技術書の設定' }))

      // 2つあるので消せる
      expect(onSettings).toHaveBeenCalledWith(TWO[1], true)
    })

    it('本アカウントなら本棚を増やせる', async () => {
      const created: Library[] = [...TWO]
      const create = vi.fn(async (name: string) => {
        created.push(library('l3', name, 0, '03'))
        return 'l3'
      })
      await openSwitcher({ create, libraries: async () => created })

      await userEvent.click(screen.getByRole('button', { name: '本棚を追加' }))
      await userEvent.type(screen.getByLabelText('新しい本棚の名前'), '積読タワー')
      await userEvent.click(screen.getByRole('button', { name: '作る' }))

      expect(create).toHaveBeenCalledWith('積読タワー')
      // 作った本棚をそのまま開く
      expect(await screen.findByRole('button', { name: '積読タワー' })).toBeInTheDocument()
      expect(screen.getByText(/まだ1冊も登録されていません/)).toBeInTheDocument()
    })

    it('名前が空のうちは作らせない', async () => {
      await openSwitcher()
      await userEvent.click(screen.getByRole('button', { name: '本棚を追加' }))

      expect(screen.getByRole('button', { name: '作る' })).toBeDisabled()
    })

    it('作れなかったら理由を出して、打った名前を残す', async () => {
      const create = async () => {
        throw new Error('本棚を増やせるのは、メールアドレスを登録したアカウントだけです')
      }
      await openSwitcher({ create })

      await userEvent.click(screen.getByRole('button', { name: '本棚を追加' }))
      await userEvent.type(screen.getByLabelText('新しい本棚の名前'), '積読タワー')
      await userEvent.click(screen.getByRole('button', { name: '作る' }))

      expect(await screen.findByText(/メールアドレスを登録したアカウントだけです/)).toBeInTheDocument()
      expect(screen.getByLabelText('新しい本棚の名前')).toHaveValue('積読タワー')
    })

    it('匿名なら追加の入口を出さない', async () => {
      // ここに来られるのは本アカウントだけのはずだが、見せる理由も無い
      await openSwitcher({ state: async () => 'anonymous' })

      expect(screen.queryByRole('button', { name: '本棚を追加' })).not.toBeInTheDocument()
    })

    it('Escape で閉じる', async () => {
      await openSwitcher()
      await userEvent.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  describe('＋を押したとき', () => {
    const fab = () => screen.getByRole('button', { name: '本を登録する' })
    const scan = () => screen.queryByRole('button', { name: 'スキャンして登録' })

    async function open() {
      await screen.findByText('リーダブルコード')
      await userEvent.click(fab())
    }

    it('押すまでは選択肢を出さない', async () => {
      show()

      await screen.findByText('リーダブルコード')
      expect(scan()).not.toBeInTheDocument()
      expect(fab()).toHaveAttribute('aria-expanded', 'false')
    })

    it('登録のしかたを＋の上に並べる', async () => {
      show()

      await open()
      expect(scan()).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '手動で登録' })).toBeInTheDocument()
      expect(fab()).toHaveAttribute('aria-expanded', 'true')
    })

    it('スキャンして登録で読み取りに進む', async () => {
      const onScan = vi.fn()
      show({ onScan })

      await open()
      await userEvent.click(screen.getByRole('button', { name: 'スキャンして登録' }))
      expect(onScan).toHaveBeenCalled()
    })

    it('手動で登録で手入力に進む', async () => {
      // バーコードの無い本は、スキャンに失敗するのを待たずにここから入る
      const onManual = vi.fn()
      show({ onManual })

      await open()
      await userEvent.click(screen.getByRole('button', { name: '手動で登録' }))
      expect(onManual).toHaveBeenCalled()
    })

    it('もう一度押すと閉じる', async () => {
      // 開いている間だけ＋は×になる。同じボタンで戻せる
      show()

      await open()
      await userEvent.click(fab())
      expect(scan()).not.toBeInTheDocument()
    })

    it('Escape でも閉じる', async () => {
      show()

      await open()
      await userEvent.keyboard('{Escape}')
      expect(scan()).not.toBeInTheDocument()
    })
  })

  it('書影があるときは書影だけを出す', async () => {
    const withCover = entry('i9', '写真のある本', {}, { coverUrl: COVER })
    show({ deps: deps({ list: async () => [withCover] }) })

    expect(await screen.findByAltText('写真のある本')).toHaveAttribute('src', COVER)
    // 書名は表紙そのものに書いてあるので、下に文字を重ねない
    expect(screen.queryByText('写真のある本')).not.toBeInTheDocument()
    expect(screen.queryByText('著者')).not.toBeInTheDocument()
  })

  it('書影が読み込めなければ書名と著者のタイルに戻す', async () => {
    const withCover = entry('i9', '写真のある本', {}, { coverUrl: COVER })
    show({ deps: deps({ list: async () => [withCover] }) })

    fireEvent.error(await screen.findByAltText('写真のある本'))

    expect(screen.queryByAltText('写真のある本')).not.toBeInTheDocument()
    expect(screen.getByText('写真のある本')).toBeInTheDocument()
    expect(screen.getByText('著者')).toBeInTheDocument()
  })

  it('書影が無ければ最初から書名と著者のタイルにする', async () => {
    show()

    expect(await screen.findByText('リーダブルコード')).toBeInTheDocument()
    expect(screen.getAllByText('著者')).toHaveLength(3)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('本を押すとその本の詳細へ進む', async () => {
    const onOpen = vi.fn()
    show({ onOpen })

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByRole('button', { name: /リーダブルコード/ }))

    expect(onOpen).toHaveBeenCalledWith(SHELF[0])
  })
})

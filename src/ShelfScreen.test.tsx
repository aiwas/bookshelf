import { fireEvent, render, screen, waitFor } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ShelfScreen from './ShelfScreen.tsx'
import type { ShelfDeps } from './ShelfScreen.tsx'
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

function deps(overrides: Partial<ShelfDeps> = {}): ShelfDeps {
  return { list: async () => SHELF, anonymous: async () => false, ...overrides }
}

const noop = () => {}

describe('ShelfScreen', () => {
  it('本棚の本を並べる', async () => {
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

    expect(await screen.findByText('リーダブルコード')).toBeInTheDocument()
    expect(screen.getByText('達人プログラマー')).toBeInTheDocument()
    expect(screen.getByText('SQLアンチパターン')).toBeInTheDocument()
  })

  it('打った語で絞り込む', async () => {
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

    await screen.findByText('リーダブルコード')
    await userEvent.type(screen.getByRole('searchbox'), 'SQL')

    expect(screen.getByText('SQLアンチパターン')).toBeInTheDocument()
    expect(screen.queryByText('リーダブルコード')).not.toBeInTheDocument()
  })

  it('ステータスのチップで絞り込む', async () => {
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByRole('button', { name: /読了/ }))

    expect(screen.getByText('達人プログラマー')).toBeInTheDocument()
    expect(screen.queryByText('リーダブルコード')).not.toBeInTheDocument()
  })

  it('チップに件数を出す', async () => {
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

    expect(await screen.findByRole('button', { name: 'すべて 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '積読 1' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '貸出中 1' })).toBeInTheDocument()
  })

  describe('1冊も無いとき', () => {
    const blank = deps({ list: async () => [] })

    it('次にやることだけを置く', async () => {
      render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={blank} />)

      expect(await screen.findByText(/まだ1冊も登録されていません/)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'スキャンをはじめる' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'ISBNを入力' })).toBeInTheDocument()
    })

    it('絞る先が無いので絞り込みは出さない', async () => {
      render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={blank} />)

      await screen.findByText(/まだ1冊も登録されていません/)
      expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /すべて/ })).not.toBeInTheDocument()
      // やることは下の2つのボタンに寄せる
      expect(screen.queryByRole('button', { name: 'スキャンする' })).not.toBeInTheDocument()
    })

    it('スキャンをはじめるで読み取りに進む', async () => {
      const onScan = vi.fn()
      render(() => <ShelfScreen onScan={onScan} onManual={noop} onAccount={noop} onOpen={noop} deps={blank} />)

      await userEvent.click(await screen.findByRole('button', { name: 'スキャンをはじめる' }))
      expect(onScan).toHaveBeenCalled()
    })

    it('ISBNを入力で手入力に進む', async () => {
      // カメラの無い端末のための道。スキャン画面を経由させない
      const onManual = vi.fn()
      render(() => <ShelfScreen onScan={noop} onManual={onManual} onAccount={noop} onOpen={noop} deps={blank} />)

      await userEvent.click(await screen.findByRole('button', { name: 'ISBNを入力' }))
      expect(onManual).toHaveBeenCalled()
    })

    it('登録済みの人がサインインで入れる', async () => {
      // 別の端末で作った本棚は、この画面から開く
      const onAccount = vi.fn()
      render(() => (
        <ShelfScreen onScan={noop} onManual={noop} onAccount={onAccount} onOpen={noop} deps={blank} />
      ))

      await userEvent.click(await screen.findByRole('button', { name: '登録済みの方はサインイン' }))
      expect(onAccount).toHaveBeenCalled()
    })

    it('読み込みに失敗したときは空だと言わない', async () => {
      // 読めなかっただけかもしれない。空だと言い切ると、あるはずの本が
      // 消えたように見える
      const list = async () => {
        throw new Error('permission denied')
      }
      render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps({ list })} />)

      await waitFor(() => expect(screen.getByText(/permission denied/)).toBeInTheDocument())
      expect(screen.queryByText(/まだ1冊も登録されていません/)).not.toBeInTheDocument()
    })
  })

  it('絞り込んだ結果が空なら本棚が空だとは言わない', async () => {
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

    await screen.findByText('リーダブルコード')
    await userEvent.type(screen.getByRole('searchbox'), '園芸')

    expect(screen.getByText(/見つかりませんでした/)).toBeInTheDocument()
    expect(screen.queryByText(/まだ1冊も登録されていません/)).not.toBeInTheDocument()
  })

  describe('匿名のまま蔵書があるとき', () => {
    const risky = deps({ anonymous: async () => true })

    it('この端末にしか無いことを知らせる', async () => {
      // 設定画面は自分から見に行かない。消えうることは本棚の側から伝える
      render(() => (
        <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={risky} />
      ))

      expect(await screen.findByText(/この端末にだけ保存されています/)).toBeInTheDocument()
    })

    it('その帯からアカウント画面へ行ける', async () => {
      const onAccount = vi.fn()
      render(() => (
        <ShelfScreen onScan={noop} onManual={noop} onAccount={onAccount} onOpen={noop} deps={risky} />
      ))

      await userEvent.click(await screen.findByText(/この端末にだけ保存されています/))
      expect(onAccount).toHaveBeenCalled()
    })

    it('本アカウントなら出さない', async () => {
      render(() => (
        <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />
      ))

      await screen.findByText('リーダブルコード')
      expect(screen.queryByText(/この端末にだけ保存されています/)).not.toBeInTheDocument()
    })

    it('1冊も無ければ出さない', async () => {
      // 失うものが無いし、空状態の画面が既にサインインの入口を持っている
      const empty = deps({ list: async () => [], anonymous: async () => true })
      render(() => (
        <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={empty} />
      ))

      await screen.findByText(/まだ1冊も登録されていません/)
      expect(screen.queryByText(/この端末にだけ保存されています/)).not.toBeInTheDocument()
    })
  })

  describe('＋を押したとき', () => {
    async function openSheet() {
      await screen.findByText('リーダブルコード')
      await userEvent.click(screen.getByRole('button', { name: '本を登録する' }))
      return screen.getByRole('dialog', { name: '本を登録する' })
    }

    it('登録のしかたを選ばせる', async () => {
      render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

      const sheet = await openSheet()
      expect(sheet).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'スキャンして登録' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '手動で登録' })).toBeInTheDocument()
    })

    it('スキャンして登録で読み取りに進む', async () => {
      const onScan = vi.fn()
      render(() => <ShelfScreen onScan={onScan} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

      await openSheet()
      await userEvent.click(screen.getByRole('button', { name: 'スキャンして登録' }))
      expect(onScan).toHaveBeenCalled()
    })

    it('手動で登録で手入力に進む', async () => {
      // バーコードの無い本は、スキャンに失敗するのを待たずにここから入る
      const onManual = vi.fn()
      render(() => <ShelfScreen onScan={noop} onManual={onManual} onAccount={noop} onOpen={noop} deps={deps()} />)

      await openSheet()
      await userEvent.click(screen.getByRole('button', { name: '手動で登録' }))
      expect(onManual).toHaveBeenCalled()
    })

    it('やめるで閉じる', async () => {
      render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

      await openSheet()
      await userEvent.click(screen.getByRole('button', { name: 'やめる' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('Escape でも閉じる', async () => {
      render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

      await openSheet()
      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('書影があるときは書影だけを出す', async () => {
    const withCover = entry('i9', '写真のある本', {}, { coverUrl: COVER })
    render(() => (
      <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps({ list: async () => [withCover] })} />
    ))

    expect(await screen.findByAltText('写真のある本')).toHaveAttribute('src', COVER)
    // 書名は表紙そのものに書いてあるので、下に文字を重ねない
    expect(screen.queryByText('写真のある本')).not.toBeInTheDocument()
    expect(screen.queryByText('著者')).not.toBeInTheDocument()
  })

  it('書影が読み込めなければ書名と著者のタイルに戻す', async () => {
    const withCover = entry('i9', '写真のある本', {}, { coverUrl: COVER })
    render(() => (
      <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps({ list: async () => [withCover] })} />
    ))

    fireEvent.error(await screen.findByAltText('写真のある本'))

    expect(screen.queryByAltText('写真のある本')).not.toBeInTheDocument()
    expect(screen.getByText('写真のある本')).toBeInTheDocument()
    expect(screen.getByText('著者')).toBeInTheDocument()
  })

  it('書影が無ければ最初から書名と著者のタイルにする', async () => {
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={noop} deps={deps()} />)

    expect(await screen.findByText('リーダブルコード')).toBeInTheDocument()
    expect(screen.getAllByText('著者')).toHaveLength(3)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('本を押すとその本の詳細へ進む', async () => {
    const onOpen = vi.fn()
    render(() => <ShelfScreen onScan={noop} onManual={noop} onAccount={noop} onOpen={onOpen} deps={deps()} />)

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByRole('button', { name: /リーダブルコード/ }))

    expect(onOpen).toHaveBeenCalledWith(SHELF[0])
  })
})

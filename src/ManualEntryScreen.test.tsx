import { fireEvent, render, screen, within } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ManualEntryScreen from './ManualEntryScreen.tsx'
import type { Book } from './lib/book.ts'
import type { SearchDeps, TitleSearchBook } from './lib/search.ts'

const noop = () => {}

const SQL: Book = {
  isbn13: '9784873115894',
  title: 'SQLアンチパターン',
  authors: ['Bill Karwin', '和田卓人'],
  publisher: 'オライリー・ジャパン',
  publishedYear: 2013,
  coverUrl: null,
  source: 'ndl',
}

function found(...books: TitleSearchBook[]): SearchDeps {
  return { search: async () => books }
}

describe('ManualEntryScreen', () => {
  it('打ちかけの間は何も咎めない', async () => {
    render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '978487')

    expect(screen.queryByText(/合いません/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この本を本棚に追加' })).toBeDisabled()
  })

  it('桁が揃って check digit も合えばそう伝える', async () => {
    render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115894')

    expect(screen.getByText('チェックディジット一致')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この本を本棚に追加' })).toBeEnabled()
  })

  it('チェックディジットが合わなければ知らせて、進ませない', async () => {
    render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115890')

    expect(screen.getByText('チェックディジットが合いません')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この本を本棚に追加' })).toBeDisabled()
  })

  it('ハイフン付きで打っても通る', async () => {
    const onSubmit = vi.fn()
    render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '978-4-87311-589-4')
    await userEvent.click(screen.getByRole('button', { name: 'この本を本棚に追加' }))

    expect(onSubmit).toHaveBeenCalledWith('9784873115894')
  })

  it('ISBN-10 で打たれたら13桁に直して渡す', async () => {
    const onSubmit = vi.fn()
    render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '4873115655')
    await userEvent.click(screen.getByRole('button', { name: 'この本を本棚に追加' }))

    expect(onSubmit).toHaveBeenCalledWith('9784873115658')
  })

  it('Enter でも進める', async () => {
    const onSubmit = vi.fn()
    render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115894{Enter}')

    expect(onSubmit).toHaveBeenCalledWith('9784873115894')
  })

  it('戻るを押すとスキャンに帰る', async () => {
    const onBack = vi.fn()
    render(() => <ManualEntryScreen onSubmit={noop} onBack={onBack} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })

  describe('書名で探す', () => {
    it('見つかった候補を並べる', async () => {
      render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} deps={found(SQL)} />)

      await userEvent.type(screen.getByLabelText('書名で探す'), 'SQLアンチパターン')
      await userEvent.click(screen.getByRole('button', { name: '探す' }))

      expect(await screen.findByText('1件見つかりました')).toBeInTheDocument()
      expect(screen.getByText('オライリー・ジャパン · 2013')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '国立国会図書館サーチ' })).toBeInTheDocument()
    })

    it('楽天の書影と購入リンクを候補に添える', async () => {
      const coverUrl = 'https://image.books.rakuten.co.jp/cover.jpg'
      const purchaseUrl = 'https://books.rakuten.co.jp/rb/123/'
      render(() => (
        <ManualEntryScreen
          onSubmit={noop}
          onBack={noop}
          deps={found({ ...SQL, source: 'rakuten', coverUrl, purchaseUrl })}
        />
      ))
      await userEvent.type(screen.getByLabelText('書名で探す'), 'SQL{Enter}')

      const result = await screen.findByRole('button', { name: /SQLアンチパターン/ })
      expect(within(result).getByAltText('')).toHaveAttribute('src', coverUrl)
      expect(
        screen.getByRole('link', { name: 'SQLアンチパターンを楽天ブックスで見る' }),
      ).toHaveAttribute('href', purchaseUrl)
      expect(
        screen.getByRole('link', { name: 'Supported by Rakuten Developers' }),
      ).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: '国立国会図書館サーチ' })).not.toBeInTheDocument()
    })

    it('候補を選ぶと ISBN 欄が埋まり、そのまま追加できる', async () => {
      const onSubmit = vi.fn()
      render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} deps={found(SQL)} />)

      await userEvent.type(screen.getByLabelText('書名で探す'), 'SQL')
      await userEvent.click(screen.getByRole('button', { name: '探す' }))

      await userEvent.click(await screen.findByRole('button', { name: /SQLアンチパターン/ }))
      expect(screen.getByLabelText('ISBN（13桁）')).toHaveValue('9784873115894')

      await userEvent.click(screen.getByRole('button', { name: 'この本を本棚に追加' }))
      expect(onSubmit).toHaveBeenCalledWith('9784873115894')
    })

    it('書影がない同名の本も巻次と版表示で選べる', async () => {
      const series = {
        ...SQL,
        title: '大正學生愛妻家',
        authors: ['粥川すず'],
        publisher: '講談社',
        publishedYear: 2026,
      }
      const onSubmit = vi.fn()
      render(() => (
        <ManualEntryScreen
          onSubmit={onSubmit}
          onBack={noop}
          deps={found(
            { ...series, volume: '１', isbn13: '9784065374580' },
            { ...series, volume: '5', isbn13: '9784065437001' },
            { ...series, volume: '第5巻', edition: '小冊子付き特装版', isbn13: '9784065436998' },
          )}
        />
      ))
      await userEvent.type(screen.getByLabelText('書名で探す'), '大正學生愛妻家{Enter}')

      expect(
        await screen.findByRole('button', { name: /大正學生愛妻家\s*第1巻/ }),
      ).toBeInTheDocument()
      const specialEdition = screen.getByRole('button', { name: /第5巻 · 小冊子付き特装版/ })
      expect(screen.getByText('第5巻')).toBeInTheDocument()
      await userEvent.click(specialEdition)
      await userEvent.click(screen.getByRole('button', { name: 'この本を本棚に追加' }))
      expect(onSubmit).toHaveBeenCalledWith('9784065436998')
    })

    it('同名の候補を巻次と版で区別できないときはISBNを表示する', async () => {
      render(() => (
        <ManualEntryScreen
          onSubmit={noop}
          onBack={noop}
          deps={found(SQL, { ...SQL, isbn13: '9784814400744' })}
        />
      ))
      await userEvent.type(screen.getByLabelText('書名で探す'), 'SQL{Enter}')

      expect(await screen.findByRole('button', { name: /ISBN 9784873115894/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /ISBN 9784814400744/ })).toBeInTheDocument()
    })

    it('書名の欄で Enter を押しても追加には進まない', async () => {
      const onSubmit = vi.fn()
      const search = vi.fn(async () => [SQL])
      render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} deps={{ search }} />)

      // ISBN が揃っていても、書名の欄の Enter は検索のためのもの
      await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115894')
      await userEvent.type(screen.getByLabelText('書名で探す'), 'SQL{Enter}')

      expect(search).toHaveBeenCalledWith('SQL')
      expect(onSubmit).not.toHaveBeenCalled()
    })

    it('処理中のEnter連打や押しっぱなしで検索を重ねない', async () => {
      let finish = () => {}
      const pending = new Promise<Book[]>((resolve) => {
        finish = () => resolve([SQL])
      })
      const search = vi.fn(async () => [SQL]).mockReturnValueOnce(pending)
      render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} deps={{ search }} />)

      const input = screen.getByLabelText('書名で探す')
      await userEvent.type(input, 'SQL{Enter}')
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(search).toHaveBeenCalledTimes(1)

      finish()
      await screen.findByText('1件見つかりました')
      fireEvent.keyDown(input, { key: 'Enter', repeat: true })
      expect(search).toHaveBeenCalledTimes(1)

      await userEvent.click(screen.getByRole('button', { name: '探す' }))
      expect(search).toHaveBeenCalledTimes(2)
    })

    it('1件も無ければそう伝える', async () => {
      render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} deps={found()} />)

      await userEvent.type(screen.getByLabelText('書名で探す'), '実在しない本')
      await userEvent.click(screen.getByRole('button', { name: '探す' }))

      expect(await screen.findByText(/見つかりませんでした/)).toBeInTheDocument()
    })

    it('探せなかったときは「見つからなかった」と言わない', async () => {
      // 相手の不調を「その本は無い」と伝えると、利用者は探すのをやめてしまう
      const deps: SearchDeps = {
        search: async () => {
          throw new Error('503')
        },
      }
      render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} deps={deps} />)

      await userEvent.type(screen.getByLabelText('書名で探す'), 'SQL')
      await userEvent.click(screen.getByRole('button', { name: '探す' }))

      expect(await screen.findByText(/探せませんでした/)).toBeInTheDocument()
      expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument()
    })

    it('書名が空のうちは探しに行かない', async () => {
      const search = vi.fn(async () => [SQL])
      render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} deps={{ search }} />)

      expect(screen.getByRole('button', { name: '探す' })).toBeDisabled()

      await userEvent.type(screen.getByLabelText('書名で探す'), '   {Enter}')
      expect(search).not.toHaveBeenCalled()
    })
  })
})

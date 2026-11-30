import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import BookDetailScreen from './BookDetailScreen.tsx'
import type { DetailDeps } from './BookDetailScreen.tsx'
import type { ShelfEntry } from './lib/shelf.ts'

function entry(over: Partial<ShelfEntry> = {}, book: Partial<ShelfEntry['book']> = {}): ShelfEntry {
  return {
    itemId: 'item-1',
    status: 'read',
    addedAt: '2026-08-12T03:00:00Z',
    memo: '「ナイーブツリー」の章だけで元が取れた。',
    rating: 4,
    location: 'リビング上段',
    tags: [],
    ...over,
    book: {
      id: 'book-1',
      isbn13: '9784873115894',
      title: 'SQLアンチパターン',
      authors: ['Bill Karwin'],
      publisher: 'オライリー・ジャパン',
      publishedYear: 2013,
      coverUrl: null,
      purchaseUrl: 'https://books.rakuten.co.jp/rb/123/',
      ...book,
    },
  }
}

function deps(overrides: Partial<DetailDeps> = {}): DetailDeps {
  return { save: async () => {}, ...overrides }
}

const noop = () => {}

function show(over: Partial<ShelfEntry> = {}, d: DetailDeps = deps()) {
  return render(() => <BookDetailScreen entry={entry(over)} onBack={noop} deps={d} />)
}

describe('BookDetailScreen', () => {
  it('書名と著者とISBNを出す', () => {
    show()
    expect(screen.getByRole('heading', { name: 'SQLアンチパターン' })).toBeInTheDocument()
    expect(screen.getByText('Bill Karwin')).toBeInTheDocument()
    expect(screen.getByText('9784873115894')).toBeInTheDocument()
  })

  it('出版社と出版年と登録日を出す', () => {
    show()
    expect(screen.getByText('オライリー・ジャパン')).toBeInTheDocument()
    expect(screen.getByText('2013')).toBeInTheDocument()
    expect(screen.getByText('2026/08/12')).toBeInTheDocument()
  })

  it('分からない書誌の項目は出さない', () => {
    render(() => (
      <BookDetailScreen
        entry={entry({}, { publisher: null, publishedYear: null })}
        onBack={noop}
        deps={deps()}
      />
    ))
    expect(screen.queryByText('出版社')).not.toBeInTheDocument()
  })

  it('出版年だけは分からなくても行を残し、値をハイフンにする', () => {
    // 値が無いことも情報。行ごと消すと、そういう項目が無いように見える
    render(() => (
      <BookDetailScreen entry={entry({}, { publishedYear: null })} onBack={noop} deps={deps()} />
    ))
    expect(screen.getByText('出版年')).toBeInTheDocument()
    expect(screen.getByText('-')).toBeInTheDocument()
  })

  it('取扱のある本には購入ページへのリンクを出す', () => {
    show()
    const link = screen.getByRole('link', { name: /楽天ブックスで見る/ })
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('既存の本を開くと、新しく取れた書影と購入リンクを出す', async () => {
    const coverUrl = 'https://thumbnail.image.rakuten.co.jp/c.jpg'
    const purchaseUrl = 'https://books.rakuten.co.jp/rb/123/'
    const refreshProduct = vi.fn(async () => entry({}, { coverUrl, purchaseUrl }).book)
    render(() => (
      <BookDetailScreen
        entry={entry({}, { purchaseUrl: null })}
        onBack={noop}
        deps={deps({ refreshProduct })}
      />
    ))
    const link = await screen.findByRole('link', { name: '楽天ブックスで見る' })
    expect(link).toHaveAttribute('href', purchaseUrl)
    expect(screen.getByRole('presentation')).toHaveAttribute('src', coverUrl)
    expect(refreshProduct).toHaveBeenCalledWith('9784873115894')
  })

  it('いまのステータスが選ばれた状態で並ぶ', () => {
    show()
    expect(screen.getByRole('button', { name: '読了' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '積読' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('いまの評価とメモと置き場所が入っている', () => {
    show()
    expect(screen.getByRole('button', { name: '評価を4にする' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByLabelText('メモ')).toHaveValue('「ナイーブツリー」の章だけで元が取れた。')
    expect(screen.getByLabelText('置き場所')).toHaveValue('リビング上段')
  })

  it('何も触っていなければ保存できない', () => {
    show()
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
  })

  it('ステータスを変えると保存できるようになる', async () => {
    const save = vi.fn(async () => {})
    show({}, deps({ save }))

    await userEvent.click(screen.getByRole('button', { name: '貸出中' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(save).toHaveBeenCalledWith(
      'item-1',
      expect.objectContaining({ status: 'lent', rating: 4 }),
    )
  })

  it('メモと置き場所を書き換えて保存できる', async () => {
    const save = vi.fn(async () => {})
    show({}, deps({ save }))

    await userEvent.clear(screen.getByLabelText('メモ'))
    await userEvent.type(screen.getByLabelText('メモ'), '再読した')
    await userEvent.clear(screen.getByLabelText('置き場所'))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(save).toHaveBeenCalledWith(
      'item-1',
      expect.objectContaining({ memo: '再読した', location: '' }),
    )
  })

  it('星を押すと評価が変わる', async () => {
    const save = vi.fn(async () => {})
    show({}, deps({ save }))

    await userEvent.click(screen.getByRole('button', { name: '評価を2にする' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(save).toHaveBeenCalledWith('item-1', expect.objectContaining({ rating: 2 }))
  })

  it('いまと同じ星をもう一度押すと評価を外せる', async () => {
    const save = vi.fn(async () => {})
    show({}, deps({ save }))

    await userEvent.click(screen.getByRole('button', { name: '評価を4にする' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(save).toHaveBeenCalledWith('item-1', expect.objectContaining({ rating: null }))
  })

  it('保存できたら知らせ、もう一度は押させない', async () => {
    show({}, deps())

    await userEvent.click(screen.getByRole('button', { name: '貸出中' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('保存しました')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
  })

  it('保存に失敗したら理由を出し、変更は消さない', async () => {
    const save = async () => {
      throw new Error('permission denied')
    }
    show({}, deps({ save }))

    await userEvent.click(screen.getByRole('button', { name: '貸出中' }))
    await userEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText(/permission denied/)).toBeInTheDocument()
    // やり直せるよう、選んだ状態と保存ボタンは生かしておく
    expect(screen.getByRole('button', { name: '貸出中' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled()
  })

  it('戻るを押すと本棚に帰る', async () => {
    const onBack = vi.fn()
    render(() => <BookDetailScreen entry={entry()} onBack={onBack} deps={deps()} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

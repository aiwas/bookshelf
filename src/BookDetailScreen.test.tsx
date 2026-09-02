import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import BookDetailScreen from './BookDetailScreen.tsx'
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
      purchaseUrl: 'https://www.maruzenjunkudo.co.jp/products/9784873115894',
      ...book,
    },
  }
}

const noop = () => {}

describe('BookDetailScreen', () => {
  it('書名と著者とISBNを出す', () => {
    render(() => <BookDetailScreen entry={entry()} onBack={noop} />)

    expect(screen.getByRole('heading', { name: 'SQLアンチパターン' })).toBeInTheDocument()
    expect(screen.getByText('Bill Karwin')).toBeInTheDocument()
    expect(screen.getByText('9784873115894')).toBeInTheDocument()
  })

  it('ステータスを日本語で出す', () => {
    render(() => <BookDetailScreen entry={entry({ status: 'lent' })} onBack={noop} />)
    expect(screen.getByText('貸出中')).toBeInTheDocument()
  })

  it('評価を星の数として読めるようにする', () => {
    render(() => <BookDetailScreen entry={entry()} onBack={noop} />)
    expect(screen.getByRole('img', { name: '5段階の評価で4' })).toBeInTheDocument()
  })

  it('評価が無いこともそう伝える', () => {
    render(() => <BookDetailScreen entry={entry({ rating: null })} onBack={noop} />)
    expect(screen.getByRole('img', { name: '評価はまだ付けていません' })).toBeInTheDocument()
  })

  it('メモを出す', () => {
    render(() => <BookDetailScreen entry={entry()} onBack={noop} />)
    expect(screen.getByText(/ナイーブツリー/)).toBeInTheDocument()
  })

  it('メモが無ければ空だと分かるようにする', () => {
    render(() => <BookDetailScreen entry={entry({ memo: null })} onBack={noop} />)
    expect(screen.getByText('まだ書いていません')).toBeInTheDocument()
  })

  it('出版社と出版年と登録日を出す', () => {
    render(() => <BookDetailScreen entry={entry()} onBack={noop} />)

    expect(screen.getByText('オライリー・ジャパン')).toBeInTheDocument()
    expect(screen.getByText('2013')).toBeInTheDocument()
    expect(screen.getByText('2026-08-12')).toBeInTheDocument()
  })

  it('置き場所は記録されているときだけ出す', () => {
    const { unmount } = render(() => <BookDetailScreen entry={entry()} onBack={noop} />)
    expect(screen.getByText('リビング上段')).toBeInTheDocument()
    unmount()

    render(() => <BookDetailScreen entry={entry({ location: null })} onBack={noop} />)
    expect(screen.queryByText('リビング上段')).not.toBeInTheDocument()
  })

  it('分からない書誌の項目は出さない', () => {
    const bare = entry({}, { publisher: null, publishedYear: null, isbn13: null })
    render(() => <BookDetailScreen entry={bare} onBack={noop} />)

    expect(screen.queryByText('出版社')).not.toBeInTheDocument()
    expect(screen.queryByText('出版年')).not.toBeInTheDocument()
    expect(screen.queryByText('ISBN')).not.toBeInTheDocument()
  })

  it('取扱のある本には購入ページへのリンクを出す', () => {
    render(() => <BookDetailScreen entry={entry()} onBack={noop} />)

    const link = screen.getByRole('link', { name: /丸善ジュンク堂で見る/ })
    expect(link).toHaveAttribute(
      'href',
      'https://www.maruzenjunkudo.co.jp/products/9784873115894',
    )
    // 別タブで開くリンクには必ず付ける
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('取扱の無い本にはリンクを出さない', () => {
    render(() => <BookDetailScreen entry={entry({}, { purchaseUrl: null })} onBack={noop} />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('戻るを押すと本棚に帰る', async () => {
    const onBack = vi.fn()
    render(() => <BookDetailScreen entry={entry()} onBack={onBack} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

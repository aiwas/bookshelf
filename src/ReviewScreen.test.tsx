import { render, screen, waitFor } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ReviewScreen from './ReviewScreen.tsx'
import type { ReviewDeps } from './ReviewScreen.tsx'
import type { ResolvedBook, ScanResult } from './lib/shelf.ts'

const READABLE_ISBN = '9784873115658'
const PRAGMATIC_ISBN = '9784274226298'
const MISSING_ISBN = '9784000000000'

function book(id: string, title: string): ResolvedBook {
  return {
    id,
    isbn13: null,
    title,
    authors: ['著者'],
    publisher: 'オーム社',
    publishedYear: 2012,
    coverUrl: null,
    purchaseUrl: null,
  }
}

const FOUND: ScanResult[] = [
  { isbn13: READABLE_ISBN, book: book('book-1', 'リーダブルコード') },
  { isbn13: PRAGMATIC_ISBN, book: book('book-2', '達人プログラマー') },
]

function deps(overrides: Partial<ReviewDeps> = {}): ReviewDeps {
  return {
    resolve: async () => FOUND,
    add: async () => ({ added: 0, alreadyOwned: 0, failed: [] }),
    ...overrides,
  }
}

const noop = () => {}

describe('ReviewScreen', () => {
  it('照会できた本を並べる', async () => {
    render(() => <ReviewScreen isbns={[READABLE_ISBN, PRAGMATIC_ISBN]} onBack={noop} onDone={noop} deps={deps()} />)

    expect(await screen.findByText('リーダブルコード')).toBeInTheDocument()
    expect(screen.getByText('達人プログラマー')).toBeInTheDocument()
  })

  it('見つからなかった本もその場に残す', async () => {
    const resolve = async (): Promise<ScanResult[]> => [{ isbn13: MISSING_ISBN, book: null }]
    render(() => <ReviewScreen isbns={[MISSING_ISBN]} onBack={noop} onDone={noop} deps={deps({ resolve })} />)

    expect(await screen.findByText('書誌が見つかりませんでした')).toBeInTheDocument()
    expect(screen.getByText(MISSING_ISBN)).toBeInTheDocument()
  })

  it('見つからなかった本だけなら追加ボタンを押せない', async () => {
    const resolve = async (): Promise<ScanResult[]> => [{ isbn13: MISSING_ISBN, book: null }]
    render(() => <ReviewScreen isbns={[MISSING_ISBN]} onBack={noop} onDone={noop} deps={deps({ resolve })} />)

    await screen.findByText('書誌が見つかりませんでした')
    expect(screen.getByRole('button', { name: '0冊を本棚に追加' })).toBeDisabled()
  })

  it('チェックを外した本は追加の対象から抜ける', async () => {
    const add = vi.fn(async () => ({ added: 1, alreadyOwned: 0, failed: [] }))
    render(() => <ReviewScreen isbns={[READABLE_ISBN, PRAGMATIC_ISBN]} onBack={noop} onDone={noop} deps={deps({ add })} />)

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByLabelText('達人プログラマー'))

    expect(screen.getByRole('button', { name: '1冊を本棚に追加' })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: '1冊を本棚に追加' }))

    expect(add).toHaveBeenCalledWith(['book-1'])
  })

  it('追加した結果を件数で知らせる', async () => {
    const add = async () => ({ added: 1, alreadyOwned: 1, failed: [] })
    render(() => <ReviewScreen isbns={[READABLE_ISBN, PRAGMATIC_ISBN]} onBack={noop} onDone={noop} deps={deps({ add })} />)

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByRole('button', { name: '2冊を本棚に追加' }))

    expect(await screen.findByText(/冊を本棚に追加しました/)).toBeInTheDocument()
    expect(screen.getByText(/すでに持っていました/)).toBeInTheDocument()
  })

  it('追加し終えたら本棚へ帰す', async () => {
    // 行き先は本棚なので、ボタンの文言もそう名乗る
    const onDone = vi.fn()
    const add = async () => ({ added: 2, alreadyOwned: 0, failed: [] })
    render(() => (
      <ReviewScreen
        isbns={[READABLE_ISBN, PRAGMATIC_ISBN]}
        onBack={noop}
        onDone={onDone}
        deps={deps({ add })}
      />
    ))

    await screen.findByText('リーダブルコード')
    await userEvent.click(screen.getByRole('button', { name: '2冊を本棚に追加' }))

    await userEvent.click(await screen.findByRole('button', { name: '本棚を見る' }))
    expect(onDone).toHaveBeenCalled()
  })

  it('照会に失敗したら理由を出す', async () => {
    const resolve = async () => {
      throw new Error('502 Bad Gateway')
    }
    render(() => <ReviewScreen isbns={[READABLE_ISBN]} onBack={noop} onDone={noop} deps={deps({ resolve })} />)

    await waitFor(() => expect(screen.getByText(/502 Bad Gateway/)).toBeInTheDocument())
  })

  it('戻るを押すとスキャンに帰る', async () => {
    const onBack = vi.fn()
    render(() => <ReviewScreen isbns={[READABLE_ISBN]} onBack={onBack} onDone={noop} deps={deps()} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

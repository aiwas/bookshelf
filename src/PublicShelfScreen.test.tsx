import { fireEvent, render, screen } from '@solidjs/testing-library'
import { describe, expect, it, vi } from 'vitest'
import PublicShelfScreen from './PublicShelfScreen.tsx'
import type { PublicShelfDeps, PublicShelfResult } from './PublicShelfScreen.tsx'
import type { PublicBook, PublicShelf } from './lib/publicShelf.ts'

const TOKEN = '0123456789abcdef0123456789abcdef'
const COVER = 'https://thumbnail.image.rakuten.co.jp/9784873115658.jpg'
const PURCHASE = 'https://books.rakuten.co.jp/rb/123/'

function book(over: Partial<PublicBook> = {}): PublicBook {
  return {
    id: 'b1',
    isbn13: '9784873115658',
    title: 'リーダブルコード',
    authors: ['Dustin Boswell', 'Trevor Foucher'],
    publisher: 'オライリー・ジャパン',
    publishedYear: 2012,
    coverUrl: null,
    purchaseUrl: null,
    addedAt: '2026-08-26T00:00:00Z',
    ...over,
  }
}

function shelf(over: Partial<PublicShelf> = {}): PublicShelf {
  const books = over.books ?? [book()]
  return {
    name: 'わが家の本棚',
    count: books.length,
    updatedAt: books[0]?.addedAt ?? null,
    ...over,
    books,
  }
}

function deps(result: PublicShelfResult, over: Partial<PublicShelfDeps> = {}): PublicShelfDeps {
  return { token: () => TOKEN, load: async () => result, ...over }
}

function show(result: PublicShelfResult, over: Partial<PublicShelfDeps> = {}) {
  return render(() => <PublicShelfScreen deps={deps(result, over)} />)
}

describe('PublicShelfScreen', () => {
  describe('本棚が開けたとき', () => {
    it('名前と冊数と最終更新を出す', async () => {
      show({ ok: true, shelf: shelf({ books: [book(), book({ id: 'b2', title: '達人' })] }) })

      expect(await screen.findByRole('heading', { name: 'わが家の本棚' })).toBeInTheDocument()
      expect(screen.getByText('2')).toBeInTheDocument()
      expect(screen.getByText('2026/08/26')).toBeInTheDocument()
    })

    it('書名・著者・出版社・出版年を出す', async () => {
      show({ ok: true, shelf: shelf() })

      // 書影が無いと色板にも書名が入る。文字として読ませるのは行のほう
      expect(await screen.findByText('リーダブルコード', { selector: 'p' })).toBeInTheDocument()
      expect(screen.getByText('Dustin Boswell / Trevor Foucher')).toBeInTheDocument()
      expect(screen.getByText('オライリー・ジャパン · 2012')).toBeInTheDocument()
    })

    it('取扱のある本には購入リンクを出す', async () => {
      show({ ok: true, shelf: shelf({ books: [book({ purchaseUrl: PURCHASE })] }) })

      const link = await screen.findByRole('link', { name: '楽天ブックスで見る' })
      expect(link).toHaveAttribute('href', PURCHASE)
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(
        screen.getByRole('link', { name: 'Supported by Rakuten Developers' }),
      ).toBeInTheDocument()
    })

    it('取扱が確認できない本にはリンクを出さない', async () => {
      show({ ok: true, shelf: shelf() })

      await screen.findByText('リーダブルコード', { selector: 'p' })
      expect(screen.queryByRole('link', { name: '楽天ブックスで見る' })).not.toBeInTheDocument()
    })

    it('書影があれば出し、読み込めなければ書名のタイルに戻す', async () => {
      show({
        ok: true,
        shelf: shelf({ books: [book({ coverUrl: COVER, purchaseUrl: PURCHASE })] }),
      })

      const image = await screen.findByRole('presentation')
      expect(image).toHaveAttribute('src', COVER)

      fireEvent.error(image)
      expect(screen.queryByRole('presentation')).not.toBeInTheDocument()
      // 色板に書名が刷られる。読み上げからは外してあるので、文字としては
      // 行の1つだけが残る
      expect(screen.getAllByText('リーダブルコード')).toHaveLength(2)
    })

    it('非公開のものは何も出さないと書き添える', async () => {
      show({ ok: true, shelf: shelf() })

      expect(
        await screen.findByText(/メモ・評価・置き場所は公開されません/),
      ).toBeInTheDocument()
    })

    it('タブに本棚の名前を出す', async () => {
      // public.html の固定値。読み込むまではこれが出ている
      document.title = '本棚'
      show({ ok: true, shelf: shelf() })

      await screen.findByRole('heading', { name: 'わが家の本棚' })
      expect(document.title).toBe('わが家の本棚')
    })

    it('1冊も無ければ、そう言う', async () => {
      show({ ok: true, shelf: shelf({ books: [], count: 0, updatedAt: null }) })

      expect(await screen.findByText('まだ1冊もありません')).toBeInTheDocument()
    })
  })

  describe('本棚が開けなかったとき', () => {
    it('期限切れは終了したと言う', async () => {
      show({ ok: false, reason: 'expired' })

      expect(await screen.findByText('このリンクは終了しています')).toBeInTheDocument()
    })

    it('無いリンクは見つからないと言う', async () => {
      show({ ok: false, reason: 'notFound' })

      expect(await screen.findByText('本棚が見つかりません')).toBeInTheDocument()
    })

    it('読めなかったときは、無いとは言わない', async () => {
      // 相手の不調を「リンクが間違っている」に潰さない
      show({ ok: false, reason: 'failed' })

      expect(await screen.findByText('本棚を読めませんでした')).toBeInTheDocument()
      expect(screen.queryByText('本棚が見つかりません')).not.toBeInTheDocument()
    })

    it('トークンの形が違えば、配信に問い合わせない', async () => {
      const load = vi.fn(async () => ({ ok: true, shelf: shelf() }) as PublicShelfResult)
      show({ ok: true, shelf: shelf() }, { token: () => null, load })

      expect(await screen.findByText('本棚が見つかりません')).toBeInTheDocument()
      expect(load).not.toHaveBeenCalled()
    })

    it('タブの名前も置き換えない', async () => {
      // 見せられなかった本棚の名前を、画面の裏で名乗らない
      document.title = '本棚'
      show({ ok: false, reason: 'expired' })

      await screen.findByText('このリンクは終了しています')
      expect(document.title).toBe('本棚')
    })

    it('本棚の名前も冊数も出さない', async () => {
      show({ ok: false, reason: 'expired' })

      await screen.findByText('このリンクは終了しています')
      expect(screen.queryByRole('heading')).not.toBeInTheDocument()
      expect(screen.queryByText(/公開ページ/)).not.toBeInTheDocument()
    })
  })
})

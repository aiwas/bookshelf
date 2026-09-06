import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import LibrarySettingsScreen from './LibrarySettingsScreen.tsx'
import type { LibrarySettingsDeps } from './LibrarySettingsScreen.tsx'
import type { Library } from './lib/library.ts'
import { MAX_LIBRARY_NAME } from './lib/library.ts'

const noop = () => {}

const library: Library = {
  id: 'a',
  name: 'わたしの本棚',
  createdAt: '2026-09-01T00:00:00Z',
  count: 12,
}

const SHARE_URL = 'https://books.example/s/0123456789abcdef0123456789abcdef'

function deps(overrides: Partial<LibrarySettingsDeps> = {}): LibrarySettingsDeps {
  return {
    rename: async () => {},
    remove: async () => {},
    // 既定は本アカウントで、まだ公開していない状態
    share: async () => null,
    publish: async () => SHARE_URL,
    unpublish: async () => {},
    hand: async () => 'shared',
    state: async () => 'permanent',
    ...overrides,
  }
}

function show(over: { deletable?: boolean; deps?: LibrarySettingsDeps; onDeleted?: () => void } = {}) {
  return render(() => (
    <LibrarySettingsScreen
      library={library}
      deletable={over.deletable ?? true}
      onBack={noop}
      onDeleted={over.onDeleted ?? noop}
      deps={over.deps ?? deps()}
    />
  ))
}

describe('LibrarySettingsScreen', () => {
  describe('名前', () => {
    it('いまの名前を入れた状態で開く', () => {
      show()
      expect(screen.getByLabelText('本棚の名前')).toHaveValue('わたしの本棚')
    })

    it('変えていないうちは保存を押させない', () => {
      show()
      expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
    })

    it('変えた名前を前後の空白を落として渡す', async () => {
      const rename = vi.fn(async () => {})
      show({ deps: deps({ rename }) })

      const input = screen.getByLabelText('本棚の名前')
      await userEvent.clear(input)
      await userEvent.type(input, '  わが家の本棚  ')
      await userEvent.click(screen.getByRole('button', { name: '保存' }))

      expect(rename).toHaveBeenCalledWith('a', 'わが家の本棚')
      expect(await screen.findByText('保存しました')).toBeInTheDocument()
    })

    it('保存したら、そこを基準にし直して押せなくなる', async () => {
      show()

      const input = screen.getByLabelText('本棚の名前')
      await userEvent.clear(input)
      await userEvent.type(input, '技術書')
      await userEvent.click(screen.getByRole('button', { name: '保存' }))

      expect(await screen.findByText('保存しました')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
    })

    it('空にしたら押させない', async () => {
      // 打ちかけを咎めない。空欄のあいだは何も言わずに押せないだけ
      show()
      await userEvent.clear(screen.getByLabelText('本棚の名前'))

      expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
      expect(screen.queryByText(/文字までです/)).not.toBeInTheDocument()
    })

    it('長すぎれば理由を出して押させない', async () => {
      show()

      const input = screen.getByLabelText('本棚の名前')
      await userEvent.clear(input)
      await userEvent.type(input, 'あ'.repeat(MAX_LIBRARY_NAME + 1))

      expect(screen.getByRole('button', { name: '保存' })).toBeDisabled()
      expect(screen.getByText(/文字までです/)).toBeInTheDocument()
    })

    it('保存に失敗しても入力は残す', async () => {
      const rename = async () => {
        throw new Error('つながりませんでした')
      }
      show({ deps: deps({ rename }) })

      const input = screen.getByLabelText('本棚の名前')
      await userEvent.clear(input)
      await userEvent.type(input, '技術書')
      await userEvent.click(screen.getByRole('button', { name: '保存' }))

      expect(await screen.findByText(/つながりませんでした/)).toBeInTheDocument()
      expect(input).toHaveValue('技術書')
    })
  })

  describe('公開リンク', () => {
    it('公開していなければ、何が起きるかを書いてから作らせる', async () => {
      show()

      expect(
        await screen.findByText(/URLを知っている人だけが蔵書を見られます/),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '公開リンクを作る' })).toBeInTheDocument()
      expect(screen.queryByText(SHARE_URL)).not.toBeInTheDocument()
    })

    it('作ると URL を出す', async () => {
      const publish = vi.fn(async () => SHARE_URL)
      show({ deps: deps({ publish }) })

      await userEvent.click(await screen.findByRole('button', { name: '公開リンクを作る' }))

      expect(publish).toHaveBeenCalledWith('a')
      expect(await screen.findByText(SHARE_URL)).toBeInTheDocument()
    })

    it('既に公開していれば、開いた時点で URL を出す', async () => {
      show({ deps: deps({ share: async () => SHARE_URL }) })

      expect(await screen.findByText(SHARE_URL)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '公開リンクを作る' })).not.toBeInTheDocument()
    })

    it('コピーしたときは、写したことを知らせる', async () => {
      // 共有シートの無い端末。押しても何も起きないように見えるので、
      // ここだけは画面から言う
      const hand = vi.fn(async () => 'copied' as const)
      show({ deps: deps({ share: async () => SHARE_URL, hand }) })

      await userEvent.click(await screen.findByRole('button', { name: 'リンクを共有する' }))

      expect(hand).toHaveBeenCalledWith(SHARE_URL)
      expect(await screen.findByText('リンクをコピーしました')).toBeInTheDocument()
    })

    it('共有シートに流したときは何も言わない', async () => {
      // 何が起きたかは端末の共有シートが見せている。重ねて知らせると、
      // 送っていないのに送れたように読める
      const hand = vi.fn(async () => 'shared' as const)
      show({ deps: deps({ share: async () => SHARE_URL, hand }) })

      await userEvent.click(await screen.findByRole('button', { name: 'リンクを共有する' }))

      expect(hand).toHaveBeenCalledWith(SHARE_URL)
      expect(screen.queryByText('リンクをコピーしました')).not.toBeInTheDocument()
    })

    it('渡せなくても URL は画面に残す', async () => {
      // 共有シートを閉じただけかもしれない。写す道を消さない
      const hand = async () => {
        throw new Error('中止しました')
      }
      show({ deps: deps({ share: async () => SHARE_URL, hand }) })

      await userEvent.click(await screen.findByRole('button', { name: 'リンクを共有する' }))

      expect(screen.getByText(SHARE_URL)).toBeInTheDocument()
      expect(screen.queryByText('リンクをコピーしました')).not.toBeInTheDocument()
    })

    it('やめるときは一度確かめる', async () => {
      const unpublish = vi.fn(async () => {})
      show({ deps: deps({ share: async () => SHARE_URL, unpublish }) })

      await userEvent.click(await screen.findByRole('button', { name: '公開をやめる' }))

      expect(screen.getByText(/配ったリンクはどれも開かなくなります/)).toBeInTheDocument()
      expect(unpublish).not.toHaveBeenCalled()
    })

    it('確かめたら止めて、作る前の状態に戻す', async () => {
      const unpublish = vi.fn(async () => {})
      show({ deps: deps({ share: async () => SHARE_URL, unpublish }) })

      await userEvent.click(await screen.findByRole('button', { name: '公開をやめる' }))
      await userEvent.click(screen.getByRole('button', { name: '公開をやめる' }))

      expect(unpublish).toHaveBeenCalledWith('a')
      expect(await screen.findByRole('button', { name: '公開リンクを作る' })).toBeInTheDocument()
      expect(screen.queryByText(SHARE_URL)).not.toBeInTheDocument()
    })

    it('匿名なら入口を出さず、理由を書く', async () => {
      // RLS も同じ条件で弾く。押せるボタンを出してから断らない
      show({ deps: deps({ state: async () => 'anonymous' }) })

      expect(
        await screen.findByText(/公開できるのは、メールアドレスを登録したあとです/),
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '公開リンクを作る' })).not.toBeInTheDocument()
    })

    it('作れなかったら理由を出す', async () => {
      const publish = async () => {
        throw new Error('公開リンクを作れませんでした: new row violates row-level security policy')
      }
      show({ deps: deps({ publish }) })

      await userEvent.click(await screen.findByRole('button', { name: '公開リンクを作る' }))

      expect(await screen.findByText(/公開リンクを作れませんでした/)).toBeInTheDocument()
    })
  })

  describe('削除', () => {
    it('一度目は冊数を見せて確かめる', async () => {
      const remove = vi.fn(async () => {})
      show({ deps: deps({ remove }) })

      await userEvent.click(screen.getByRole('button', { name: 'この本棚を削除' }))

      expect(screen.getByText(/12/)).toBeInTheDocument()
      expect(screen.getByText(/元には戻せません/)).toBeInTheDocument()
      expect(remove).not.toHaveBeenCalled()
    })

    it('確かめてから消して、呼んだ側に知らせる', async () => {
      const remove = vi.fn(async () => {})
      const onDeleted = vi.fn()
      show({ deps: deps({ remove }), onDeleted })

      await userEvent.click(screen.getByRole('button', { name: 'この本棚を削除' }))
      await userEvent.click(screen.getByRole('button', { name: '削除する' }))

      expect(remove).toHaveBeenCalledWith('a')
      expect(onDeleted).toHaveBeenCalled()
    })

    it('やめれば消さない', async () => {
      const remove = vi.fn(async () => {})
      show({ deps: deps({ remove }) })

      await userEvent.click(screen.getByRole('button', { name: 'この本棚を削除' }))
      await userEvent.click(screen.getByRole('button', { name: 'やめる' }))

      expect(remove).not.toHaveBeenCalled()
      expect(screen.getByRole('button', { name: 'この本棚を削除' })).toBeInTheDocument()
    })

    it('最後の1つなら削除の入口を出さず、理由を書く', () => {
      show({ deletable: false })

      expect(screen.queryByRole('button', { name: 'この本棚を削除' })).not.toBeInTheDocument()
      expect(screen.getByText(/本棚が1つだけのときは削除できません/)).toBeInTheDocument()
    })

    it('公開中なら、リンクも死ぬことを添える', async () => {
      show({ deps: deps({ share: async () => SHARE_URL }) })

      await userEvent.click(await screen.findByRole('button', { name: 'この本棚を削除' }))

      expect(screen.getByText(/公開リンクも無効になります/)).toBeInTheDocument()
    })

    it('公開していなければ、リンクの話はしない', async () => {
      show()

      await userEvent.click(await screen.findByRole('button', { name: 'この本棚を削除' }))

      expect(screen.queryByText(/公開リンクも無効になります/)).not.toBeInTheDocument()
    })

    it('断られたら理由を出して、画面に留まる', async () => {
      // DB 側のトリガも最後の1つを断る。画面の判断とずれたときはここに来る
      const remove = async () => {
        throw new Error('最後の本棚は削除できません')
      }
      const onDeleted = vi.fn()
      show({ deps: deps({ remove }), onDeleted })

      await userEvent.click(screen.getByRole('button', { name: 'この本棚を削除' }))
      await userEvent.click(screen.getByRole('button', { name: '削除する' }))

      expect(await screen.findByText(/最後の本棚は削除できません/)).toBeInTheDocument()
      expect(onDeleted).not.toHaveBeenCalled()
    })
  })
})

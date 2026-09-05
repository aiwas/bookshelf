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

function deps(overrides: Partial<LibrarySettingsDeps> = {}): LibrarySettingsDeps {
  return { rename: async () => {}, remove: async () => {}, ...overrides }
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

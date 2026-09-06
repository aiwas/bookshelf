import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import AccountScreen from './AccountScreen.tsx'
import type { AccountLibraryDeps } from './AccountScreen.tsx'
import type { AccountDeps, AccountState } from './lib/account.ts'
import type { Library } from './lib/library.ts'

const noop = () => {}

function deps(state: AccountState, overrides: Partial<AccountDeps> = {}): AccountDeps {
  return {
    state: async () => state,
    email: async () => (state === 'permanent' ? 'reader@example.com' : null),
    link: async () => ({ ok: true }),
    signIn: async () => ({ ok: true }),
    signOut: async () => {},
    ...overrides,
  }
}

function library(id: string, name: string, count: number, day = '01'): Library {
  return { id, name, createdAt: `2026-09-${day}T00:00:00Z`, count }
}

/** サインインしていれば本棚は必ず1つある。していなければ無い */
function libraryDeps(
  state: AccountState,
  overrides: Partial<AccountLibraryDeps> = {},
): AccountLibraryDeps {
  return {
    list: async () => (state === 'guest' ? [] : [library('l1', 'わたしの本棚', 3)]),
    create: async () => 'l9',
    ...overrides,
  }
}

describe('AccountScreen', () => {
  describe('匿名のとき', () => {
    it('この端末にしか無いことを伝えて、メールを求める', async () => {
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('anonymous')}
          libraryDeps={libraryDeps('anonymous')}
        />
      ))

      expect(
        await screen.findByText(/この端末にだけ保存されています/),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '登録する' })).toBeInTheDocument()
    })

    it('打ったメールを結びつけに渡す', async () => {
      const link = vi.fn(async () => ({ ok: true }) as const)
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('anonymous', { link })}
          libraryDeps={libraryDeps('anonymous')}
        />
      ))

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'Reader@Example.com')
      await userEvent.click(screen.getByRole('button', { name: '登録する' }))

      expect(link).toHaveBeenCalledWith('Reader@Example.com')
      expect(await screen.findByText('メールを送信しました')).toBeInTheDocument()
    })

    it('形が崩れているうちは押させない', async () => {
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('anonymous')}
          libraryDeps={libraryDeps('anonymous')}
        />
      ))

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'reader')

      expect(screen.getByRole('button', { name: '登録する' })).toBeDisabled()
      expect(screen.getByText(/形が正しくありません/)).toBeInTheDocument()
    })

    it('既に使われているメールなら、その理由を出して送信済みにしない', async () => {
      // 他人の本棚に相乗りさせない。サインインへ振り分ける文言を出す
      const link = async () =>
        ({ ok: false, reason: 'taken', message: 'このメールアドレスは既に使われています' }) as const
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('anonymous', { link })}
          libraryDeps={libraryDeps('anonymous')}
        />
      ))

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'taken@example.com')
      await userEvent.click(screen.getByRole('button', { name: '登録する' }))

      expect(await screen.findByText(/既に使われています/)).toBeInTheDocument()
      expect(screen.queryByText('メールを送信しました')).not.toBeInTheDocument()
    })
  })

  describe('本アカウントのとき', () => {
    it('登録済みのメールとサインアウトを出す', async () => {
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('permanent')}
          libraryDeps={libraryDeps('permanent')}
        />
      ))

      expect(await screen.findByText('reader@example.com')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'サインアウト' })).toBeInTheDocument()
      expect(screen.queryByLabelText('メールアドレス')).not.toBeInTheDocument()
    })

    it('サインアウトしたら呼び出し元へ帰す', async () => {
      // 帰った先で本棚は作り直されるので、蔵書の読み直しはそちらに任せる
      const signOut = vi.fn(async () => {})
      const onBack = vi.fn()
      render(() => (
        <AccountScreen
          onBack={onBack}
          onSettings={noop}
          deps={deps('permanent', { signOut })}
          libraryDeps={libraryDeps('permanent')}
        />
      ))

      await userEvent.click(await screen.findByRole('button', { name: 'サインアウト' }))

      expect(signOut).toHaveBeenCalled()
      expect(onBack).toHaveBeenCalled()
    })
  })

  describe('セッションが無いとき', () => {
    it('サインインのリンクを送る', async () => {
      const signIn = vi.fn(async () => ({ ok: true }) as const)
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('guest', { signIn })}
          libraryDeps={libraryDeps('guest')}
        />
      ))

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'reader@example.com')
      await userEvent.click(screen.getByRole('button', { name: 'リンクを送る' }))

      expect(signIn).toHaveBeenCalledWith('reader@example.com')
      expect(await screen.findByText('メールを送信しました')).toBeInTheDocument()
    })

    it('登録されていないメールなら、そう伝える', async () => {
      const signIn = async () =>
        ({ ok: false, reason: 'unknown', message: 'このメールアドレスは登録されていません' }) as const
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={noop}
          deps={deps('guest', { signIn })}
          libraryDeps={libraryDeps('guest')}
        />
      ))

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'nobody@example.com')
      await userEvent.click(screen.getByRole('button', { name: 'リンクを送る' }))

      expect(await screen.findByText(/登録されていません/)).toBeInTheDocument()
    })
  })

  describe('本棚の節', () => {
    function show(state: AccountState, over: Partial<AccountLibraryDeps> = {}) {
      const onSettings = vi.fn()
      render(() => (
        <AccountScreen
          onBack={noop}
          onSettings={onSettings}
          deps={deps(state)}
          libraryDeps={libraryDeps(state, over)}
        />
      ))
      return onSettings
    }

    it('持っている本棚を冊数つきで並べる', async () => {
      show('permanent', {
        list: async () => [library('l1', 'わたしの本棚', 3), library('l2', '技術書', 48, '02')],
      })

      expect(await screen.findByRole('button', { name: 'わたしの本棚 3冊' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '技術書 48冊' })).toBeInTheDocument()
    })

    it('本棚が1つでも設定へ入れる', async () => {
      // 切り替えのシートは2つ以上ないと出ない。1つの人はここからしか
      // 名前を変えられない
      const onSettings = show('permanent')

      await userEvent.click(await screen.findByRole('button', { name: 'わたしの本棚 3冊' }))

      // 1つしか無いので消せない
      expect(onSettings).toHaveBeenCalledWith(library('l1', 'わたしの本棚', 3), false)
    })

    it('2つ以上あれば消せるものとして渡す', async () => {
      const onSettings = show('permanent', {
        list: async () => [library('l1', 'わたしの本棚', 3), library('l2', '技術書', 48, '02')],
      })

      await userEvent.click(await screen.findByRole('button', { name: '技術書 48冊' }))

      expect(onSettings).toHaveBeenCalledWith(library('l2', '技術書', 48, '02'), true)
    })

    it('本アカウントなら本棚を増やせる', async () => {
      const created = [library('l1', 'わたしの本棚', 3)]
      const create = vi.fn(async (name: string) => {
        created.push(library('l2', name, 0, '02'))
        return 'l2'
      })
      show('permanent', { create, list: async () => [...created] })

      await userEvent.click(await screen.findByRole('button', { name: '本棚を追加' }))
      await userEvent.type(screen.getByLabelText('新しい本棚の名前'), '技術書')
      await userEvent.click(screen.getByRole('button', { name: '作る' }))

      expect(create).toHaveBeenCalledWith('技術書')
      expect(await screen.findByRole('button', { name: '技術書 0冊' })).toBeInTheDocument()
    })

    it('匿名なら増やせないことを書く', async () => {
      // ボタンが無いことだけでは、できないのか壊れているのか分からない
      show('anonymous')

      expect(await screen.findByText(/メールアドレスを登録したあとです/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '本棚を追加' })).not.toBeInTheDocument()
    })

    it('サインインしていなければ節ごと出さない', async () => {
      show('guest')

      await screen.findByText('サインイン')
      expect(screen.queryByText('本棚')).not.toBeInTheDocument()
    })

    it('メールを送った直後は出さない', async () => {
      // 次にやること（リンクを踏む）だけを残す
      show('anonymous')

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'reader@example.com')
      await userEvent.click(screen.getByRole('button', { name: '登録する' }))

      expect(await screen.findByText('メールを送信しました')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'わたしの本棚 3冊' })).not.toBeInTheDocument()
    })
  })

  it('戻るで呼び出し元へ帰る', async () => {
    const onBack = vi.fn()
    render(() => (
      <AccountScreen
        onBack={onBack}
        onSettings={noop}
        deps={deps('anonymous')}
        libraryDeps={libraryDeps('anonymous')}
      />
    ))

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

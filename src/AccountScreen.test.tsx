import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import AccountScreen from './AccountScreen.tsx'
import type { AccountDeps, AccountState } from './lib/account.ts'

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

describe('AccountScreen', () => {
  describe('匿名のとき', () => {
    it('この端末にしか無いことを伝えて、メールを求める', async () => {
      render(() => <AccountScreen onBack={noop} deps={deps('anonymous')} />)

      expect(
        await screen.findByText(/この端末にだけ保存されています/),
      ).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '登録する' })).toBeInTheDocument()
    })

    it('打ったメールを結びつけに渡す', async () => {
      const link = vi.fn(async () => ({ ok: true }) as const)
      render(() => <AccountScreen onBack={noop} deps={deps('anonymous', { link })} />)

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'Reader@Example.com')
      await userEvent.click(screen.getByRole('button', { name: '登録する' }))

      expect(link).toHaveBeenCalledWith('Reader@Example.com')
      expect(await screen.findByText('メールを送りました')).toBeInTheDocument()
    })

    it('形が崩れているうちは押させない', async () => {
      render(() => <AccountScreen onBack={noop} deps={deps('anonymous')} />)

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'reader')

      expect(screen.getByRole('button', { name: '登録する' })).toBeDisabled()
      expect(screen.getByText(/形が正しくありません/)).toBeInTheDocument()
    })

    it('既に使われているメールなら、その理由を出して送信済みにしない', async () => {
      // 他人の本棚に相乗りさせない。サインインへ振り分ける文言を出す
      const link = async () =>
        ({ ok: false, reason: 'taken', message: 'このメールアドレスは既に使われています' }) as const
      render(() => <AccountScreen onBack={noop} deps={deps('anonymous', { link })} />)

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'taken@example.com')
      await userEvent.click(screen.getByRole('button', { name: '登録する' }))

      expect(await screen.findByText(/既に使われています/)).toBeInTheDocument()
      expect(screen.queryByText('メールを送りました')).not.toBeInTheDocument()
    })
  })

  describe('本アカウントのとき', () => {
    it('登録済みのメールとサインアウトを出す', async () => {
      render(() => <AccountScreen onBack={noop} deps={deps('permanent')} />)

      expect(await screen.findByText('reader@example.com')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'サインアウト' })).toBeInTheDocument()
      expect(screen.queryByLabelText('メールアドレス')).not.toBeInTheDocument()
    })

    it('サインアウトしたら本棚を読み直させて帰す', async () => {
      const signOut = vi.fn(async () => {})
      const onBack = vi.fn()
      const onChanged = vi.fn()
      render(() => (
        <AccountScreen onBack={onBack} onChanged={onChanged} deps={deps('permanent', { signOut })} />
      ))

      await userEvent.click(await screen.findByRole('button', { name: 'サインアウト' }))

      expect(signOut).toHaveBeenCalled()
      expect(onChanged).toHaveBeenCalled()
      expect(onBack).toHaveBeenCalled()
    })
  })

  describe('セッションが無いとき', () => {
    it('サインインのリンクを送る', async () => {
      const signIn = vi.fn(async () => ({ ok: true }) as const)
      render(() => <AccountScreen onBack={noop} deps={deps('guest', { signIn })} />)

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'reader@example.com')
      await userEvent.click(screen.getByRole('button', { name: 'リンクを送る' }))

      expect(signIn).toHaveBeenCalledWith('reader@example.com')
      expect(await screen.findByText('メールを送りました')).toBeInTheDocument()
    })

    it('登録されていないメールなら、そう伝える', async () => {
      const signIn = async () =>
        ({ ok: false, reason: 'unknown', message: 'このメールアドレスは登録されていません' }) as const
      render(() => <AccountScreen onBack={noop} deps={deps('guest', { signIn })} />)

      await userEvent.type(await screen.findByLabelText('メールアドレス'), 'nobody@example.com')
      await userEvent.click(screen.getByRole('button', { name: 'リンクを送る' }))

      expect(await screen.findByText(/登録されていません/)).toBeInTheDocument()
    })
  })

  it('戻るで呼び出し元へ帰る', async () => {
    const onBack = vi.fn()
    render(() => <AccountScreen onBack={onBack} deps={deps('anonymous')} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

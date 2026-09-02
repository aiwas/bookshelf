import { describe, expect, it, vi } from 'vitest'
import { currentSession, ensureSession } from './session.ts'

interface FakeSession {
  userId: string
}

const existing: FakeSession = { userId: 'already-signed-in' }
const fresh: FakeSession = { userId: 'newly-anonymous' }

const ok = (session: FakeSession | null) => ({ data: { session }, error: null })
const failed = (message: string) => ({ data: { session: null }, error: { message } })

describe('currentSession', () => {
  it('既にサインインしていればそのセッションを返す', async () => {
    const signInAnonymously = vi.fn()
    const session = await currentSession({
      getSession: async () => ok(existing),
      signInAnonymously,
    })

    expect(session).toBe(existing)
    expect(signInAnonymously).not.toHaveBeenCalled()
  })

  it('サインインしていなければ null を返し、アカウントは作らない', async () => {
    const signInAnonymously = vi.fn()
    const session = await currentSession({
      getSession: async () => ok(null),
      signInAnonymously,
    })

    expect(session).toBeNull()
    expect(signInAnonymously).not.toHaveBeenCalled()
  })

  it('保存されたセッションが壊れていても投げずに null を返す', async () => {
    const signInAnonymously = vi.fn()
    const session = await currentSession({
      getSession: async () => failed('Invalid Refresh Token'),
      signInAnonymously,
    })

    expect(session).toBeNull()
    expect(signInAnonymously).not.toHaveBeenCalled()
  })
})

describe('ensureSession', () => {
  it('既にセッションがあればそれを使う', async () => {
    const signInAnonymously = vi.fn()
    const session = await ensureSession({
      getSession: async () => ok(existing),
      signInAnonymously,
    })

    expect(session).toBe(existing)
    expect(signInAnonymously).not.toHaveBeenCalled()
  })

  it('セッションが無ければ匿名サインインする', async () => {
    const session = await ensureSession({
      getSession: async () => ok(null),
      signInAnonymously: async () => ok(fresh),
    })

    expect(session).toBe(fresh)
  })

  it('保存されたセッションが壊れていても匿名サインインで復帰する', async () => {
    // 端末に残ったトークンが失効している場合など
    const session = await ensureSession({
      getSession: async () => failed('Invalid Refresh Token'),
      signInAnonymously: async () => ok(fresh),
    })

    expect(session).toBe(fresh)
  })

  it('匿名サインインが失敗したら理由を添えて投げる', async () => {
    await expect(
      ensureSession({
        getSession: async () => ok(null),
        // 匿名サインインが無効なプロジェクトはこの文言を返す
        signInAnonymously: async () => failed('Anonymous sign-ins are disabled'),
      }),
    ).rejects.toThrow(/Anonymous sign-ins are disabled/)
  })

  it('成功したのにセッションが無ければ投げる', async () => {
    await expect(
      ensureSession({
        getSession: async () => ok(null),
        signInAnonymously: async () => ok(null),
      }),
    ).rejects.toThrow()
  })
})

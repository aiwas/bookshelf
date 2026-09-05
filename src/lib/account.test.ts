import { describe, expect, it, vi } from 'vitest'
import {
  accountStateOf,
  checkEmail,
  linkEmail,
  normalizeEmail,
  sendSignInLink,
} from './account.ts'

/** 呼ばれた引数を覚えつつ、指定のエラーを返す */
function replies(error: { code?: string; message: string } | null = null) {
  return vi.fn(async (_email: string) => ({ error }))
}

describe('checkEmail', () => {
  it('形が整っていれば ok', () => {
    expect(checkEmail('reader@example.com')).toBe('ok')
    expect(checkEmail('  reader@example.com  ')).toBe('ok')
  })

  it('空のうちは咎めない', () => {
    // 打ちかけを赤くしない。ISBN 欄と同じ考え方
    expect(checkEmail('')).toBe('empty')
    expect(checkEmail('   ')).toBe('empty')
  })

  it('メールとして読めなければ invalid', () => {
    expect(checkEmail('reader')).toBe('invalid')
    expect(checkEmail('reader@')).toBe('invalid')
    expect(checkEmail('reader@example')).toBe('invalid')
    expect(checkEmail('reader example@test.com')).toBe('invalid')
  })
})

describe('normalizeEmail', () => {
  it('前後の空白を落として小文字に揃える', () => {
    expect(normalizeEmail('  Reader@Example.COM ')).toBe('reader@example.com')
  })
})

describe('accountStateOf', () => {
  it('セッションが無ければ guest', () => {
    expect(accountStateOf(null)).toBe('guest')
  })

  it('匿名なら anonymous', () => {
    expect(accountStateOf({ user: { is_anonymous: true, email: null } })).toBe('anonymous')
  })

  it('メールが付いていれば permanent', () => {
    expect(accountStateOf({ user: { is_anonymous: false, email: 'reader@example.com' } })).toBe(
      'permanent',
    )
  })

  it('is_anonymous が無い古いセッションは、メールの有無で決める', () => {
    // 匿名サインインより前に発行されたトークンには claim が無い
    expect(accountStateOf({ user: { email: 'reader@example.com' } })).toBe('permanent')
    expect(accountStateOf({ user: {} })).toBe('anonymous')
  })
})

describe('linkEmail', () => {
  it('整えたメールで問い合わせて、成功を返す', async () => {
    const update = replies()
    expect(await linkEmail('  Reader@Example.com ', update)).toEqual({ ok: true })
    expect(update).toHaveBeenCalledWith('reader@example.com')
  })

  it('形が整っていなければ問い合わせない', async () => {
    const update = replies()
    const result = await linkEmail('reader', update)

    expect(result).toEqual({ ok: false, reason: 'invalid', message: expect.any(String) })
    expect(update).not.toHaveBeenCalled()
  })

  it('すでに使われているメールは、サインインへ振り分けられるように分けて返す', async () => {
    // 他人の本棚に相乗りさせないため、ここで昇格を止める
    const taken = { code: 'email_exists', message: 'A user with this email already exists' }
    expect(await linkEmail('reader@example.com', replies(taken))).toEqual({
      ok: false,
      reason: 'taken',
      message: expect.any(String),
    })
  })

  it('コードが無くても文面で既存メールと分かる', async () => {
    const taken = { message: 'A user with this email address has already been registered' }
    expect((await linkEmail('reader@example.com', replies(taken))).ok).toBe(false)
    expect(await linkEmail('reader@example.com', replies(taken))).toMatchObject({
      reason: 'taken',
    })
  })

  it('それ以外の失敗は理由をそのまま持って返す', async () => {
    const broken = { code: 'over_email_send_rate_limit', message: 'rate limit exceeded' }
    expect(await linkEmail('reader@example.com', replies(broken))).toEqual({
      ok: false,
      reason: 'failed',
      message: expect.stringContaining('rate limit exceeded'),
    })
  })
})

describe('sendSignInLink', () => {
  it('整えたメールで問い合わせて、成功を返す', async () => {
    const send = replies()
    expect(await sendSignInLink(' Reader@Example.com ', send)).toEqual({ ok: true })
    expect(send).toHaveBeenCalledWith('reader@example.com')
  })

  it('登録されていないメールは、そうと分かる形で返す', async () => {
    // 新規ユーザーを作らせない設定にしてあるので、未登録はエラーで返る
    const unknown = { code: 'otp_disabled', message: 'Signups not allowed for otp' }
    expect(await sendSignInLink('nobody@example.com', replies(unknown))).toEqual({
      ok: false,
      reason: 'unknown',
      message: expect.any(String),
    })
  })

  it('形が整っていなければ問い合わせない', async () => {
    const send = replies()
    expect((await sendSignInLink('', send)).ok).toBe(false)
    expect(send).not.toHaveBeenCalled()
  })
})

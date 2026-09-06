import { describe, expect, it } from 'vitest'
import { matchesBasicAuth, readBasicCredentials } from './basicAuth.ts'

/** ブラウザが組み立てるのと同じ形のヘッダを作る */
function header(user: string, password: string): string {
  const bytes = new TextEncoder().encode(`${user}:${password}`)
  return `Basic ${btoa(String.fromCharCode(...bytes))}`
}

describe('readBasicCredentials', () => {
  it('user と password を取り出す', () => {
    expect(readBasicCredentials(header('yuka', 'hiraku'))).toEqual({
      user: 'yuka',
      password: 'hiraku',
    })
  })

  it('scheme の大小は問わない', () => {
    // RFC 7617 の scheme は大小を区別しない
    const encoded = header('yuka', 'hiraku').slice('Basic '.length)
    expect(readBasicCredentials(`basic ${encoded}`)).toEqual({
      user: 'yuka',
      password: 'hiraku',
    })
  })

  it('password の中の : は残す', () => {
    // 区切りは最初の : だけ。ここで全部割ると、記号を含む合言葉が通らない
    expect(readBasicCredentials(header('yuka', 'a:b:c'))).toEqual({
      user: 'yuka',
      password: 'a:b:c',
    })
  })

  it('ASCII の外も読める', () => {
    // charset="UTF-8" を宣言する以上、こちらも UTF-8 として解く。
    // atob の結果をそのまま使うと1文字が別の字に化ける
    expect(readBasicCredentials(header('ゆか', 'ひらく'))).toEqual({
      user: 'ゆか',
      password: 'ひらく',
    })
  })

  it('形が違えば null', () => {
    expect(readBasicCredentials(null)).toBeNull()
    expect(readBasicCredentials('')).toBeNull()
    // scheme 違い。Bearer を Basic として解こうとしない
    expect(readBasicCredentials('Bearer abcdef')).toBeNull()
    // base64 として読めない
    expect(readBasicCredentials('Basic !!!!')).toBeNull()
    // : が無く、user と password に分けられない
    expect(readBasicCredentials(`Basic ${btoa('yuka')}`)).toBeNull()
  })
})

describe('matchesBasicAuth', () => {
  const expected = { user: 'yuka', password: 'hiraku' }

  it('両方合っていれば通す', () => {
    expect(matchesBasicAuth(header('yuka', 'hiraku'), expected)).toBe(true)
  })

  it('片方でも違えば通さない', () => {
    expect(matchesBasicAuth(header('yuka', 'ちがう'), expected)).toBe(false)
    expect(matchesBasicAuth(header('ほか', 'hiraku'), expected)).toBe(false)
  })

  it('ヘッダが無ければ通さない', () => {
    expect(matchesBasicAuth(null, expected)).toBe(false)
  })

  it('空の合言葉は通さない', () => {
    // 環境変数を空で置いたときに、空のまま素通りさせない
    expect(matchesBasicAuth(header('', ''), { user: '', password: '' })).toBe(false)
  })
})

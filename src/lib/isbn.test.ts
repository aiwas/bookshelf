import { describe, expect, it } from 'vitest'
import { isIsbn13 } from './isbn'

describe('isIsbn13', () => {
  it('正しいISBNを通す', () => {
    expect(isIsbn13('9784873119045')).toBe(true)
    expect(isIsbn13('9784274226298')).toBe(true)
  })

  it('チェックディジットが合わない値を弾く', () => {
    // 末尾を1つずらしたもの
    expect(isIsbn13('9784873119046')).toBe(false)
  })

  it('下段の日本図書コードを弾く', () => {
    // 書籍JANの下段。分類と価格を表すコードで、ISBNではない。
    // チェックディジットとしては正しい値を使い、978/979 の判定が
    // 効いていることを確かめる（偶然チェックサムで落ちたのでは意味がない）
    expect(isIsbn13('1920047028005')).toBe(false)
  })

  it('979プレフィックスを通す', () => {
    expect(isIsbn13('9791234567896')).toBe(true)
  })

  it('桁数が13でない値を弾く', () => {
    expect(isIsbn13('978487311904')).toBe(false)
    expect(isIsbn13('97848731190450')).toBe(false)
    expect(isIsbn13('')).toBe(false)
  })

  it('数字以外を含む値を弾く', () => {
    expect(isIsbn13('978-4-87311-904-5')).toBe(false)
    expect(isIsbn13('97848731190４5')).toBe(false)
  })
})

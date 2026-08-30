import { describe, expect, it } from 'vitest'
import { isIsbn13, toIsbn13 } from './isbn.ts'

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

describe('toIsbn13', () => {
  it('ISBN-13 はそのまま返す', () => {
    expect(toIsbn13('9784873115658')).toBe('9784873115658')
  })

  it('ハイフンと空白を落とす', () => {
    expect(toIsbn13('978-4-87311-565-8')).toBe('9784873115658')
    expect(toIsbn13(' 978 4 87311 565 8 ')).toBe('9784873115658')
  })

  it('ISBN-10 を13桁に変換する', () => {
    // リーダブルコード。2007年以前の本はこの形で刷られている
    expect(toIsbn13('4873115655')).toBe('9784873115658')
    expect(toIsbn13('4-87311-565-5')).toBe('9784873115658')
  })

  it('チェックディジットが X の ISBN-10 を扱う', () => {
    expect(toIsbn13('123456789X')).toBe('9781234567897')
    expect(toIsbn13('123456789x')).toBe('9781234567897')
  })

  it('チェックディジットが合わない ISBN-10 を弾く', () => {
    expect(toIsbn13('4873115654')).toBeNull()
  })

  it('チェックディジットが合わない ISBN-13 を弾く', () => {
    expect(toIsbn13('9784873115659')).toBeNull()
  })

  it('下段の日本図書コードを弾く', () => {
    expect(toIsbn13('1920047028005')).toBeNull()
  })

  it('桁数が合わない値を弾く', () => {
    expect(toIsbn13('')).toBeNull()
    expect(toIsbn13('487311565')).toBeNull()
    expect(toIsbn13('12345678901234')).toBeNull()
  })

  it('数字以外を含む値を弾く', () => {
    expect(toIsbn13('48731156５5')).toBeNull()
    expect(toIsbn13('ISBN4873115655')).toBeNull()
  })

  it('X が末尾以外にある値を弾く', () => {
    expect(toIsbn13('X873115655')).toBeNull()
  })
})

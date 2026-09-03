import { describe, expect, it } from 'vitest'
import { checkIsbnInput } from './isbnInput.ts'

describe('checkIsbnInput', () => {
  it('何も入っていなければ empty', () => {
    expect(checkIsbnInput('')).toEqual({ state: 'empty', isbn13: null })
    expect(checkIsbnInput('  -  ')).toEqual({ state: 'empty', isbn13: null })
  })

  it('打ちかけの間は incomplete。まだ間違いとは言わない', () => {
    expect(checkIsbnInput('978').state).toBe('incomplete')
    expect(checkIsbnInput('97848731158').state).toBe('incomplete')
  })

  it('13桁が揃ってチェックディジットも合えば ok', () => {
    expect(checkIsbnInput('9784873115894')).toEqual({
      state: 'ok',
      isbn13: '9784873115894',
    })
  })

  it('13桁あってもチェックディジットが違えば invalid', () => {
    expect(checkIsbnInput('9784873115890').state).toBe('invalid')
  })

  it('ISBN-10 は13桁に直して ok', () => {
    // 4873115655 は 9784873115658 と同じ本
    expect(checkIsbnInput('4873115655')).toEqual({
      state: 'ok',
      isbn13: '9784873115658',
    })
  })

  it('末尾が X の ISBN-10 も受け取る', () => {
    expect(checkIsbnInput('071344391X')).toEqual({
      state: 'ok',
      isbn13: '9780713443912',
    })
  })

  it('ハイフンと空白は無視する', () => {
    expect(checkIsbnInput('978-4-87311-589-4 ')).toEqual({
      state: 'ok',
      isbn13: '9784873115894',
    })
  })

  it('数字でないものが混ざれば invalid', () => {
    expect(checkIsbnInput('97848a3115894').state).toBe('invalid')
  })

  it('13桁を超えたら invalid', () => {
    expect(checkIsbnInput('97848731158941').state).toBe('invalid')
  })
})

import { toIsbn13 } from './isbn.ts'

/**
 * 手で打っている途中の ISBN の状態。
 *
 * incomplete と invalid を分けているのは、打ちかけの数字を「間違い」として
 * 赤く出さないため。桁が揃うまでは何も言わない。
 */
export type IsbnInputState = 'empty' | 'incomplete' | 'invalid' | 'ok'

export interface IsbnInputCheck {
  state: IsbnInputState
  /** state が ok のときだけ入る。ISBN-10 で打たれても13桁に直したもの */
  isbn13: string | null
}

/** ISBN として意味のある文字。末尾の X は ISBN-10 のチェックディジット */
const ALLOWED = /^[0-9]*X?$/

/** 桁が揃う可能性のある長さ。ISBN-10 と ISBN-13 の2つ */
const COMPLETE_LENGTHS = [10, 13]

export function checkIsbnInput(raw: string): IsbnInputCheck {
  const value = raw.replace(/[\s-]/g, '').toUpperCase()

  if (value === '') return { state: 'empty', isbn13: null }
  if (!ALLOWED.test(value)) return { state: 'invalid', isbn13: null }
  if (value.length > 13) return { state: 'invalid', isbn13: null }

  if (!COMPLETE_LENGTHS.includes(value.length)) {
    return { state: 'incomplete', isbn13: null }
  }

  const isbn13 = toIsbn13(value)
  return isbn13 === null
    ? { state: 'invalid', isbn13: null }
    : { state: 'ok', isbn13 }
}

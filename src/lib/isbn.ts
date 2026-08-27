/** 12桁の本体から EAN-13 のチェックディジットを求める */
function checkDigitFor(body12: string): string {
  let sum = 0
  for (let i = 0; i < 12; i++) {
    sum += Number(body12[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return String((10 - (sum % 10)) % 10)
}

/**
 * 読み取った値が書籍のISBNかどうか。
 *
 * 日本の本は裏表紙に2段のバーコードが並んでおり、上段が 978/979 で始まる
 * ISBN、下段が 192 で始まる日本図書コード（分類と価格）。カメラを向けると
 * 下段も一緒に読めてしまうため、プレフィックスとチェックディジットの
 * 両方で絞り込む。
 */
export function isIsbn13(value: string): boolean {
  if (!/^\d{13}$/.test(value)) return false
  if (!/^97[89]/.test(value)) return false
  return checkDigitFor(value.slice(0, 12)) === value[12]
}

/** ISBN-10 のチェックディジットが正しいか。末尾の X は 10 を表す */
function hasValidIsbn10CheckDigit(value: string): boolean {
  let sum = 0
  for (let i = 0; i < 9; i++) {
    sum += Number(value[i]) * (10 - i)
  }
  const last = value[9]
  sum += last === 'X' ? 10 : Number(last)
  return sum % 11 === 0
}

/**
 * 入力された文字列を ISBN-13 に揃える。ISBNとして読めなければ null。
 *
 * 手入力とISBN-10時代（2007年以前）の本のための入口。ハイフンや空白は
 * 落とし、ISBN-10 は 978 を足して13桁に変換する。
 */
export function toIsbn13(input: string): string | null {
  const value = input.replace(/[\s-]/g, '').toUpperCase()

  if (/^\d{13}$/.test(value)) {
    return isIsbn13(value) ? value : null
  }

  if (/^\d{9}[\dX]$/.test(value)) {
    if (!hasValidIsbn10CheckDigit(value)) return null
    const body = `978${value.slice(0, 9)}`
    return body + checkDigitFor(body)
  }

  return null
}

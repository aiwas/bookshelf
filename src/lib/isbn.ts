/** EAN-13 のチェックディジットが正しいか */
function hasValidCheckDigit(value: string): boolean {
  let sum = 0
  for (let i = 0; i < 12; i++) {
    sum += Number(value[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return (10 - (sum % 10)) % 10 === Number(value[12])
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
  return hasValidCheckDigit(value)
}

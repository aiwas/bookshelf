export interface Rect {
  sx: number
  sy: number
  sw: number
  sh: number
}

/**
 * 映像の中央から、横幅いっぱい・高さ heightRatio の帯を切り出す矩形。
 *
 * 毎フレーム全面をデコーダに渡すと iPhone が発熱して処理も落ちるため、
 * バーコードが写る中央の帯だけを切り出して渡す。
 */
export function centerBand(width: number, height: number, heightRatio = 0.34): Rect {
  if (width <= 0 || height <= 0) return { sx: 0, sy: 0, sw: 0, sh: 0 }

  const ratio = Math.min(Math.max(heightRatio, 1 / height), 1)
  const sh = Math.max(1, Math.round(height * ratio))
  const sy = Math.floor((height - sh) / 2)

  return { sx: 0, sy, sw: width, sh }
}

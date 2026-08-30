import { describe, expect, it } from 'vitest'
import { centerBand } from './roi.ts'

describe('centerBand', () => {
  it('映像の中央に帯を置く', () => {
    expect(centerBand(1280, 720, 0.5)).toEqual({ sx: 0, sy: 180, sw: 1280, sh: 360 })
  })

  it('高さ比率が矩形に反映される', () => {
    expect(centerBand(1000, 1000, 0.2).sh).toBe(200)
    expect(centerBand(1000, 1000, 0.8).sh).toBe(800)
  })

  it('比率が1なら全面を返す', () => {
    expect(centerBand(640, 480, 1)).toEqual({ sx: 0, sy: 0, sw: 640, sh: 480 })
  })

  it('比率が範囲外でも映像内に収まる', () => {
    const wide = centerBand(640, 480, 5)
    expect(wide).toEqual({ sx: 0, sy: 0, sw: 640, sh: 480 })

    const tiny = centerBand(640, 480, -1)
    expect(tiny.sy).toBeGreaterThanOrEqual(0)
    expect(tiny.sh).toBeGreaterThan(0)
    expect(tiny.sy + tiny.sh).toBeLessThanOrEqual(480)
  })

  it('端数が出ても整数を返す', () => {
    const r = centerBand(641, 481, 0.33)
    expect(Number.isInteger(r.sy)).toBe(true)
    expect(Number.isInteger(r.sh)).toBe(true)
    expect(r.sy + r.sh).toBeLessThanOrEqual(481)
  })

  it('映像サイズが未確定なら空の矩形を返す', () => {
    expect(centerBand(0, 0)).toEqual({ sx: 0, sy: 0, sw: 0, sh: 0 })
  })
})

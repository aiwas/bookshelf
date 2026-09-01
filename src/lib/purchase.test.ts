import { describe, expect, it, vi } from 'vitest'
import { findPurchaseUrl } from './purchase.ts'

const ISBN = '9784873115658'
const URL_FOR_ISBN = `https://www.maruzenjunkudo.co.jp/products/${ISBN}`

describe('findPurchaseUrl', () => {
  it('取扱があれば商品ページのURLを返す', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 200 }))
    expect(await findPurchaseUrl(ISBN, fetchSpy)).toBe(URL_FOR_ISBN)
  })

  it('HEAD で問い合わせる', async () => {
    // 取扱が無いISBNに GET を投げると応答に30秒近くかかる。
    // HEAD なら同じ404が1秒未満で返る
    const fetchSpy = vi.fn(async () => new Response(null, { status: 200 }))
    await findPurchaseUrl(ISBN, fetchSpy)

    expect(fetchSpy).toHaveBeenCalledWith(URL_FOR_ISBN, expect.objectContaining({ method: 'HEAD' }))
  })

  it('取扱が無ければ null', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 404 }))
    expect(await findPurchaseUrl(ISBN, fetchSpy)).toBeNull()
  })

  it('相手が不調でも null を返して落ちない', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 503 }))
    expect(await findPurchaseUrl(ISBN, fetchSpy)).toBeNull()
  })

  it('通信そのものが失敗しても null を返す', async () => {
    // 購入リンクは付加情報なので、ここで例外を投げて書誌の保存ごと
    // 巻き添えにしてはいけない
    const fetchSpy = vi.fn(async () => {
      throw new Error('network unreachable')
    })
    expect(await findPurchaseUrl(ISBN, fetchSpy)).toBeNull()
  })
})

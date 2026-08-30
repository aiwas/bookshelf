import { describe, expect, it } from 'vitest'
import { createScanner } from './scanner.ts'

const TS = '9784873119045' // プログラミングTypeScript
const DP = '9784274226298' // 達人プログラマー
const LOWER = '1920047028005' // 下段の日本図書コード

/** 呼ばれるたびに次のフレームの読み取り結果を返すフェイクデコーダ */
function fakeDecoder(frames: readonly string[][]) {
  let i = 0
  return () => Promise.resolve(frames[i++] ?? [])
}

/** frames を順に流し込み、確定したISBNを平坦化して返す */
async function run(frames: readonly string[][], votesToConfirm?: number) {
  const scanner = createScanner({ decode: fakeDecoder(frames), votesToConfirm })
  const confirmed: string[] = []
  for (let i = 0; i < frames.length; i++) {
    confirmed.push(...(await scanner.scan(null)))
  }
  return { confirmed, scanner }
}

describe('createScanner', () => {
  it('上下2段が両方読めたとき、ISBNだけを選ぶ', async () => {
    const { confirmed } = await run([
      [TS, LOWER],
      [LOWER, TS],
    ])
    expect(confirmed).toEqual([TS])
  })

  it('1フレームだけでは確定しない', async () => {
    const { confirmed } = await run([[TS]])
    expect(confirmed).toEqual([])
  })

  it('同じ値が2フレーム続いたら確定する', async () => {
    const { confirmed } = await run([[TS], [TS]])
    expect(confirmed).toEqual([TS])
  })

  it('連続しなければ確定しない', async () => {
    const { confirmed } = await run([[TS], [], [TS]])
    expect(confirmed).toEqual([])
  })

  it('確定済みの本を再度読んでも二重に登録しない', async () => {
    const { confirmed } = await run([[TS], [TS], [TS], [TS]])
    expect(confirmed).toEqual([TS])
  })

  it('チェックディジットが合わない誤読は何度出ても確定しない', async () => {
    const { confirmed } = await run([['9784873119046'], ['9784873119046']])
    expect(confirmed).toEqual([])
  })

  it('1フレームに2冊写っていれば両方確定する', async () => {
    const { confirmed } = await run([
      [TS, DP],
      [DP, TS],
    ])
    expect(confirmed.slice().sort()).toEqual([DP, TS].sort())
  })

  it('確定に必要な票数を変えられる', async () => {
    expect((await run([[TS], [TS]], 3)).confirmed).toEqual([])
    expect((await run([[TS], [TS], [TS]], 3)).confirmed).toEqual([TS])
  })

  it('確定済みの一覧を読み取り順に保持する', async () => {
    const { scanner } = await run([[TS], [TS], [DP], [DP]])
    expect(scanner.confirmed()).toEqual([TS, DP])
  })

  it('reset で確定済みも投票もすべて消える', async () => {
    const { scanner } = await run([[TS], [TS]])
    scanner.reset()
    expect(scanner.confirmed()).toEqual([])
  })
})

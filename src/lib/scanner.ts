import { isIsbn13 } from './isbn.ts'

/** 1フレームを受け取り、読み取れたコードを返すデコーダ */
export type Decode<TFrame> = (frame: TFrame) => Promise<readonly string[]>

export interface ScannerOptions<TFrame> {
  decode: Decode<TFrame>
  /** 確定に必要な連続フレーム数。既定は2 */
  votesToConfirm?: number
}

export interface Scanner<TFrame> {
  /** 1フレーム処理し、今回新たに確定したISBNを返す */
  scan(frame: TFrame): Promise<string[]>
  /** これまでに確定したISBNを読み取り順に返す */
  confirmed(): string[]
  reset(): void
}

/**
 * カメラを知らないスキャナ。
 *
 * デコーダを外から渡す形にしてあるので、本番は barcode-detector、テストでは
 * 固定値を返すフェイクを注入できる。連続スキャンの品質を決めるのは以下の
 * 3つの振る舞いで、いずれもカメラなしで検証できる。
 *
 *   - 上下2段が読めたときISBNだけを選ぶ
 *   - 同じ値が連続で votesToConfirm 回出るまで確定しない
 *   - 確定済みの本を再度読んでも二重に登録しない
 */
export function createScanner<TFrame>(options: ScannerOptions<TFrame>): Scanner<TFrame> {
  const votesToConfirm = options.votesToConfirm ?? 2

  /** 連続して見えている値と、その連続回数 */
  let votes = new Map<string, number>()
  /** 確定済み。Set は挿入順を保つので読み取り順の一覧としても使える */
  let confirmed = new Set<string>()

  return {
    async scan(frame) {
      const values = await options.decode(frame)

      // このフレームに写っている値だけを次の投票に持ち越す。
      // 姿を消した値の票が消えることで「連続して」という条件が成立する
      const next = new Map<string, number>()
      const justConfirmed: string[] = []

      for (const value of values) {
        if (!isIsbn13(value)) continue
        if (confirmed.has(value)) continue
        if (next.has(value)) continue // 同一フレーム内の重複は1票

        const count = (votes.get(value) ?? 0) + 1
        if (count >= votesToConfirm) {
          confirmed.add(value)
          justConfirmed.push(value)
        } else {
          next.set(value, count)
        }
      }

      votes = next
      return justConfirmed
    },

    confirmed() {
      return [...confirmed]
    },

    reset() {
      votes = new Map()
      confirmed = new Set()
    },
  }
}

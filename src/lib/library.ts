/**
 * 本棚そのものを扱う部分。
 *
 * 1アカウントに複数の本棚を持てる。最初の1つは auth.users のトリガが作るので、
 * 使い始めるまでの手順は増えない。2つ目以降を作れるのは、メールを登録した
 * 本アカウントだけ（DB 側の create_library() が同じ条件で弾く）。
 *
 * どの本棚を開いているかは端末ごとに覚える。家のタブレットと自分のスマホで
 * 違う棚を開いたままにできるほうが都合がよく、サーバに持たせるより
 * 書き込みも1回少ない。
 */
import type { AccountState } from './account.ts'

/** 本棚1つ。冊数は切り替えの一覧に出す */
export interface Library {
  id: string
  name: string
  createdAt: string
  count: number
}

/**
 * libraries の行。items は PostgREST の埋め込み集計で、
 * `items(count)` と書くと [{ count: 3 }] の形で付いてくる
 */
export interface LibraryRow {
  id: string
  name: string
  created_at: string
  items?: { count: number }[] | null
}

/**
 * 行を画面で使う形にする。
 *
 * 作成順に並べる。最初に作られた本棚が常に先頭に来るので、既定の1つは
 * 位置が変わらない。同じ時刻に作られた場合だけ id で並べて、読み込む
 * たびに順番が入れ替わるのを防ぐ。
 */
export function toLibraries(rows: readonly LibraryRow[]): Library[] {
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      // 集計が付いてこなかったときは0冊として扱う。数えられなかったことと
      // 0冊であることは違うが、ここで分けても見せ方は変わらない
      count: row.items?.[0]?.count ?? 0,
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

/**
 * いま開く本棚を決める。
 *
 * 覚えている本棚が消えていることがある（別の端末で削除した、匿名の本棚が
 * 後始末された）。そのときは黙って先頭に落とす。空白を見せる理由が無い。
 */
export function pickActive(
  libraries: readonly Library[],
  storedId: string | null,
): Library | null {
  if (libraries.length === 0) return null
  return libraries.find((library) => library.id === storedId) ?? libraries[0]
}

/** DB 側の libraries_name_length と対で維持する */
export const MAX_LIBRARY_NAME = 40

export type LibraryNameCheck = 'empty' | 'too-long' | 'ok'

/** 打ちかけを咎めないため、空は too-long と分けている */
export function checkLibraryName(raw: string): LibraryNameCheck {
  const name = normalizeLibraryName(raw)
  if (name === '') return 'empty'
  return [...name].length > MAX_LIBRARY_NAME ? 'too-long' : 'ok'
}

/** 前後の空白は名前の一部ではない。DB 側も btrim してから入れる */
export function normalizeLibraryName(raw: string): string {
  return raw.trim()
}

/**
 * 本棚を増やせる状態か。
 *
 * 匿名アカウントの本棚はこのブラウザの保存領域にしか紐づかず、使わないまま
 * 置くと後始末の対象になる。そこに複数の本棚をぶら下げさせない。
 * 判定は DB の create_library() も持っているので、ここは見せ方のためだけ。
 */
export function canCreateLibrary(state: AccountState): boolean {
  return state === 'permanent'
}

/** localStorage のうち、ここで使う分だけ。テストではフェイクを渡す */
export interface LibraryStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const ACTIVE_KEY = 'bookshelf.active-library'

/**
 * 最後に開いた本棚の id。
 *
 * プライベートブラウズや保存を切っている端末では読み書きそのものが例外を
 * 投げる。覚えられないだけで本棚は開けるべきなので、捕まえて既定に倒す。
 */
export function readActiveLibraryId(storage: LibraryStorage): string | null {
  try {
    return storage.getItem(ACTIVE_KEY)
  } catch {
    return null
  }
}

export function writeActiveLibraryId(storage: LibraryStorage, id: string): void {
  try {
    storage.setItem(ACTIVE_KEY, id)
  } catch {
    // 覚えられないだけ。次に開いたときは先頭の本棚に落ちる
  }
}

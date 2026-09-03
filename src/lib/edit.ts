import { MAX_RATING } from './shelfView.ts'
import type { ShelfEntry, ShelfStatus } from './shelf.ts'

/**
 * 詳細画面で編集できる項目。
 *
 * 未記入を null ではなく空文字で持つのは、入力欄にそのまま渡せるようにするため。
 * DB へ送るときに null へ戻す。
 */
export interface ItemEdits {
  status: ShelfStatus
  rating: number | null
  memo: string
  location: string
}

/** DB に送る形。編集していない列には触れない */
export interface ItemPatch {
  status: ShelfStatus
  rating: number | null
  memo: string | null
  location: string | null
}

/** いま保存されている値を、編集用の形にして取り出す */
export function editsOf(entry: ShelfEntry): ItemEdits {
  return {
    status: entry.status,
    rating: entry.rating,
    memo: entry.memo ?? '',
    location: entry.location ?? '',
  }
}

/** 空白しか無い欄は「未記入」として扱う */
function trimmedOrNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * 編集した内容を DB に送れる形に整える。
 *
 * 評価は 1〜5 の check 制約が付いているので、範囲の外なら付いていないものと
 * して落とす。そのまま送ると保存そのものが失敗して、他の項目まで巻き添えになる。
 */
export function toItemPatch(edits: ItemEdits): ItemPatch {
  const rating =
    edits.rating !== null && edits.rating >= 1 && edits.rating <= MAX_RATING
      ? edits.rating
      : null

  return {
    status: edits.status,
    rating,
    memo: trimmedOrNull(edits.memo),
    location: trimmedOrNull(edits.location),
  }
}

/**
 * 保存すべき違いがあるか。
 *
 * 整えたあとの形で比べるので、前後に空白を足しただけでは変更とみなさない。
 * 保存ボタンの出し分けに使う。
 */
export function hasChanges(entry: ShelfEntry, edits: ItemEdits): boolean {
  const before = toItemPatch(editsOf(entry))
  const after = toItemPatch(edits)

  return (
    before.status !== after.status ||
    before.rating !== after.rating ||
    before.memo !== after.memo ||
    before.location !== after.location
  )
}

export interface UpdateDeps {
  update: (itemId: string, patch: ItemPatch) => Promise<{ error: { message: string } | null }>
}

export async function saveItem(
  itemId: string,
  edits: ItemEdits,
  deps: UpdateDeps,
): Promise<ItemPatch> {
  const patch = toItemPatch(edits)
  const { error } = await deps.update(itemId, patch)
  if (error !== null) throw new Error(`保存できませんでした: ${error.message}`)
  return patch
}

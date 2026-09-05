import { For, Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import { listDeps, myLibraryId } from './lib/api.ts'
import type { ShelfEntry, ShelfStatus } from './lib/shelf.ts'
import { SHELF_STATUSES, listShelf } from './lib/shelf.ts'
import type { StatusFilter } from './lib/shelfView.ts'
import {
  STATUS_LABELS,
  countByStatus,
  coverSourceFor,
  coverTint,
  filterShelf,
} from './lib/shelfView.ts'
import { getSupabase, isSignedIn } from './lib/supabase.ts'

export interface ShelfDeps {
  list(): Promise<ShelfEntry[]>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseShelfDeps(): ShelfDeps {
  return {
    list: async () => {
      // まだ一度も登録していない人には本棚そのものが無い。ここで
      // アカウントを作らせず、空の本棚として見せる
      if (!(await isSignedIn())) return []

      const client = getSupabase()
      const libraryId = await myLibraryId(client)
      if (libraryId === null) return []

      return await listShelf(listDeps(client, libraryId))
    },
  }
}

const CHIPS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  ...SHELF_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
]

/**
 * 本棚に並ぶ1冊。
 *
 * 棚を表紙だけで埋める。書影がある本は書名も著者も表紙そのものに書いて
 * あるので、下に文字を重ねない。書影が取れない本（供給元に無い、通信の
 * 失敗）だけ、書名と著者を刷ったタイルで代わりにする。
 */
function BookCard(props: { entry: ShelfEntry; onOpen: (entry: ShelfEntry) => void }) {
  const [failed, setFailed] = createSignal(false)
  const book = () => props.entry.book
  const cover = () => (failed() ? null : coverSourceFor(book()))

  return (
    <li>
      <button type="button" class="card" onClick={() => props.onOpen(props.entry)}>
        <div class="cover" style={{ background: coverTint(book().title) }}>
          <Show
            when={cover()}
            fallback={
              <span class="cover-text">
                <span class="cover-title">{book().title}</span>
                <Show when={book().authors.length > 0}>
                  <span class="cover-author">{book().authors.join(' / ')}</span>
                </Show>
              </span>
            }
          >
            {(url) => (
              <img
                class="cover-img"
                src={url()}
                alt={book().title}
                loading="lazy"
                onError={() => setFailed(true)}
              />
            )}
          </Show>
        </div>
      </button>
    </li>
  )
}

/** 飾りのバーコード。太さの並びに意味は無い */
const BARS = [2, 4, 2, 6, 3, 2, 5, 2, 3, 6, 2, 4, 2]

/**
 * 1冊も無い本棚。
 *
 * 0冊の棚に検索欄と「すべて 0 / 積読 0 …」の絞り込みを出しても、絞る先が
 * 無い。ここでは棚の道具を全部しまって、次にやることだけを置く。
 *
 * 入口を2つ出すのは、カメラの無い端末のため。手入力への道がスキャン画面の
 * 中にしか無いと、カメラを断った先でしか辿り着けない。
 */
function BlankShelf(props: { onScan: () => void; onManual: () => void }) {
  return (
    <main class="spike">
      <header class="bar">
        {/* まだ棚に何も無いので、ヘッダーの＋は出さない。
            やることは下の2つのボタンに寄せる */}
        <span class="bar-spacer" />
        <span class="bar-title">本棚</span>
        <span class="bar-spacer" />
      </header>

      <div class="blank">
        <div class="barcode" aria-hidden="true">
          <div class="barcode-frame">
            <For each={BARS}>{(width) => <span style={{ width: `${width}px` }} />}</For>
          </div>
          <span class="mono barcode-digits">9 7 8 4 8 7 3 1 1 9 0 4 5</span>
        </div>

        <div class="blank-words">
          <p class="blank-title">まだ1冊も登録されていません</p>
          <p class="blank-note">
            本の裏表紙にあるバーコードを読み取ると、
            <br />
            ここに並んでいきます。
          </p>
        </div>
      </div>

      <footer class="blank-actions">
        <button type="button" class="btn primary" onClick={props.onScan}>
          スキャンをはじめる
        </button>
        <button type="button" class="btn quiet" onClick={props.onManual}>
          ISBNを入力
        </button>
      </footer>
    </main>
  )
}

export interface ShelfScreenProps {
  onScan: () => void
  onManual: () => void
  onOpen: (entry: ShelfEntry) => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: ShelfDeps
}

/**
 * 登録のしかたを選ばせる。
 *
 * ＋から直接スキャンへ飛ばしていたが、それだと手入力はスキャンに失敗した人の
 * 逃げ道にしかならない。バーコードの無い本は最初から手で打つほうが速いので、
 * 2つを同じ高さに並べて先に選ばせる。
 */
function AddSheet(props: { onScan: () => void; onManual: () => void; onClose: () => void }) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') props.onClose()
  }
  document.addEventListener('keydown', onKeyDown)
  onCleanup(() => document.removeEventListener('keydown', onKeyDown))

  return (
    // 背景を押しても閉じる。ボタンの上まで伝わらないよう、中身で止める
    <div class="sheet-back" onClick={props.onClose}>
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-label="本を登録する"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" class="btn primary" onClick={props.onScan}>
          スキャンして登録
        </button>
        <button type="button" class="btn outline" onClick={props.onManual}>
          手動で登録
        </button>
        {/* 背景を押せば閉じるが、それだけでは気づけない */}
        <button type="button" class="linklike sheet-cancel" onClick={props.onClose}>
          やめる
        </button>
      </div>
    </div>
  )
}

export default function ShelfScreen(props: ShelfScreenProps) {
  const [shelf, setShelf] = createSignal<ShelfEntry[]>([])
  const [query, setQuery] = createSignal('')
  const [status, setStatus] = createSignal<StatusFilter>('all')
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal<string>()
  const [adding, setAdding] = createSignal(false)

  const deps = () => props.deps ?? supabaseShelfDeps()

  const counts = createMemo(() => countByStatus(shelf()))
  const shown = createMemo(() => filterShelf(shelf(), { query: query(), status: status() }))

  function countOf(value: StatusFilter): number {
    return value === 'all' ? counts().all : counts()[value as ShelfStatus]
  }

  onMount(async () => {
    try {
      setShelf(await deps().list())
    } catch (cause) {
      setError(String(cause))
    } finally {
      setLoading(false)
    }
  })

  /**
   * 棚そのものが空か。絞り込んだ結果の0件とは区別する。
   * 読み込み中と失敗のときは、まだ空とは言えないので出さない
   */
  const blank = () => !loading() && error() === undefined && shelf().length === 0

  return (
    <Show
      when={!blank()}
      fallback={<BlankShelf onScan={props.onScan} onManual={props.onManual} />}
    >
    <main class="spike">
      <header class="bar">
        <span class="bar-spacer" />
        <span class="bar-title">本棚</span>
        <button
          type="button"
          class="iconbtn"
          aria-label="本を登録する"
          aria-haspopup="dialog"
          aria-expanded={adding()}
          onClick={() => setAdding(true)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </header>

      <Show when={error()}>{(message) => <p class="error">{message()}</p>}</Show>

      <div class="filters">
        <input
          type="search"
          class="search"
          placeholder="書名・著者で絞り込む"
          value={query()}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <div class="chips">
          <For each={CHIPS}>
            {(chip) => (
              <button
                type="button"
                class="chip"
                classList={{ on: status() === chip.value }}
                aria-pressed={status() === chip.value}
                onClick={() => setStatus(chip.value)}
              >
                {chip.label} {countOf(chip.value)}
              </button>
            )}
          </For>
        </div>
      </div>

      <div class="shelf">
        <Show when={!loading()} fallback={<p class="empty">読み込んでいます…</p>}>
          <Show when={shown().length > 0} fallback={<p class="empty">見つかりませんでした</p>}>
            <ul class="grid">
              <For each={shown()}>
                {(item) => <BookCard entry={item} onOpen={props.onOpen} />}
              </For>
            </ul>
          </Show>
        </Show>
      </div>

      <Show when={adding()}>
        <AddSheet
          onScan={props.onScan}
          onManual={props.onManual}
          onClose={() => setAdding(false)}
        />
      </Show>
    </main>
    </Show>
  )
}

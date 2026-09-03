import { For, Show, createMemo, createSignal, onMount } from 'solid-js'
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

export interface ShelfScreenProps {
  onScan: () => void
  onOpen: (entry: ShelfEntry) => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: ShelfDeps
}

export default function ShelfScreen(props: ShelfScreenProps) {
  const [shelf, setShelf] = createSignal<ShelfEntry[]>([])
  const [query, setQuery] = createSignal('')
  const [status, setStatus] = createSignal<StatusFilter>('all')
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal<string>()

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

  return (
    <main class="spike">
      <header class="bar">
        <span class="bar-spacer" />
        <span class="bar-title">本棚</span>
        <button type="button" class="iconbtn" aria-label="スキャンする" onClick={props.onScan}>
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
          <Show
            when={shown().length > 0}
            fallback={
              <p class="empty">
                {shelf().length === 0
                  ? 'まだ1冊も登録されていません。右上の＋から読み取ってください'
                  : '見つかりませんでした'}
              </p>
            }
          >
            <ul class="grid">
              <For each={shown()}>
                {(item) => <BookCard entry={item} onOpen={props.onOpen} />}
              </For>
            </ul>
          </Show>
        </Show>
      </div>
    </main>
  )
}

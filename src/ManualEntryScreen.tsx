import { For, Show, createMemo, createSignal } from 'solid-js'
import { searchDeps } from './lib/api.ts'
import type { Book } from './lib/book.ts'
import { checkIsbnInput } from './lib/isbnInput.ts'
import type { SearchDeps } from './lib/search.ts'
import { toSearchQuery } from './lib/search.ts'
import { coverTint } from './lib/shelfView.ts'
import { getSupabase } from './lib/supabase.ts'

export interface ManualEntryScreenProps {
  /** 13桁に直した ISBN を渡す */
  onSubmit: (isbn13: string) => void
  onBack: () => void
  deps?: SearchDeps
}

/** 本番の依存。書名の照会は Edge Function に投げる */
export function supabaseSearchDeps(): SearchDeps {
  return searchDeps(getSupabase())
}

/** 探している最中かどうか。結果が無いのと探していないのを区別する */
type Phase = 'idle' | 'searching' | 'done' | 'failed'

/**
 * ISBN を手で打って1冊登録する。
 *
 * バーコードが読めない本（表紙が傷んでいる、カバーが無い、ISBN-10 時代の本）と、
 * カメラの無い端末のための入口。書誌の照会と追加は一括登録の画面がそのまま
 * 引き受けるので、ここは ISBN を確定させるところまでを受け持つ。
 *
 * ISBN が手元に無い本のために書名でも探せる。ただし出口は増やさない。
 * 候補を選ぶと ISBN 欄が埋まるだけで、追加の口は「この本を追加」ひとつ。
 */
export default function ManualEntryScreen(props: ManualEntryScreenProps) {
  const [raw, setRaw] = createSignal('')
  const check = createMemo(() => checkIsbnInput(raw()))

  const [title, setTitle] = createSignal('')
  const [hits, setHits] = createSignal<Book[]>([])
  const [phase, setPhase] = createSignal<Phase>('idle')
  const canSearch = createMemo(() => toSearchQuery(title()) !== null)

  const deps = () => props.deps ?? supabaseSearchDeps()

  // 遅い応答が後から届いても、新しい検索の結果を上書きしないようにする。
  // 国会図書館サーチは初めて見るクエリだけ数秒かかることがある
  let latest = 0

  async function search() {
    if (!canSearch()) return

    const mine = ++latest
    setPhase('searching')
    setHits([])
    try {
      const found = await deps().search(title())
      if (mine !== latest) return
      setHits(found)
      setPhase('done')
    } catch (cause) {
      if (mine !== latest) return
      console.warn(cause)
      setPhase('failed')
    }
  }

  function submit(event: Event) {
    event.preventDefault()
    const { isbn13 } = check()
    if (isbn13 !== null) props.onSubmit(isbn13)
  }

  /**
   * 書名の欄で Enter を押されたら検索する。
   *
   * 同じ form に入っているので、素通しすると「この本を追加」が動いてしまう。
   */
  function onTitleKey(event: KeyboardEvent) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void search()
  }

  return (
    <main class="spike">
      <header class="bar">
        <button type="button" class="linklike" onClick={props.onBack}>
          戻る
        </button>
        <span class="bar-title">手動で入力</span>
        <span class="bar-spacer" />
      </header>

      <form class="entry" onSubmit={submit}>
        <label class="entry-label" for="isbn">
          ISBN（13桁）
        </label>
        <input
          id="isbn"
          class="mono entry-input"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          autofocus
          placeholder="9784873115894"
          value={raw()}
          onInput={(event) => setRaw(event.currentTarget.value)}
        />

        {/* 打っている途中は何も言わない。桁が揃ってから初めて可否を出す */}
        <p
          class="entry-note"
          classList={{ ok: check().state === 'ok', bad: check().state === 'invalid' }}
        >
          <Show when={check().state === 'ok'}>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M4 12l5 5L20 6" />
            </svg>
            チェックディジット一致
          </Show>
          <Show when={check().state === 'invalid'}>チェックディジットが合いません</Show>
          <Show when={check().state === 'incomplete'}>
            ISBN-10（10桁）で打っても構いません
          </Show>
        </p>

        <div class="or">
          <span>ISBNがない本は</span>
        </div>

        <label class="entry-label" for="title">
          書名で探す
        </label>
        <div class="lookup">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            id="title"
            class="lookup-input"
            type="search"
            autocomplete="off"
            placeholder="書名の一部を入力"
            value={title()}
            onInput={(event) => setTitle(event.currentTarget.value)}
            onKeyDown={onTitleKey}
          />
          <button
            type="button"
            class="linklike"
            disabled={!canSearch() || phase() === 'searching'}
            onClick={() => void search()}
          >
            探す
          </button>
        </div>

        <p class="entry-note" classList={{ bad: phase() === 'failed' }}>
          <Show when={phase() === 'searching'}>探しています…</Show>
          <Show when={phase() === 'failed'}>
            探せませんでした。少し待ってからもう一度お試しください
          </Show>
          <Show when={phase() === 'done' && hits().length === 0}>
            見つかりませんでした。ISBN で打ってみてください
          </Show>
          <Show when={phase() === 'done' && hits().length > 0}>
            {hits().length}件見つかりました
          </Show>
        </p>

        <ul class="hits">
          <For each={hits()}>
            {(book) => (
              <li>
                <button
                  type="button"
                  class="hit"
                  aria-pressed={check().isbn13 === book.isbn13}
                  onClick={() => setRaw(book.isbn13)}
                >
                  {/* 楽天は書影を添えてくる。国会図書館サーチは持っていないので、
                      その場合は本棚と同じく書名を刷ったタイルで代える */}
                  <span class="hit-cover" style={{ background: coverTint(book.title) }}>
                    <Show
                      when={book.coverUrl}
                      fallback={<span class="hit-cover-text">{book.title}</span>}
                    >
                      {(url) => <img class="hit-img" src={url()} alt="" loading="lazy" />}
                    </Show>
                  </span>
                  <span class="hit-body">
                    <span class="hit-title">{book.title}</span>
                    <Show when={book.authors.length > 0}>
                      <span class="hit-author">{book.authors.join(' / ')}</span>
                    </Show>
                    <span class="hit-meta">
                      {[book.publisher, book.publishedYear].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>

        <footer class="actions">
          <button type="submit" class="btn primary" disabled={check().state !== 'ok'}>
            この本を追加
          </button>
        </footer>
      </form>
    </main>
  )
}

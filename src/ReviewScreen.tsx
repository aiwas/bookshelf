import { For, Show, createSignal, onMount } from 'solid-js'
import { addDeps, myLibraryId, resolveDeps } from './lib/api.ts'
import type { AddResult, ScanResult } from './lib/shelf.ts'
import { addToShelf, resolveScanned } from './lib/shelf.ts'
import { getSupabase, signIn } from './lib/supabase.ts'

export interface ReviewDeps {
  resolve(isbns: readonly string[], onProgress: (done: number) => void): Promise<ScanResult[]>
  add(bookIds: readonly string[]): Promise<AddResult>
}

/**
 * 本番の依存。Supabase を実際に叩く。
 *
 * アカウントを作るのはここ。一括登録に入った時点で本を登録する意思が
 * あるので、この画面に来て初めて匿名サインインする。書誌を引く Edge
 * Function も JWT を要求するため、照会より前に済ませておく。
 */
export function supabaseReviewDeps(): ReviewDeps {
  return {
    resolve: async (isbns, onProgress) => {
      await signIn()
      return await resolveScanned(isbns, resolveDeps(getSupabase(), (done) => onProgress(done)))
    },
    add: async (bookIds) => {
      const client = getSupabase()
      await signIn()

      // サインインすればトリガが本棚を1つ作る。それでも無いなら異常なので、
      // 黙って捨てずに知らせる
      const libraryId = await myLibraryId(client)
      if (libraryId === null) {
        throw new Error('本棚が見つかりませんでした。読み込み直してください')
      }

      return await addToShelf(libraryId, bookIds, addDeps(client))
    },
  }
}

export interface ReviewScreenProps {
  isbns: readonly string[]
  onBack: () => void
  onDone: () => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: ReviewDeps
}

export default function ReviewScreen(props: ReviewScreenProps) {
  const [results, setResults] = createSignal<ScanResult[]>([])
  const [excluded, setExcluded] = createSignal(new Set<string>())
  const [progress, setProgress] = createSignal(0)
  const [resolving, setResolving] = createSignal(true)
  const [saving, setSaving] = createSignal(false)
  const [outcome, setOutcome] = createSignal<AddResult>()
  const [error, setError] = createSignal<string>()

  const deps = () => props.deps ?? supabaseReviewDeps()

  /** 追加する対象。見つかった本のうち、除外されていないもの */
  const selected = () => results().filter((r) => r.book !== null && !excluded().has(r.isbn13))

  function toggle(isbn13: string) {
    setExcluded((prev) => {
      const next = new Set(prev)
      if (next.has(isbn13)) next.delete(isbn13)
      else next.add(isbn13)
      return next
    })
  }

  onMount(async () => {
    try {
      setResults(await deps().resolve(props.isbns, setProgress))
    } catch (cause) {
      setError(String(cause))
    } finally {
      setResolving(false)
    }
  })

  async function save() {
    setSaving(true)
    setError(undefined)
    try {
      setOutcome(await deps().add(selected().map((r) => r.book!.id)))
    } catch (cause) {
      setError(String(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <main class="mx-auto flex h-[100dvh] max-w-[480px] flex-col bg-surface">
      <header class="flex h-[52px] flex-none items-center justify-between border-b border-border px-4">
        <button
          type="button"
          class="min-h-11 cursor-pointer py-2 text-[14px] text-accent"
          onClick={props.onBack}
        >
          戻る
        </button>
        <span class="text-[15px] font-bold">一括登録</span>
        <span class="rounded-full bg-accent-weak px-2.5 py-1 font-mono text-[11px] tracking-[0.08em] text-accent">
          {props.isbns.length} 冊
        </span>
      </header>

      <Show when={resolving()}>
        <p class="border-b border-border bg-accent-weak px-4 py-3.5 text-[13px] text-ink-2">
          書誌を照会しています…{' '}
          <span class="font-mono tabular-nums">{progress()}</span> / {props.isbns.length}
        </p>
      </Show>

      <Show when={error()}>
        {(message) => (
          <p class="border-b border-border bg-warn-weak px-4 py-3.5 text-[13px] leading-[1.8] text-warn">
            {message()}
          </p>
        )}
      </Show>

      <Show when={outcome()}>
        {(result) => (
          <div class="border-b border-border bg-accent-weak p-4">
            <p class="text-[15px] font-bold">
              <span class="font-mono tabular-nums">{result().added}</span> 冊を本棚に追加しました
            </p>
            <Show when={result().alreadyOwned > 0}>
              <p class="mt-1.5 text-[13px] text-ink-2">
                <span class="font-mono tabular-nums">{result().alreadyOwned}</span>{' '}
                冊はすでに持っていました
              </p>
            </Show>
            <Show when={result().failed.length > 0}>
              <p class="mt-1.5 text-[13px] text-warn">
                <span class="font-mono tabular-nums">{result().failed.length}</span>{' '}
                冊は追加できませんでした
              </p>
            </Show>
          </div>
        )}
      </Show>

      {/* flex 子要素の既定は min-height: auto で中身のぶん縮まない。
          0 を入れて初めてこの中だけがスクロールする */}
      <ul class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <For each={results()}>
          {(result) => (
            <li
              class="flex items-start gap-3 border-b border-border px-4 py-3"
              classList={{ 'opacity-45': excluded().has(result.isbn13) }}
            >
              <Show
                when={result.book}
                fallback={
                  <div class="flex min-w-0 flex-col gap-[3px]">
                    <div class="text-[14px] leading-[1.5] text-muted">
                      書誌が見つかりませんでした
                    </div>
                    <div class="font-mono text-[11px] tabular-nums text-muted">
                      {result.isbn13}
                    </div>
                    <Show when={result.error}>
                      <div class="text-[12px] text-warn">照会に失敗しました</div>
                    </Show>
                  </div>
                }
              >
                {(book) => (
                  <>
                    <input
                      type="checkbox"
                      class="mt-0.5 size-[22px] flex-none accent-accent"
                      checked={!excluded().has(result.isbn13)}
                      disabled={outcome() !== undefined}
                      onChange={() => toggle(result.isbn13)}
                      aria-label={book().title}
                    />
                    <div class="flex min-w-0 flex-col gap-[3px]">
                      <div class="text-[14px] leading-[1.5] font-bold">{book().title}</div>
                      <Show when={book().authors.length > 0}>
                        <div class="text-[12px] text-ink-2">{book().authors.join(' / ')}</div>
                      </Show>
                      <div class="font-mono text-[11px] tabular-nums text-muted">
                        {result.isbn13}
                      </div>
                    </div>
                  </>
                )}
              </Show>
            </li>
          )}
        </For>
      </ul>

      <footer class="flex flex-none gap-2 border-t border-border px-4 pt-3 pb-[calc(24px+env(safe-area-inset-bottom))]">
        <Show
          when={outcome() === undefined}
          fallback={
            <button
              type="button"
              class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
              onClick={props.onDone}
            >
              スキャンに戻る
            </button>
          }
        >
          <button
            type="button"
            class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
            disabled={resolving() || saving() || selected().length === 0}
            onClick={save}
          >
            {saving() ? '追加しています…' : `${selected().length}冊を本棚に追加`}
          </button>
        </Show>
      </footer>
    </main>
  )
}

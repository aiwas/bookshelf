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
    <main class="spike">
      <header class="bar">
        <button type="button" class="linklike" onClick={props.onBack}>
          戻る
        </button>
        <span class="bar-title">一括登録</span>
        <span class="engine">{props.isbns.length} 冊</span>
      </header>

      <Show when={resolving()}>
        <p class="notice">
          書誌を照会しています… <span class="mono">{progress()}</span> / {props.isbns.length}
        </p>
      </Show>

      <Show when={error()}>{(message) => <p class="error">{message()}</p>}</Show>

      <Show when={outcome()}>
        {(result) => (
          <div class="outcome">
            <p>
              <span class="mono">{result().added}</span> 冊を本棚に追加しました
            </p>
            <Show when={result().alreadyOwned > 0}>
              <p class="sub">
                <span class="mono">{result().alreadyOwned}</span> 冊はすでに持っていました
              </p>
            </Show>
            <Show when={result().failed.length > 0}>
              <p class="sub warnish">
                <span class="mono">{result().failed.length}</span> 冊は追加できませんでした
              </p>
            </Show>
          </div>
        )}
      </Show>

      <ul class="hits">
        <For each={results()}>
          {(result) => (
            <li class="review-row" classList={{ dropped: excluded().has(result.isbn13) }}>
              <Show
                when={result.book}
                fallback={
                  <div class="review-body">
                    <div class="review-title missing">書誌が見つかりませんでした</div>
                    <div class="mono review-isbn">{result.isbn13}</div>
                    <Show when={result.error}>
                      <div class="review-sub warnish">照会に失敗しました</div>
                    </Show>
                  </div>
                }
              >
                {(book) => (
                  <>
                    <input
                      type="checkbox"
                      class="check"
                      checked={!excluded().has(result.isbn13)}
                      disabled={outcome() !== undefined}
                      onChange={() => toggle(result.isbn13)}
                      aria-label={book().title}
                    />
                    <div class="review-body">
                      <div class="review-title">{book().title}</div>
                      <Show when={book().authors.length > 0}>
                        <div class="review-sub">{book().authors.join(' / ')}</div>
                      </Show>
                      <div class="mono review-isbn">{result.isbn13}</div>
                    </div>
                  </>
                )}
              </Show>
            </li>
          )}
        </For>
      </ul>

      <footer class="actions">
        <Show
          when={outcome() === undefined}
          fallback={
            <button type="button" class="btn primary" onClick={props.onDone}>
              スキャンに戻る
            </button>
          }
        >
          <button
            type="button"
            class="btn primary"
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

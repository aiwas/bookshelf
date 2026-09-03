import { For, Show, createSignal } from 'solid-js'
import type { JSX } from 'solid-js'
import type { ItemEdits } from './lib/edit.ts'
import { editsOf, hasChanges, saveItem } from './lib/edit.ts'
import { updateDeps } from './lib/api.ts'
import { SHELF_STATUSES } from './lib/shelf.ts'
import type { ShelfEntry } from './lib/shelf.ts'
import {
  MAX_RATING,
  STATUS_LABELS,
  coverSourceFor,
  coverTint,
  filledStars,
  formatAddedAt,
} from './lib/shelfView.ts'
import { getSupabase } from './lib/supabase.ts'

export interface DetailDeps {
  save(itemId: string, edits: ItemEdits): Promise<void>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseDetailDeps(): DetailDeps {
  return {
    save: async (itemId, edits) => {
      await saveItem(itemId, edits, updateDeps(getSupabase()))
    },
  }
}

function Star(props: { filled: boolean }) {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 24 24"
      fill={props.filled ? 'var(--accent)' : 'var(--border)'}
      stroke="none"
    >
      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
    </svg>
  )
}

/** 「出版社 / オライリー・ジャパン」のような一行。値が無ければ行ごと出さない */
function Field(props: { label: string; children: JSX.Element; when: unknown }) {
  return (
    <Show when={props.when}>
      <div class="field">
        <span class="field-label">{props.label}</span>
        <span class="field-value">{props.children}</span>
      </div>
    </Show>
  )
}

export interface BookDetailScreenProps {
  entry: ShelfEntry
  onBack: () => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: DetailDeps
}

export default function BookDetailScreen(props: BookDetailScreenProps) {
  const [edits, setEdits] = createSignal<ItemEdits>(editsOf(props.entry))
  /** 保存し終えた内容。ここと見比べて、まだ保存していない変更があるかを見る */
  const [saved, setSaved] = createSignal<ShelfEntry>(props.entry)
  const [saving, setSaving] = createSignal(false)
  const [done, setDone] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const [coverFailed, setCoverFailed] = createSignal(false)

  const deps = () => props.deps ?? supabaseDetailDeps()
  const book = () => props.entry.book
  const cover = () => (coverFailed() ? null : coverSourceFor(book()))
  const dirty = () => hasChanges(saved(), edits())

  function change(patch: Partial<ItemEdits>) {
    setEdits((current) => ({ ...current, ...patch }))
    setDone(false)
    setError(undefined)
  }

  /** 同じ星をもう一度押したら評価を外す。付け間違いを戻す手段がこれしかない */
  function pickRating(value: number) {
    change({ rating: edits().rating === value ? null : value })
  }

  async function save() {
    setSaving(true)
    setError(undefined)
    try {
      const submitted = edits()
      await deps().save(props.entry.itemId, submitted)
      // 保存できた内容を基準にし直す。以後はここからの差分だけを変更とみなす
      setSaved({ ...saved(), ...submitted, memo: submitted.memo, location: submitted.location })
      setDone(true)
    } catch (cause) {
      // 失敗しても入力は消さない。やり直せるようにしておく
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
        <span class="bar-title">本の詳細</span>
        <span class="bar-spacer" />
      </header>

      <div class="detail">
        <section class="hero">
          <div class="cover hero-cover" style={{ background: coverTint(book().title) }}>
            <Show
              when={cover()}
              fallback={
                // 著者は隣に出ているので、ここは書名だけ
                <span class="cover-text">
                  <span class="cover-title">{book().title}</span>
                </span>
              }
            >
              {(url) => (
                <img
                  class="cover-img"
                  src={url()}
                  // 書名はすぐ隣に大きく出ているので、読み上げでは繰り返さない
                  alt=""
                  onError={() => setCoverFailed(true)}
                />
              )}
            </Show>
          </div>

          <div class="hero-body">
            <h1 class="hero-title">{book().title}</h1>
            <Show when={book().authors.length > 0}>
              <p class="hero-authors">{book().authors.join(' / ')}</p>
            </Show>
            <Show when={book().isbn13}>{(isbn) => <p class="mono hero-isbn">{isbn()}</p>}</Show>
          </div>
        </section>

        <section class="block">
          <h2 class="block-label">読んだ？</h2>
          <div class="chips">
            <For each={SHELF_STATUSES}>
              {(status) => (
                <button
                  type="button"
                  class="chip"
                  classList={{ on: edits().status === status }}
                  aria-pressed={edits().status === status}
                  onClick={() => change({ status })}
                >
                  {STATUS_LABELS[status]}
                </button>
              )}
            </For>
          </div>
        </section>

        <section class="block">
          <h2 class="block-label">評価</h2>
          <div class="stars">
            <For each={filledStars(edits().rating)}>
              {(filled, index) => (
                <button
                  type="button"
                  class="starbtn"
                  aria-label={`評価を${index() + 1}にする`}
                  aria-pressed={filled}
                  onClick={() => pickRating(index() + 1)}
                >
                  <Star filled={filled} />
                </button>
              )}
            </For>
            <span class="stars-note">
              {edits().rating === null ? '未評価' : `${edits().rating} / ${MAX_RATING}`}
            </span>
          </div>
        </section>

        <section class="block">
          <label class="block-label" for="memo">
            メモ
          </label>
          <textarea
            id="memo"
            class="memo-input"
            rows="4"
            placeholder="読んだ感想や、次に読むときの手がかり"
            value={edits().memo}
            onInput={(event) => change({ memo: event.currentTarget.value })}
          />
        </section>

        <section class="block">
          <label class="block-label" for="location">
            置き場所
          </label>
          <input
            id="location"
            class="entry-input location-input"
            type="text"
            placeholder="リビング上段"
            value={edits().location}
            onInput={(event) => change({ location: event.currentTarget.value })}
          />
        </section>

        <section class="block fields">
          <Field label="出版社" when={book().publisher}>
            {book().publisher}
          </Field>
          <Field label="出版年" when={book().publishedYear}>
            {book().publishedYear}
          </Field>
          {/* ISBN はここには置かない。書名の下に出ているので二重になる */}
          <Field label="登録日" when={formatAddedAt(props.entry.addedAt)}>
            <span class="mono">{formatAddedAt(props.entry.addedAt)}</span>
          </Field>
        </section>

        {/* 購入リンクは openBD の書誌を使わせてもらう対価でもあるので、
            取扱が確認できた本には必ず出す */}
        <Show when={book().purchaseUrl}>
          {(url) => (
            <a class="buylink" href={url()} target="_blank" rel="noopener noreferrer">
              <span>丸善ジュンク堂で見る</span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M14 4h6v6" />
                <path d="M20 4l-8 8" />
                <path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" />
              </svg>
            </a>
          )}
        </Show>
      </div>

      <footer class="actions">
        <Show when={error()}>{(message) => <p class="error inline">{message()}</p>}</Show>
        <Show when={done()}>
          <p class="saved-note">保存しました</p>
        </Show>
        <button
          type="button"
          class="btn primary"
          disabled={!dirty() || saving()}
          onClick={save}
        >
          {saving() ? '保存しています…' : '保存'}
        </button>
      </footer>
    </main>
  )
}

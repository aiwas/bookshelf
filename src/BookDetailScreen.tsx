import { For, Show, createSignal, onMount } from 'solid-js'
import type { JSX } from 'solid-js'
import { BsStarFill } from 'solid-icons/bs'
import { FiExternalLink } from 'solid-icons/fi'
import BookDataCredits from './BookDataCredits.tsx'
import { resolveDeps, updateDeps } from './lib/api.ts'
import type { ItemEdits } from './lib/edit.ts'
import { editsOf, hasChanges, saveItem } from './lib/edit.ts'
import { showRakutenProducts } from './lib/env.ts'
import { SHELF_STATUSES } from './lib/shelf.ts'
import type { ResolvedBook, ShelfEntry } from './lib/shelf.ts'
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
  refreshProduct?(isbn13: string): Promise<ResolvedBook | null>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseDetailDeps(): DetailDeps {
  return {
    refreshProduct: showRakutenProducts
      ? (isbn13) => resolveDeps(getSupabase()).invoke(isbn13)
      : undefined,
    save: async (itemId, edits) => {
      await saveItem(itemId, edits, updateDeps(getSupabase()))
    },
  }
}

/**
 * 星ひとつ。塗りの色だけで付いているかどうかを見せる。
 *
 * 空の星も輪郭ではなく薄い色で塗る。輪郭にすると、付いている星と並んだとき
 * に形の重さが違って見えて、数を目で追いにくくなる。
 */
function Star(props: { filled: boolean }) {
  return (
    <BsStarFill
      size={26}
      color={props.filled ? 'var(--color-accent)' : 'var(--color-border)'}
    />
  )
}

/**
 * 「出版社 / オライリー・ジャパン」のような一行。値が無ければ行ごと出さない。
 *
 * 常に出したい項目には always を付ける。値が無いことも情報なので、
 * 行ごと消すと「そもそもそういう項目が無い」ように見えてしまう。
 */
function Field(props: {
  label: string
  children: JSX.Element
  when: unknown
  always?: boolean
}) {
  return (
    <Show when={props.always || props.when}>
      <div class="flex items-baseline justify-between gap-4 border-b border-border py-[11px] first:border-t">
        <span class="flex-none text-[12px] text-muted">{props.label}</span>
        <span class="text-right text-[14px] text-ink">
          <Show when={props.when} fallback={<span class="text-muted">-</span>}>
            {props.children}
          </Show>
        </span>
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
  const [refreshed, setRefreshed] = createSignal<Pick<ResolvedBook, 'coverUrl' | 'purchaseUrl'>>()

  const deps = () => props.deps ?? supabaseDetailDeps()
  const book = () => ({ ...props.entry.book, ...refreshed() })
  const cover = () => (coverFailed() ? null : coverSourceFor(book()))
  const dirty = () => hasChanges(saved(), edits())

  onMount(async () => {
    const { id, isbn13, rakutenChecked } = props.entry.book
    if (isbn13 === null || rakutenChecked) return
    try {
      const updated = await deps().refreshProduct?.(isbn13)
      if (updated?.id === id) {
        setRefreshed({ coverUrl: updated.coverUrl, purchaseUrl: updated.purchaseUrl })
      }
    } catch (cause) {
      console.warn('楽天の商品情報を更新できませんでした', cause)
    }
  })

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
    <main class="mx-auto flex h-[100dvh] max-w-[480px] flex-col bg-surface">
      <header class="flex h-[52px] flex-none items-center justify-between border-b border-border px-4">
        <button
          type="button"
          class="min-h-11 cursor-pointer py-2 text-[14px] text-accent"
          onClick={props.onBack}
        >
          戻る
        </button>
        <span class="text-[15px] font-bold">本の詳細</span>
        <span class="size-11 flex-none" />
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(24px+env(safe-area-inset-bottom))]">
        <section class="flex gap-3.5">
          <div
            class="flex aspect-[102/146] w-24 flex-none items-start overflow-hidden rounded-[3px] border border-border border-l-[3px] border-l-ink/18"
            style={{ background: coverTint(book().title) }}
          >
            <Show
              when={cover()}
              fallback={
                // 著者は隣に出ているので、ここは書名だけ
                <span class="flex h-full w-full flex-col justify-between gap-2 overflow-hidden p-2.5 text-pretty">
                  <span class="line-clamp-5 text-[11px] leading-[1.4] font-bold text-ink">
                    {book().title}
                  </span>
                </span>
              }
            >
              {(url) => (
                <img
                  class="h-full w-full object-cover"
                  src={url()}
                  // 書名はすぐ隣に大きく出ているので、読み上げでは繰り返さない
                  alt=""
                  onError={() => setCoverFailed(true)}
                />
              )}
            </Show>
          </div>

          <div class="flex min-w-0 flex-col gap-1">
            <h1 class="text-[17px] leading-[1.4] font-bold text-pretty">{book().title}</h1>
            <Show when={book().authors.length > 0}>
              <p class="text-[13px] text-ink-2">{book().authors.join(' / ')}</p>
            </Show>
            <Show when={book().isbn13}>
              {(isbn) => (
                <p class="font-mono text-[11px] tabular-nums text-muted">{isbn()}</p>
              )}
            </Show>
            <Show when={book().purchaseUrl}>
              {(url) => (
                <a
                  class="inline-flex min-h-11 items-center gap-1.5 self-start text-[13px] font-bold text-accent"
                  href={url()}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  楽天ブックスで見る
                  <FiExternalLink class="flex-none" size={14} stroke-width={1.6} />
                </a>
              )}
            </Show>
          </div>
        </section>

        <section class="mt-[22px]">
          <h2 class="mb-2 text-[12px] font-medium text-muted">読んだ？</h2>
          <div class="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <For each={SHELF_STATUSES}>
              {(status) => (
                <button
                  type="button"
                  class="h-[30px] flex-none cursor-pointer rounded-full border px-[11px] text-[12px] font-medium"
                  classList={{
                    'border-border bg-surface text-ink-2': edits().status !== status,
                    'border-[#cfe3da] bg-accent-weak text-accent': edits().status === status,
                  }}
                  aria-pressed={edits().status === status}
                  onClick={() => change({ status })}
                >
                  {STATUS_LABELS[status]}
                </button>
              )}
            </For>
          </div>
        </section>

        <section class="mt-[22px]">
          <h2 class="mb-2 text-[12px] font-medium text-muted">評価</h2>
          <div class="flex items-center gap-0.5">
            <For each={filledStars(edits().rating)}>
              {(filled, index) => (
                <button
                  type="button"
                  class="flex cursor-pointer rounded-md px-0.5 py-1 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
                  aria-label={`評価を${index() + 1}にする`}
                  aria-pressed={filled}
                  onClick={() => pickRating(index() + 1)}
                >
                  <Star filled={filled} />
                </button>
              )}
            </For>
            <span class="ml-2 text-[12px] text-muted">
              {edits().rating === null ? '未評価' : `${edits().rating} / ${MAX_RATING}`}
            </span>
          </div>
        </section>

        <section class="mt-[22px]">
          <label class="mb-2 text-[12px] font-medium text-muted" for="memo">
            メモ
          </label>
          <textarea
            id="memo"
            // 16px 未満だと iOS が入力欄にフォーカスした瞬間に画面を拡大する
            class="w-full resize-y rounded-[10px] border border-border bg-surface p-3 text-[16px] leading-[1.7] text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
            rows="4"
            placeholder="読んだ感想や、次に読むときの手がかり"
            value={edits().memo}
            onInput={(event) => change({ memo: event.currentTarget.value })}
          />
        </section>

        <section class="mt-[22px]">
          <label class="mb-2 text-[12px] font-medium text-muted" for="location">
            置き場所
          </label>
          <input
            id="location"
            class="h-[52px] w-full rounded-[10px] border border-border bg-surface px-3.5 text-[16px] text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
            type="text"
            placeholder="リビング上段"
            value={edits().location}
            onInput={(event) => change({ location: event.currentTarget.value })}
          />
        </section>

        <section class="mt-[22px] flex flex-col">
          <Field label="出版社" when={book().publisher}>
            {book().publisher}
          </Field>
          <Field label="出版年" when={book().publishedYear} always>
            {book().publishedYear}
          </Field>
          {/* ISBN はここには置かない。書名の下に出ているので二重になる */}
          {/* 書体は他の項目と揃える。ここだけ等幅にすると、桁を数える値の
              ように見えて浮く */}
          <Field label="登録日" when={formatAddedAt(props.entry.addedAt)}>
            {formatAddedAt(props.entry.addedAt)}
          </Field>
        </section>

        <p class="mt-3 text-[11px] text-muted">
          <BookDataCredits rakuten={book().purchaseUrl !== null} />
        </p>
      </div>

      {/* 知らせは保存ボタンの上に1行で出す。ボタンを押し下げない */}
      <footer class="flex flex-none flex-wrap gap-2 border-t border-border px-4 pt-3 pb-[calc(24px+env(safe-area-inset-bottom))]">
        <Show when={error()}>
          {(message) => <p class="mb-2 flex-[1_0_100%] text-[12px] text-warn">{message()}</p>}
        </Show>
        <Show when={done()}>
          <p class="mb-2 flex-[1_0_100%] text-[12px] text-accent">保存しました</p>
        </Show>
        <button
          type="button"
          class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
          disabled={!dirty() || saving()}
          onClick={save}
        >
          {saving() ? '保存しています…' : '保存'}
        </button>
      </footer>
    </main>
  )
}

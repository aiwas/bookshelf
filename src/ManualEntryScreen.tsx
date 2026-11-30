import { For, Show, createMemo, createSignal } from 'solid-js'
import { FiCheck, FiExternalLink, FiSearch } from 'solid-icons/fi'
import BookDataCredits from './BookDataCredits.tsx'
import { searchDeps } from './lib/api.ts'
import { checkIsbnInput } from './lib/isbnInput.ts'
import type { SearchDeps, TitleSearchBook } from './lib/search.ts'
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
 * 候補を選ぶと ISBN 欄が埋まるだけで、追加の口は「この本を本棚に追加」ひとつ。
 */
export default function ManualEntryScreen(props: ManualEntryScreenProps) {
  const [raw, setRaw] = createSignal('')
  const check = createMemo(() => checkIsbnInput(raw()))

  const [title, setTitle] = createSignal('')
  const [hits, setHits] = createSignal<TitleSearchBook[]>([])
  const candidates = createMemo(() => {
    const rows = hits().map((book) => {
      const volume = book.volume?.normalize('NFKC') ?? ''
      const volumeLabel = /^\d+$/.test(volume) ? `第${volume}巻` : book.volume
      const editionLine = [volumeLabel, book.edition].filter(Boolean).join(' · ')
      return { book, editionLine }
    })

    return rows.map((row) => ({
      ...row,
      showIsbn: rows.some(
        (other) =>
          other.book.isbn13 !== row.book.isbn13 &&
          other.book.title === row.book.title &&
          (!row.book.volume || other.editionLine === row.editionLine),
      ),
    }))
  })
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
   * 同じ form に入っているので、素通しすると「この本を本棚に追加」が動いてしまう。
   */
  function onTitleKey(event: KeyboardEvent) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    void search()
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
        <span class="text-[15px] font-bold">手動で入力</span>
        <span class="size-11 flex-none" />
      </header>

      <form class="flex min-h-0 flex-1 flex-col px-4 pt-5" onSubmit={submit}>
        <label class="text-[12px] text-muted" for="isbn">
          ISBN（13桁）
        </label>
        <input
          id="isbn"
          // 数字を1桁ずつ拾いやすいように離す。16px 未満だと iOS が拡大する
          class="mt-2 h-[52px] rounded-[10px] border border-border bg-surface px-3.5 font-mono text-[18px] tracking-[0.12em] tabular-nums text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
          type="text"
          inputmode="numeric"
          autocomplete="off"
          autofocus
          placeholder="9784873115894"
          value={raw()}
          onInput={(event) => setRaw(event.currentTarget.value)}
        />

        {/* 打っている途中は何も言わない。桁が揃ってから初めて可否を出す。
            文言が入れ替わっても入力欄が動かないよう、高さを先に取っておく */}
        <p
          class="mt-2.5 flex min-h-5 items-center gap-1.5 text-[12px]"
          classList={{
            'text-muted': check().state !== 'ok' && check().state !== 'invalid',
            'text-accent': check().state === 'ok',
            'text-warn': check().state === 'invalid',
          }}
        >
          <Show when={check().state === 'ok'}>
            {/* 小さく出すので、ここだけ線を太らせないと形が見えない */}
            <FiCheck size={14} stroke-width={2.4} />
            チェックディジット一致
          </Show>
          <Show when={check().state === 'invalid'}>チェックディジットが合いません</Show>
          <Show when={check().state === 'incomplete'}>
            ISBN-10（10桁）で打っても構いません
          </Show>
        </p>

        {/* 「ISBNがない本は」を挟む区切り線 */}
        <div class="my-[18px] flex items-center gap-3 text-[11px] text-muted before:h-px before:grow before:bg-border before:content-[''] after:h-px after:grow after:bg-border after:content-['']">
          <span>ISBNがない本は</span>
        </div>

        <label class="text-[12px] text-muted" for="title">
          書名で探す
        </label>
        {/* 虫めがねと入力欄と「探す」を1つの枠に収める */}
        <div class="mt-2 flex h-12 items-center gap-2 rounded-[10px] border border-border bg-surface px-3 text-muted focus-within:border-accent">
          <FiSearch class="flex-none" size={18} stroke-width={1.6} />
          <input
            id="title"
            // 枠は外側が出す。二重に囲まないので focus の輪郭は消す。
            // 16px 未満だと iOS が拡大する
            class="min-w-0 flex-1 bg-none text-[16px] text-ink focus:outline-none"
            type="search"
            autocomplete="off"
            placeholder="書名の一部を入力"
            value={title()}
            onInput={(event) => setTitle(event.currentTarget.value)}
            onKeyDown={onTitleKey}
          />
          {/* 枠の中に収まる範囲で、指で押せる高さを残す */}
          <button
            type="button"
            class="min-h-11 flex-none cursor-pointer px-1 text-[14px] text-accent disabled:cursor-default disabled:text-muted"
            disabled={!canSearch() || phase() === 'searching'}
            onClick={() => void search()}
          >
            探す
          </button>
        </div>

        <p
          class="mt-2.5 flex min-h-5 items-center gap-1.5 text-[12px]"
          classList={{ 'text-muted': phase() !== 'failed', 'text-warn': phase() === 'failed' }}
        >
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

        {/* 候補は画面の残り全部を使う。件数が読めないので、伸ばさずここだけ送る */}
        <ul class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain">
          <For each={candidates()}>
            {({ book, editionLine, showIsbn }) => (
              <li
                class="flex items-center rounded-[10px] border"
                classList={{
                  'border-border bg-surface': check().isbn13 !== book.isbn13,
                  'border-accent bg-accent-weak': check().isbn13 === book.isbn13,
                }}
              >
                {/* 選んだ1件は、ISBN 欄に入ったことを押した場所のほうでも示す */}
                <button
                  type="button"
                  class="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 rounded-[10px] p-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  aria-pressed={check().isbn13 === book.isbn13}
                  onClick={() => setRaw(book.isbn13)}
                >
                  {/* 書影の無い候補は、本棚と同じく書名を刷ったタイルで代える。
                      items-start にしてあるのは、伸ばすと書名を切る枠が広がって
                      切り落とした次の行が下から覗くため */}
                  <span
                    class="flex h-[66px] w-[46px] flex-none items-start overflow-hidden rounded-[3px] border border-border border-l-[3px] border-l-ink/18"
                    style={{ background: coverTint(book.title) }}
                    aria-hidden="true"
                  >
                    <Show
                      when={book.coverUrl}
                      fallback={
                        // 余白は下だけ持たせない。切り落とした次の行はそこに
                        // 描かれ、overflow は余白の外側までしか刈らない
                        <span class="line-clamp-5 px-1 pt-1 text-[8px] leading-[1.4] font-medium text-ink text-pretty">
                          {book.title}
                        </span>
                      }
                    >
                      {(url) => (
                        <img
                          class="h-full w-full object-contain"
                          src={url()}
                          alt=""
                          loading="lazy"
                        />
                      )}
                    </Show>
                  </span>
                  <span class="flex min-w-0 flex-col gap-1">
                    <span class="text-[14px] font-bold text-ink">{book.title}</span>
                    <Show when={editionLine}>
                      <span class="text-[12px] font-semibold text-ink-2">{editionLine}</span>
                    </Show>
                    <Show when={book.authors.length > 0}>
                      <span class="text-[12px] text-ink-2">{book.authors.join(' / ')}</span>
                    </Show>
                    <span class="text-[11px] text-muted">
                      {[book.publisher, book.publishedYear].filter(Boolean).join(' · ')}
                    </span>
                    <Show when={showIsbn}>
                      <span class="font-mono text-[11px] text-ink-2">ISBN {book.isbn13}</span>
                    </Show>
                  </span>
                </button>
                <Show when={book.purchaseUrl}>
                  {(url) => (
                    <a
                      class="mr-3.5 inline-flex min-h-11 flex-none items-center gap-1 text-[11px] text-accent underline"
                      href={url()}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${book.title}を楽天ブックスで見る`}
                    >
                      楽天で見る
                      <FiExternalLink size={12} stroke-width={1.6} />
                    </a>
                  )}
                </Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={hits().length > 0}>
          <p class="py-2 text-[11px] text-muted">
            <BookDataCredits
              ndl={hits().some((book) => book.source === 'ndl')}
              rakuten={hits().some((book) => Boolean(book.purchaseUrl))}
            />
          </p>
        </Show>

        {/* 左右の余白は form のぶんを打ち消して、他の画面のフッタと幅を揃える */}
        <footer class="mt-auto -mx-4 flex flex-none gap-2 border-t border-border px-4 pt-3 pb-[calc(24px+env(safe-area-inset-bottom))]">
          <button
            type="submit"
            class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
            disabled={check().state !== 'ok'}
          >
            この本を本棚に追加
          </button>
        </footer>
      </form>
    </main>
  )
}

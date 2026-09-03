import { Show, createMemo, createSignal } from 'solid-js'
import { checkIsbnInput } from './lib/isbnInput.ts'

export interface ManualEntryScreenProps {
  /** 13桁に直した ISBN を渡す */
  onSubmit: (isbn13: string) => void
  onBack: () => void
}

/**
 * ISBN を手で打って1冊登録する。
 *
 * バーコードが読めない本（表紙が傷んでいる、カバーが無い、ISBN-10 時代の本）と、
 * カメラの無い端末のための入口。書誌の照会と追加は一括登録の画面がそのまま
 * 引き受けるので、ここは ISBN を確定させるところまでを受け持つ。
 */
export default function ManualEntryScreen(props: ManualEntryScreenProps) {
  const [raw, setRaw] = createSignal('')
  const check = createMemo(() => checkIsbnInput(raw()))

  function submit(event: Event) {
    event.preventDefault()
    const { isbn13 } = check()
    if (isbn13 !== null) props.onSubmit(isbn13)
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

        <footer class="actions">
          <button type="submit" class="btn primary" disabled={check().state !== 'ok'}>
            この本を追加
          </button>
        </footer>
      </form>
    </main>
  )
}

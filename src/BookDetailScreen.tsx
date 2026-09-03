import { For, Show, createSignal } from 'solid-js'
import type { JSX } from 'solid-js'
import type { ShelfEntry } from './lib/shelf.ts'
import {
  MAX_RATING,
  STATUS_LABELS,
  coverSourceFor,
  coverTint,
  filledStars,
  formatAddedAt,
} from './lib/shelfView.ts'

function Star(props: { filled: boolean }) {
  return (
    <svg
      width="22"
      height="22"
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
}

export default function BookDetailScreen(props: BookDetailScreenProps) {
  const [coverFailed, setCoverFailed] = createSignal(false)
  const book = () => props.entry.book
  const rating = () => props.entry.rating
  const cover = () => (coverFailed() ? null : coverSourceFor(book()))

  const ratingLabel = () =>
    rating() === null ? '評価はまだ付けていません' : `${MAX_RATING}段階の評価で${rating()}`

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
            <Show when={cover()} fallback={<span class="cover-text">{book().title}</span>}>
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
            <Show when={book().isbn13}>
              {(isbn) => <p class="mono hero-isbn">{isbn()}</p>}
            </Show>
            <div class="hero-badges">
              <span class="badge">{STATUS_LABELS[props.entry.status]}</span>
              <Show when={props.entry.location}>
                {(place) => <span class="badge muted">{place()}</span>}
              </Show>
            </div>
          </div>
        </section>

        <section class="block">
          <h2 class="block-label">評価</h2>
          <div class="stars" role="img" aria-label={ratingLabel()}>
            <For each={filledStars(rating())}>{(filled) => <Star filled={filled} />}</For>
          </div>
        </section>

        <section class="block">
          <h2 class="block-label">メモ</h2>
          <Show when={props.entry.memo} fallback={<p class="memo empty-value">まだ書いていません</p>}>
            {(memo) => <p class="memo">{memo()}</p>}
          </Show>
        </section>

        <section class="block fields">
          <Field label="出版社" when={book().publisher}>
            {book().publisher}
          </Field>
          <Field label="出版年" when={book().publishedYear}>
            {book().publishedYear}
          </Field>
          {/* ISBN はここには置かない。書名のすぐ下に出ているので二重になる */}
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
    </main>
  )
}

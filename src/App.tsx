import { Match, Show, Switch, createSignal, onMount } from 'solid-js'
import BookDetailScreen from './BookDetailScreen.tsx'
import ReviewScreen from './ReviewScreen.tsx'
import ScanScreen from './ScanScreen.tsx'
import ShelfScreen from './ShelfScreen.tsx'
import type { ShelfEntry } from './lib/shelf.ts'
import { signIn } from './lib/supabase.ts'

/**
 * 表示中の画面。
 *
 * 起点は本棚。スキャンと一括登録はそこから出入りする一時的な作業なので、
 * 終わったら本棚へ帰す。帰った先で追加した本がそのまま並ぶ。
 */
type View =
  | { name: 'shelf' }
  | { name: 'scan' }
  | { name: 'review'; isbns: readonly string[] }
  | { name: 'detail'; entry: ShelfEntry }

export default function App() {
  const [view, setView] = createSignal<View>({ name: 'shelf' })
  const [authError, setAuthError] = createSignal<string>()

  /** 一括登録中だけ、読み取ったISBNごと返す */
  const review = () => {
    const current = view()
    return current.name === 'review' ? current : undefined
  }

  /** 詳細を見ている本。一覧で読み込み済みのものをそのまま渡す */
  const detail = () => {
    const current = view()
    return current.name === 'detail' ? current : undefined
  }

  // 起動した時点で読み書きする本棚が要るので、未サインインなら匿名で入る
  onMount(async () => {
    try {
      await signIn()
    } catch (cause) {
      setAuthError(String(cause))
    }
  })

  return (
    <Show
      when={authError()}
      fallback={
        <Switch>
          <Match when={view().name === 'shelf'}>
            <ShelfScreen
              onScan={() => setView({ name: 'scan' })}
              onOpen={(entry) => setView({ name: 'detail', entry })}
            />
          </Match>
          <Match when={detail()}>
            {(current) => (
              <BookDetailScreen
                entry={current().entry}
                onBack={() => setView({ name: 'shelf' })}
              />
            )}
          </Match>
          <Match when={view().name === 'scan'}>
            <ScanScreen
              onReview={(isbns) => setView({ name: 'review', isbns })}
              onBack={() => setView({ name: 'shelf' })}
            />
          </Match>
          <Match when={review()}>
            {(current) => (
              <ReviewScreen
                isbns={current().isbns}
                onBack={() => setView({ name: 'scan' })}
                onDone={() => setView({ name: 'shelf' })}
              />
            )}
          </Match>
        </Switch>
      }
    >
      {(message) => (
        <main class="spike">
          <header class="bar">
            <span class="bar-title">蔵書スキャナ</span>
          </header>
          <p class="error">{message()}</p>
        </main>
      )}
    </Show>
  )
}

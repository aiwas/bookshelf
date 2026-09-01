import { Show, createSignal, onMount } from 'solid-js'
import ReviewScreen from './ReviewScreen.tsx'
import ScanScreen from './ScanScreen.tsx'
import { signIn } from './lib/supabase.ts'

export default function App() {
  /** 一括登録の対象。null のあいだはスキャン画面 */
  const [reviewing, setReviewing] = createSignal<readonly string[] | null>(null)
  const [authError, setAuthError] = createSignal<string>()

  // 起動した時点で書き込み先の本棚が要るので、未サインインなら匿名で入る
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
        <Show
          when={reviewing()}
          fallback={<ScanScreen onReview={(isbns) => setReviewing(isbns)} />}
        >
          {(isbns) => (
            <ReviewScreen
              isbns={isbns()}
              onBack={() => setReviewing(null)}
              onDone={() => setReviewing(null)}
            />
          )}
        </Show>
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

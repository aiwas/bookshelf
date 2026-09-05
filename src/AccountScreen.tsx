import { Match, Show, Switch, createMemo, createSignal, onMount } from 'solid-js'
import type { AccountDeps, AccountState } from './lib/account.ts'
import { checkEmail } from './lib/account.ts'
import { supabaseAccountDeps } from './lib/supabase.ts'

export type { AccountDeps }

export interface AccountScreenProps {
  onBack: () => void
  /** サインアウトやサインイン待ちで、本棚を読み直させたいときに呼ぶ */
  onChanged?: () => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: AccountDeps
}

/** 送信の途中経過。押した直後に何も起きないように見えるのを防ぐ */
type Phase = 'idle' | 'sending' | 'sent'

/**
 * アカウントの画面。
 *
 * 匿名のままだと蔵書はこのブラウザの保存領域にしか紐づかない。別の端末から
 * 見られないし、使わないまま置くと後始末の対象になって蔵書ごと消える。
 * メールを1本結びつけると、蔵書はそのままでその危険だけが外れる。
 *
 * パスワードは扱わない。届いたリンクを踏むことが本人確認になる。
 */
export default function AccountScreen(props: AccountScreenProps) {
  const [state, setState] = createSignal<AccountState>('guest')
  const [email, setEmail] = createSignal<string | null>(null)
  const [loading, setLoading] = createSignal(true)

  const [input, setInput] = createSignal('')
  const [phase, setPhase] = createSignal<Phase>('idle')
  const [error, setError] = createSignal<string>()

  const deps = () => props.deps ?? supabaseAccountDeps()
  const ready = createMemo(() => checkEmail(input()) === 'ok')

  onMount(async () => {
    try {
      setState(await deps().state())
      setEmail(await deps().email())
    } finally {
      setLoading(false)
    }
  })

  /** 昇格とサインインは送るものが違うだけで、画面の動きは同じ */
  async function send(call: (raw: string) => ReturnType<AccountDeps['link']>) {
    if (!ready() || phase() === 'sending') return

    setPhase('sending')
    setError(undefined)
    const result = await call(input())

    if (result.ok) {
      setPhase('sent')
      return
    }
    setPhase('idle')
    setError(result.message)
  }

  async function signOut() {
    await deps().signOut()
    props.onChanged?.()
    props.onBack()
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
        <span class="text-[15px] font-bold">アカウント</span>
        <span class="size-11 flex-none" />
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5 pb-[calc(24px+env(safe-area-inset-bottom))]">
        <Show when={!loading()}>
          <Switch>
            {/* メールを送ったあとは、次にやることだけを残す */}
            <Match when={phase() === 'sent'}>
              <p class="text-[15px] font-bold">メールを送りました</p>
              <p class="mt-2 text-[13px] leading-[1.8] text-muted text-pretty">
                {input()} 宛のリンクを開くと手続きが済みます。
                <br />
                このページは閉じて構いません。
              </p>
            </Match>

            <Match when={state() === 'permanent'}>
              <p class="text-[12px] text-muted">登録済みのメールアドレス</p>
              <p class="mt-2 text-[15px] font-bold break-all">{email()}</p>
              <p class="mt-4 text-[13px] leading-[1.8] text-muted text-pretty">
                この本棚はアカウントに紐づいています。別の端末からも、同じメールアドレスで
                サインインすれば同じ本棚が開きます。
              </p>
              <button
                type="button"
                class="mt-6 min-h-[52px] w-full cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={signOut}
              >
                サインアウト
              </button>
            </Match>

            <Match when={state() === 'anonymous'}>
              <p class="text-[15px] font-bold">この本棚はこの端末にだけ保存されています</p>
              <p class="mt-2 text-[13px] leading-[1.8] text-muted text-pretty">
                メールアドレスを登録すると、別の端末からも開けるようになります。
                登録しないままでいると、しばらく使わないうちに蔵書ごと消えます。
              </p>
              {emailForm('メールアドレス', '登録する', () =>
                send((raw) => deps().link(raw)),
              )}
            </Match>

            <Match when={state() === 'guest'}>
              <p class="text-[15px] font-bold">サインイン</p>
              <p class="mt-2 text-[13px] leading-[1.8] text-muted text-pretty">
                登録したメールアドレスにリンクを送ります。パスワードはありません。
              </p>
              {emailForm('メールアドレス', 'リンクを送る', () =>
                send((raw) => deps().signIn(raw)),
              )}
            </Match>
          </Switch>
        </Show>
      </div>
    </main>
  )

  /** 昇格とサインインで同じ形を使う。違うのは文言と送り先だけ */
  function emailForm(label: string, action: string, submit: () => void) {
    return (
      <form
        class="mt-6"
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <label class="text-[12px] text-muted" for="email">
          {label}
        </label>
        <input
          id="email"
          // 16px 未満だと iOS が入力欄にフォーカスした瞬間に画面を拡大する
          class="mt-2 h-[52px] w-full rounded-[10px] border border-border bg-surface px-3.5 text-[16px] text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
          type="email"
          inputmode="email"
          autocomplete="email"
          placeholder="reader@example.com"
          value={input()}
          onInput={(event) => setInput(event.currentTarget.value)}
        />

        {/* 打っている途中は咎めない。形が崩れているときだけ言う */}
        <p class="mt-2.5 min-h-5 text-[12px] text-warn">
          <Show when={error()}>{(message) => message()}</Show>
          <Show when={error() === undefined && checkEmail(input()) === 'invalid'}>
            メールアドレスの形が正しくありません
          </Show>
        </p>

        <button
          type="submit"
          class="mt-2 min-h-[52px] w-full cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
          disabled={!ready() || phase() === 'sending'}
        >
          {phase() === 'sending' ? '送っています…' : action}
        </button>
      </form>
    )
  }
}

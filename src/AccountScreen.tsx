import { For, Match, Show, Switch, createMemo, createSignal, onMount } from 'solid-js'
import NewLibraryForm from './NewLibraryForm.tsx'
import { addLibrary, listLibraries } from './lib/api.ts'
import type { AccountDeps, AccountState } from './lib/account.ts'
import { checkEmail } from './lib/account.ts'
import type { Library } from './lib/library.ts'
import { canCreateLibrary } from './lib/library.ts'
import { getSupabase, isSignedIn, supabaseAccountDeps } from './lib/supabase.ts'

export type { AccountDeps }

/**
 * 本棚まわりの依存。AccountDeps とは別に持つ。
 *
 * あちらは lib/account.ts のもので、アカウントそのものを扱う。本棚は
 * アカウントにぶら下がる別の話なので、型を混ぜない。
 */
export interface AccountLibraryDeps {
  list(): Promise<Library[]>
  create(name: string): Promise<string>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseAccountLibraryDeps(): AccountLibraryDeps {
  return {
    list: async () => {
      // サインインしていない人には本棚が無い。ここでアカウントを作らせない
      if (!(await isSignedIn())) return []
      return await listLibraries(getSupabase())
    },
    create: async (name) => await addLibrary(getSupabase(), localStorage, name),
  }
}

export interface AccountScreenProps {
  onBack: () => void
  /** 本棚そのものの設定へ。消せるかどうかは棚の数で決まるので一緒に渡す */
  onSettings: (library: Library, deletable: boolean) => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: AccountDeps
  libraryDeps?: AccountLibraryDeps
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

  const [libraries, setLibraries] = createSignal<Library[]>([])
  const [naming, setNaming] = createSignal(false)

  const deps = () => props.deps ?? supabaseAccountDeps()
  const libraryDeps = () => props.libraryDeps ?? supabaseAccountLibraryDeps()
  const ready = createMemo(() => checkEmail(input()) === 'ok')

  onMount(async () => {
    try {
      setState(await deps().state())
      setEmail(await deps().email())
      setLibraries(await libraryDeps().list())
    } finally {
      setLoading(false)
    }
  })

  /** 作った本棚をそのまま開く状態にして、一覧に並べ直す */
  async function create(name: string) {
    await libraryDeps().create(name)
    setLibraries(await libraryDeps().list())
    setNaming(false)
  }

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

  /** 帰った先で本棚は作り直されるので、蔵書の読み直しはそちらに任せる */
  async function signOut() {
    await deps().signOut()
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
                {/* JSX は改行と字下げを空白1つに潰すので、和文は1行に収める */}
                この本棚はアカウントに紐づいています。別の端末からも、同じメールアドレスでサインインすれば同じ本棚が開きます。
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
                メールアドレスを登録すると、別の端末からも開けるようになります。登録しないままでいると、しばらく使わないうちに蔵書ごと消えます。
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

          {/*
            本棚の管理はここにも置く。切り替えのシートは本棚が2つ以上ない
            と出ないので、1つしか持っていない人はここからしか名前を変え
            られないし、2つ目も作れない。

            メールを送った直後は、次にやること（リンクを踏む）だけを
            残したいので出さない。
          */}
          <Show when={phase() !== 'sent' && libraries().length > 0}>
            <section class="mt-10 border-t border-border pt-6">
              <h2 class="text-[12px] text-muted">本棚</h2>

              <ul class="mt-1 flex flex-col">
                <For each={libraries()}>
                  {(library) => (
                    <li>
                      <button
                        type="button"
                        class="flex min-h-[52px] w-full cursor-pointer items-center gap-2 border-b border-border text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                        aria-label={`${library.name} ${library.count}冊`}
                        onClick={() => props.onSettings(library, libraries().length > 1)}
                      >
                        <span class="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">
                          {library.name}
                        </span>
                        <span class="flex-none text-[12px] text-muted">{library.count}冊</span>
                        <svg class="flex-none text-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                          <path d="M9 6l6 6-6 6" />
                        </svg>
                      </button>
                    </li>
                  )}
                </For>
              </ul>

              <Show when={canCreateLibrary(state())}>
                <Show
                  when={naming()}
                  fallback={
                    <button
                      type="button"
                      class="mt-4 min-h-[52px] w-full cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      onClick={() => setNaming(true)}
                    >
                      本棚を追加
                    </button>
                  }
                >
                  <div class="mt-4">
                    <NewLibraryForm onCreate={create} />
                    <button
                      type="button"
                      class="mt-1 min-h-11 w-full cursor-pointer py-2 text-[14px] text-muted"
                      onClick={() => setNaming(false)}
                    >
                      やめる
                    </button>
                  </div>
                </Show>
              </Show>

              {/* 増やせない理由を書く。ボタンが無いことだけでは分からない */}
              <Show when={state() === 'anonymous'}>
                <p class="mt-4 text-[13px] leading-[1.8] text-muted text-pretty">
                  本棚を増やせるのは、メールアドレスを登録したあとです。
                </p>
              </Show>
            </section>
          </Show>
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

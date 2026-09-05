import { Show, createSignal } from 'solid-js'
import { MAX_LIBRARY_NAME, checkLibraryName } from './lib/library.ts'

/**
 * 本棚を1つ増やすための入力欄。
 *
 * 本棚の切り替えとアカウント画面の両方から出る。増やす入口が2つあるのは、
 * 切り替えが本棚2つ以上でしか出ないため。1つしか持っていない人は
 * アカウント画面からしか2つ目を作れない。
 *
 * やめる導線は置いていない。閉じ方は呼んだ側の都合（シートを畳む／節を
 * 閉じる）で違うので、そちらに任せる。
 */
export default function NewLibraryForm(props: { onCreate: (name: string) => Promise<void> }) {
  const [name, setName] = createSignal('')
  const [creating, setCreating] = createSignal(false)
  const [error, setError] = createSignal<string>()

  async function submit(event: Event) {
    event.preventDefault()
    if (checkLibraryName(name()) !== 'ok' || creating()) return

    setCreating(true)
    setError(undefined)
    try {
      await props.onCreate(name())
    } catch (cause) {
      // 打った名前は消さない。やり直せるようにしておく
      setError(String(cause))
    } finally {
      setCreating(false)
    }
  }

  return (
    <form onSubmit={submit}>
      <label class="text-[12px] text-muted" for="new-library-name">
        新しい本棚の名前
      </label>
      <input
        id="new-library-name"
        // 16px 未満だと iOS が入力欄にフォーカスした瞬間に画面を拡大する
        class="mt-2 h-[52px] w-full rounded-[10px] border border-border bg-surface px-3.5 text-[16px] text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
        type="text"
        placeholder="技術書"
        value={name()}
        onInput={(event) => {
          setName(event.currentTarget.value)
          setError(undefined)
        }}
      />

      {/* 打っている途中は咎めない。長さが溢れたときだけ言う */}
      <p class="mt-2.5 min-h-5 text-[12px] text-warn">
        <Show when={error()}>{(message) => message()}</Show>
        <Show when={error() === undefined && checkLibraryName(name()) === 'too-long'}>
          本棚の名前は{MAX_LIBRARY_NAME}文字までです
        </Show>
      </p>

      <button
        type="submit"
        class="min-h-[52px] w-full cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
        disabled={checkLibraryName(name()) !== 'ok' || creating()}
      >
        {creating() ? '作っています…' : '作る'}
      </button>
    </form>
  )
}

import { Match, Show, Switch, createMemo, createSignal, onMount } from 'solid-js'
import {
  createShare,
  deleteLibrary,
  deleteShare,
  readShareToken,
  renameLibrary,
} from './lib/api.ts'
import type { AccountState } from './lib/account.ts'
import type { Library } from './lib/library.ts'
import { MAX_LIBRARY_NAME, checkLibraryName, normalizeLibraryName } from './lib/library.ts'
import { shareUrl } from './lib/publicShelf.ts'
import { getSupabase, supabaseAccountDeps } from './lib/supabase.ts'

/**
 * リンクをどう渡したか。
 *
 * 共有シートに流したのか、黙ってクリップボードへ写したのかで、画面が
 * 言うべきことが変わる。共有シートは端末側が結果を見せるので、こちらから
 * 重ねて知らせない。コピーは何も起きないように見えるので必ず知らせる。
 */
export type HandOff = 'shared' | 'copied'

export interface LibrarySettingsDeps {
  rename(id: string, name: string): Promise<void>
  remove(id: string): Promise<void>
  /** いまの閲覧リンクの URL。公開していなければ null */
  share(id: string): Promise<string | null>
  publish(id: string): Promise<string>
  unpublish(id: string): Promise<void>
  /** リンクを渡す。共有シートが使えなければクリップボードへ */
  hand(url: string): Promise<HandOff>
  /** 公開できるのは本アカウントだけ。RLS も同じ条件で弾く */
  state(): Promise<AccountState>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseLibrarySettingsDeps(): LibrarySettingsDeps {
  const urlOf = (token: string) => shareUrl(location.origin, token)

  return {
    rename: async (id, name) => {
      await renameLibrary(getSupabase(), id, name)
    },
    remove: async (id) => {
      await deleteLibrary(getSupabase(), id)
    },

    share: async (id) => {
      const token = await readShareToken(getSupabase(), id)
      return token === null ? null : urlOf(token)
    },
    publish: async (id) => urlOf(await createShare(getSupabase(), id)),
    unpublish: async (id) => {
      await deleteShare(getSupabase(), id)
    },

    // スマホが主戦場なので、使えるなら共有シートに流す。無ければ
    // クリップボード。どちらも無い端末では URL を選んで写してもらう。
    //
    // 判断は navigator.share の有無だけで、端末の種類は見ない。共有シートは
    // スマホに限らず macOS の Safari や Windows の Chrome にもある
    hand: async (url) => {
      if (typeof navigator.share === 'function') {
        await navigator.share({ url })
        return 'shared'
      }
      await navigator.clipboard.writeText(url)
      return 'copied'
    },

    state: async () => await supabaseAccountDeps().state(),
  }
}

export interface LibrarySettingsScreenProps {
  library: Library
  /**
   * 消せるかどうか。最後の1つは消せない。DB 側のトリガも同じことを断るが、
   * 押せてしまうボタンを出して断るより、最初から出さないほうがよい
   */
  deletable: boolean
  onBack: () => void
  /** 消したあと。呼んだ側は別の本棚へ帰す */
  onDeleted: () => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: LibrarySettingsDeps
}

/**
 * 本棚1つぶんの設定。
 *
 * いまは名前と削除だけ。公開リンクの発行もここに来る予定なので、
 * 蔵書ではなく本棚そのものを扱う場所として切ってある。
 */
export default function LibrarySettingsScreen(props: LibrarySettingsScreenProps) {
  const [name, setName] = createSignal(props.library.name)
  /** 保存し終えた名前。ここと見比べて、まだ保存していない変更があるかを見る */
  const [savedName, setSavedName] = createSignal(props.library.name)
  const [saving, setSaving] = createSignal(false)
  const [saved, setSaved] = createSignal(false)
  const [confirming, setConfirming] = createSignal(false)
  const [removing, setRemoving] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const [state, setState] = createSignal<AccountState>('guest')
  const [url, setUrl] = createSignal<string | null>(null)
  const [busy, setBusy] = createSignal(false)
  const [stopping, setStopping] = createSignal(false)
  /** クリップボードへ写したか。共有シートに流したときは立てない */
  const [copied, setCopied] = createSignal(false)
  const [shareError, setShareError] = createSignal<string>()

  const deps = () => props.deps ?? supabaseLibrarySettingsDeps()

  onMount(async () => {
    try {
      setState(await deps().state())
      setUrl(await deps().share(props.library.id))
    } catch (cause) {
      setShareError(String(cause))
    }
  })

  /** 公開中かどうか。1本棚1リンクなので、URL の有無がそのまま状態になる */
  const published = () => url() !== null

  async function publish() {
    setBusy(true)
    setShareError(undefined)
    try {
      setUrl(await deps().publish(props.library.id))
    } catch (cause) {
      setShareError(String(cause))
    } finally {
      setBusy(false)
    }
  }

  async function unpublish() {
    setBusy(true)
    setShareError(undefined)
    try {
      await deps().unpublish(props.library.id)
      setUrl(null)
      setStopping(false)
      setCopied(false)
    } catch (cause) {
      setShareError(String(cause))
    } finally {
      setBusy(false)
    }
  }

  async function hand() {
    const current = url()
    if (current === null) return

    setShareError(undefined)
    try {
      // 共有シートが開いたなら、何が起きたかは端末側が見せている。
      // 黙ってクリップボードに入ったときだけ、写したことを知らせる
      setCopied((await deps().hand(current)) === 'copied')
    } catch {
      // 共有シートを閉じただけかもしれないし、書き込めなかったのかも
      // しれない。URL は画面に出したままなので、写す道は残っている
      setCopied(false)
    }
  }
  const check = createMemo(() => checkLibraryName(name()))
  const dirty = () => normalizeLibraryName(name()) !== savedName()

  async function save() {
    if (check() !== 'ok' || !dirty() || saving()) return

    setSaving(true)
    setError(undefined)
    try {
      await deps().rename(props.library.id, normalizeLibraryName(name()))
      // 保存できた値を基準にし直す。以後はここからの差分だけを変更とみなす
      setSavedName(normalizeLibraryName(name()))
      setSaved(true)
    } catch (cause) {
      // 失敗しても入力は消さない。やり直せるようにしておく
      setError(String(cause))
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    setRemoving(true)
    setError(undefined)
    try {
      await deps().remove(props.library.id)
      props.onDeleted()
    } catch (cause) {
      setConfirming(false)
      setError(String(cause))
    } finally {
      setRemoving(false)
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
        <span class="text-[15px] font-bold">本棚の設定</span>
        <span class="size-11 flex-none" />
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-5 pb-[calc(24px+env(safe-area-inset-bottom))]">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <label class="text-[12px] text-muted" for="library-name">
            本棚の名前
          </label>
          <input
            id="library-name"
            // 16px 未満だと iOS が入力欄にフォーカスした瞬間に画面を拡大する
            class="mt-2 h-[52px] w-full rounded-[10px] border border-border bg-surface px-3.5 text-[16px] text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
            type="text"
            value={name()}
            onInput={(event) => {
              setName(event.currentTarget.value)
              setSaved(false)
              setError(undefined)
            }}
          />

          {/* 打っている途中は咎めない。長さが溢れたときだけ言う */}
          <p class="mt-2.5 min-h-5 text-[12px] text-warn">
            <Show when={error()}>{(message) => message()}</Show>
            <Show when={error() === undefined && check() === 'too-long'}>
              本棚の名前は{MAX_LIBRARY_NAME}文字までです
            </Show>
          </p>

          <button
            type="submit"
            class="mt-2 min-h-[52px] w-full cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:border-border disabled:bg-paper disabled:text-muted"
            disabled={check() !== 'ok' || !dirty() || saving()}
          >
            {saving() ? '保存しています…' : '保存'}
          </button>

          <Show when={saved()}>
            <p class="mt-2.5 text-[12px] text-accent">保存しました</p>
          </Show>
        </form>

        {/* 名前のすぐ下に置く。既定のままだと「わたしの本棚」で公開される
            ので、リンクを作る前に名前が目に入る並びにする */}
        <section class="mt-10 border-t border-border pt-6">
          <h2 class="text-[12px] text-muted">公開リンク</h2>

          <Show when={shareError()}>
            {(message) => <p class="mt-2 text-[12px] text-warn">{message()}</p>}
          </Show>

          <Switch>
            {/* 押せるボタンを出してから断らない。本棚の追加と同じ形 */}
            <Match when={state() !== 'permanent'}>
              <p class="mt-2 text-[13px] leading-[1.8] text-muted text-pretty">
                本棚を公開できるのは、メールアドレスを登録したあとです。
              </p>
            </Match>

            <Match when={!published()}>
              <p class="mt-2 text-[13px] leading-[1.8] text-muted text-pretty">
                リンクを作ると、URLを知っている人だけが蔵書を見られます。メモ・評価・置き場所・読んだかどうかは公開されません。
              </p>
              <button
                type="button"
                class="mt-4 min-h-[52px] w-full cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:text-muted"
                disabled={busy()}
                onClick={() => void publish()}
              >
                {busy() ? '作っています…' : '公開リンクを作る'}
              </button>
            </Match>

            <Match when={published()}>
              {/* URL は必ず文字として出す。共有もコピーも使えない端末では、
                  ここを選んで写すのが最後の道になる */}
              <p class="mt-2 font-mono text-[12px] leading-[1.7] break-all text-ink-2 select-all">
                {url()}
              </p>

              <button
                type="button"
                class="mt-3 min-h-[52px] w-full cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onClick={() => void hand()}
              >
                リンクを共有する
              </button>
              {/* 高さは常に確保する。押した瞬間に下のボタンがずり下がると、
                  やめるボタンを押しにいった指が空振りする */}
              <p class="mt-2 min-h-5 text-[12px] text-accent">
                <Show when={copied()}>リンクをコピーしました</Show>
              </p>

              <Show
                when={stopping()}
                fallback={
                  <button
                    type="button"
                    class="min-h-11 w-full cursor-pointer py-2 text-[14px] text-muted"
                    onClick={() => setStopping(true)}
                  >
                    公開をやめる
                  </button>
                }
              >
                {/* 作るときより重い。配った先が一斉に開かなくなる */}
                <p class="text-[13px] leading-[1.8] text-ink text-pretty">
                  公開をやめると、配ったリンクはどれも開かなくなります。もう一度公開すると、URLは新しいものになります。
                </p>
                <div class="mt-3 flex gap-2">
                  <button
                    type="button"
                    class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    onClick={() => setStopping(false)}
                  >
                    やめる
                  </button>
                  <button
                    type="button"
                    class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-warn bg-warn text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    disabled={busy()}
                    onClick={() => void unpublish()}
                  >
                    {busy() ? '止めています…' : '公開をやめる'}
                  </button>
                </div>
              </Show>
            </Match>
          </Switch>
        </section>

        <section class="mt-10 border-t border-border pt-6">
          <Show
            when={props.deletable}
            fallback={
              <p class="text-[13px] leading-[1.8] text-muted text-pretty">
                本棚が1つだけのときは削除できません。別の本棚を作ると、この本棚を削除できるようになります。
              </p>
            }
          >
            <Show
              when={confirming()}
              fallback={
                <button
                  type="button"
                  class="min-h-[52px] w-full cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-warn focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  onClick={() => setConfirming(true)}
                >
                  この本棚を削除
                </button>
              }
            >
              {/* 取り消せない操作なので、冊数を見せてからもう一度押させる */}
              <p class="text-[13px] leading-[1.8] text-ink text-pretty">
                「{savedName()}」に入っている{props.library.count}
                冊ごと削除します。元には戻せません。
              </p>
              {/* 公開中の本棚を消すと、配ったリンクも一緒に死ぬ */}
              <Show when={published()}>
                <p class="mt-2 text-[13px] leading-[1.8] text-ink text-pretty">
                  公開リンクも無効になります。
                </p>
              </Show>
              <div class="mt-3 flex gap-2">
                <button
                  type="button"
                  class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  onClick={() => setConfirming(false)}
                >
                  やめる
                </button>
                <button
                  type="button"
                  class="min-h-[52px] flex-1 cursor-pointer rounded-[10px] border border-warn bg-warn text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  disabled={removing()}
                  onClick={() => void remove()}
                >
                  {removing() ? '削除しています…' : '削除する'}
                </button>
              </div>
            </Show>
          </Show>
        </section>
      </div>
    </main>
  )
}

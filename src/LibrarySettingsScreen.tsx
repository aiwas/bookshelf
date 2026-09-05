import { Show, createMemo, createSignal } from 'solid-js'
import { deleteLibrary, renameLibrary } from './lib/api.ts'
import type { Library } from './lib/library.ts'
import { MAX_LIBRARY_NAME, checkLibraryName, normalizeLibraryName } from './lib/library.ts'
import { getSupabase } from './lib/supabase.ts'

export interface LibrarySettingsDeps {
  rename(id: string, name: string): Promise<void>
  remove(id: string): Promise<void>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseLibrarySettingsDeps(): LibrarySettingsDeps {
  return {
    rename: async (id, name) => {
      await renameLibrary(getSupabase(), id, name)
    },
    remove: async (id) => {
      await deleteLibrary(getSupabase(), id)
    },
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

  const deps = () => props.deps ?? supabaseLibrarySettingsDeps()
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

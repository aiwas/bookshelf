import { For, Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import { addLibrary, listDeps, listLibraries } from './lib/api.ts'
import type { AccountState } from './lib/account.ts'
import type { Library } from './lib/library.ts'
import {
  canCreateLibrary,
  checkLibraryName,
  pickActive,
  readActiveLibraryId,
  writeActiveLibraryId,
} from './lib/library.ts'
import type { ShelfEntry, ShelfStatus } from './lib/shelf.ts'
import { SHELF_STATUSES, listShelf } from './lib/shelf.ts'
import type { StatusFilter } from './lib/shelfView.ts'
import {
  STATUS_LABELS,
  countByStatus,
  coverSourceFor,
  coverTint,
  filterShelf,
} from './lib/shelfView.ts'
import { getSupabase, isSignedIn, supabaseAccountDeps } from './lib/supabase.ts'

export interface ShelfDeps {
  /** 自分の本棚を全部。まだ1つも無ければ空 */
  libraries(): Promise<Library[]>
  /** 最後に開いた本棚の id。覚えていなければ null */
  activeId(): string | null
  /** 開く本棚を覚える */
  activate(id: string): void
  list(libraryId: string): Promise<ShelfEntry[]>
  /** 本棚を作って開く。返すのは新しい本棚の id */
  create(name: string): Promise<string>
  /** 匿名かどうかと、本棚を増やせるかどうかの判断に使う */
  state(): Promise<AccountState>
}

/** 本番の依存。Supabase を実際に叩く */
export function supabaseShelfDeps(): ShelfDeps {
  return {
    libraries: async () => {
      // まだ一度も登録していない人には本棚そのものが無い。ここで
      // アカウントを作らせず、空の本棚として見せる
      if (!(await isSignedIn())) return []
      return await listLibraries(getSupabase())
    },

    activeId: () => readActiveLibraryId(localStorage),
    activate: (id) => writeActiveLibraryId(localStorage, id),

    list: async (libraryId) => await listShelf(listDeps(getSupabase(), libraryId)),
    create: async (name) => await addLibrary(getSupabase(), localStorage, name),

    state: async () => await supabaseAccountDeps().state(),
  }
}

const CHIPS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  ...SHELF_STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] })),
]

/**
 * 本棚に並ぶ1冊。
 *
 * 棚を表紙だけで埋める。書影がある本は書名も著者も表紙そのものに書いて
 * あるので、下に文字を重ねない。書影が取れない本（供給元に無い、通信の
 * 失敗）だけ、書名と著者を刷ったタイルで代わりにする。
 */
function BookCard(props: { entry: ShelfEntry; onOpen: (entry: ShelfEntry) => void }) {
  const [failed, setFailed] = createSignal(false)
  const book = () => props.entry.book
  const cover = () => (failed() ? null : coverSourceFor(book()))

  return (
    <li>
      <button
        type="button"
        class="flex w-full cursor-pointer flex-col gap-1.5 text-left focus-visible:rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-accent"
        onClick={() => props.onOpen(props.entry)}
      >
        {/* 実際の本の判型に近い比率。書影が入っても崩れない */}
        <div
          class="flex aspect-[102/146] items-start overflow-hidden rounded-[3px] border border-border border-l-[3px] border-l-ink/18"
          style={{ background: coverTint(book().title) }}
        >
          <Show
            when={cover()}
            fallback={
              // 余白はタイル側ではなく文字側に持たせる。タイルに付けると
              // 書影がそのぶん内側にずれて額縁のようになる。
              // 書名を上、著者を下端に置いて本の表紙の割り付けに寄せる
              <span class="flex h-full w-full flex-col justify-between gap-2 overflow-hidden p-2.5 text-pretty">
                <span class="line-clamp-5 text-[11px] leading-[1.4] font-bold text-ink">
                  {book().title}
                </span>
                <Show when={book().authors.length > 0}>
                  <span class="line-clamp-2 text-[10px] leading-[1.4] text-muted">
                    {book().authors.join(' / ')}
                  </span>
                </Show>
              </span>
            }
          >
            {(url) => (
              <img
                class="h-full w-full object-cover"
                src={url()}
                alt={book().title}
                loading="lazy"
                onError={() => setFailed(true)}
              />
            )}
          </Show>
        </div>
      </button>
    </li>
  )
}

/** 飾りのバーコード。太さの並びに意味は無い */
const BARS = [2, 4, 2, 6, 3, 2, 5, 2, 3, 6, 2, 4, 2]

/**
 * 1冊も無い本棚の中身。
 *
 * 0冊の棚に検索欄と「すべて 0 / 積読 0 …」の絞り込みを出しても、絞る先が
 * 無い。ここでは棚の道具を全部しまって、次にやることだけを置く。
 *
 * 入口を2つ出すのは、カメラの無い端末のため。手入力への道がスキャン画面の
 * 中にしか無いと、カメラを断った先でしか辿り着けない。
 *
 * ヘッダーは持たない。作りたての2つ目の本棚は必ず0冊なので、ここで
 * ヘッダーごと差し替えると、入った先から他の本棚へ戻れなくなる。
 */
function BlankShelf(props: {
  onScan: () => void
  onManual: () => void
  onAccount: () => void
}) {
  return (
    <>
      {/* 上下の真ん中に置く。棚のように上から詰めると、空いた下半分が
          読み込み待ちに見える */}
      <div class="flex flex-1 flex-col items-center justify-center gap-7 px-8">
        {/* 読み取る対象そのものを描く。何をする道具なのかを文より先に見せる */}
        <div class="flex flex-col items-center gap-3.5" aria-hidden="true">
          <div class="flex h-16 w-[132px] items-center justify-center gap-1 rounded-md border border-border bg-surface px-3.5">
            {/* 本物と間違えない濃さに落とす。飾りなので読ませない */}
            <For each={BARS}>
              {(width) => (
                <span class="h-full flex-none bg-ink opacity-18" style={{ width: `${width}px` }} />
              )}
            </For>
          </div>
          <span class="font-mono text-[11px] tracking-[0.08em] tabular-nums text-muted">
            9 7 8 4 8 7 3 1 1 9 0 4 5
          </span>
        </div>

        <div class="flex flex-col items-center gap-2">
          <p class="text-[17px] font-bold">まだ1冊も登録されていません</p>
          <p class="text-center text-[13px] leading-[1.8] text-muted text-pretty">
            本の裏表紙にあるバーコードを読み取ると、
            <br />
            ここに並んでいきます。
          </p>
        </div>
      </div>

      {/* 罫は引かない。上が空いているので、線で仕切ると下だけ重く見える */}
      <footer class="flex flex-none flex-col gap-2 px-5 pb-[calc(32px+env(safe-area-inset-bottom))]">
        <button
          type="button"
          class="min-h-[52px] cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={props.onScan}
        >
          スキャンをはじめる
        </button>
        {/* 二番手の入口。枠を持たせず、主のボタンと張り合わせない */}
        <button
          type="button"
          class="min-h-12 cursor-pointer rounded-[10px] border border-transparent text-[15px] font-bold text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={props.onManual}
        >
          ISBNを入力
        </button>
        {/* 別の端末で作った本棚を、ここで開けるようにする */}
        <button
          type="button"
          class="min-h-11 cursor-pointer py-2 text-[13px] text-muted"
          onClick={props.onAccount}
        >
          登録済みの方はサインイン
        </button>
      </footer>
    </>
  )
}

export interface ShelfScreenProps {
  onScan: () => void
  onManual: () => void
  onAccount: () => void
  onOpen: (entry: ShelfEntry) => void
  /** 本棚そのものの設定へ。消せるかどうかは棚の数で決まるので一緒に渡す */
  onSettings: (library: Library, deletable: boolean) => void
  /** 差し替え可能にしてあるのはテストのため */
  deps?: ShelfDeps
}

/**
 * 本棚を選び直す。
 *
 * 出るのは本棚が2つ以上あるときだけ。1つしか無い人はヘッダーに ▾ すら
 * 出ないので、ここへは辿り着かない。本棚を増やせるのは本アカウントだけ
 * なので、匿名の人の棚は常に1つで、この画面は存在しないのと同じになる。
 */
function LibrarySheet(props: {
  libraries: readonly Library[]
  currentId: string | null
  canCreate: boolean
  onPick: (id: string) => void
  onSettings: (library: Library) => void
  onCreate: (name: string) => Promise<void>
  onClose: () => void
}) {
  const [naming, setNaming] = createSignal(false)
  const [name, setName] = createSignal('')
  const [creating, setCreating] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') props.onClose()
  }
  document.addEventListener('keydown', onKeyDown)
  onCleanup(() => document.removeEventListener('keydown', onKeyDown))

  async function create(event: Event) {
    event.preventDefault()
    if (checkLibraryName(name()) !== 'ok' || creating()) return

    setCreating(true)
    setError(undefined)
    try {
      await props.onCreate(name())
    } catch (cause) {
      // 打った名前は残す。作り直せるようにしておく
      setError(String(cause))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div
      class="fixed inset-0 z-10 flex items-center justify-center bg-ink/44 p-6"
      onClick={props.onClose}
    >
      <div
        class="flex w-full max-w-[320px] flex-col rounded-[14px] bg-surface p-5 shadow-[0_12px_32px_rgba(27,35,32,0.18)]"
        role="dialog"
        aria-modal="true"
        aria-label="本棚を選ぶ"
        onClick={(event) => event.stopPropagation()}
      >
        <Show
          when={naming()}
          fallback={
            <>
              <ul class="flex flex-col">
                <For each={props.libraries}>
                  {(library) => (
                    <li class="flex items-center gap-1">
                      <button
                        type="button"
                        class="flex min-h-[52px] flex-1 cursor-pointer items-center gap-2 rounded-[10px] px-2 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                        // 名前と冊数を1つの読みに揃える。印は aria-current が伝える
                        aria-label={`${library.name} ${library.count}冊`}
                        aria-current={library.id === props.currentId}
                        onClick={() => props.onPick(library.id)}
                      >
                        {/* 印の幅を常に確保する。選んだ棚だけ字が右へずれるのを防ぐ */}
                        <span class="w-4 flex-none text-[13px] text-accent">
                          {library.id === props.currentId ? '✓' : ''}
                        </span>
                        <span class="min-w-0 flex-1 truncate text-[15px] font-bold text-ink">
                          {library.name}
                        </span>
                        <span class="flex-none text-[12px] text-muted">{library.count}冊</span>
                      </button>
                      <button
                        type="button"
                        class="flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] text-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
                        aria-label={`${library.name}の設定`}
                        onClick={() => props.onSettings(library)}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                          <circle cx="12" cy="12" r="3" />
                          <path d="M12 3v2M12 19v2M4.2 7.5l1.7 1M18.1 15.5l1.7 1M4.2 16.5l1.7-1M18.1 8.5l1.7-1" />
                        </svg>
                      </button>
                    </li>
                  )}
                </For>
              </ul>

              <Show when={props.canCreate}>
                <button
                  type="button"
                  class="mt-2 min-h-[52px] cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  onClick={() => setNaming(true)}
                >
                  本棚を追加
                </button>
              </Show>
            </>
          }
        >
          <form onSubmit={create}>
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
            <p class="mt-2.5 min-h-5 text-[12px] text-warn">
              <Show when={error()}>{(message) => message()}</Show>
              <Show when={error() === undefined && checkLibraryName(name()) === 'too-long'}>
                本棚の名前が長すぎます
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
        </Show>

        {/* 背景を押せば閉じるが、それだけでは気づけない */}
        <button
          type="button"
          class="mt-1 min-h-11 cursor-pointer self-center py-2 text-[14px] text-muted"
          onClick={() => (naming() ? setNaming(false) : props.onClose())}
        >
          やめる
        </button>
      </div>
    </div>
  )
}

/**
 * 登録のしかたを選ばせる。
 *
 * ＋から直接スキャンへ飛ばしていたが、それだと手入力はスキャンに失敗した人の
 * 逃げ道にしかならない。バーコードの無い本は最初から手で打つほうが速いので、
 * 2つを同じ高さに並べて先に選ばせる。
 */
function AddSheet(props: { onScan: () => void; onManual: () => void; onClose: () => void }) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') props.onClose()
  }
  document.addEventListener('keydown', onKeyDown)
  onCleanup(() => document.removeEventListener('keydown', onKeyDown))

  return (
    // 背景を押しても閉じる。ボタンの上まで伝わらないよう、中身で止める
    <div
      class="fixed inset-0 z-10 flex items-center justify-center bg-ink/44 p-6"
      onClick={props.onClose}
    >
      {/* 影は1枚だけ。棚の上に紙が1枚乗っているくらいの浮かせ方にする */}
      <div
        class="flex w-full max-w-[320px] flex-col gap-2 rounded-[14px] bg-surface p-5 shadow-[0_12px_32px_rgba(27,35,32,0.18)]"
        role="dialog"
        aria-modal="true"
        aria-label="本を登録する"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          class="min-h-[52px] cursor-pointer rounded-[10px] border border-accent bg-accent text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={props.onScan}
        >
          スキャンして登録
        </button>
        <button
          type="button"
          class="min-h-[52px] cursor-pointer rounded-[10px] border border-border bg-surface text-[15px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          onClick={props.onManual}
        >
          手動で登録
        </button>
        {/* 背景を押せば閉じるが、それだけでは気づけない */}
        <button
          type="button"
          class="mt-1 min-h-11 cursor-pointer self-center py-2 text-[14px] text-muted"
          onClick={props.onClose}
        >
          やめる
        </button>
      </div>
    </div>
  )
}

export default function ShelfScreen(props: ShelfScreenProps) {
  const [shelf, setShelf] = createSignal<ShelfEntry[]>([])
  const [query, setQuery] = createSignal('')
  const [status, setStatus] = createSignal<StatusFilter>('all')
  const [loading, setLoading] = createSignal(true)
  const [error, setError] = createSignal<string>()
  const [adding, setAdding] = createSignal(false)
  const [switching, setSwitching] = createSignal(false)
  const [state, setState] = createSignal<AccountState>('guest')
  const [libraries, setLibraries] = createSignal<Library[]>([])
  const [currentId, setCurrentId] = createSignal<string | null>(null)

  const deps = () => props.deps ?? supabaseShelfDeps()

  const counts = createMemo(() => countByStatus(shelf()))
  const shown = createMemo(() => filterShelf(shelf(), { query: query(), status: status() }))

  const current = () => libraries().find((library) => library.id === currentId()) ?? null
  const anonymous = () => state() === 'anonymous'

  function countOf(value: StatusFilter): number {
    return value === 'all' ? counts().all : counts()[value as ShelfStatus]
  }

  onMount(async () => {
    try {
      const found = await deps().libraries()
      setLibraries(found)

      // 覚えている本棚が消えていれば先頭に落ちる。別の端末で消したときに
      // ここへ来る
      const active = pickActive(found, deps().activeId())
      setCurrentId(active?.id ?? null)
      if (active !== null) setShelf(await deps().list(active.id))

      setState(await deps().state())
    } catch (cause) {
      setError(String(cause))
    } finally {
      setLoading(false)
    }
  })

  /** 別の本棚を開く。絞り込みは棚ごとの都合なので持ち越さない */
  async function switchTo(id: string) {
    setSwitching(false)
    if (id === currentId()) return

    deps().activate(id)
    setCurrentId(id)
    setQuery('')
    setStatus('all')
    setShelf([])
    setError(undefined)
    setLoading(true)
    try {
      setShelf(await deps().list(id))
    } catch (cause) {
      setError(String(cause))
    } finally {
      setLoading(false)
    }
  }

  /** 作った本棚をそのまま開く。作りたてなので蔵書は読みに行かない */
  async function createLibrary(name: string) {
    const id = await deps().create(name)
    setLibraries(await deps().libraries())
    setCurrentId(id)
    setQuery('')
    setStatus('all')
    setShelf([])
    setSwitching(false)
  }

  /**
   * 蔵書があって、まだ匿名のときだけ知らせる。
   *
   * この状態の本棚はこのブラウザにしか紐づいておらず、使わないまま置くと
   * 後始末の対象になって消える。0冊のときは失うものが無いし、空状態の画面が
   * 既にサインインの入口を持っているので出さない。
   */
  const atRisk = () => !loading() && anonymous() && shelf().length > 0

  /**
   * 棚そのものが空か。絞り込んだ結果の0件とは区別する。
   * 読み込み中と失敗のときは、まだ空とは言えないので出さない
   */
  const blank = () => !loading() && error() === undefined && shelf().length === 0

  /** 本棚が2つ以上あるときだけ、ヘッダーから選び直せる */
  const switchable = () => libraries().length > 1

  return (
    <main class="mx-auto flex h-[100dvh] max-w-[480px] flex-col bg-surface">
      <header class="flex h-[52px] flex-none items-center justify-between border-b border-border px-4">
        {/* 棚に何も無いうちはアカウントも＋も出さない。やることは
            下の2つのボタンに寄せる */}
        <Show when={!blank()} fallback={<span class="size-11 flex-none" />}>
          <button
            type="button"
            class="flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            aria-label="アカウント"
            onClick={props.onAccount}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8" r="3.6" />
              <path d="M4.8 20a7.2 7.2 0 0114.4 0" />
            </svg>
          </button>
        </Show>

        {/* 本棚が1つしか無い人に選択肢を見せない。使い始めたばかりの人は
            必ずここに来るので、増えるまでは今までと同じ見た目にする */}
        <Show
          when={switchable() && current()}
          fallback={<span class="text-[15px] font-bold">本棚</span>}
        >
          {(library) => (
            <button
              type="button"
              class="flex min-w-0 cursor-pointer items-center gap-1 rounded-[10px] px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              aria-haspopup="dialog"
              aria-expanded={switching()}
              onClick={() => setSwitching(true)}
            >
              <span class="truncate text-[15px] font-bold text-ink">{library().name}</span>
              <svg class="flex-none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>
          )}
        </Show>

        <Show when={!blank()} fallback={<span class="size-11 flex-none" />}>
          <button
            type="button"
            class="flex size-11 flex-none cursor-pointer items-center justify-center rounded-[10px] text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            aria-label="本を登録する"
            aria-haspopup="dialog"
            aria-expanded={adding()}
            onClick={() => setAdding(true)}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </Show>
      </header>

      <Show when={error()}>
        {(message) => (
          <p class="border-b border-border bg-warn-weak px-4 py-3.5 text-[13px] leading-[1.8] text-warn">
            {message()}
          </p>
        )}
      </Show>

      {/* 危ない状態のときだけ出す。設定画面は自分から見に行かないので、
          蔵書が消えうることは本棚の側から知らせる */}
      <Show when={atRisk()}>
        <button
          type="button"
          class="flex flex-none cursor-pointer items-center justify-between gap-3 border-b border-border bg-accent-weak px-4 py-3 text-left"
          onClick={props.onAccount}
        >
          {/* 1行に収める。JSX は改行と字下げを空白1つに潰すので、
              和文を折り返して書くと文中に空白が入ってしまう */}
          <span class="text-[12px] leading-[1.7] text-ink-2 text-pretty">
            この本棚はこの端末にだけ保存されています。メールを登録すると別の端末からも開けます
          </span>
          <span class="flex-none text-[13px] font-bold text-accent">登録</span>
        </button>
      </Show>

      <Show
        when={!blank()}
        fallback={
          <BlankShelf
            onScan={props.onScan}
            onManual={props.onManual}
            onAccount={props.onAccount}
          />
        }
      >
      <div class="flex flex-none flex-col gap-2.5 px-4 py-3">
        <input
          type="search"
          // 16px 未満だと iOS が入力欄にフォーカスした瞬間に画面を拡大する
          class="h-11 rounded-[10px] border border-border bg-surface px-3 text-[16px] text-ink focus-visible:outline-2 focus-visible:outline-offset-[-1px] focus-visible:outline-accent"
          placeholder="書名・著者で絞り込む"
          value={query()}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        {/* チップが5つあると 390px には収まらないので横に流す */}
        <div class="flex gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <For each={CHIPS}>
            {(chip) => (
              <button
                type="button"
                class="h-[30px] flex-none cursor-pointer rounded-full border px-[11px] text-[12px] font-medium"
                classList={{
                  'border-border bg-surface text-ink-2': status() !== chip.value,
                  'border-[#cfe3da] bg-accent-weak text-accent': status() === chip.value,
                }}
                aria-pressed={status() === chip.value}
                onClick={() => setStatus(chip.value)}
              >
                {chip.label} {countOf(chip.value)}
              </button>
            )}
          </For>
        </div>
      </div>

      {/* 一覧と同じ理由で min-h-0。ここだけがスクロールする */}
      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <Show
          when={!loading()}
          fallback={
            <p class="border-b border-border px-4 py-3 text-[13px] text-muted">
              読み込んでいます…
            </p>
          }
        >
          <Show
            when={shown().length > 0}
            fallback={
              <p class="border-b border-border px-4 py-3 text-[13px] text-muted">
                見つかりませんでした
              </p>
            }
          >
            <ul class="grid grid-cols-3 gap-3.5">
              <For each={shown()}>
                {(item) => <BookCard entry={item} onOpen={props.onOpen} />}
              </For>
            </ul>
          </Show>
        </Show>
      </div>
      </Show>

      <Show when={switching()}>
        <LibrarySheet
          libraries={libraries()}
          currentId={currentId()}
          canCreate={canCreateLibrary(state())}
          onPick={(id) => void switchTo(id)}
          onSettings={(library) => props.onSettings(library, switchable())}
          onCreate={createLibrary}
          onClose={() => setSwitching(false)}
        />
      </Show>

      <Show when={adding()}>
        <AddSheet
          onScan={props.onScan}
          onManual={props.onManual}
          onClose={() => setAdding(false)}
        />
      </Show>
    </main>
  )
}

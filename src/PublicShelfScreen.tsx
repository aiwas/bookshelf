import { For, Match, Show, Switch, createSignal, onMount } from 'solid-js'
import { FiExternalLink } from 'solid-icons/fi'
import BookDataCredits from './BookDataCredits.tsx'
import { isRakutenPurchaseUrl } from './lib/cover.ts'
import { readSupabaseEnv, showRakutenProducts } from './lib/env.ts'
import type { PublicBook, PublicShelf } from './lib/publicShelf.ts'
import { readShareToken } from './lib/publicShelf.ts'
import { coverSourceFor, coverTint, formatAddedAt } from './lib/shelfView.ts'

/**
 * 配信の結果。
 *
 * 「そんなリンクは無い」「期限が切れた」「読めなかった」を潰さない。
 * どれも本棚が出ない点は同じだが、同じ空値にすると、こちらの不調が
 * 「リンクが間違っている」としか見えなくなる。
 */
export type PublicShelfResult =
  | { ok: true; shelf: PublicShelf }
  | { ok: false; reason: 'notFound' | 'expired' | 'failed' }

export interface PublicShelfDeps {
  /** いま開いている URL のトークン。形が違えば null */
  token(): string | null
  load(token: string): Promise<PublicShelfResult>
}

/**
 * URL からトークンを読む。`/s/<32桁>` の最後の区切りだけを見る。
 *
 * 本体のルータは URL を使わないが、共有リンクは URL でしか渡せない。
 * ここだけが例外で、しかも読むのは1つの値だけ。
 */
function tokenFromPath(pathname: string): string | null {
  return readShareToken(pathname.split('/').filter(Boolean).at(-1) ?? null)
}

/** 本番の依存。Edge Function を直接叩く */
export function fetchPublicShelfDeps(): PublicShelfDeps {
  return {
    token: () => tokenFromPath(location.pathname),

    load: async (token) => {
      // supabase-js は通さない。ここで要るのは GET が1回だけで、
      // 認証も要らない。セッションを作る道具をこのページに持ち込まない
      const env = readSupabaseEnv(import.meta.env as unknown as Record<string, string | undefined>)
      const url = `${env.url}/functions/v1/read-shelf-by-token?token=${encodeURIComponent(token)}`

      try {
        const response = await fetch(url, { headers: { apikey: env.publishableKey } })

        if (response.ok) {
          const body = (await response.json()) as { shelf: PublicShelf }
          const books = body.shelf.books.map((book) => {
            if (showRakutenProducts && isRakutenPurchaseUrl(book.purchaseUrl)) return book
            return { ...book, coverUrl: null, purchaseUrl: null }
          })
          return { ok: true, shelf: { ...body.shelf, books } }
        }
        if (response.status === 404) return { ok: false, reason: 'notFound' }
        if (response.status === 410) return { ok: false, reason: 'expired' }
        return { ok: false, reason: 'failed' }
      } catch {
        // 通信そのものが失敗した。「本棚が無い」とは言わない
        return { ok: false, reason: 'failed' }
      }
    },
  }
}

/**
 * 公開ページに並ぶ1冊。
 *
 * 本棚の一覧と違って表紙を敷き詰めず、1冊1行にする。見に来た人はこの本棚を
 * 知らないので、書影だけでは何の本か分からない。書名・著者・出版社を必ず
 * 文字で出す。
 */
function PublicBookRow(props: { book: PublicBook }) {
  const [failed, setFailed] = createSignal(false)
  const cover = () => (failed() ? null : coverSourceFor(props.book))

  return (
    <li class="flex gap-3.5 border-b border-border bg-surface p-4">
      {/* 枠の高さは決めず、書影そのものの形に合わせる。判型は本ごとに違う
          ので、決め打ちの比率に流し込むと表紙の端が切れて書名が読めなくなる。
          self-start が無いと、枠が行の高さまで引き伸ばされて下に色板が残る */}
      <div
        class="w-14 flex-none self-start overflow-hidden rounded-[3px] border border-border border-l-[3px] border-l-ink/18"
        style={{ background: coverTint(props.book.title) }}
      >
        <Show
          when={cover()}
          fallback={
            // 書影が無いときだけ、本の判型に近い比率で色板を出す。空の板に
            // しないのは、棚に本が並んでいるように見せるため。書名はすぐ右に
            // あるので、読み上げでは繰り返さない
            // line-clamp は display を -webkit-box にするので、比率は外側の
            // 箱に持たせる。同じ要素に重ねると display の取り合いになる
            <div aria-hidden="true" class="aspect-[102/146] p-[5px]">
              <span class="line-clamp-6 text-[9px] leading-[1.4] font-medium text-ink-2 text-pretty">
                {props.book.title}
              </span>
            </div>
          }
        >
          {(url) => (
            <img
              class="block w-full"
              src={url()}
              // 書名はすぐ隣にあるので、読み上げでは繰り返さない
              alt=""
              loading="lazy"
              onError={() => setFailed(true)}
            />
          )}
        </Show>
      </div>

      <div class="flex min-w-0 flex-1 flex-col gap-[5px]">
        <p class="text-[14px] leading-[1.5] font-bold text-pretty">{props.book.title}</p>
        <Show when={props.book.authors.length > 0}>
          <p class="text-[12px] text-ink-2">{props.book.authors.join(' / ')}</p>
        </Show>
        <Show when={props.book.publisher !== null || props.book.publishedYear !== null}>
          <p class="text-[11px] text-muted">
            {[props.book.publisher, props.book.publishedYear].filter(Boolean).join(' · ')}
          </p>
        </Show>

        <Show when={props.book.purchaseUrl}>
          {(url) => (
            <a
              class="mt-[3px] flex min-h-11 items-center gap-1.5 text-[12px] font-bold text-accent no-underline"
              href={url()}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span>楽天ブックスで見る</span>
              <FiExternalLink class="flex-none" size={13} stroke-width={1.8} />
            </a>
          )}
        </Show>
      </div>
    </li>
  )
}

/** 見せるものが無いときの1枚。理由ごとに言い分ける */
function Blank(props: { title: string; body: string }) {
  return (
    <div class="flex flex-1 flex-col items-center justify-center gap-2 px-8 py-20">
      <p class="text-[17px] font-bold">{props.title}</p>
      <p class="text-center text-[13px] leading-[1.8] text-muted text-pretty">{props.body}</p>
    </div>
  )
}

export interface PublicShelfScreenProps {
  /** 差し替え可能にしてあるのはテストのため */
  deps?: PublicShelfDeps
}

/**
 * 閲覧リンクで開く本棚。
 *
 * 出すのは書誌と購入リンクだけ。メモ・評価・置き場所・ステータス・タグは
 * そもそもここまで届かない（DB の public_shelf_items ビューが列を落とす）。
 *
 * 詳細画面は無い。行はタップできる要素にしない。詳細に載っているのは
 * どれも公開しないと決めたもので、開いても見せるものが残らない。
 * 自分用の詳細画面をここへ流用しないこと。
 */
export default function PublicShelfScreen(props: PublicShelfScreenProps) {
  const [result, setResult] = createSignal<PublicShelfResult>()
  const deps = () => props.deps ?? fetchPublicShelfDeps()

  onMount(async () => {
    const token = deps().token()
    if (token === null) {
      setResult({ ok: false, reason: 'notFound' })
      return
    }

    const loaded = await deps().load(token)
    setResult(loaded)

    // タブと履歴とブックマークに残るのは本棚の名前。開くまで名前が
    // 分からないので、public.html の固定値をここで置き換える。
    // 開けなかったときは触らない。見せられなかった本棚の名前を、
    // 見せられない画面の裏で名乗る理由が無い
    if (loaded.ok) document.title = loaded.shelf.name
  })

  const shelf = () => {
    const current = result()
    return current?.ok === true ? current.shelf : undefined
  }

  const failedWith = (reason: 'notFound' | 'expired' | 'failed') => {
    const current = result()
    return current?.ok === false && current.reason === reason
  }

  return (
    <main class="mx-auto flex min-h-[100dvh] max-w-[480px] flex-col bg-paper">
      <Switch
        fallback={
          <p class="px-5 py-6 text-[13px] text-muted">読み込んでいます…</p>
        }
      >
        <Match when={shelf()}>
          {(current) => (
            <>
              <header class="flex flex-none flex-col gap-[7px] border-b border-border bg-surface px-5 pt-[26px] pb-[18px]">
                <p class="text-[11px] tracking-[0.1em] text-muted">公開ページ</p>
                <h1 class="text-[21px] leading-[1.4] font-bold text-pretty">
                  {current().name}
                </h1>
                <p class="text-[12px] text-muted">
                  <span class="font-mono text-[13px] tabular-nums text-ink-2">
                    {current().count}
                  </span>
                  <Show when={current().updatedAt}>
                    {(at) => (
                      <>
                        {' 冊 · 最終更新 '}
                        <span class="font-mono tabular-nums">{formatAddedAt(at())}</span>
                      </>
                    )}
                  </Show>
                  <Show when={current().updatedAt === null}> 冊</Show>
                </p>
              </header>

              <Show
                when={current().books.length > 0}
                fallback={
                  <Blank
                    title="まだ1冊もありません"
                    body="この本棚に本が入ると、ここに並びます。"
                  />
                }
              >
                <ul class="flex-1">
                  <For each={current().books}>{(book) => <PublicBookRow book={book} />}</For>
                </ul>
              </Show>

              <footer class="flex flex-none flex-col gap-1.5 border-t border-border px-5 pt-4 pb-[calc(24px+env(safe-area-inset-bottom))]">
                <p class="text-[11px] leading-[1.8] text-muted">
                  <BookDataCredits
                    rakuten={current().books.some((book) => book.purchaseUrl !== null)}
                  />
                </p>
                <p class="text-[11px] leading-[1.8] text-muted">
                  メモ・評価・置き場所は公開されません
                </p>
              </footer>
            </>
          )}
        </Match>

        <Match when={failedWith('expired')}>
          <Blank
            title="このリンクは終了しています"
            body="本棚の持ち主が公開をやめました。もう一度見るには、新しいリンクをもらってください。"
          />
        </Match>

        <Match when={failedWith('notFound')}>
          <Blank
            title="本棚が見つかりません"
            body="リンクが途中で切れているか、公開が終わっています。"
          />
        </Match>

        <Match when={failedWith('failed')}>
          {/* 読めなかっただけかもしれない。「無い」と言い切らない */}
          <Blank
            title="本棚を読めませんでした"
            body="通信に失敗したようです。しばらくしてから開き直してください。"
          />
        </Match>
      </Switch>
    </main>
  )
}

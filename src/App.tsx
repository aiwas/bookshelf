import { Match, Switch, createSignal } from 'solid-js'
import AccountScreen from './AccountScreen.tsx'
import BookDetailScreen from './BookDetailScreen.tsx'
import LibrarySettingsScreen from './LibrarySettingsScreen.tsx'
import ManualEntryScreen from './ManualEntryScreen.tsx'
import ReviewScreen from './ReviewScreen.tsx'
import ScanScreen from './ScanScreen.tsx'
import ShelfScreen from './ShelfScreen.tsx'
import type { Library } from './lib/library.ts'
import type { ShelfEntry } from './lib/shelf.ts'

/**
 * 表示中の画面。
 *
 * 起点は本棚。スキャンと一括登録はそこから出入りする一時的な作業なので、
 * 終わったら本棚へ帰す。帰った先で追加した本がそのまま並ぶ。
 *
 * 起動時にはサインインしない。アカウントを作るのは一括登録に入ってから
 * （ReviewScreen 側）。各画面が自分に必要な認証を自分で用意するので、
 * ここでセッションの完了を待つ必要もない。
 *
 * 手動入力と一括登録は入口が複数あるので、戻り先を自分では決められない。
 * 呼んだ側が back に画面ごと持たせる。空の本棚から手入力に入った人を
 * スキャン画面に落とすと、頼んでいないカメラの許可を求めることになる。
 */
type View =
  | { name: 'shelf' }
  | { name: 'scan' }
  | { name: 'review'; isbns: readonly string[]; back: View }
  | { name: 'detail'; entry: ShelfEntry }
  | { name: 'manual'; back: View }
  | { name: 'account'; back: View }
  | { name: 'library'; library: Library; deletable: boolean; back: View }

export default function App() {
  const [view, setView] = createSignal<View>({ name: 'shelf' })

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

  /** 手動入力中だけ、戻り先ごと返す */
  const manual = () => {
    const current = view()
    return current.name === 'manual' ? current : undefined
  }

  /** アカウント画面。ここも戻り先を持たされる */
  const account = () => {
    const current = view()
    return current.name === 'account' ? current : undefined
  }

  /** 本棚そのものの設定。消せるかどうかは呼んだ側が数えて渡す */
  const librarySettings = () => {
    const current = view()
    return current.name === 'library' ? current : undefined
  }

  const SHELF: View = { name: 'shelf' }
  const SCAN: View = { name: 'scan' }

  return (
    <Switch>
      <Match when={view().name === 'shelf'}>
        {/* 本棚は Switch から外れるたびに作り直されるので、アカウントを
            触って戻ってくれば蔵書は読み直される */}
        <ShelfScreen
          onScan={() => setView(SCAN)}
          onManual={() => setView({ name: 'manual', back: SHELF })}
          onAccount={() => setView({ name: 'account', back: SHELF })}
          onOpen={(entry) => setView({ name: 'detail', entry })}
          onSettings={(library, deletable) =>
            setView({ name: 'library', library, deletable, back: SHELF })
          }
        />
      </Match>
      <Match when={account()}>
        {(current) => (
          <AccountScreen
            onBack={() => setView(current().back)}
            onSettings={(library, deletable) =>
              setView({ name: 'library', library, deletable, back: current() })
            }
          />
        )}
      </Match>
      {/* 名前を変えても消しても、本棚へ帰れば作り直されるので読み直しは要らない。
          消した本棚を覚えたままでも、開き直すときに先頭へ落ちる */}
      <Match when={librarySettings()}>
        {(current) => (
          <LibrarySettingsScreen
            library={current().library}
            deletable={current().deletable}
            onBack={() => setView(current().back)}
            onDeleted={() => setView(SHELF)}
          />
        )}
      </Match>
      <Match when={detail()}>
        {(current) => <BookDetailScreen entry={current().entry} onBack={() => setView(SHELF)} />}
      </Match>
      <Match when={view().name === 'scan'}>
        <ScanScreen
          onReview={(isbns) => setView({ name: 'review', isbns, back: SCAN })}
          onBack={() => setView(SHELF)}
          onManual={() => setView({ name: 'manual', back: SCAN })}
        />
      </Match>
      {/* 打った1冊も一括登録の画面に渡す。書誌の照会も重複の扱いも
          そちらが既に持っているので、経路を分けない */}
      <Match when={manual()}>
        {(current) => (
          <ManualEntryScreen
            onSubmit={(isbn13) => setView({ name: 'review', isbns: [isbn13], back: current() })}
            onBack={() => setView(current().back)}
          />
        )}
      </Match>
      <Match when={review()}>
        {(current) => (
          <ReviewScreen
            isbns={current().isbns}
            onBack={() => setView(current().back)}
            onDone={() => setView(SHELF)}
          />
        )}
      </Match>
    </Switch>
  )
}

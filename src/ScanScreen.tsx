import { For, Show, createSignal, onCleanup, onMount } from 'solid-js'
import { isTorchSupported, openBackCamera, setTorch, stopStream } from './lib/camera.ts'
import { createBarcodeDecode, decodeEngine, prewarmDecoder } from './lib/decoder.ts'
import { centerBand } from './lib/roi.ts'
import { createScanner } from './lib/scanner.ts'

/** 秒間およそ12回に間引く。毎フレーム回すと iPhone が発熱して処理も落ちる */
const FRAME_INTERVAL_MS = 1000 / 12

interface Hit {
  isbn: string
  atMs: number
}

export interface ScanScreenProps {
  /** 読み取ったISBNを持って一括登録へ進む */
  onReview: (isbns: readonly string[]) => void
  /** 何も読まずに本棚へ帰る */
  onBack: () => void
  /** ISBN を手で打つ画面へ */
  onManual: () => void
}

/**
 * どちらの実装で読めているかを示すバッジ。開発中だけ出す。
 *
 * 速さを追うときには要るが、利用者には関係がない。本番では代わりに
 * 同じ幅の余白を置いて、見出しが中央からずれないようにする。
 *
 * JSX の中に条件を書かず関数に切り出してあるのは、ビルド時に
 * import.meta.env.DEV が false へ畳まれたとき、この枝ごと落とすため。
 * JSX 内の条件式は Solid が関数に包むので、文言が本番のバンドルに残る。
 */
function engineBadge() {
  if (!import.meta.env.DEV) return <span class="bar-spacer" />

  return (
    <span class="engine" title="デコードに使われている実装">
      {decodeEngine === 'native' ? 'ネイティブ' : 'wasm'}
    </span>
  )
}

export default function ScanScreen(props: ScanScreenProps) {
  const [error, setError] = createSignal<string>()
  const [preparing, setPreparing] = createSignal(false)
  const [running, setRunning] = createSignal(false)
  const [hits, setHits] = createSignal<Hit[]>([])
  const [flash, setFlash] = createSignal(false)
  const [torchOn, setTorchOn] = createSignal(false)
  const [torchAvailable, setTorchAvailable] = createSignal(false)

  let video!: HTMLVideoElement
  let stream: MediaStream | undefined
  let canvas: HTMLCanvasElement | undefined
  let stopped = false

  const scanner = createScanner({ decode: createBarcodeDecode() })

  function grabRoi(): HTMLCanvasElement | undefined {
    const rect = centerBand(video.videoWidth, video.videoHeight)
    if (rect.sw === 0) return undefined

    canvas ??= document.createElement('canvas')
    canvas.width = rect.sw
    canvas.height = rect.sh
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return undefined

    ctx.drawImage(video, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.sw, rect.sh)
    return canvas
  }

  async function readOnce() {
    const roi = grabRoi()
    if (!roi) return

    const confirmed = await scanner.scan(roi)
    if (confirmed.length === 0) return

    // 合図は振動のみ。ただし Safari に navigator.vibrate は無いので、
    // 音の代わりに読み取り枠を一瞬光らせて iOS でも合図が残るようにする
    navigator.vibrate?.(40)
    setFlash(true)
    setTimeout(() => setFlash(false), 180)

    const at = performance.now()
    setHits((prev) => [...confirmed.map((isbn) => ({ isbn, atMs: at })), ...prev])
  }

  function loop() {
    if (stopped) return

    const request = video.requestVideoFrameCallback?.bind(video)
    let last = 0

    const step = async (now: number) => {
      if (stopped) return
      if (now - last >= FRAME_INTERVAL_MS) {
        last = now
        try {
          await readOnce()
        } catch (cause) {
          setError(`デコードに失敗しました: ${String(cause)}`)
        }
      }
      if (request) request(step)
      else setTimeout(() => step(performance.now()), FRAME_INTERVAL_MS)
    }

    if (request) request(step)
    else step(performance.now())
  }

  async function start() {
    setError(undefined)
    try {
      // iOS では wasm の初回ロードが数百KB分かかる。カメラを開ける前に
      // 済ませておかないと、最初の1冊だけ極端に遅く見える
      setPreparing(true)
      await prewarmDecoder()
      setPreparing(false)

      stream = await openBackCamera()
      video.srcObject = stream
      video.muted = true
      await video.play()

      setTorchAvailable(isTorchSupported(stream))
      stopped = false
      setRunning(true)
      loop()
    } catch (cause) {
      setPreparing(false)
      setError(
        `カメラを開けませんでした。HTTPS で開いているか、権限を許可したかを確認してください（${String(cause)}）`,
      )
    }
  }

  function stop() {
    stopped = true
    setRunning(false)
    if (stream) stopStream(stream)
    stream = undefined
  }

  function reset() {
    scanner.reset()
    setHits([])
  }

  async function toggleTorch() {
    if (!stream) return
    const next = !torchOn()
    await setTorch(stream, next)
    setTorchOn(next)
  }

  /**
   * 開いたらすぐ読み取りに入る。
   *
   * この画面に来ている時点で読み取る意思は決まっているので、もう一度
   * 「スキャンをはじめる」を押させる意味が無い。本棚の空状態から来ると、
   * 同じ文言のボタンを続けて2回押すことになっていた。
   *
   * 失敗したときは下のボタンが「スキャンをはじめる」に戻るので、
   * 権限を許可し直してからやり直せる。
   */
  onMount(() => void start())

  onCleanup(stop)

  return (
    <main class="spike">
      <header class="bar">
        <button type="button" class="linklike" onClick={props.onBack}>
          戻る
        </button>
        <span class="bar-title">スキャン</span>
        {engineBadge()}
      </header>

      <div class="viewfinder">
        <video ref={video} class="video" autoplay muted playsinline />
        <div class="roi" classList={{ 'roi-flash': flash() }} />
        <p class="hint">上段のISBNだけを読みます</p>
      </div>

      <Show when={error()}>
        {(message) => <p class="error">{message()}</p>}
      </Show>

      <ul class="hits">
        <For each={hits()} fallback={<li class="empty">まだ何も読み取っていません</li>}>
          {(hit) => (
            <li class="hit">
              <span class="mono">{hit.isbn}</span>
            </li>
          )}
        </For>
      </ul>

      <footer class="actions">
        <Show
          when={running()}
          fallback={
            <>
              {/* カメラの無い端末やバーコードの読めない本のための逃げ道。
                  スキャンを始める前でも押せる位置に置く */}
              <button type="button" class="btn outline" onClick={props.onManual}>
                手動で入力
              </button>
              <button type="button" class="btn primary" onClick={start} disabled={preparing()}>
                {preparing() ? '読み取りエンジンを準備中…' : 'スキャンをはじめる'}
              </button>
            </>
          }
        >
          {/* 補助のボタンは文字が折り返さない幅までに留める。
              余った幅は、読み取った本を持って進むボタンに渡す */}
          <Show when={torchAvailable()}>
            <button type="button" class="btn outline compact" onClick={toggleTorch}>
              ライト {torchOn() ? 'ON' : 'OFF'}
            </button>
          </Show>
          <button type="button" class="btn outline compact" onClick={reset}>
            リセット
          </button>
          <button
            type="button"
            class="btn primary"
            disabled={hits().length === 0}
            onClick={() => {
              stop()
              props.onReview(hits().map((hit) => hit.isbn))
            }}
          >
            一括登録へ ({hits().length})
          </button>
        </Show>
      </footer>
    </main>
  )
}

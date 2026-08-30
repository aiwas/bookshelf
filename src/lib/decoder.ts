// この2行は順番が意味を持つ。nativeProbe を先に評価させる
import { hasNativeBarcodeDetector } from './nativeProbe.ts'
import { prepareZXingModule } from 'barcode-detector/polyfill'

// wasm は既定で jsdelivr から取得される。実機では初回スキャンが
// ネットワーク待ちになるため、自前でバンドルして配信する
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'

import type { Decode } from './scanner.ts'

export type DecodeEngine = 'native' | 'wasm'

/** Android は OS のネイティブ実装、iOS は zxing-wasm が使われる */
export const decodeEngine: DecodeEngine = hasNativeBarcodeDetector ? 'native' : 'wasm'

/**
 * wasm を先に読み込んでおく。
 *
 * ネイティブ実装がある環境では不要なので何もしない（呼ぶと1MB弱を
 * 無駄に取得することになる）。
 */
export async function prewarmDecoder(): Promise<void> {
  if (decodeEngine === 'native') return
  await prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? wasmUrl : `${prefix}${path}`,
    },
    fireImmediately: true,
  })
}

/** ISBN は EAN-13 なので、フォーマットを絞ってデコーダの仕事を減らす */
export function createBarcodeDecode(): Decode<ImageBitmapSource> {
  const detector = new BarcodeDetector({ formats: ['ean_13'] })
  return async (frame) => {
    const found = await detector.detect(frame)
    return found.map((barcode) => barcode.rawValue)
  }
}

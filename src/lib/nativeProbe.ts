/**
 * ポリフィルを読み込む前にネイティブ実装の有無を記録する。
 *
 * barcode-detector/polyfill は globalThis.BarcodeDetector が未定義のときだけ
 * wasm 実装を入れるため、読み込んだ後では native と wasm を区別できない。
 * このモジュールは decoder.ts より先に評価される必要がある。
 */
export const hasNativeBarcodeDetector = 'BarcodeDetector' in globalThis

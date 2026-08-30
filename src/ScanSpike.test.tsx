import { render, screen } from '@solidjs/testing-library'
import { describe, expect, it } from 'vitest'
import ScanSpike from './ScanSpike.tsx'

describe('ScanSpike', () => {
  it('スキャン開始前は開始ボタンと空の状態を出す', () => {
    render(() => <ScanSpike />)

    expect(screen.getByRole('button', { name: 'スキャンをはじめる' })).toBeInTheDocument()
    expect(screen.getByText('まだ何も読み取っていません')).toBeInTheDocument()
  })

  it('ネイティブ実装が無い環境では wasm と表示する', () => {
    // jsdom には BarcodeDetector が無いため、ポリフィル側が使われる
    render(() => <ScanSpike />)
    expect(screen.getByText('wasm')).toBeInTheDocument()
  })
})

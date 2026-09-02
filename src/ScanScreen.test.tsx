import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ScanScreen from './ScanScreen.tsx'

const noop = () => {}

describe('ScanScreen', () => {
  it('スキャン開始前は開始ボタンと空の状態を出す', () => {
    render(() => <ScanScreen onReview={noop} onBack={noop} />)

    expect(screen.getByRole('button', { name: 'スキャンをはじめる' })).toBeInTheDocument()
    expect(screen.getByText('まだ何も読み取っていません')).toBeInTheDocument()
  })

  it('ネイティブ実装が無い環境では wasm と表示する', () => {
    // jsdom には BarcodeDetector が無いため、ポリフィル側が使われる
    render(() => <ScanScreen onReview={noop} onBack={noop} />)
    expect(screen.getByText('wasm')).toBeInTheDocument()
  })

  it('戻るを押すと本棚に帰る', async () => {
    const onBack = vi.fn()
    render(() => <ScanScreen onReview={noop} onBack={onBack} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

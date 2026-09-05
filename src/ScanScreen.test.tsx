import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ScanScreen from './ScanScreen.tsx'

const noop = () => {}

describe('ScanScreen', () => {
  it('スキャン開始前は開始ボタンと空の状態を出す', () => {
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)

    expect(screen.getByRole('button', { name: 'スキャンをはじめる' })).toBeInTheDocument()
    expect(screen.getByText('まだ何も読み取っていません')).toBeInTheDocument()
  })

  it('計測の表示は出さない', () => {
    // 読み取りの実証のために出していたもの。完成形の画面には要らない
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)

    expect(screen.queryByText('ms / フレーム')).not.toBeInTheDocument()
    expect(screen.queryByText('秒')).not.toBeInTheDocument()
  })

  it('ネイティブ実装が無い環境では wasm と表示する', () => {
    // jsdom には BarcodeDetector が無いため、ポリフィル側が使われる
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)
    expect(screen.getByText('wasm')).toBeInTheDocument()
  })

  it('戻るを押すと本棚に帰る', async () => {
    const onBack = vi.fn()
    render(() => <ScanScreen onReview={noop} onBack={onBack} onManual={noop} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('スキャンを始める前でも手動入力へ行ける', async () => {
    const onManual = vi.fn()
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={onManual} />)

    await userEvent.click(screen.getByRole('button', { name: '手動で入力' }))
    expect(onManual).toHaveBeenCalled()
  })
})

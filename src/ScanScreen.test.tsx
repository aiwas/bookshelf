import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ScanScreen from './ScanScreen.tsx'

const noop = () => {}

describe('ScanScreen', () => {
  it('開いた時点で読み取りの支度に入る', () => {
    // この画面に来ている時点で読み取る意思は決まっている。
    // もう一度「スキャンをはじめる」を押させない
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)

    expect(screen.getByRole('button', { name: /準備中/ })).toBeDisabled()
    expect(screen.getByText('まだ何も読み取っていません')).toBeInTheDocument()
  })

  it('カメラを開けなければ理由を出して、やり直せるようにする', async () => {
    // jsdom には navigator.mediaDevices が無いので、実機で権限を
    // 断られたときと同じ経路を通る
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)

    expect(await screen.findByText(/カメラを開けませんでした/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'スキャンをはじめる' })).toBeEnabled()
  })

  it('計測の表示は出さない', () => {
    // 読み取りの実証のために出していたもの。完成形の画面には要らない
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)

    expect(screen.queryByText('ms / フレーム')).not.toBeInTheDocument()
    expect(screen.queryByText('秒')).not.toBeInTheDocument()
  })

  it('開発中はどちらの実装で読んでいるかを出す', () => {
    // jsdom には BarcodeDetector が無いため、ポリフィル側が使われる。
    // テストは開発モードで走るのでバッジは出る
    expect(import.meta.env.DEV).toBe(true)
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={noop} />)
    expect(screen.getByText('wasm')).toBeInTheDocument()
  })

  it('戻るを押すと本棚に帰る', async () => {
    const onBack = vi.fn()
    render(() => <ScanScreen onReview={noop} onBack={onBack} onManual={noop} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })

  it('カメラが使えないときは手動入力へ逃がす', async () => {
    const onManual = vi.fn()
    render(() => <ScanScreen onReview={noop} onBack={noop} onManual={onManual} />)

    await userEvent.click(await screen.findByRole('button', { name: '手動で入力' }))
    expect(onManual).toHaveBeenCalled()
  })
})

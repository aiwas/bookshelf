import { render, screen } from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import ManualEntryScreen from './ManualEntryScreen.tsx'

const noop = () => {}

describe('ManualEntryScreen', () => {
  it('打ちかけの間は何も咎めない', async () => {
    render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '978487')

    expect(screen.queryByText(/合いません/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この本を追加' })).toBeDisabled()
  })

  it('桁が揃って check digit も合えばそう伝える', async () => {
    render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115894')

    expect(screen.getByText('チェックディジット一致')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この本を追加' })).toBeEnabled()
  })

  it('チェックディジットが合わなければ知らせて、進ませない', async () => {
    render(() => <ManualEntryScreen onSubmit={noop} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115890')

    expect(screen.getByText('チェックディジットが合いません')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'この本を追加' })).toBeDisabled()
  })

  it('ハイフン付きで打っても通る', async () => {
    const onSubmit = vi.fn()
    render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '978-4-87311-589-4')
    await userEvent.click(screen.getByRole('button', { name: 'この本を追加' }))

    expect(onSubmit).toHaveBeenCalledWith('9784873115894')
  })

  it('ISBN-10 で打たれたら13桁に直して渡す', async () => {
    const onSubmit = vi.fn()
    render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '4873115655')
    await userEvent.click(screen.getByRole('button', { name: 'この本を追加' }))

    expect(onSubmit).toHaveBeenCalledWith('9784873115658')
  })

  it('Enter でも進める', async () => {
    const onSubmit = vi.fn()
    render(() => <ManualEntryScreen onSubmit={onSubmit} onBack={noop} />)

    await userEvent.type(screen.getByLabelText('ISBN（13桁）'), '9784873115894{Enter}')

    expect(onSubmit).toHaveBeenCalledWith('9784873115894')
  })

  it('戻るを押すとスキャンに帰る', async () => {
    const onBack = vi.fn()
    render(() => <ManualEntryScreen onSubmit={noop} onBack={onBack} />)

    await userEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(onBack).toHaveBeenCalled()
  })
})

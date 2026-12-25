import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { StatusBanner } from './status-banner'

it('dismisses a confirmation after 1.6 seconds while keeping errors visible', () => {
  vi.useFakeTimers()
  try {
    render(<><StatusBanner variant="success" message="Saved" /><StatusBanner variant="error" message="Check time" /></>)
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    act(() => vi.advanceTimersByTime(1600))
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Check time')
  } finally {
    vi.useRealTimers()
  }
})

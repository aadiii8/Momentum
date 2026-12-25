import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const updateServiceWorkerMock = vi.fn(async () => {})
const setNeedRefreshMock = vi.fn()
let mockNeedRefresh = false

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [mockNeedRefresh, setNeedRefreshMock],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: updateServiceWorkerMock,
  }),
}))

import { PwaUpdateBanner } from '@/components/layout/PwaUpdateBanner'

describe('PwaUpdateBanner', () => {
  beforeEach(() => {
    mockNeedRefresh = false
    updateServiceWorkerMock.mockClear()
    setNeedRefreshMock.mockClear()
  })

  it('stays hidden when no service worker update is waiting', () => {
    const { container } = render(<PwaUpdateBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('displays update prompt and invokes updateServiceWorker(true) or dismisses', async () => {
    mockNeedRefresh = true
    render(<PwaUpdateBanner />)

    expect(screen.getByText(/new version of Momentum is available/i)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Update$/i }))
    expect(updateServiceWorkerMock).toHaveBeenCalledWith(true)

    await userEvent.click(screen.getByRole('button', { name: /Dismiss/i }))
    expect(setNeedRefreshMock).toHaveBeenCalledWith(false)
  })
})

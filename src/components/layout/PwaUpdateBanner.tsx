import { useRegisterSW } from 'virtual:pwa-register/react'
import { Button } from '@/components/ui/button'

/** Non-intrusive prompt-mode service worker update banner. */
export function PwaUpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error('Service worker registration failed:', error)
    },
  })

  if (!needRefresh) {
    return null
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/40 bg-[#141320] px-4 py-2 text-[12px]"
    >
      <span className="text-foreground">
        A new version of Momentum is available. Reload to apply the update safely.
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => setNeedRefresh(false)}
        >
          Dismiss
        </Button>
        <Button
          type="button"
          size="xs"
          onClick={() => void updateServiceWorker(true)}
        >
          Update
        </Button>
      </div>
    </div>
  )
}

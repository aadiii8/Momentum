import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, Info } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StatusBannerProps {
  variant: 'success' | 'error' | 'info'
  message: string
  className?: string
}

/** Minimal inline feedback banner for status and validation messages. */
export function StatusBanner({ variant, message, className }: StatusBannerProps) {
  if (variant === 'success') return <Confirmation key={message} message={message} />
  const Icon = variant === 'error' ? AlertCircle : Info

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2 rounded-md border px-3 py-2 text-[13px]',
        variant === 'error' && 'border-red-500/25 bg-red-500/[0.07] text-red-400',
        variant === 'info' && 'border-border bg-muted/50 text-muted-foreground',
        className,
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  )
}

function Confirmation({ message }: { message: string }) {
  const [visible, show] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => show(false), 1600)
    return () => window.clearTimeout(timer)
  }, [])
  return visible ? createPortal(
    <div role="status" className="pointer-events-none fixed right-5 bottom-5 z-[100] max-w-xs truncate rounded-md border border-border bg-card px-3 py-2 text-xs shadow-md">
      {message}
    </div>, document.body
  ) : null
}

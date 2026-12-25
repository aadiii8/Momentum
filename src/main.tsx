import { invoke, isTauri } from '@tauri-apps/api/core'
import { setTrackingTime } from '@/domain/tracking-clock'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/app/App'
import '@/index.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root mount element "#root" was not found.')
}

const root = createRoot(rootElement)
async function mount() {
  if (isTauri()) setTrackingTime(await invoke<number>('tracking_time'))
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void mount().catch(() => root.render(<p role="alert">Unable to start the tracking clock. Reopen Momentum.</p>))

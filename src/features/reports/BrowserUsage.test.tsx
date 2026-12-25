import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { automaticTimeline } from '@/domain/desktop'
import { useBrowserPanel } from './BrowserUsage'

afterEach(()=>{ cleanup(); vi.unstubAllGlobals() })

function List() {
  const app={source:'app' as const,name:'brave',startedAt:0,endedAt:120000,projectId:null}
  const panel=useBrowserPanel(automaticTimeline([app,
    {...app,source:'site',name:'youtube.com',endedAt:90000},
    {...app,name:'chrome',startedAt:120000,endedAt:150000}],true))
  return <>{panel('brave','Brave','')}{panel('chrome','Chrome','')}</>
}

it('lazily opens one browser, allows crossing into the panel, dismisses on leave and opens on click',async()=>{
  vi.stubGlobal('ResizeObserver',class { observe(){} disconnect(){} unobserve(){} })
  render(<List/>)
  expect(screen.queryByText('YouTube')).toBeNull()
  const brave=screen.getByRole('button',{name:'Brave websites'})
  fireEvent.mouseEnter(brave)
  const panel=await screen.findByRole('dialog')
  expect(within(panel).getByText('YouTube')).toBeInTheDocument()
  expect(within(panel).getByText('30s')).toBeInTheDocument()
  fireEvent.mouseLeave(brave)
  fireEvent.mouseEnter(panel)
  await new Promise(resolve=>setTimeout(resolve,180))
  expect(screen.getByRole('dialog')).toBe(panel)
  fireEvent.mouseEnter(screen.getByRole('button',{name:'Google Chrome websites'}))
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(screen.queryByText('YouTube')).toBeNull()
  fireEvent.mouseLeave(screen.getByRole('dialog'))
  await screen.findByRole('button',{name:'Google Chrome websites',expanded:false})
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.click(brave)
  expect(screen.getByText('YouTube')).toBeInTheDocument()
})

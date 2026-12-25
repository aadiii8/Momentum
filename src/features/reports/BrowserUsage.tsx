import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Popover } from 'radix-ui'
import { browsers, websiteBreakdown, type Usage } from '@/domain/desktop'
import { appName, duration } from '@/domain/recorded-time'
import { formatDurationHms } from '@/domain/timer'

// Keep domain lookups local. No external favicon requests reveal browsing history.
const brands = new Map<string, [string, string]>([
  ['youtube.com', ['youtube','YouTube']], ['github.com', ['github','GitHub']],
  ['leetcode.com', ['leetcode','LeetCode']], ['spotify.com', ['spotify','Spotify']],
  ['reddit.com', ['reddit','Reddit']], ['google.com', ['google','Google']],
  ['twitch.tv', ['twitch','Twitch']], ['discord.com', ['discord','Discord']],
  ['stackoverflow.com', ['stackoverflow','Stack Overflow']], ['netflix.com', ['netflix','Netflix']],
  ['instagram.com', ['instagram','Instagram']], ['facebook.com', ['facebook','Facebook']],
  ['x.com', ['x','X']], ['wikipedia.org', ['wikipedia','Wikipedia']],
  ['figma.com', ['figma','Figma']], ['notion.so', ['notion','Notion']],
  ['chatgpt.com', ['openai','ChatGPT']], ['openai.com', ['openai','OpenAI']],
])

export function Sites({ browser, timeline, compact }: { browser:string; timeline:Usage[]; compact?:boolean }) {
  const {sites, unclassified} = useMemo(() => websiteBreakdown(timeline,browser), [timeline,browser])
  const total = sites.reduce((sum,[,ms])=>sum+ms,unclassified)
  const [all,showAll] = useState(false)
  const other = all ? 0 : sites.slice(6).reduce((sum,[,ms])=>sum+ms,0)
  function line(label:string,ms:number,icon?:string,domain?:string) {
    return <div key={domain ?? label} className="grid grid-cols-[16px_1fr_auto] items-center gap-x-2 gap-y-1 py-1.5" title={domain}>
      {icon ? <img width="16" height="16" alt="" src={'/site-icons/'+icon+'.svg'}/> :
        <span className="monogram">{domain ? domain[0]?.toUpperCase() : '·'}</span>}
      <span className="truncate">{label}</span>
      <span className="text-muted-foreground" title={formatDurationHms(ms)}>{duration(ms)}</span>
      <span className="col-start-2 col-end-4 h-[3px] overflow-hidden rounded-sm bg-white/10">
        <span className="block h-full bg-primary" style={{width:ms/total*100+'%'}}/>
      </span>
    </div>
  }
  return <>
    {!compact && <div className="mb-1 flex justify-between border-b border-border pb-2 font-medium">
      {appName(browser)}<span>{duration(total)}</span>
    </div>}
    {(all ? sites : sites.slice(0,6)).map(([domain,ms])=>{
      const brand=brands.get(domain)
      return line(brand?.[1] ?? domain,ms,brand?.[0],domain)
    })}
    {other>0 && <button className="w-full text-left" onClick={()=>showAll(true)}>
      {line('Other websites ('+(sites.length-6)+')',other)}
    </button>}
    {unclassified>0 && <div className="mt-1 border-t border-border pt-1">
      {line('Unclassified browser time',unclassified)}
    </div>}
  </>
}

export function useBrowserPanel(timeline:Usage[]) {
  const [open,setOpen]=useState<string>()
  const timer=useRef<number | undefined>(undefined)
  const cancel=()=>window.clearTimeout(timer.current)
  const close=()=>{ cancel(); setOpen(undefined) }
  useEffect(()=>{
    if (!open) return
    window.addEventListener('blur',close)
    return ()=>{ cancel(); window.removeEventListener('blur',close) }
  },[open])
  return (name:string,children:ReactNode,className:string) => {
    if (!browsers.has(name)) return <div key={name} className={className}>{children}</div>
    const show=()=>{cancel(); setOpen(name)}
    const leave=()=>{
      cancel()
      timer.current=window.setTimeout(()=>setOpen(current=>current===name?undefined:current),150)
    }
    return <Popover.Root key={name} open={open===name} onOpenChange={next=>next?show():close()}>
      <Popover.Anchor asChild>
        <button type="button" aria-haspopup="dialog" aria-expanded={open===name}
          data-browser-anchor={name} aria-label={appName(name)+' websites'} onMouseEnter={show} onMouseLeave={leave} onClick={show}
          className={className+' cursor-pointer hover:text-primary focus-visible:outline-primary'}>
          {children}
        </button>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content aria-label={appName(name)+' website usage'} align="start" sideOffset={4} collisionPadding={12}
          onInteractOutside={e=>{
            if (e.target instanceof Element &&
                e.target.closest('[data-browser-anchor]')?.getAttribute('data-browser-anchor') === name) e.preventDefault()
          }}
          onOpenAutoFocus={e=>e.preventDefault()} onCloseAutoFocus={e=>e.preventDefault()}
          onMouseEnter={cancel} onMouseLeave={leave}
          className="z-[90] w-80 max-w-[calc(100vw-24px)] overflow-y-auto rounded-md border border-border bg-[#1c1c1c] p-3 text-xs tabular-nums"
          style={{maxHeight:'min(380px,var(--radix-popover-content-available-height))'}}>
          <Sites browser={name} timeline={timeline}/>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  }
}

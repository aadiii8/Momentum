import { expect, it, vi } from 'vitest'
import { desktopLink } from '../src/desktop'
import type { BrowserRepository } from '../src/repository'

it('keeps only allowed domains and preserves the pause policy on native reconnect', async () => {
  vi.useFakeTimers()
  try {
    const postMessage=vi.fn()
    let reply!: (value:unknown)=>void
    let disconnect!: ()=>void
    const connectNative=vi.fn(()=>({
      postMessage, onDisconnect:{ addListener:(cb:typeof disconnect)=>{disconnect=cb} },
      onMessage:{ addListener:(cb:typeof reply)=>{reply=cb} },
    }))
    vi.stubGlobal('chrome',{
      runtime:{connectNative,getManifest:()=>({permissions:['nativeMessaging']})},
      storage:{local:{get:async()=>({desktop:true})}},
      idle:{setDetectionInterval:vi.fn(),queryState:async()=>'active'},
      windows:{getAll:async()=>[{id:1,focused:false},{id:2,incognito:true}]},
      tabs:{query:async(q:{active?:boolean})=>q.active?[{active:true,audible:true,url:'https://site.org/path'}]:[
        {audible:true,url:'https://example.org/private?token=1'},
        {audible:true,url:'https://hidden.org/a'},
        {audible:true,url:'https://blocked.org/b'},
        {audible:true,url:'https://secret.org',incognito:true},
      ]},
    })
    const db={
      now:Date.now, syncClock:vi.fn(),
      state:{get:async()=>({enabled:true,producerId:'id'})},
      desktopCommitted:vi.fn(),enabled:async()=>true,privacy:async()=>({excluded:['hidden.org']}),
      transaction:async(...args:unknown[])=> (args.at(-1) as ()=>unknown)(),
      intervals:{where:()=>({above:()=>({limit:()=>({toArray:async()=>[]})})})},
      prune:async()=>{},
    } as unknown as BrowserRepository
    const link=desktopLink(db,vi.fn())
    await link.status()
    expect(link.blocked()).toBe(true)
    reply({through:0,paused:false,excluded:['blocked.org'],trackingTime:123456})
    expect(db.syncClock).toHaveBeenCalledWith(123456)
    await vi.advanceTimersByTimeAsync(2000)
    expect(postMessage.mock.calls.at(-1)?.[0].hints).toEqual([
      ['background-site','example.org'],['background-site','site.org'],['window-site','site.org'],
    ])
    disconnect()
    expect(link.blocked()).toBe(false)
    expect(link.excluded('blocked.org')).toBe(true)
    await vi.advanceTimersByTimeAsync(10000)
    expect(connectNative).toHaveBeenCalledTimes(2)
    reply({through:0,paused:true})
    await vi.advanceTimersByTimeAsync(2000)
    expect(postMessage.mock.calls.at(-1)?.[0]).toEqual({producer:'id',rows:[]})
    reply({through:0,paused:false,excluded:['blocked.org']})
    await vi.advanceTimersByTimeAsync(2000)
    expect(postMessage.mock.calls.at(-1)?.[0].hints).toHaveLength(3)
    reply({through:0,paused:true})
    disconnect()
    expect(link.blocked()).toBe(true)
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

it('recovers a silent native connection without trusting a stale or invalid acknowledgement', async () => {
  vi.useFakeTimers()
  try {
    const replies: ((value:unknown)=>void)[]=[]
    const disconnect=vi.fn()
    const connectNative=vi.fn(()=>({
      postMessage:vi.fn(), disconnect, onDisconnect:{addListener:vi.fn()},
      onMessage:{addListener:(cb:(value:unknown)=>void)=>replies.push(cb)},
    }))
    vi.stubGlobal('chrome',{
      runtime:{connectNative,getManifest:()=>({permissions:['nativeMessaging']})},
      storage:{local:{get:async()=>({desktop:true})}},
      idle:{setDetectionInterval:vi.fn()},
    })
    const db={state:{get:async()=>({producerId:'id'})},now:Date.now,desktopCommitted:vi.fn()} as unknown as BrowserRepository
    const link=desktopLink(db,vi.fn())
    await link.status()
    await vi.advanceTimersByTimeAsync(30000)
    expect(disconnect).toHaveBeenCalledTimes(1)
    expect(connectNative).toHaveBeenCalledTimes(2)
    replies[0]!({through:500,paused:false})
    expect(link.blocked()).toBe(true)
    replies[1]!({through:40,paused:false})
    expect(db.desktopCommitted).toHaveBeenCalledExactlyOnceWith(40)
    expect(link.blocked()).toBe(false)
    replies[1]!({through:-1,paused:false})
    expect(link.blocked()).toBe(true)
    expect(db.desktopCommitted).toHaveBeenCalledTimes(1)
  } finally {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  }
})

import { trackingNow } from '@/domain/tracking-clock'
import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { desktop, options, usage } from '@/services/desktop'
import type { Observation } from '@/domain/screen-time'
import type { Usage } from '@/domain/desktop'
import type { Policy } from '@/domain/productivity'
import { getLocalDayWindow } from '@/domain/timer'

const emptySignals: Observation[]=[]
const emptyUsage: Usage[]=[]
type Snapshot = { signals:Observation[]; start:number; end:number; rows:Usage[]; policy?:Policy; now:number }

export function useRecorded(first:string,last:string,includeSignals=false) {
  const start=getLocalDayWindow(first).startMs, end=getLocalDayWindow(last).endMs
  const [data,setData]=useState<Snapshot>()
  const [error,setError]=useState('')
  const [revision,reload]=useState(0)
  useEffect(()=>{
    if(!desktop) return
    let live=true, busy=false
    let policyCache:Policy | undefined
    let timer:number | undefined
    async function refresh() {
      if(busy || document.hidden) return
      busy=true
      try {
        const [rows,policy,signals]=await Promise.all([
          usage(start,end),policyCache ?? options(),
          includeSignals ? invoke<Observation[]>('observations',{start,end}) : emptySignals,
        ])
        if(live) {
          policyCache=policy
          setData({rows,policy,signals,start,end,now:trackingNow()})
          setError('')
        }
      } catch { if(live) setError('Could not refresh desktop history.') }
      finally { busy=false }
    }
    function schedule() {
      clearInterval(timer)
      if(document.hidden) return
      void refresh()
      // Historical ranges do not need live polling. Recheck on focus.
      if (end>=trackingNow()) timer=window.setInterval(refresh,5000)
    }
    schedule()
    window.addEventListener('focus',schedule)
    document.addEventListener('visibilitychange',schedule)
    return ()=>{
      live=false
      clearInterval(timer)
      window.removeEventListener('focus',schedule)
      document.removeEventListener('visibilitychange',schedule)
    }
  },[start,end,includeSignals,revision])
  const current=data?.start===start && data.end===end ? data : undefined
  return {refresh:()=>reload(n=>n+1),start,end,signals:current?.signals??emptySignals,rows:current?.rows??emptyUsage,policy:current?.policy,error,ready:!desktop||!!current,now:current?.now??trackingNow()}
}

const icons:Record<string,string>=Object.assign(Object.create(null),{
  brave:'/site-icons/brave.svg', chrome:'/site-icons/googlechrome.svg', firefox:'/site-icons/firefox.svg',
})
export function useAppIcons(names:string[]) {
  const key=JSON.stringify([...new Set(names)].sort())
  const [,render]=useState(0)
  useEffect(()=>{
    if(!desktop) return
    let active=true
    const missing=(JSON.parse(key) as string[]).filter(name=>!icons[name] && name!=='Browser (unknown)')
    if(missing.length) invoke<Record<string,string>>('app_icons',{names:missing}).then(result=>{
      if(active) { Object.assign(icons,result); render(n=>n+1) }
    }).catch(()=>{})
    return ()=>{active=false}
  },[key])
  return icons
}

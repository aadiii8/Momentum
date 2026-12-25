import type { Activity, Category, FocusSession } from '@/domain/models'
import { applicationOf, automaticTimeline, type Usage } from '@/domain/desktop'
import { usageKind, type Kind, type Policy } from '@/domain/productivity'
import { enumerateDateKeys, getDateRangeForPreset, shiftDateKey } from '@/domain/analytics'
import { getLocalDayWindow } from '@/domain/timer'
import { formatLocalDateKey } from '@/domain/validation'

export type Period = 'Today' | 'Yesterday' | 'This week' | 'Last week' | 'This month' | 'Custom'

export function dateRange(period: Period, today:string, starts:0|1, custom:[string,string]):[string,string] {
  const monday = getDateRangeForPreset('thisWeek', today, starts).startDateKey
  switch (period) {
    case 'Today': return [today,today]
    case 'Yesterday': return [shiftDateKey(today,-1),shiftDateKey(today,-1)]
    case 'This week': return [monday, shiftDateKey(monday,6)]
    case 'Last week': return [shiftDateKey(monday,-7),shiftDateKey(monday,-1)]
    case 'This month': return [today.slice(0,8)+'01',today]
    case 'Custom': return custom
  }
}

export interface Span {
  start:number; end:number; title:string; project?:Category; kind:Kind
  focus:boolean; activity?:Activity; auto?:Usage
}

type Manual = Activity | FocusSession
export function recordedTime(
  from:number, to:number, source:Usage[], manual: Manual[],
  projects:Record<string,Category>, policy:Policy | undefined, now:number, timeline = automaticTimeline(source, true),
) {
  const stop = Math.min(to,now)
  const points: {at:number; add:boolean; item:Usage|Manual}[] = []
  function add(item:Usage|Manual, start:number, end:number) {
    const a=Math.max(start,from), b=Math.min(stop,end)
    if (a<b) points.push({at:a,add:true,item},{at:b,add:false,item})
  }
  for (const row of timeline) add(row,row.startedAt,row.endedAt)
  for (const item of manual) {
    const end=item.endedAt ?? now
    let start=item.startedAt
    for(const pause of [...item.pauseIntervals].sort((a,b)=>a.pausedAt-b.pausedAt)) {
      add(item,start,Math.min(pause.pausedAt,end))
      start=Math.max(start,pause.resumedAt ?? end)
    }
    add(item,start,end)
  }
  // A second belongs to one project. Focus takes priority over manual activity,
  // then the foreground site or app. Foreground usage stays visible beneath manual work.
  const auto=new Set<Usage>(), activities=new Set<Activity>(), focus=new Set<FocusSession>()
  const spans:Span[]=[]
  let previous=from
  for(const {at,item,add:enter} of points.sort((a,b)=>a.at-b.at)) {
    const visit=auto.values().next().value
    const task=activities.values().next().value
    const session=focus.values().next().value
    const record=session ?? task
    if(at>previous && (record || visit)) {
      const project=projects[record?.categoryId ?? visit?.projectId ?? visit?.browserProject ?? '']
      const kind= !record && visit && policy ? usageKind(visit,projects,policy)
        : project?.classification==='productive' ? 'productive' : 'neutral'
      const title=session?.label || (session ? 'Focus' : task?.title || (task ? 'Untitled' : visit?.name || ''))
      spans.push({ start:previous,end:at,title,project,kind,focus:!!session,activity:task,auto:visit })
    }
    if ('source' in item) enter ? auto.add(item) : auto.delete(item)
    else if ('mode' in item) enter ? focus.add(item) : focus.delete(item)
    else enter ? activities.add(item) : activities.delete(item)
    previous=at
  }
  return spans
}

export function summarize(spans:Span[], first:string, last:string) {
  const keys=enumerateDateKeys(first,last)
  const days=new Map(keys.map(k=>[k,0]))
  const hours=Array<number>(24).fill(0)
  const apps=new Map<string,number>(),projects=new Map<string,number>()
  let total=0,productive=0,distracting=0,focus=0
  for(const row of spans) {
    const ms=row.end-row.start
    total+=ms
    if(row.kind==='productive') productive+=ms
    if(row.kind==='distracting') distracting+=ms
    if(row.focus) focus+=ms
    const id=row.project?.id ?? ''
    projects.set(id,(projects.get(id)??0)+ms)
    if(row.auto) {
      const app = applicationOf(row.auto)
      apps.set(app,(apps.get(app)??0)+ms)
    }
    for(let t=row.start;t<row.end;) {
      const date=new Date(t), key=formatLocalDateKey(t)
      const end=Math.min(row.end,getLocalDayWindow(key).endMs,
        t+3600000-date.getMinutes()*60000-date.getSeconds()*1000-date.getMilliseconds())
      if(end<=t) break
      days.set(key,(days.get(key)??0)+(end-t))
      hours[date.getHours()]! += end-t
      t=end
    }
  }
  const rank=(m:Map<string,number>)=>[...m].sort((a,b)=>b[1]-a[1])
  return {total,productive,distracting,focus,days,hours,apps:rank(apps),projects:rank(projects),
    get sites() {
      const sites = new Map<string,number>()
      for (const {auto,start,end} of spans) {
        if (auto?.source==='site') sites.set(auto.name,(sites.get(auto.name)??0)+end-start)
      }
      return rank(sites)
    },
  }
}

export function duration(ms:number) {
  const seconds=Math.floor(ms/1000), minutes=Math.floor(seconds/60)
  if(!minutes) return seconds ? seconds+'s' : ms ? '<1s' : '0m'
  if(minutes<60) return minutes+'m'+(seconds%60 ? ' '+seconds%60+'s':'')
  return Math.floor(minutes/60)+'h'+(minutes%60?' '+minutes%60+'m':'')
}

const displayNames:Record<string,string> = {
  'whatsapp.root':'WhatsApp', snippingtool:'Snipping Tool', toggl:'Toggl Track', codex:'Codex',
  code:'Visual Studio Code', 'code - insiders':'Visual Studio Code Insiders', brave:'Brave', msedge:'Microsoft Edge',
  chrome:'Google Chrome', firefox:'Firefox', explorer:'File Explorer', applicationframehost:'Windows apps',
  windowsterminal:'Windows Terminal', cmd:'Command Prompt', powershell:'PowerShell', pwsh:'PowerShell',
  devenv:'Visual Studio', winword:'Microsoft Word', excel:'Microsoft Excel', powerpnt:'PowerPoint',
  msedgewebview2:'WebView2', systemsettings:'Settings', 'ms-teams':'Microsoft Teams', taskmgr:'Task Manager',
  'idea64':'IntelliJ IDEA', 'chatgpt':'ChatGPT', 'whatsapp':'WhatsApp', 'discord':'Discord',
}
export const appName=(name:string)=>displayNames[name] ?? name.charAt(0).toUpperCase()+name.slice(1)

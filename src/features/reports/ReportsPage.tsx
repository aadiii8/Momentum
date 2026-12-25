import { automaticTimeline, browsers, type Usage } from '@/domain/desktop'
import { useBrowserPanel } from './BrowserUsage'
import { lazy } from 'react'
import { trackingNow } from '@/domain/tracking-clock'
import { useState, useEffect, useMemo } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import { useAnalytics } from '@/features/analytics/useAnalytics'
import { screenTime } from '@/domain/screen-time'
import { shiftDateKey } from '@/domain/analytics'
import { formatClockParts, formatClockTime, getLocalDayWindow } from '@/domain/timer'
import { desktop, usage } from '@/services/desktop'
import { ProductivityReport } from '@/features/desktop/ProductivityReport'
import { AutomaticReport } from '@/features/desktop/AutomaticUsage'
import { useAppIcons, useRecorded } from '@/features/desktop/useRecorded'
import { WebsiteReport } from './WebsiteReport'
import { formatLocalDateKey } from '@/domain/validation'
import { useSettingsStore } from '@/stores/settings-store'
import { appName, dateRange, duration, recordedTime, summarize, type Period } from '@/domain/recorded-time'
import { calculateActiveDurationForRange, formatDurationHms } from '@/domain/timer'
import { computeDailyGoalProgress, type DailyGoalProgressSummary } from '@/domain/analytics'
import type { Category } from '@/domain/models'

const TaskReport=lazy(()=>import('./TaskReport'))

const presets:Period[]=['Today','Yesterday','This week','Last week','This month','Custom']
const views=desktop?['Summary','Tasks','Applications','Websites','Detailed','Productivity']:['Summary','Detailed','Websites']

function Breakdown({title,items,total,projects,apps=false,timeline}:{
  title:string; items:[string,number][]; total:number; projects?:Record<string,Category>; apps?:boolean; timeline?:Usage[]
}) {
  const [expanded,expand]=useState(false)
  const rows=expanded||timeline?items:items.slice(0,5)
  const withPanel=useBrowserPanel(timeline??[])
  const icons=useAppIcons(apps?rows.map(([key])=>key):[])
  return <div className="min-w-0">
    <div className="mb-2 flex justify-between"><h2>{title}</h2>
      {!timeline && items.length>5 && <button className="text-muted-foreground hover:text-foreground" onClick={()=>expand(!expanded)}>{expanded?'Less':'All ('+items.length+')'}</button>}
    </div>
    {!items.length && <p className="py-2 text-muted-foreground">No {title.toLowerCase()} recorded</p>}
    {rows.map(([key,value])=>{
      const label=projects?projects[key]?.name??'Unassigned':apps?appName(key):key
      const pct=value/total*100
      const color=projects?projects[key]?.color??'#999999':apps?'#e5e5e5':'#e5e5e5'
      const content=<>
        {projects?<i className="size-2 rounded-full" style={{background:color}}/>:icons[key] && apps?
          <img alt="" width={18} height={18} src={icons[key]}/>:<span className="monogram">{label[0]?.toUpperCase()}</span>}
        <span className="truncate">{label}</span>
        <span className="usage-track"><i style={{width:pct+'%',background:color}}/></span>
        <span className="text-right text-muted-foreground">{pct<1?'<1':Math.round(pct)}%</span>
        <span className="text-right">{duration(value)}</span>
      </>
      return timeline && browsers.has(key) ? withPanel(key,content,'usage-line w-full text-left') :
        <div key={key} className="usage-line" title={label+' · '+formatDurationHms(value)}>{content}</div>
    })}
  </div>
}

function Distribution({stats}:{stats:ReturnType<typeof summarize>}) {
  const [showHours,toggle]=useState(false)
  const hourly=showHours||stats.days.size===1
  const values=hourly?stats.hours:[...stats.days.values()]
  const format=useSettingsStore(s=>s.settings?.timeFormat ?? '12h')
  const labels=hourly?values.map((_,i)=>formatClockParts(i,0,format)):
    [...stats.days.keys()].map(key=>new Date(key+'T12:00').toLocaleDateString('en-US',values.length<=7?{weekday:'short',day:'numeric'}:{month:'short',day:'numeric'}))
  const peak=values.reduce((a,b)=>Math.max(a,b),0)
  const step=Math.ceil(values.length/8)
  return <div className="border-y border-border py-4">
    <div className="flex justify-between items-center">
      <h2>{hourly?'Hourly activity':'Daily activity'}</h2>
      {stats.days.size>1 && <button className="text-muted-foreground hover:text-foreground" onClick={()=>toggle(!showHours)}>{hourly?'By day':'By hour'}</button>}
    </div>
    <div className="distribution">
      {values.map((ms,i)=><div key={i} title={labels[i]+' · '+duration(ms)} className="group relative flex flex-1 items-end justify-center">
        {!!ms && <div className="w-3/5 max-w-12 min-h-[2px] bg-[#e5e5e5] rounded-t-[2px] group-hover:bg-[#e5e5e5]" style={{height:ms/peak*100+'%'}}>
          <span className={'absolute bottom-full mb-1 text-[11px] whitespace-nowrap '+(values.length>8?'hidden group-hover:block':'')}>{duration(ms)}</span>
        </div>}
        {i%step===0 && <span className="absolute top-full mt-1 whitespace-nowrap text-muted-foreground">{labels[i]}</span>}
      </div>)}
    </div>
  </div>
}

export function ReportsPage() {
  const [period,select]=useState<Period>(desktop?'Today':'This week')
  const [tab,setTab]=useState('Summary')
  const tabs=(
    <div role="tablist" aria-label="Report views" className="report-tabs">
      {views.map(view=><button key={view} role="tab" aria-selected={view===tab} onClick={()=>setTab(view)}>{view}</button>)}
    </div>
  )
  if(tab==='Tasks')return <section className="report text-xs tabular-nums">
    <header className="page-head"><h1>Reports</h1></header>{tabs}<TaskReport/>
  </section>
  return <TimeReport period={period} select={select} tab={tab} tabs={tabs}/>
}

function TimeReport({period,select,tab,tabs}:{period:Period;select:(p:Period)=>void;tab:string;tabs:React.ReactNode}){
  const today=formatLocalDateKey(trackingNow())
  const timeFormat=useSettingsStore(s=>s.settings?.timeFormat ?? '12h')
  const starts=useSettingsStore(s=>s.settings?.weekStartsOn??1)
  const [custom,setCustom]=useState<[string,string]>([today,today])
  const [first,last]=dateRange(period,today,starts,custom)
  const {summary,categoryMap,error,rangeError}=useAnalytics([first,last])
  const data=useRecorded(rangeError?today:first,rangeError?today:last,true)
  const ready=summary && first===summary.startDateKey && last===summary.endDateKey && data.ready && !rangeError && !error
  const manual=useMemo(()=>summary?[...summary.activitiesInRange,...summary.focusSessionsInRange]:[],[summary])
  const timeline=useMemo(()=>automaticTimeline(data.rows,true),[data.rows])
  const stats=useMemo(()=>ready?summarize(recordedTime(data.start,data.end,data.rows,manual,categoryMap,data.policy,data.now,timeline),first,last):null,
    [ready,data.start,data.end,data.rows,manual,categoryMap,data.policy,data.now,timeline,first,last])
  const screen=useMemo(()=>screenTime(data.rows,data.signals,timeline),[data.rows,data.signals,timeline])
  const automatic=useMemo(()=>desktop && ready ? summarize(
    recordedTime(data.start,data.end,data.rows,[],categoryMap,data.policy,data.now,timeline),first,last
  ) : null,[ready,data.start,data.end,data.rows,categoryMap,data.policy,data.now,timeline,first,last])
  const [comparison,setComparison]=useState<number>()
  const step=rangeError?0:first===last?1:shiftDateKey(first || today,6)===last?7:0
  useEffect(()=>{
    setComparison(undefined)
    if (!desktop || !step || rangeError) return
    let live=true
    const start=getLocalDayWindow(shiftDateKey(first,-step)).startMs
    void usage(start,data.start).then(rows=>{
      if (live && rows.length) setComparison(screenTime(rows,[]).screen)
    }).catch(()=>{})
    return ()=>{live=false}
  },[first,data.start,step,rangeError])
  const main=automatic??stats
  const {dailyGoals}=useRepositories()
  const [goals,setGoals]=useState<DailyGoalProgressSummary|null>()
  useEffect(()=>{
    let live=true
    if(period==='Today' && stats) void dailyGoals.getEffectiveForDate(today).then(goal=>{
      if(live) setGoals(computeDailyGoalProgress(goal,stats.productive,stats.focus))
    }).catch(()=>setGoals(undefined))
    return ()=>{live=false}
  },[period,dailyGoals,today,stats?.productive,stats?.focus])
  return <section className="report text-xs tabular-nums">
    <header className="page-head">
      <h1>Reports</h1>
      <div className="segments">{presets.map(p=><button aria-pressed={p===period} key={p} onClick={()=>select(p)}>{p}</button>)}</div>
    </header>
    {period==='Custom' && <div className="flex justify-end gap-2 mb-3">
      <input type="date" aria-label="From" value={first} onChange={e=>setCustom([e.target.value,last])}/>
      <input type="date" aria-label="Through" value={last} onChange={e=>setCustom([first,e.target.value])}/>
    </div>}
    {tabs}
    {(error||rangeError||data.error)&&<p role="alert" className="py-2 text-red-300">{rangeError||error||data.error}</p>}
    {ready && stats && main && <>
      {tab==='Summary' && <>
        <div className="metrics">
          {[[desktop?'Screen time':'Tracked',main.total,'#e5e5e5','report-logged-time'],['Productive',main.productive,'#999999','report-productive-time'],
            ['Focus',stats.focus,'#e5e5e5','report-focus-time'],['Distracting',main.distracting,'#cd817c','report-distracting-time']].map(([label,ms,color,id])=>
            <div key={label}><div className="flex gap-2 items-center text-muted-foreground"><i className="size-1.5 rounded-full" style={{background:String(color)}}/>{label}</div>
              <strong title={formatDurationHms(Number(ms))} data-testid={id}>{duration(Number(ms))}</strong></div>)}
        </div>
        {desktop && <>
          <div className="screen-line">
            <span>Foreground only</span>
            {comparison!==undefined && <span>Previous {step===1?'day':'week'} {duration(comparison)} · {screen.screen>=comparison?'+':'−'}{duration(Math.abs(screen.screen-comparison))}</span>}
            <span className="ml-auto">Including manual time · {duration(stats.total)}</span>
          </div>

          <div className="parallel-time">
            {([['Visible · est.',screen.visible],['Simultaneous · est.',screen.simultaneous],['Media',screen.media],['Idle',screen.idle]] as const).map(([title,ms])=>
              <div key={title}><span>{title}</span><b>{duration(ms)}</b></div>)}
          </div>
          <details className="py-3 text-muted-foreground">
            <summary>Multitasking and playback</summary>
            <div className="screen-line my-3">
              <span>Side by side · est. {duration(screen.split)}</span>
              <span>Possible PiP {duration(screen.pip)}</span>
              <span>Background tabs {duration(screen.background)}</span>
            </div>
            <p>Simultaneous time overlaps foreground use. Visibility is estimated. Playback can continue while idle.</p>
            <div className="rankings text-foreground">
              <Breakdown title="Visible windows" items={screen.secondary} total={screen.visible} apps/>
              <Breakdown title="Media sessions" items={screen.players} total={screen.media} apps/>
              <Breakdown title="Audible websites" items={screen.playbackSites} total={screen.media}/>
            </div>
          </details>
        </>}
        {stats.total>0 ? <>
          <Distribution stats={main}/>
          <div className={desktop?'rankings':'py-5'}>
            {desktop && <Breakdown key={first+last} title="All Apps Used" items={main.apps} total={main.total} apps timeline={timeline}/>}
            <Breakdown title="Projects" items={stats.projects} projects={categoryMap} total={stats.total}/>
          </div>
        </>:<p className="py-6 text-muted-foreground border-t border-border">No tracked time in this range.</p>}
        {period==='Today' && goals && <details className="py-3 border-t border-border text-muted-foreground">
          <summary>Daily goals</summary><p>Daily Focus Goal</p>{goals.focus.percentage}% · Productivity {goals.productivity.percentage}%
        </details>}
      </>}
      {tab==='Productivity' && <ProductivityReport key={first+last} start={first} end={last} projects={categoryMap}/>}
      {(tab==='Applications'||tab==='Websites') && (desktop?
        <AutomaticReport timeline={timeline} refresh={data.refresh} key={tab+first+last} summary={summary} projects={categoryMap} source={tab==='Websites'?'site':'app'}/>:
        <WebsiteReport key={first+last} summary={summary} projects={categoryMap}/>)}
      {tab==='Detailed' && <div className="py-3"><h2>Manual entries and focus sessions</h2>
        {!manual.length && <p className="py-4 text-muted-foreground">No manual entries in this range.</p>}
        {[...manual].sort((a,b)=>b.startedAt-a.startedAt).map(item=><div key={item.id} className="flex gap-4 py-3 border-b border-border">
          <span className="text-muted-foreground">{new Date(item.startedAt).toLocaleDateString()} {formatClockTime(item.startedAt,timeFormat)}</span>
          <span className="flex-1">{'mode' in item?item.label||'Focus':item.title||'Untitled'}</span>
          <span>{categoryMap[item.categoryId]?.name}</span>
          <span>{formatDurationHms(calculateActiveDurationForRange(item,first,last,data.now))}</span>
        </div>)}
      </div>}
    </>}
  </section>
}

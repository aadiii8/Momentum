import { it, expect } from 'vitest'
import { automaticTimeline, websiteBreakdown } from './desktop'
import { screenTime } from './screen-time'
import { dateRange, recordedTime, summarize } from './recorded-time'
import type { Activity,FocusSession } from './models'

const day='2026-12-21'
const t=new Date(day+'T00:00').getTime()
it('deduplicates site checkpoints and restores the browser outside a visit across midnight',()=>{
  const app={source:'app' as const,name:'brave',startedAt:t-30000,endedAt:t+30000,projectId:null}
  const visit={...app,source:'site' as const,name:'example.org',startedAt:t-20000,endedAt:t+15000}
  const spans=recordedTime(t-60000,t+60000,[app,visit,{...visit}],[],{},undefined,t+60000)
  const totals=summarize(spans,'2026-12-20',day)
  expect(totals.total).toBe(60000)
  expect(totals.apps).toEqual([['brave',60000]])
  expect(totals.sites).toEqual([['example.org',35000]])
  expect(totals.days.get(day)).toBe(30000)
  expect(totals.hours[23]).toBe(30000)
})
it('clips in-flight time and gives paused focus time back to the underlying task',()=>{
  const task={startedAt:t,endedAt:t+50000,title:'Draft',pauseIntervals:[]} as unknown as Activity
  const focus={...task,mode:'focus',pauseIntervals:[{pausedAt:t+10000,resumedAt:t+20000}]} as unknown as FocusSession
  const spans=recordedTime(t,t+60000,[],[task,focus],{},undefined,t+30000)
  expect(spans.map(s=>s.title)).toEqual(['Focus','Draft','Focus'])
  expect(summarize(spans,day,day)).toMatchObject({total:30000,focus:20000})
})
it('uses local calendar ranges and respects week starts',()=>{
  expect(dateRange('Last week',day,1,[day,day])).toEqual(['2026-12-14','2026-12-20'])
  expect(dateRange('This week',day,0,[day,day])).toEqual(['2026-12-20','2026-12-26'])
  expect(dateRange('Yesterday',day,0,[day,day])).toEqual(['2026-12-20','2026-12-20'])
})

it('reconciles browser panels, app totals and screen time across a fullscreen switch',()=>{
  const brave={source:'app' as const,name:'brave',startedAt:t,endedAt:t+120000,projectId:null}
  const game={...brave,name:'game',startedAt:t+120000,endedAt:t+150000}
  const visit={...brave,source:'site' as const,name:'github.com',startedAt:t+30000,endedAt:t+130000}
  const rows=[brave,game,visit,{...visit}]
  const timeline=automaticTimeline(rows,true)
  const spans=recordedTime(t,t+150000,rows,[],{},undefined,t+150000,timeline)
  const stats=summarize(spans,day,day)
  expect(stats.apps).toEqual([['brave',120000],['game',30000]])
  expect(websiteBreakdown(timeline,'brave')).toEqual({sites:[['github.com',90000]],unclassified:30000})
  expect(screenTime(rows,[],timeline).screen).toBe(stats.total)
  expect(stats.total).toBe(150000)
})

it('retains browser project attribution unless a site has its own project',()=>{
  const app={source:'app' as const,name:'brave',startedAt:t,endedAt:t+30000,projectId:'a'}
  const visit={...app,source:'site' as const,name:'example.org',projectId:null}
  const projects={a:{id:'a'},b:{id:'b'}} as unknown as Record<string,import('./models').Category>
  const spans=recordedTime(t,t+30000,[app,visit],[],projects,undefined,t+30000)
  expect(spans[0]?.project?.id).toBe('a')
  const overridden=recordedTime(t,t+30000,[app,{...visit,projectId:'b'}],[],projects,undefined,t+30000)
  expect(overridden[0]?.project?.id).toBe('b')
})

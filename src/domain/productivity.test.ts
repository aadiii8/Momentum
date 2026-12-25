import { expect, it } from 'vitest'
import { goalStreak, productivity, score, type Policy } from './productivity'
import type { Usage } from './desktop'

const date = '2026-12-18'
const start = new Date(2026,11,18,10).getTime()
const minute = 60000
function row(name:string, from:number, to:number, source:Usage['source']='app'):Usage {
  return { name, source, startedAt:start + from*minute,endedAt:start + to*minute,projectId:null }
}
const policy:Policy = {
  startup:false, tray:false, private:false, idle:60, deep:25, gap:5,
  dailyLimit:60, continuous:0, notifications:false,retention:0,
  rules:[{source:'app',name:'code',kind:'productive',limit:0},
    {source:'site',name:'example.org',kind:'distracting',limit:10}],
}
it('keeps overlap, classification, trends, hourly totals and switches consistent',()=>{
  const report=productivity([row('code',0,20),row('brave',20,30),row('code',30,60),row('example.org',20,30,'site'),row('mail',60,70),
    row('code',-1440,-1430)],{},policy,date,date,1)
  expect(report.day).toMatchObject({total:70*minute,productive:50*minute,distracting:10*minute,
    neutral:10*minute,switches:3,deep:30*minute})
  expect(report.budgets[0]?.spent).toBe(10*minute)
  expect(score(report.day)).toBe(71)
  expect(report.week.total).toBe(80*minute)
  expect(report.month.productive).toBe(60*minute)
  expect(report.top[0]).toMatchObject({name:'code',current:50*minute,prior:10*minute})
  expect(report.grid[5]?.[10]?.productive).toBe(50*minute)
  expect(report.hours[11]?.neutral).toBe(10*minute)
  expect(score(report.priorWeek)).toBeNull()
})
it('attributes deep work across local midnight without counting short gaps',()=>{
  const a=row('code',-615,-600)
  const b=row('code',-600,-585)
  b.startedAt+=3000
  const data=productivity([a,b],{},policy,date,date,1)
  expect(data.day.deep).toBe(15*minute-3000)
  expect(data.yesterday.deep).toBe(15*minute)
  expect(productivity([a,b],{},{...policy,gap:1},date,date,1).day.deep).toBe(0)
})
it('protects the open day in a streak but breaks on a missed past day',()=>{
  expect(goalStreak([true,true,false,true,false],true)).toEqual({current:1,best:2})
  expect(goalStreak([true,true,false],false).current).toBe(0)
})
it('counts browser fallback only outside classified website coverage', () => {
  const report = productivity([row('=x',0,10),row('brave',10,30),row('example.org',10,20,'site')],{},policy,date,date,1)
  expect(report.top.find(item=>item.name==='brave')?.current).toBe(20*minute)
  expect(report.day).toMatchObject({total:30*minute, neutral:20*minute, distracting:10*minute})
})

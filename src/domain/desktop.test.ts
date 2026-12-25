import { expect, it } from 'vitest'
import { applicationOf, unknownBrowser, websiteBreakdown, automaticTimeline, type Usage } from './desktop'

function row(name: string, startedAt: number, endedAt: number, source: Usage['source'] = 'app'): Usage {
  return { name, startedAt, endedAt, source, projectId: 'coding' }
}

it('assigns website time once and keeps browser time on either side', () => {
  const site = row('example.org', 3, 7, 'site')
  expect(automaticTimeline([row('brave', 0, 10), site, site, row('code', 10, 15)]))
    .toEqual([row('brave', 0, 3), site, row('brave', 7, 10), row('code', 10, 15)])
})

it('keeps pauses while de-duplicating partial app and website overlaps', () => {
  const result = automaticTimeline([
    row('brave', 0, 10), row('example.org', 5, 12, 'site'),
    row('example.com', 9, 17, 'site'), row('code', 20, 23), row('code', 23, 26),
  ])
  expect(result.map(r => [r.startedAt, r.endedAt])).toEqual([[0, 5], [5, 12], [12, 17], [20, 26]])
  expect(result.reduce((sum, r) => sum + r.endedAt - r.startedAt, 0)).toBe(23)
})

it('gives a confirmed non-browser foreground switch priority over a late site blur',()=>{
  const code=row('code',10,20)
  expect(automaticTimeline([row('example.org',0,20,'site'),code]))
    .toEqual([row('example.org',0,10,'site'),code])
})

it('splits a visit at browser switches, keeps unclassified time and avoids guessing standalone ownership', () => {
  const rows=automaticTimeline([row('brave',0,80),row('chrome',80,100),
    row('a.org',10,20,'site'),row('b.org',30,110,'site'),row('b.org',30,110,'site')],true)
  expect(websiteBreakdown(rows,'brave')).toEqual({sites:[['b.org',50],['a.org',10]],unclassified:20})
  expect(websiteBreakdown(rows,'chrome')).toEqual({sites:[['b.org',20]],unclassified:0})
  expect(applicationOf(rows.at(-1)!)).toBe(unknownBrowser)
  expect(rows.reduce((sum,r)=>sum+r.endedAt-r.startedAt,0)).toBe(110)
})

import { expect,it } from 'vitest'
import { screenTime } from './screen-time'

it('keeps foreground, estimated visibility and overlapping playback independent',()=>{
  const hour=3600000
  const app={source:'app' as const,name:'code',startedAt:0,endedAt:hour,projectId:null}
  const visible={name:'brave',start:0,end:hour}
  const report=screenTime([app],[
    {...visible,kind:'split'}, {...visible,kind:'video'},
    {...visible,kind:'background-site',name:'youtube.com'},
    {kind:'idle',name:'',start:hour,end:hour*2},
  ])
  expect(report).toMatchObject({screen:hour,visible:hour,media:hour,background:hour,simultaneous:hour,idle:hour})
  expect(report.playbackSites).toEqual([['youtube.com',hour]])
})
it('merges browser and site intervals, keeps background audio out of screen time',()=>{
  const app={source:'app' as const,name:'brave',startedAt:5,endedAt:15,projectId:null}
  expect(screenTime([app,{...app,source:'site',name:'example.org'}],[
    {kind:'audio',name:'music',start:10,end:25},
  ])).toMatchObject({screen:10,media:15,simultaneous:5})
})

it('does not label a foreground video and its player as multitasking',()=>{
  const app={source:'app' as const,name:'brave',startedAt:0,endedAt:10,projectId:null}
  expect(screenTime([app,{...app,source:'site',name:'example.org'}],[
    {kind:'video',name:'brave',start:0,end:10},
    {kind:'playing-site',name:'example.org',start:0,end:10},
  ])).toMatchObject({screen:10,media:10,simultaneous:0})
})

it('counts another browser playing beside the active browser once, even with PiP and split evidence',()=>{
  const app={source:'app' as const,name:'brave',startedAt:0,endedAt:100,projectId:null}
  const rows=[app,{...app,source:'site' as const,name:'github.com'}]
  const player={name:'chrome',start:20,end:120}
  expect(screenTime(rows,[{...player,kind:'video'}])).toMatchObject({simultaneous:80,media:100})
  expect(screenTime(rows,[{...player,kind:'video'},{...player,kind:'split'},
    {...player,kind:'pip',start:60}])).toMatchObject({screen:100,visible:100,simultaneous:80,pip:60})
})

it('keeps multi-monitor visibility and overlapping audio out of foreground app totals',()=>{
  const rows=[{source:'app' as const,name:'game',startedAt:100,endedAt:500,projectId:null}]
  const secondary={start:0,end:600,name:'brave'}
  const result=screenTime(rows,[
    {...secondary,kind:'split'}, {...secondary,kind:'window-site',name:'example.org'},
    {...secondary,kind:'audio'}, {...secondary,kind:'background-site',name:'example.org'},
    {...secondary,kind:'video',start:200,end:400}, {...secondary,kind:'idle',start:500}
  ])
  expect(result).toMatchObject({screen:400,visible:600,simultaneous:400,media:600,idle:100})
  expect(result.secondary).toEqual([['brave',600]])
  expect(result.players).toEqual([['brave',600]])
})

import { automaticTimeline, browsers, unknownBrowser, type Usage } from '@/domain/desktop'

type Range = { start:number; end:number }
export type Observation = Range & {
  kind: 'split'|'visible'|'pip'|'media'|'audio'|'video'|'playing-site'|'background-site'|'window-site'|'idle'|'clock'
  name: string
}

export function union(ranges:Range[]) {
  const spans:Range[]=[]
  for(const {start,end} of [...ranges].sort((a,b)=>a.start-b.start)) {
    if (end<=start) continue
    const prev=spans.at(-1)
    if(prev && start<=prev.end) prev.end=Math.max(prev.end,end)
    else spans.push({start,end})
  }
  return spans
}

function length(ranges:Range[]) {
  return union(ranges).reduce((sum,r)=>sum+r.end-r.start,0)
}

function ranked(rows:Observation[]) {
  const groups=new Map<string,Range[]>()
  for(const row of rows) {
    const group=groups.get(row.name)??[]
    group.push(row)
    groups.set(row.name,group)
  }
  return [...groups].map(([key,items]):[string,number]=>[key,length(items)]).sort((a,b)=>b[1]-a[1])
}

export function screenTime(rows:Usage[],signals:Observation[],owners=automaticTimeline(rows,true)) {
  const foreground=owners.map(r=>({start:r.startedAt,end:r.endedAt}))
  const active=union(foreground)
  const secondary=signals.filter(s=>['split','visible','pip','window-site'].includes(s.kind))
  const media=signals.filter(s=>['playing-site','background-site','audio','video','media'].includes(s.kind))
  const idle=signals.filter(s=>s.kind==='idle')
  const playbackSites=media.filter(s=>s.kind.endsWith('-site'))
  // An OS session and an audible tab may describe the same playback.
  // Screen time is foreground evidence only. Playback while idle is separate.
  // Only distinct concurrent activities count as multitasking.
  // A foreground player and its playing tab are one activity, even with two signals.
  const parallel:Range[]=[]
  for(const signal of media) {
    if(signal.kind==='playing-site') continue
    if(signal.kind==='background-site') { parallel.push(signal); continue }
    let low=0, high=owners.length
    while (low<high) {
      const mid=(low+high)>>>1
      if (owners[mid]!.endedAt<=signal.start) low=mid+1
      else high=mid
    }
    for(let i=low; i<owners.length; i++) {
      const owner=owners[i]!
      if(owner.startedAt>=signal.end) break
      if(owner.name===signal.name || owner.browser===signal.name ||
        (owner.browser===unknownBrowser && browsers.has(signal.name))) continue
      parallel.push({start:Math.max(owner.startedAt,signal.start),end:Math.min(owner.endedAt,signal.end)})
    }
  }
  const passive=union([...secondary,...parallel])
  const screen=length(active)
  return {
    screen,
    simultaneous:screen+length(passive)-length([...active,...passive]),
    visible:length(secondary),
    split:length(secondary.filter(s=>s.kind==='split')),
    pip:length(secondary.filter(s=>s.kind==='pip')),
    media:length(media),
    background:length(media.filter(s=>s.kind==='background-site')),
    idle:length(idle),
    secondary:ranked(secondary.filter(s=>s.kind!=='window-site')),
    players:ranked(media.filter(s=>!s.kind.endsWith('-site'))),
    playbackSites:ranked(playbackSites),
  }
}

import { trackingNow } from '@/domain/tracking-clock'
import { StatusBanner } from '@/components/ui/status-banner'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { options, restoreReport, saveBackup, usage } from '@/services/desktop'
import type { Policy, Rule } from '@/domain/productivity'
import { domainOf } from '../../../extensions/browser/shared/domain-name'

const select = 'rounded border border-border bg-card px-2 py-1.5 text-xs'
const blank: Rule = { source: 'app', name: '', kind: 'distracting', limit: 0 }
type Numeric = 'idle' | 'deep' | 'gap' | 'continuous' | 'dailyLimit'

export function DesktopSettings() {
  const [saved, setSaved] = useState<Policy>()
  const [draft, setDraft] = useState<Policy>()
  const [rule, setRule] = useState<Rule>(blank)
  const [choices, setChoices] = useState<{app:string[];site:string[]}>({app:[],site:[]})
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [message, setMessage] = useState('')
  const [restore, preview] = useState<{text:string; count:number; tasks?:number}>()
  const [confirmRetention, confirm] = useState(false)

  function load(p: Policy) { setSaved(p); setDraft(p) }
  useEffect(() => {
    void options().then(load).catch(() => setMessage('Could not read tracking preferences.'))
  }, [])
  async function work(task: () => Promise<string>) {
    setPending(true)
    setMessage('')
    setNotice('')
    try { setNotice(await task()) }
    catch (e) { setMessage('Unable to complete operation. ' + String(e)) }
    finally { setPending(false) }
  }
  if (!draft || !saved) return <p className="text-xs">{message}</p>
  const p = draft
  const current = saved
  const dirty = JSON.stringify(p) !== JSON.stringify(current)
  function patch(changes: Partial<Policy>) { setDraft({ ...p, ...changes }); setMessage('') }
  function save(value: Policy) {
    return work(async () => {
      load(await options(value))
      confirm(false)
      return 'Tracking preferences saved.'
    })
  }
  function num(key: Numeric, label: string, min: number, max: number) {
    return <label className="flex items-center justify-between gap-3">{label}
      <Input type="number" className="w-24" value={p[key] || ''} placeholder="0" min={min} max={max}
        onChange={e => patch({ [key]:Number(e.target.value) })} /></label>
  }
  function check(key: 'startup'|'tray'|'notifications', label: string) {
    return <label className="flex items-center gap-2">
      <input type="checkbox" checked={p[key]} onChange={e => patch({ [key]:e.target.checked })} />{label}</label>
  }
  function putRule() {
    const value = rule.name.trim().toLowerCase()
    const name = rule.source === 'site'
      ? (/^[a-z0-9.-]+$/.test(value) ? domainOf('https://' + value) : null)
      : value.replace(/\.exe$/, '')
    if (!name || /[\\/:?#@]/.test(name)) { setMessage('Enter a public domain or an executable name without a path.'); return }
    if (rule.source === 'site' && value !== name) {
      setRule({ ...rule, name })
      setMessage('This rule covers ' + name + ' and its subdomains. Review and add again.')
      return
    }
    const remaining = p.rules.filter(r => r.name !== name || r.source !== rule.source)
    patch({ rules:[...remaining, { ...rule, name, limit:rule.kind === 'distracting' ? rule.limit : 0 }] })
    setRule({ ...blank, source:rule.source })
    setMessage('Rule ready. Save settings to apply it.')
  }
  return <section className="space-y-3 rounded-[6px] border border-border bg-card p-4 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-[13px] font-medium">Privacy and tracking preferences</h2>
      <Button size="sm" variant={current.private ? 'default':'outline'} disabled={pending}
        onClick={() => void work(async () => {
          const next = await options({ ...current, private: !current.private })
          window.dispatchEvent(new Event('tracking-change'))
          setSaved(next); setDraft({ ...p, private:next.private })
          return next.private ? 'Private mode is on. Automatic collection is suspended.' : 'Private mode is off.'
        })}>{current.private ? 'Exit private mode' : 'Enter private mode'}</Button>
    </div>
    <p className="text-muted-foreground">Private mode suspends automatic recording and reminders until you exit. Manual timers keep running. Allow a few seconds for Brave to update.</p>
    <fieldset className="space-y-3" disabled={pending}>
      <div className="grid gap-3 md:grid-cols-2">
        {check('startup','Launch silently at Windows sign-in')}{check('tray','Also minimize manual launches')}
        {num('idle','Idle timeout (seconds, 15–3600)',15,3600)}
        {num('deep','Minimum deep work (minutes)',1,1440)}
        {num('gap','Allowed deep work gap (seconds)',0,300)}
        <label className="flex items-center justify-between gap-3">Keep automatic history
          <select className={select} value={p.retention} onChange={e=>patch({retention:Number(e.target.value)})}>
            <option value="0">Forever</option>
            {[7,30,90,180,365].map(n=><option value={n} key={n}>{n} days</option>)}
          </select>
        </label>
      </div>
      <h3 className="border-t border-border pt-3 font-medium">Distractions and reminders</h3>
      {check('notifications','Enable Windows notifications for limits and continuous usage')}
      <div className="grid gap-3 md:grid-cols-2">
        {num('dailyLimit','Daily distraction budget (minutes)',0,1440)}
        {num('continuous','Break reminder every active (minutes)',0,1440)}
      </div>
      <p className="text-muted-foreground">Zero disables a limit or reminder. Limits only notify. Nothing is blocked.</p>
      <details onToggle={e => {
        if (e.currentTarget.open) void usage(trackingNow()-30*86400000, trackingNow()).then(rows => {
          const names = (source: Rule['source']) => [...new Set(rows.filter(r=>r.source===source).map(r=>r.name))].sort()
          setChoices({app:names('app'),site:names('site')})
        }).catch(()=>setMessage('Recent names unavailable. You can still enter a rule.'))
      }}>
        <summary className="cursor-pointer py-1 font-medium">App and website rules ({p.rules.length})</summary>
        <p className="my-2 text-muted-foreground">Exact names override project classification. Exclusions stop future tracking. A website rule applies to its registrable domain. To exclude all Brave activity, exclude the Brave app and pause the extension.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Rule source" className={select} value={rule.source} onChange={e=>setRule({...rule,name:'',source:e.target.value as Rule['source']})}>
            <option value="app">App</option><option value="site">Website</option>
          </select>
          <Input aria-label="Rule name" className="min-w-32 flex-1" list="recent-names" autoComplete="off"
            placeholder={rule.source==='app'?'code.exe':'example.org'} value={rule.name} onChange={e=>setRule({...rule,name:e.target.value})} />
          <datalist id="recent-names">{choices[rule.source].map(n=><option key={n} value={n}/>)}</datalist>
          <select aria-label="Classify as" value={rule.kind} className={select} onChange={e=>setRule({...rule,kind:e.target.value as Rule['kind']})}>
            <option value="productive">Productive</option><option value="neutral">Neutral</option>
            <option value="distracting">Distracting</option><option value="exclude">Exclude</option>
          </select>
          {rule.kind==='distracting' && <label className="flex items-center gap-1">min/day
            <Input type="number" className="w-20" min="0" max="1440" placeholder="0" value={rule.limit || ''}
              onChange={e=>setRule({...rule,limit:Number(e.target.value)})}/></label>}
          <Button size="sm" variant="outline" onClick={putRule}>Add or replace</Button>
        </div>
        {p.rules.map((r,i)=><div className="mt-1 flex items-center gap-3 border-b border-border py-1" key={r.source+r.name}>
          <span className="flex-1 break-all">{r.source} · {r.name}</span><span>{r.kind}{r.limit ? ' · '+r.limit+' min' : ''}</span>
          <Button size="sm" variant="ghost" onClick={()=>setRule(r)}>Edit</Button>
          <Button size="sm" variant="ghost" onClick={()=>patch({rules:p.rules.filter((_,j)=>j!==i)})}>Remove</Button>
        </div>)}
      </details>
      <Button size="sm" disabled={!dirty} onClick={() => {
        if (p.retention && (!current.retention || current.retention>p.retention)) confirm(true)
        else void save(p)
      }}>Save tracking settings</Button>
    </fieldset>
    <div className="space-y-2 border-t border-border pt-3">
      <h3 className="font-medium">Desktop data</h3>
      <p className="text-muted-foreground">Desktop JSON includes planner history, automatic intervals, rules and settings. Manual data and browser storage stay separate.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={pending}
          onClick={()=>void work(async ()=>{ await saveBackup(); return 'Backup saved to Downloads.' })}>Back up desktop data</Button>
        <input id="desktop-file" hidden type="file" accept=".json,application/json" onChange={e=>{
          const file=e.target.files?.[0]
          e.target.value=''
          if(file) void work(async()=>{
            const text=await file.text()
            preview({text,count:await restoreReport(text),tasks:JSON.parse(text).planner?.tasks.length})
            return ''
          })
        }}/>
        <Button size="sm" variant="outline" disabled={pending || dirty} onClick={()=>document.getElementById('desktop-file')?.click()}>Restore desktop JSON</Button>
      </div>
    </div>
    {notice && <StatusBanner variant="success" message={notice} />}
    {message && <p className="break-all" role="status">{message}</p>}
    <ConfirmDialog open={confirmRetention} onOpenChange={confirm} title="Shorten automatic history?"
      description={'Permanently delete automatic desktop records that ended at least '+p.retention+' days ago and continue applying this limit. Save a backup first if needed.'}
      isPending={pending} confirmLabel="Apply retention" onConfirm={()=>save(p)} />
    <ConfirmDialog open={!!restore} onOpenChange={v=>{if(!v)preview(undefined)}} title="Replace desktop data?"
      description={'Restore '+restore?.count+' intervals, classifications, limits and tracking preferences. This replaces desktop history and rules. '+(restore?.tasks===undefined?'Your planner stays unchanged.':'This also replaces the entire planner with '+restore.tasks+' tasks and their history.')+' Current privacy, notification, startup and retention settings stay in effect.'}
      isPending={pending} confirmLabel="Replace desktop data" onConfirm={()=>work(async()=>{
        if(!restore) return ''
        const text=restore.text
        preview(undefined)
        await restoreReport(text,true)
        load(await options())
        return 'Desktop data restored.'
      })}/>
  </section>
}

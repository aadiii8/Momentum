import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

const lock = JSON.parse(readFileSync('package-lock.json','utf8'))
const meta = JSON.parse(execFileSync('cargo', ['metadata','--locked','--offline',
  '--manifest-path','src-tauri/Cargo.toml','--format-version','1','--filter-platform','x86_64-pc-windows-msvc'],
  { maxBuffer: 16*1024*1024 }))
const terms = new Map()
const entries = []
const include = (name, version, license, folder, url) => {
  const files = readdirSync(folder).filter(n => /^(licen[cs]e|notice|copying)([.-]|$)/i.test(n))
    .map(n => join(folder,n)).filter(n=>statSync(n).isFile())
  if (!files.length && name.startsWith('webview2-com')) files.push('src-tauri/notices/webview2.txt')
  if (!files.length && name==='alloc-stdlib') files.push('src-tauri/notices/alloc.txt')
  if (!files.length && license==='MPL-2.0') {
    const mpl = meta.packages.find(p=>p.name==='cssparser')
    files.push(join(dirname(mpl.manifest_path),'LICENSE'))
  }
  if (!files.length || !license) throw Error('Missing notice for '+name)
  const ids=files.map(file=>{
    const text=readFileSync(file,'utf8').replaceAll('\r\n','\n').trim()
    if (!terms.has(text)) terms.set(text,terms.size+1)
    return terms.get(text)
  })
  entries.push(name+' '+version+' | '+license+' | notices '+ids.join(', ')+'\n'+url)
}
for (const [folder,p] of Object.entries(lock.packages)) {
  if (!folder || p.dev || !existsSync(folder)) continue
  const name=folder.split('node_modules/').at(-1)
  include(name,p.version,p.license,folder,'https://www.npmjs.com/package/'+name+'/v/'+p.version)
}
for (const p of meta.packages.filter(p=>p.source)) {
  include(p.name,p.version,p.license,dirname(p.manifest_path),'https://crates.io/api/v1/crates/'+p.name+'/'+p.version+'/download')
}
const header='Momentum third-party software notices\n\nIncludes build dependencies. Unmodified MPL-covered sources are available at the versioned download links below. These licenses apply to their respective components.\n\n'
const text=header+'Local site icons from Simple Icons 14.15.0 (CC0 1.0), https://simpleicons.org/. Brand marks belong to their respective owners.\n\n'+entries.sort().join('\n')+'\n\n'+[...terms].map(([body,id])=>'Notice '+id+'\n'+body).join('\n\n')
writeFileSync('release/Momentum/THIRD-PARTY-NOTICES.txt',text)
console.log(entries.length+' packages, '+terms.size+' notice texts')

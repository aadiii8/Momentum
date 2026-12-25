import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Link } from 'react-router-dom'
import { CircleUserRound } from 'lucide-react'
import { create } from 'zustand'
import { Button } from '@/components/ui/button'

type Profile = { name: string; email: string }
const key = 'momentum.local-profile'
function read(): Profile | null {
  try {
    const p = JSON.parse(localStorage.getItem(key) ?? 'null')
    return typeof p?.email === 'string' && typeof p.name === 'string' ? p : null
  } catch {
    return null
  }
}
const useAccount = create<{ profile: Profile | null; busy: boolean; message: string }>(() => ({
  profile: read(),
  busy: false,
  message: '',
}))
function save(profile: Profile | null) {
  if (profile) localStorage.setItem(key, JSON.stringify(profile))
  else localStorage.removeItem(key)
  useAccount.setState({ profile, message: '' })
}
export function AccountLink() {
  const profile = useAccount((s) => s.profile)
  return (
    <Link to="/settings#account" title={profile?.email ?? 'Account settings'}>
      {profile ? (
        <span className="profile-initial">{(profile.name || profile.email)[0]?.toUpperCase()}</span>
      ) : (
        <CircleUserRound />
      )}
      <span className="truncate">{profile?.name || profile?.email || 'Account'}</span>
    </Link>
  )
}
export function Account() {
  const { profile, busy, message } = useAccount()
  const [name, setName] = useState(profile?.name ?? '')
  const [configured, setConfigured] = useState<boolean>()
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    void invoke<boolean>('google_configured')
      .then(setConfigured)
      .catch(() => setConfigured(false))
  }, [])
  useEffect(() => {
    setName(profile?.name ?? '')
  }, [profile])
  async function login(json?: File) {
    useAccount.setState({ busy: true, message: '' })
    try {
      if (json && json.size > 16384) throw Error('Choose a Google Desktop app client JSON file.')
      const config = json ? JSON.parse(await json.text()) : null
      if (json && !config?.installed?.client_id)
        throw Error('Choose a Google Desktop app client JSON file.')
      save(await invoke<Profile>('google_login', { config }))
    } catch (e) {
      useAccount.setState({ message: e instanceof SyntaxError ? 'Invalid client file.' : String(e) })
    } finally {
      useAccount.setState({ busy: false })
    }
  }
  return (
    <section id="account" className="account-panel">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="grow">
          <h2>Account</h2>
          <p>{profile?.email ?? 'Local workspace'}</p>
        </div>
        {profile ? (
          <Button size="sm" variant="outline" onClick={() => save(null)}>
            Sign out
          </Button>
        ) : (
          <Button
            size="sm"
            disabled={busy || configured === undefined}
            onClick={() => (configured ? void login() : file.current?.click())}
          >
            {busy ? 'Waiting for Google…' : 'Sign in with Google'}
          </Button>
        )}
      </div>
      <input
        ref={file}
        type="file"
        accept=".json"
        hidden
        onChange={(e) => {
          const item = e.target.files?.[0]
          e.target.value = ''
          if (item) void login(item)
        }}
      />
      {profile && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) save({ ...profile, name: name.trim() })
          }}
        >
          <input
            aria-label="Display name"
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
          />
          <Button size="sm" variant="outline" disabled={!name.trim() || name === profile.name}>
            Save name
          </Button>
        </form>
      )}
      {!profile && configured === false && (
        <p>
          Google sign-in needs a Desktop app OAuth client file. Choose it to continue in your browser.
        </p>
      )}
      <p>
        Only your name and email are saved here. Signing in or out leaves all local records on this PC.
      </p>
      {!profile && !busy && <Link className="text-sm text-neutral-300 hover:underline" to="/today">Continue without signing in</Link>}
      {message && <p role="alert">{message}</p>}
    </section>
  )
}

import { useState } from 'react'
import { signInWithEmailAndPassword } from 'firebase/auth'
import { auth } from './firebase'

export const Logo = ({ size = 52 }) => (
  <svg width={size} height={size} viewBox="0 0 52 52" fill="none" stroke="#35d9ff" strokeWidth="2" aria-hidden="true">
    <circle cx="26" cy="26" r="9" /><circle cx="26" cy="26" r="3" fill="#35d9ff" />
    <path d="M26 17V4M26 48V35M17 26H4M48 26H35M32.4 19.6l9-9M10.6 41.4l9-9M19.6 19.6l-9-9M41.4 41.4l-9-9" />
  </svg>
)

export default function Login() {
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      // Full email (has @) is used as is. A plain ID like "member01" becomes member01@isa.local
      const key = id.trim().toLowerCase()
      const email = key.includes('@') ? key : `${key}@isa.local`
      await signInWithEmailAndPassword(auth, email, pw)
    } catch (e) {
      console.error('Login failed:', e.code, e.message)
      if (e.code === 'auth/operation-not-allowed') {
        setErr('Email/Password sign-in is not enabled in Firebase Authentication.')
      } else if (e.code === 'auth/invalid-api-key' || e.code === 'auth/configuration-not-found') {
        setErr('Firebase config is wrong. Check your .env values and restart npm run dev.')
      } else if (e.code === 'auth/too-many-requests') {
        setErr('Too many attempts. Wait a few minutes and try again.')
      } else {
        setErr('User ID or password is incorrect. Check both and try again.')
      }
    }
    setBusy(false)
  }

  return (
    <section className="login">
      <form className="card" onSubmit={submit}>
        <div className="logo">
          <Logo />
          <div><h1>International Society of Automation</h1><small>Component Library Portal</small></div>
        </div>
        <label htmlFor="uid">User ID</label>
        <input id="uid" value={id} onChange={(e) => setId(e.target.value)} required autoComplete="username" />
        <label htmlFor="pw">Password</label>
        <input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="current-password" />
        <div className="err" role="alert">{err}</div>
        <button className="btn full" disabled={busy}>{busy ? 'Checking...' : 'Log in'}</button>
      </form>
    </section>
  )
}
import { useEffect, useState } from 'react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, getDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import Login from './Login.jsx'
import Dashboard from './Dashboard.jsx'

export default function App() {
  const [user, setUser] = useState(null)
  const [role, setRole] = useState('member')
  const [ready, setReady] = useState(false)

  useEffect(() => onAuthStateChanged(auth, async (u) => {
    if (u) {
      try {
        const snap = await getDoc(doc(db, 'users', u.uid))
        setRole(snap.exists() ? snap.data().role : 'member')
      } catch { setRole('member') }
    }
    setUser(u)
    setReady(true)
  }), [])

  if (!ready) return <div className="boot">Connecting to ISA network...</div>
  return user ? <Dashboard user={user} role={role} /> : <Login />
}

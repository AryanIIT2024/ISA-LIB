import { useEffect, useState } from 'react'
import { signOut } from 'firebase/auth'
import {
  collection, onSnapshot, query, orderBy, doc, runTransaction, serverTimestamp, addDoc,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { Logo } from './Login.jsx'

const today = () => new Date().toISOString().slice(0, 10)
function Modal({ title, onClose, onSubmit, children, cta = 'Save', danger = false }) {
  return (
    <div className="modal">
      <form className="card" onSubmit={(e) => { e.preventDefault(); onSubmit(Object.fromEntries(new FormData(e.target))) }}>
        <h2>{title}</h2>
        {children}
        <div className="row">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className={`btn${danger ? ' danger solid' : ''}`}>{cta}</button>
        </div>
      </form>
    </div>
  )
}

export default function Dashboard({ user, role }) {
  const leader = role === 'leader'
  const userId = user.email.split('@')[0]
  const [items, setItems] = useState([])
  const [issues, setIssues] = useState([])
  const [tab, setTab] = useState('inv')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [modal, setModal] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [msg, setMsg] = useState('')

  const toast = (m) => { setMsg(m); setTimeout(() => setMsg(''), 3000) }
  const run = (fn) => async (...a) => { try { await fn(...a) } catch (e) { toast(e.message || 'Something went wrong') } }

  useEffect(() => {
    const onErr = () => toast('Cannot read data. Check Firestore rules and your login.')
    const a = onSnapshot(query(collection(db, 'components'), orderBy('name')),
      (s) => setItems(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr)
    const b = onSnapshot(query(collection(db, 'issues'), orderBy('issuedAt', 'desc')),
      (s) => setIssues(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onErr)
    return () => { a(); b() }
  }, [])

  const addComponent = run(async (f) => {
    const total = Number(f.total)
    await addDoc(collection(db, 'components'), { name: f.name.trim(), category: f.category.trim(), location: f.location.trim(), total, available: total })
    setModal(null); toast('Component added')
  })

  // Remove damaged, lost or scrapped units. Only units on the shelf can be removed.
  const removeUnits = run(async (f) => {
    const n = Number(f.qty)
    await runTransaction(db, async (t) => {
      const ref = doc(db, 'components', f.componentId)
      const c = (await t.get(ref)).data()
      if (n < 1 || n > c.available) throw new Error(`Remove between 1 and ${c.available} units. Issued units can be removed after they are returned.`)
      if (c.total - n === 0) t.delete(ref)
      else t.update(ref, { total: c.total - n, available: c.available - n })
    })
    setRemoving(null); toast('Removed from inventory')
  })

  // Leader enters who the item is issued to. Stock drops until it is marked returned.
  const issue = run(async (f) => {
    const qty = Number(f.qty)
    await runTransaction(db, async (t) => {
      const ref = doc(db, 'components', f.componentId)
      const c = (await t.get(ref)).data()
      if (qty < 1 || c.available < qty) throw new Error(`Only ${c.available} of ${c.name} available`)
      t.update(ref, { available: c.available - qty })
      t.set(doc(collection(db, 'issues')), {
        componentId: f.componentId, componentName: c.name, qty,
        issuedTo: f.issuedTo.trim(), team: f.team.trim(), purpose: f.purpose.trim(),
        dueDate: f.dueDate, issuedBy: userId, issuedDate: today(), issuedAt: serverTimestamp(),
        status: 'issued', returnedDate: null,
      })
    })
    setModal(null); toast('Issue recorded')
  })

  const markReturned = run(async (i) => {
    await runTransaction(db, async (t) => {
      const ir = doc(db, 'issues', i.id), cr = doc(db, 'components', i.componentId)
      const [is, cs] = await Promise.all([t.get(ir), t.get(cr)])
      if (is.data().status !== 'issued') return
      t.update(ir, { status: 'returned', returnedDate: today() })
      if (cs.exists()) t.update(cr, { available: cs.data().available + i.qty })
    })
    toast(`${i.componentName} marked as returned`)
  })

  const out = issues.filter((i) => i.status === 'issued')
  const rows = items.filter((i) => `${i.name}${i.category}${i.location}`.toLowerCase().includes(q.toLowerCase()))
  const logs = issues.filter((i) => status === 'all' || (status === 'out' ? i.status === 'issued' : i.status === 'returned'))

  return (
    <>
      <header>
        <div className="brand"><Logo size={28} />International Society of Automation</div>
        <div className="who"><span>{userId} ({role})</span><button className="btn ghost sm" onClick={() => signOut(auth)}>Log out</button></div>
      </header>
      <main>
        <div className="stats">
          <div className="stat"><b>{items.length}</b><span>Component types</span></div>
          <div className="stat g"><b>{items.reduce((a, i) => a + i.available, 0)}</b><span>Units on the shelf</span></div>
          <div className="stat a"><b>{out.reduce((a, i) => a + i.qty, 0)}</b><span>Units currently issued</span></div>
          <div className="stat"><b>{out.filter((i) => i.dueDate < today()).length}</b><span>Overdue records</span></div>
        </div>
        <nav>
          <button className={tab === 'inv' ? 'on' : ''} onClick={() => setTab('inv')}>ISA members inventory</button>
          <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>Issue and return log</button>
        </nav>

        {tab === 'inv' && (
          <section>
            <div className="bar">
              <input placeholder="Search components" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search components" />
              <span className="grow" />
              {leader && <button className="btn ghost" onClick={() => setModal('add')}>Add component</button>}
              {leader && <button className="btn" onClick={() => setModal('issue')} disabled={!items.length}>Issue to team member</button>}
            </div>
            <div className="wrap"><table>
              <thead><tr><th>Component</th><th>Category</th><th>Location</th><th>Available</th><th>Total</th>{leader && <th></th>}</tr></thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id}>
                    <td><span className={`led ${i.available === 0 ? 'r' : ''}`} />{i.name}</td>
                    <td><span className="tag">{i.category}</span></td><td>{i.location}</td><td>{i.available}</td><td>{i.total}</td>
                    {leader && (
                      <td style={{ textAlign: 'right' }}>
                        <button className="btn danger sm" disabled={i.available === 0} onClick={() => setRemoving(i)}>Remove</button>
                      </td>
                    )}
                  </tr>
                ))}
                {!rows.length && (
                  <tr><td colSpan={leader ? 6 : 5} className="empty">
                    No components yet. {leader ? 'Use "Add component" to add the first one.' : 'Ask the team leader to add them.'}
                  </td></tr>
                )}
              </tbody>
            </table></div>
          </section>
        )}

        {tab === 'log' && (
          <section>
            <div className="bar">
              <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
                <option value="all">All records</option><option value="out">Still issued</option><option value="back">Returned</option>
              </select>
            </div>
            <div className="wrap"><table>
              <thead><tr><th>Status</th><th>Component</th><th>Qty</th><th>Issued to</th><th>Team</th><th>Purpose</th><th>Issued</th><th>Due</th><th>Returned</th><th></th></tr></thead>
              <tbody>
                {logs.map((i) => {
                  const late = i.status === 'issued' && i.dueDate < today()
                  return (
                    <tr key={i.id}>
                      <td><span className={`led ${i.status === 'returned' ? '' : late ? 'r' : 'a'}`} />{i.status === 'returned' ? 'Returned' : late ? 'Overdue' : 'Issued'}</td>
                      <td>{i.componentName}</td><td>{i.qty}</td><td>{i.issuedTo}</td><td>{i.team || '-'}</td><td>{i.purpose || '-'}</td>
                      <td>{i.issuedDate}</td><td className={late ? 'late' : ''}>{i.dueDate || '-'}</td><td>{i.returnedDate || 'Not yet returned'}</td>
                      <td style={{ textAlign: 'right' }}>{leader && i.status === 'issued' && <button className="btn ghost sm" onClick={() => markReturned(i)}>Mark returned</button>}</td>
                    </tr>
                  )
                })}
                {!logs.length && <tr><td colSpan="10" className="empty">No records yet. The team leader logs each issue from the inventory tab.</td></tr>}
              </tbody>
            </table></div>
          </section>
        )}
      </main>

      {modal === 'add' && (
        <Modal title="Add component" onClose={() => setModal(null)} onSubmit={addComponent}>
          <label>Name</label><input name="name" required />
          <label>Category</label><input name="category" placeholder="e.g. Sensor" required />
          <label>Shelf or locker</label><input name="location" required />
          <label>Quantity</label><input name="total" type="number" min="1" defaultValue="1" required />
        </Modal>
      )}
      {modal === 'issue' && (
        <Modal title="Issue a component" onClose={() => setModal(null)} onSubmit={issue}>
          <label>Component</label>
          <select name="componentId" required>
            {items.filter((i) => i.available > 0).map((i) => <option key={i.id} value={i.id}>{i.name} ({i.available} left)</option>)}
          </select>
          <label>Quantity</label><input name="qty" type="number" min="1" defaultValue="1" required />
          <label>Issued to (member name)</label><input name="issuedTo" required />
          <label>Team or project</label><input name="team" placeholder="e.g. Line follower team" />
          <label>Purpose</label><input name="purpose" maxLength="80" />
          <label>Expected return date</label><input name="dueDate" type="date" min={today()} required />
        </Modal>
      )}
      {removing && (
        <Modal title={`Remove: ${removing.name}`} onClose={() => setRemoving(null)} onSubmit={removeUnits} cta="Remove units" danger>
          <input type="hidden" name="componentId" value={removing.id} />
          <p style={{ color: 'var(--mute)', fontSize: 13, marginTop: 8 }}>
            Use this for damaged, lost or scrapped units. {removing.available} of {removing.total} are on the shelf. Issued units can be removed after they are returned.
          </p>
          <label>Units to remove</label>
          <input name="qty" type="number" min="1" max={removing.available} defaultValue="1" required />
        </Modal>
      )}
      {msg && <div className="toast">{msg}</div>}
    </>
  )
}
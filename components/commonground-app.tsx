'use client'

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Activity, Archive, ArrowDownUp, ArrowLeft, ArrowRight, CalendarDays, Check, CheckCheck, ChevronDown, CircleHelp, Clipboard, Copy, FileText, GitFork, Home, Layers3, Link2, LockKeyhole, Menu, MessageSquareText, Plus, Search, Shield, Users, X } from 'lucide-react'
import { addOption, createSession, findSessionByInvitation, formatDate, getOrCreateLocalUserId, getSessionForUser, getSessionStatus, joinSession, leaveSession, listSessionsForUser, listSharedContributions, loadLocalSessions, makeInvitationUrl, markDecisionReached, publishContribution, recordOptionVote, removeContribution, reopenDecision, saveLocalSessions, selectDecisionOption, setSessionArchived, setSessionClosed, updatePrivateNotes, updateSession, type CandidateOption, type Session, type SessionDraft, type SessionStatus, type User } from '@/lib/session-service'

type WorkspacePage = 'workspace' | 'sessions' | 'session'
type SessionTab = 'overview' | 'input' | 'convergence' | 'analysis' | 'options' | 'decision'
type DialogKind = 'create' | 'join' | null
const workspaceLinks = [{ id: 'workspace', label: 'Home', icon: Home }, { id: 'sessions', label: 'My sessions', icon: Users }]
const sessionLinks: { id: SessionTab; label: string; icon: typeof Home }[] = [
  { id: 'overview', label: 'Overview', icon: Home }, { id: 'input', label: 'My input', icon: Shield }, { id: 'convergence', label: 'Convergence', icon: GitFork }, { id: 'analysis', label: 'Group analysis', icon: Activity }, { id: 'options', label: 'Options', icon: Layers3 }, { id: 'decision', label: 'Decision', icon: CheckCheck },
]
const emptyDraft: SessionDraft = { name: '', question: '', description: '', category: '', deadline: '', participantLimit: '' }

export function CommonGroundApp() {
  const [sessions, setSessions] = useState<Session[]>([])
  const [user, setUser] = useState<User>({ id: '', displayName: 'You' })
  const [ready, setReady] = useState(false)
  const [page, setPage] = useState<WorkspacePage>('workspace')
  const [tab, setTab] = useState<SessionTab>('overview')
  const [activeId, setActiveId] = useState('')
  const [dialog, setDialog] = useState<DialogKind>(null)
  const [draft, setDraft] = useState<SessionDraft>(emptyDraft)
  const [joinCode, setJoinCode] = useState('')
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [mobile, setMobile] = useState(false)

  useEffect(() => {
    const loaded = loadLocalSessions()
    if (loaded.recovered) setNotice('Some saved session data could not be read. A recovery copy was kept in this browser.')
    if (loaded.unavailable) setNotice('Browser storage could not be read. Existing saved data was left untouched.')
    const id = getOrCreateLocalUserId()
    setUser({ id, displayName: 'You' })
    setSessions(loaded.sessions)
    const params = new URLSearchParams(window.location.search)
    const requestedId = params.get('session')
    const requestedTab = params.get('tab') as SessionTab | null
    const requestedInvite = params.get('invite')
    const found = requestedId ? getSessionForUser(loaded.sessions, requestedId, id) : undefined
    if (found) {
      setActiveId(found.id)
      setPage('session')
      if (requestedTab && sessionLinks.some((item) => item.id === requestedTab)) setTab(requestedTab)
    } else if (requestedInvite) {
      setJoinCode(requestedInvite)
      setDialog('join')
    } else if (params.get('page') === 'sessions') {
      setPage('sessions')
    }
    setReady(true)
  }, [])

  useEffect(() => {
    if (!ready) return
    const syncLocation = () => {
      const params = new URLSearchParams(window.location.search)
      const requestedId = params.get('session')
      const requested = requestedId ? getSessionForUser(sessions, requestedId, user.id) : undefined
      if (requested) {
        setActiveId(requested.id)
        setPage('session')
        const requestedTab = params.get('tab') as SessionTab | null
        if (requestedTab && sessionLinks.some((item) => item.id === requestedTab)) setTab(requestedTab)
      } else {
        setActiveId('')
        setPage(params.get('page') === 'sessions' ? 'sessions' : 'workspace')
      }
      const invite = params.get('invite')
      if (invite) {
        setJoinCode(invite)
        setDialog('join')
      } else {
        setDialog(null)
      }
    }
    window.addEventListener('popstate', syncLocation)
    return () => window.removeEventListener('popstate', syncLocation)
  }, [ready, sessions, user.id])

  useEffect(() => {
    if (!ready) return
    try {
      saveLocalSessions(sessions)
    } catch {
      setNotice('This browser could not save changes. Check available device storage.')
    }
  }, [ready, sessions])

  const userSessions = useMemo(() => listSessionsForUser(sessions, user.id), [sessions, user.id])
  const activeSession = useMemo(() => getSessionForUser(sessions, activeId, user.id), [sessions, activeId, user.id])
  const showNotice = (text: string) => {
    setNotice(text)
    window.setTimeout(() => setNotice(''), 3200)
  }
  const setLocation = (nextPage: WorkspacePage, sessionId = '', nextTab: SessionTab = 'overview') => {
    setPage(nextPage)
    setMobile(false)
    if (nextPage === 'session' && sessionId) {
      setActiveId(sessionId)
      setTab(nextTab)
      window.history.pushState({}, '', `/?session=${encodeURIComponent(sessionId)}&tab=${nextTab}`)
    } else {
      setActiveId('')
      window.history.pushState({}, '', nextPage === 'sessions' ? '/?page=sessions' : '/')
    }
  }
  const openSession = (session: Session, nextTab: SessionTab = 'overview') => setLocation('session', session.id, nextTab)
  const changeTab = (nextTab: SessionTab) => {
    if (!activeSession) return
    setTab(nextTab)
    setMobile(false)
    window.history.replaceState({}, '', `/?session=${encodeURIComponent(activeSession.id)}&tab=${nextTab}`)
    setSessions((current) => updateSession(current, { ...activeSession, updatedAt: new Date().toISOString() }))
  }
  const openDialog = (kind: Exclude<DialogKind, null>) => {
    setDraft(emptyDraft)
    setMessage('')
    if (kind === 'join') {
      setJoinCode(new URLSearchParams(window.location.search).get('invite') ?? '')
    }
    setDialog(kind)
    setMobile(false)
  }
  const submitCreate = () => {
    if (!user.id || !draft.name.trim() || !draft.question.trim()) return
    const limit = Number(draft.participantLimit)
    if (draft.participantLimit && (!Number.isInteger(limit) || limit < 2 || limit > 100)) return
    const session = createSession(draft, user, sessions)
    setSessions((current) => [...current, session])
    setDialog(null)
    setLocation('session', session.id)
    showNotice('Your decision space is ready. Invite your group to join.')
  }
  const matchedSession = findSessionByInvitation(sessions, joinCode)
  const submitJoin = () => {
    const result = joinSession(sessions, joinCode, user)
    if (!result.ok) {
      setMessage(result.reason === 'invalid' ? 'We could not find a session with that code.' : result.reason === 'already-joined' ? 'You are already a participant in this session.' : result.reason === 'full' ? 'This session has reached its participant limit.' : 'This session is closed or unavailable.')
      if (result.reason === 'already-joined') {
        const existing = findSessionByInvitation(sessions, joinCode)
        if (existing) {
          setDialog(null)
          setMessage('')
          openSession(existing)
        }
      }
      return
    }
    const updated = updateSession(sessions, result.session)
    setSessions(updated)
    setDialog(null)
    setMessage('')
    openSession(result.session)
    showNotice('You joined the session on this device.')
  }
  const updateActive = (transform: (session: Session) => Session) => {
    if (!activeSession) return
    setSessions((current) => updateSession(current, { ...transform(activeSession), updatedAt: new Date().toISOString() }))
  }
  const archiveOrRestore = (session: Session) => {
    const restoring = session.status === 'archived'
    setSessions((current) => updateSession(current, setSessionArchived(session, !restoring)))
    showNotice(restoring ? 'Session restored.' : 'Session archived. You can restore it from My sessions.')
  }
  const closeOrReopen = (session: Session) => {
    const closing = session.status !== 'closed'
    setSessions((current) => updateSession(current, setSessionClosed(session, closing)))
    showNotice(closing ? 'Session closed.' : 'Session reopened.')
  }
  const leave = (session: Session) => {
    const updated = leaveSession(session, user.id)
    if (!updated) {
      archiveOrRestore(session)
      return
    }
    setSessions((current) => updateSession(current, updated))
    showNotice('You left the session on this device.')
  }
  const activeMembership = activeSession?.participants.find((person) => person.userId === user.id)

  return (
    <div className="cg-app">
      <aside className={`cg-sidebar ${mobile ? 'is-open' : ''}`}>
        <div className="brand"><span className="brand-mark"><i /><i /><i /></span><span>commonground</span><button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobile(false)}><X size={18} /></button></div>
        {activeSession ? <button className="sidebar-session" onClick={() => setLocation('sessions')} aria-label="View all sessions"><span className="workspace-avatar"><FileText size={15} /></span><span><b>{activeSession.name}</b><small>{activeSession.question}</small></span><ChevronDown size={15} /></button> : <div className="sidebar-note"><span className="workspace-avatar">C</span><span><b>Your workspace</b><small>Personal · this device</small></span></div>}
        <div className="nav-caption">{activeSession ? 'IN THIS SESSION' : 'YOUR WORKSPACE'}</div>
        <nav aria-label={activeSession ? 'Session navigation' : 'Workspace navigation'}>
          {activeSession ? sessionLinks.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => changeTab(id)}><Icon size={17} /><span>{label}</span></button>) : workspaceLinks.map(({ id, label, icon: Icon }) => <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => setLocation(id as WorkspacePage)}><Icon size={17} /><span>{label}</span></button>)}
          {!activeSession && <button className="nav-item" onClick={() => openDialog('create')}><Plus size={17} /><span>Create decision</span></button>}
          {!activeSession && <button className="nav-item" onClick={() => openDialog('join')}><Link2 size={17} /><span>Join a session</span></button>}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note"><span className="privacy-icon"><LockKeyhole size={15} /></span><span><b>Private by design</b><small>Private notes stay with you.</small></span></div>
          <div className="profile-button"><span className="avatar avatar-self">Y</span><span><b>You</b><small>Local workspace</small></span></div>
        </div>
      </aside>
      {mobile && <button className="nav-scrim" aria-label="Close navigation" onClick={() => setMobile(false)} />}
      <main className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobile(true)}><Menu size={20} /></button>
          <div className="crumb">{activeSession ? <><button className="crumb-home" onClick={() => setLocation('workspace')}>Workspace</button><span>/</span><b>{activeSession.name}</b></> : <><span>CommonGround</span><span>/</span><b>{page === 'sessions' ? 'My sessions' : 'Workspace'}</b></>}</div>
          <div className="topbar-right">
            {activeSession ? <><label className="session-switch"><span className="sr-only">Switch session</span><select aria-label="Switch session" value={activeSession.id} onChange={(event) => { const next = sessions.find((session) => session.id === event.target.value); if (next) openSession(next) }}><option value={activeSession.id}>{activeSession.name}</option>{sessions.filter((session) => session.id !== activeSession.id && session.participants.some((person) => person.userId === user.id)).map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}</select><ChevronDown size={13} /></label><button className="switch-action" onClick={() => setLocation('sessions')}>All sessions</button><button className="switch-action switch-create" onClick={() => openDialog('create')} aria-label="Create another session"><Plus size={14} /><span>New</span></button></> : <span className="local-chip"><i /> Saved on this device</span>}
            <button className="help-button" onClick={() => showNotice('Your sessions and notes are saved only in this browser on this device.')} aria-label="About CommonGround local storage"><CircleHelp size={17} /></button>
          </div>
        </header>
        <div className="content-wrap">
          {!ready ? <div className="loading-state" role="status">Opening your workspace…</div> : page === 'workspace' ? <WorkspaceView sessions={userSessions} userId={user.id} openSession={openSession} create={() => openDialog('create')} join={() => openDialog('join')} allSessions={() => setLocation('sessions')} /> : page === 'sessions' ? <SessionsView sessions={userSessions} userId={user.id} openSession={openSession} create={() => openDialog('create')} join={() => openDialog('join')} updateSession={archiveOrRestore} leaveSession={leave} closeSession={closeOrReopen} /> : activeSession && activeMembership ? <SessionView key={activeSession.id} session={activeSession} member={activeMembership} tab={tab} back={() => setLocation('sessions')} changeTab={changeTab} update={updateActive} showNotice={showNotice} /> : <WorkspaceView sessions={userSessions} userId={user.id} openSession={openSession} create={() => openDialog('create')} join={() => openDialog('join')} allSessions={() => setLocation('sessions')} />}
        </div>
        <footer className="app-footer"><span>CommonGround <i>·</i> Decisions made with everyone in mind.</span><span>Local prototype <i>·</i> Data stays in this browser.</span></footer>
      </main>
      {dialog && <Dialog kind={dialog} draft={draft} setDraft={setDraft} close={() => { setDialog(null); setMessage(''); if (new URLSearchParams(window.location.search).has('invite')) window.history.replaceState({}, '', '/') }} create={submitCreate} joinCode={joinCode} setJoinCode={(value) => { setJoinCode(value); setMessage('') }} matchedSession={matchedSession} currentUserId={user.id} message={message} join={submitJoin} />}
      {notice && <div className="toast" role="status"><Check size={15} />{notice}</div>}
    </div>
  )
}

function WorkspaceView({ sessions, userId, openSession, create, join, allSessions }: { sessions: Session[]; userId: string; openSession: (session: Session) => void; create: () => void; join: () => void; allSessions: () => void }) {
  const sorted = [...sessions].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const active = sorted.filter((session) => session.status === 'active' && Boolean(session.participants.find((person) => person.userId === userId)?.sharedContribution))
  const awaiting = sorted.filter((session) => !session.participants.find((person) => person.userId === userId)?.sharedContribution && session.status === 'active')
  const reached = sorted.filter((session) => session.status === 'reached')
  const archived = sorted.filter((session) => session.status === 'archived' || session.status === 'closed')
  return <>
    <Intro eyebrow="YOUR WORKSPACE" title={<>Make space for a better decision<span className="title-period">.</span></>} desc="Bring people together around the choices that matter. Start a decision or join a group you were invited to." action={<div className="workspace-actions"><button className="button button-primary" onClick={create}><Plus size={16} /> Create a decision</button><button className="button button-outline" onClick={join}><Link2 size={16} /> Join a session</button></div>} />
    {sessions.length === 0 ? <section className="workspace-empty surface"><div className="empty-copy"><span className="empty-mark"><Users size={21} /></span><small className="eyebrow">A CLEARER WAY TO DECIDE TOGETHER</small><h2>Start with what matters to everyone.</h2><p>Create a private space for your group to share what they need, see where priorities meet, and choose a path forward together.</p><div className="empty-actions"><button className="button button-primary" onClick={create}><Plus size={16} /> Create your first decision</button><button className="text-link" onClick={join}>I have an invitation code <ArrowRight size={15} /></button></div></div><div className="empty-steps"><div><span>01</span><p><b>Set the question</b><small>Give your group a clear decision to work on.</small></p></div><div><span>02</span><p><b>Invite perspectives</b><small>Each person privately shares what matters.</small></p></div><div><span>03</span><p><b>Find common ground</b><small>Explore options that respect real needs.</small></p></div></div></section> : <>
      <div className="section-heading workspace-section-heading"><div><small className="eyebrow">YOUR SESSIONS</small><h2>Where things stand</h2></div><button className="text-link" onClick={allSessions}>Manage sessions <ArrowRight size={15} /></button></div>
      <div className="session-groups">
        <SessionGroup title="Active" count={active.length} sessions={active} userId={userId} openSession={openSession} empty="No active decisions yet." />
        <SessionGroup title="Awaiting your input" count={awaiting.length} sessions={awaiting} userId={userId} openSession={openSession} empty="You are caught up on your sessions." />
        <SessionGroup title="Decisions reached" count={reached.length} sessions={reached} userId={userId} openSession={openSession} empty="Reached decisions will appear here." />
        <SessionGroup title="Closed or archived" count={archived.length} sessions={archived} userId={userId} openSession={openSession} empty="No closed or archived sessions." />
      </div>
      <section className="recent-sessions"><div className="section-heading"><div><small className="eyebrow">RECENT ACTIVITY</small><h2>Pick up where you left off</h2></div></div><div className="session-list">{sorted.slice(0, 3).map((session) => <SessionCard key={`recent-${session.id}`} session={session} openSession={openSession} userId={userId} />)}</div></section>
      <div className="workspace-footnote"><LockKeyhole size={14} /><span>Sessions are saved in this browser only. Other people cannot see or join them from a different device yet.</span><button onClick={join}>Join with a code</button></div>
    </>}
  </>
}

function SessionGroup({ title, count, sessions, userId, openSession, empty }: { title: string; count: number; sessions: Session[]; userId: string; openSession: (session: Session) => void; empty: string }) {
  return <section className="session-group"><div className="session-group-heading"><h3>{title}</h3><span>{count}</span></div>{sessions.length ? <div className="session-list">{sessions.slice(0, 3).map((session) => <SessionCard key={session.id} session={session} openSession={openSession} userId={userId} />)}</div> : <p className="group-empty">{empty}</p>}</section>
}

function SessionCard({ session, openSession, userId }: { session: Session; openSession: (session: Session) => void; userId?: string }) {
  const status = userId ? statusFor(session, userId) : session.status
  return <button className="session-card" onClick={() => openSession(session)}><span className="session-card-icon"><FileText size={17} /></span><span className="session-card-copy"><span className="session-card-eyebrow">{session.category || statusLabel(status)} <i>·</i> Updated {formatDate(session.updatedAt)}</span><b>{session.name}</b><small>{session.question}</small></span><span className="session-card-meta"><span>{session.participants.length} {session.participants.length === 1 ? 'participant' : 'participants'}</span><ArrowRight size={16} /></span></button>
}

function SessionsView({ sessions, userId, openSession, create, join, updateSession: archive, leaveSession: leave, closeSession }: { sessions: Session[]; userId: string; openSession: (session: Session) => void; create: () => void; join: () => void; updateSession: (session: Session) => void; leaveSession: (session: Session) => void; closeSession: (session: Session) => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | SessionStatus>('all')
  const [sort, setSort] = useState<'recent' | 'created'>('recent')
  const filtered = useMemo(() => sessions.filter((session) => {
    const text = `${session.name} ${session.question} ${session.description} ${session.category ?? ''}`.toLowerCase()
    return text.includes(query.toLowerCase()) && (filter === 'all' || statusFor(session, userId) === filter)
  }).sort((a, b) => sort === 'recent' ? b.updatedAt.localeCompare(a.updatedAt) : b.createdAt.localeCompare(a.createdAt)), [sessions, query, filter, sort, userId])
  return <>
    <Intro eyebrow="YOUR WORKSPACE / SESSIONS" title="My sessions" desc="Pick up where you left off, or make room for another decision." action={<div className="workspace-actions"><button className="button button-primary" onClick={create}><Plus size={16} /> Create decision</button><button className="button button-outline" onClick={join}><Link2 size={16} /> Join</button></div>} />
    <section className="directory surface"><div className="directory-toolbar"><label className="search-field"><Search size={16} /><span className="sr-only">Search sessions</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by session or decision" /></label><div className="directory-controls"><label><span className="sr-only">Filter by status</span><select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}><option value="all">All statuses</option><option value="active">Active</option><option value="awaiting">Awaiting input</option><option value="reached">Reached</option><option value="closed">Closed</option><option value="archived">Archived</option></select></label><button className="sort-button" onClick={() => setSort((value) => value === 'recent' ? 'created' : 'recent')}><ArrowDownUp size={14} /> {sort === 'recent' ? 'Recent activity' : 'Date created'}</button></div></div>
      {filtered.length ? <div className="directory-list">{filtered.map((session) => <div className="directory-row" key={session.id}><SessionCard session={session} openSession={openSession} userId={userId} /><div className="directory-actions"><span className={`status-label status-${statusFor(session, userId)}`}>{statusLabel(statusFor(session, userId))}</span>{session.creatorId === userId ? session.status === 'archived' ? <button aria-label={`Restore ${session.name}`} onClick={() => archive(session)}><Archive size={15} />Restore</button> : <><button aria-label={`${session.status === 'closed' ? 'Reopen' : 'Close'} ${session.name}`} onClick={() => closeSession(session)}>{session.status === 'closed' ? <ArrowRight size={15} /> : <X size={15} />}{session.status === 'closed' ? 'Reopen' : 'Close'}</button><button aria-label={`Archive ${session.name}`} onClick={() => archive(session)}><Archive size={15} />Archive</button></> : <button aria-label={`Leave ${session.name}`} onClick={() => leave(session)}><X size={15} />Leave</button>}</div></div>)}</div> : <div className="directory-empty"><Search size={19} /><b>{sessions.length ? 'No sessions match those filters.' : 'Your session list is empty.'}</b><span>{sessions.length ? 'Try another search or status.' : 'Create a decision or join with an invitation code to get started.'}</span>{!sessions.length && <div className="empty-actions"><button className="button button-primary" onClick={create}><Plus size={15} /> Create decision</button><button className="button button-outline" onClick={join}><Link2 size={15} /> Join session</button></div>}</div>}
    </section>
    <p className="local-disclosure"><LockKeyhole size={14} /> Local prototype: session data is stored in this browser, not synced across devices.</p>
  </>
}

function SessionView({ session, member, tab, back, changeTab, update, showNotice }: { session: Session; member: Session['participants'][number]; tab: SessionTab; back: () => void; changeTab: (tab: SessionTab) => void; update: (transform: (session: Session) => Session) => void; showNotice: (text: string) => void }) {
  const [inviteCopied, setInviteCopied] = useState(false)
  const [optionTitle, setOptionTitle] = useState('')
  const [optionDescription, setOptionDescription] = useState('')
  const [decisionOption, setDecisionOption] = useState(session.decision.optionId ?? '')
  const inviteUrl = typeof window === 'undefined' ? '' : makeInvitationUrl(session, window.location.origin)
  const share = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setInviteCopied(true)
      window.setTimeout(() => setInviteCopied(false), 2000)
      showNotice('Invitation link copied.')
    } catch {
      showNotice(`Share this invitation code: ${session.invitationCode}`)
    }
  }
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.invitationCode)
      showNotice('Invitation code copied.')
    } catch {
      showNotice(`Invitation code: ${session.invitationCode}`)
    }
  }
  const submitOption = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!optionTitle.trim()) return
    const option: CandidateOption = { id: globalThis.crypto?.randomUUID?.() ?? `option-${Date.now()}`, title: optionTitle.trim(), description: optionDescription.trim(), accommodations: [], createdAt: new Date().toISOString() }
    update((current) => addOption(current, option))
    setOptionTitle('')
    setOptionDescription('')
    showNotice('Option added to this session.')
  }
  const pageTitles: Record<SessionTab, string> = { overview: 'Overview', input: 'My input', convergence: 'Convergence', analysis: 'Group analysis', options: 'Options', decision: 'Decision' }
  return <>
    <div className="session-page-heading"><button className="back-link" onClick={back}><ArrowLeft size={15} /> My sessions</button><div className="session-title-row"><div><div className="eyebrow">SESSION / {pageTitles[tab].toUpperCase()}</div><h1>{session.question}</h1><p>{session.description || 'A shared space to understand the decision and what matters to each participant.'}</p></div><span className={`status-label status-${session.status}`}>{statusLabel(session.status)}</span></div><div className="session-detail-meta"><span><FileText size={14} />{session.name}</span>{session.category && <span>{session.category}</span>}<span><Users size={14} />{session.participants.length} {session.participants.length === 1 ? 'participant' : 'participants'}</span>{session.deadline && <span><CalendarDays size={14} />Deadline {formatDate(session.deadline)}</span>}</div>
    </div>
    {tab === 'overview' && <div className="session-overview-grid"><div className="session-main-column"><section className="surface detail-panel"><SectionTitle eyebrow="PARTICIPATION" title="People in this decision" trailing={`${session.participants.length} joined`} />{session.participants.map((person) => <div className="member-row" key={person.userId}><span className="avatar avatar-self">{initials(person.displayName)}</span><div><b>{person.displayName}{person.userId === member.userId ? ' · You' : ''}</b><small>{person.role === 'organizer' ? 'Organizer' : 'Participant'} · joined {formatDate(person.joinedAt)}</small></div><span className={person.sharedContribution ? 'shared-state' : 'waiting-state'}>{person.sharedContribution ? 'Contribution shared' : 'Input pending'}</span></div>)}<p className="section-footnote">Only contributions each person chooses to share appear in this session.</p></section><section className="surface detail-panel"><SectionTitle eyebrow="DECISION" title={session.question} trailing={session.decision.status === 'reached' ? 'Reached' : 'In progress'} />{session.decision.optionId ? <p className="decision-summary">{session.options.find((option) => option.id === session.decision.optionId)?.title ?? 'Selected option'}{session.decision.status === 'reached' ? ' was marked as the group decision.' : ' is currently being considered.'}</p> : <p className="quiet-empty">No option has been selected yet. Add possible paths when the group is ready.</p>}<button className="text-link" onClick={() => changeTab(session.decision.status === 'reached' ? 'decision' : 'options')}>{session.options.length ? 'Review decision options' : 'Add a possible path'} <ArrowRight size={15} /></button></section></div><aside className="session-side-column"><section className="surface invite-panel"><small className="eyebrow">INVITE YOUR GROUP</small><h2>Bring in another perspective.</h2><p>Share the code or link with people you want in this decision.</p><div className="invite-code"><span>{session.invitationCode}</span><button aria-label="Copy invitation code" onClick={copyCode}><Copy size={15} /></button></div><button className="button button-primary invite-share" onClick={share}><Clipboard size={15} />{inviteCopied ? 'Link copied' : 'Copy invitation link'}</button><small className="local-warning">Local prototype: only this browser can look up this invite code.</small></section><section className="surface next-step-panel"><small className="eyebrow">NEXT STEP</small><h3>{member.sharedContribution ? 'Explore the shared perspectives' : 'Add your perspective'}</h3><p>{member.sharedContribution ? 'Your private notes stay hidden; review the contributions shared with the group.' : 'Write privately first, then choose what you want the group to see.'}</p><button className="text-link" onClick={() => changeTab(member.sharedContribution ? 'convergence' : 'input')}>{member.sharedContribution ? 'View convergence' : 'Start my input'} <ArrowRight size={15} /></button></section></aside></div>}
    {tab === 'input' && <InputPanel member={member} update={update} showNotice={showNotice} />}
    {tab === 'convergence' && <ContributionPanel session={session} title="Where perspectives meet" />}
    {tab === 'analysis' && <ContributionPanel session={session} title="Group analysis" />}
    {tab === 'options' && <section className="surface work-panel"><SectionTitle eyebrow="POSSIBLE PATHS" title="Options for this decision" trailing={`${session.options.length} added`} /><p className="panel-intro">Add possible choices to compare. The workspace does not invent recommendations or rank options.</p>{session.options.length ? <div className="option-list">{session.options.map((option) => <article className="option-item" key={option.id}><div><h3>{option.title}</h3><p>{option.description || 'No description added.'}</p></div><div className="option-votes"><span>{Object.values(optionVoteCounts(session, option.id)).filter((value) => value === 'support').length} support</span><button className={`button ${member.votes[option.id] === 'support' ? 'button-primary' : 'button-outline'}`} onClick={() => update((current) => recordOptionVote(current, member.userId, option.id))}>{member.votes[option.id] === 'support' ? 'Supported' : 'Support'}</button></div></article>)}</div> : <EmptyInline title="No options yet" text="Add the first possible path when your group is ready to compare choices." />}<form className="option-form" onSubmit={submitOption}><label>Option title<input required maxLength={100} value={optionTitle} onChange={(event) => setOptionTitle(event.target.value)} placeholder="Name a possible choice" /></label><label>Details<textarea rows={3} maxLength={500} value={optionDescription} onChange={(event) => setOptionDescription(event.target.value)} placeholder="What should people know about this option?" /></label><button className="button button-primary" type="submit"><Plus size={15} /> Add option</button></form></section>}
    {tab === 'decision' && <section className="surface work-panel decision-panel"><SectionTitle eyebrow="DECISION STATE" title={session.decision.status === 'reached' ? 'Decision reached' : 'Choose a path together'} trailing={session.decision.status === 'closed' ? 'Closed' : session.decision.status === 'reached' ? 'Reached' : 'Open'} />{session.options.length ? <><p className="panel-intro">Choose an option to record the current direction. Marking it reached is a manual organizer action; this local prototype does not collect other people&apos;s confirmations.</p><label className="field-label">Current decision<select value={decisionOption} onChange={(event) => { setDecisionOption(event.target.value); update((current) => selectDecisionOption(current, event.target.value)) }}><option value="">No option selected</option>{session.options.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}</select></label>{decisionOption && <div className="decision-actions">{session.decision.status === 'reached' ? <span className="status-label status-reached">Decision reached</span> : <button className="button button-primary" onClick={() => { update((current) => markDecisionReached({ ...current, decision: { ...current.decision, optionId: decisionOption } })); showNotice('Decision marked as reached.') }}><CheckCheck size={15} /> Mark decision reached</button>}{session.decision.status === 'reached' && <button className="button button-outline" onClick={() => update((current) => reopenDecision(current))}>Reopen decision</button>}</div>}</> : <EmptyInline title="Options come first" text="Add one or more possible choices before recording a decision." action={() => changeTab('options')} actionLabel="Add options" />}</section>}
  </>
}

function InputPanel({ member, update, showNotice }: { member: Session['participants'][number]; update: (transform: (session: Session) => Session) => void; showNotice: (text: string) => void }) {
  const [privateNotes, setPrivateNotes] = useState(member.privateProfile.notes)
  const [summary, setSummary] = useState(member.sharedContribution?.summary ?? '')
  const [consent, setConsent] = useState(false)
  const savePrivate = () => {
    update((session) => updatePrivateNotes(session, member.userId, privateNotes))
    showNotice('Your private notes are saved on this device and are not shared.')
  }
  const shareContribution = () => {
    if (!consent || !summary.trim()) return
    update((session) => publishContribution(session, member.userId, summary))
    setConsent(false)
    showNotice('Your contribution is now visible to participants in this browser.')
  }
  const removeSharedContribution = () => {
    update((session) => removeContribution(session, member.userId))
    setSummary('')
    setConsent(false)
    showNotice('Your shared contribution was removed.')
  }
  return <div className="input-layout"><section className="surface work-panel"><div className="private-label"><LockKeyhole size={15} /> PRIVATE TO YOU <span>Saved only on this device</span></div><label className="field-label" htmlFor="private-notes">What do you want the group to understand?</label><textarea id="private-notes" className="large-textarea" rows={7} value={privateNotes} onChange={(event) => setPrivateNotes(event.target.value)} placeholder="Write your thoughts, concerns, constraints, or needs here. This stays private until you choose what to share."/><div className="input-actions"><span>Your original notes are never included in the shared contribution.</span><button className="button button-outline" onClick={savePrivate}><Check size={15} /> Save private notes</button></div></section><section className="surface work-panel"><div className="private-label"><Users size={15} /> SHARED CONTRIBUTION <span>Visible to this session</span></div><label className="field-label" htmlFor="shared-summary">What are you comfortable sharing?</label><textarea id="shared-summary" className="large-textarea" rows={5} value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="Write only the needs or preferences you want other participants to see."/><label className="consent-row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span className="custom-check">{consent && <Check size={12} />}</span><span><b>I reviewed this contribution and choose to share it.</b><small>Your private notes remain separate and are not shared.</small></span></label><button className="button button-primary" disabled={!summary.trim() || !consent} onClick={shareContribution}>{member.sharedContribution ? 'Update shared contribution' : 'Share my contribution'} <ArrowRight size={15} /></button>{member.sharedContribution && <div className="contribution-management"><p className="section-footnote">Last shared {formatDate(member.sharedContribution.sharedAt)}. Only your approved contribution is visible.</p><button className="text-link remove-contribution" onClick={removeSharedContribution}>Remove shared contribution <X size={14} /></button></div>}</section></div>
}

function ContributionPanel({ session, title }: { session: Session; title: string }) {
  const shared = listSharedContributions(session)
  return <section className="surface work-panel"><SectionTitle eyebrow={title === 'Group analysis' ? 'SHARED INPUT ONLY' : 'CONVERGENCE'} title={title} trailing={`${shared.length} shared`} /><p className="panel-intro">This view uses only information people have chosen to share. Private notes and profiles are never included.</p>{shared.length ? <><div className="contribution-list">{shared.map((person) => <article className="contribution-card" key={person.participantId}><div className="contribution-person"><span className="avatar avatar-self">{initials(person.displayName)}</span><b>{person.displayName}</b><small>Shared {formatDate(person.contribution.sharedAt)}</small></div><p>{person.contribution.summary}</p></article>)}</div>{shared.length < 2 && <p className="section-footnote">More shared perspectives will appear here as participants contribute.</p>}</> : <EmptyInline title="Shared perspectives will appear here" text="There is no group analysis yet. Participants can add private notes, review them, and explicitly choose what to share." />}</section>
}

function Dialog({ kind, draft, setDraft, close, create, joinCode, setJoinCode, matchedSession, currentUserId, message, join }: { kind: Exclude<DialogKind, null>; draft: SessionDraft; setDraft: (draft: SessionDraft) => void; close: () => void; create: () => void; joinCode: string; setJoinCode: (code: string) => void; matchedSession?: Session; currentUserId: string; message: string; join: () => void }) {
  const [step, setStep] = useState<'details' | 'context'>('details')
  const isCreate = kind === 'create'
  const alreadyJoined = Boolean(matchedSession?.participants.some((person) => person.userId === currentUserId))
  const sessionFull = Boolean(matchedSession?.participantLimit && matchedSession.participants.length >= matchedSession.participantLimit)
  const sessionUnavailable = Boolean(matchedSession && !joinResultIsJoinable(matchedSession))
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}><section className="modal session-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading"><button className="modal-close icon-button" aria-label="Close" onClick={close}><X size={18} /></button>{isCreate ? <div><small className="eyebrow">CREATE A DECISION SPACE</small><h2 id="modal-heading">Start with the question.</h2><p>Set up a place for your group to share perspectives and work toward a decision.</p><div className="form-step-indicator"><span className={step === 'details' ? 'current' : ''}>01 <b>Decision</b></span><i /><span className={step === 'context' ? 'current' : ''}>02 <b>Session details</b></span></div>{step === 'details' ? <div className="form-fields"><label>Session name<input required maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Spring team retreat" /></label><label>Decision question<input required maxLength={160} value={draft.question} onChange={(event) => setDraft({ ...draft, question: event.target.value })} placeholder="What does the group need to decide?" /></label><label>Context <span className="optional">Optional</span><textarea rows={3} maxLength={600} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="A little context to help participants get oriented" /></label></div> : <div className="form-fields"><label>Category <span className="optional">Optional</span><select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}><option value="">Choose a category</option><option>Work</option><option>Family</option><option>Community</option><option>Travel</option><option>Other</option></select></label><label>Decision deadline <span className="optional">Optional</span><input type="date" value={draft.deadline} onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} /></label><label>Participant limit <span className="optional">Optional</span><input type="number" min="2" max="100" value={draft.participantLimit} onChange={(event) => setDraft({ ...draft, participantLimit: event.target.value })} placeholder="No limit" /></label><p className="local-disclosure form-disclosure"><LockKeyhole size={14} /> This prototype stores sessions on this device only. Invite codes cannot be used from another device.</p></div>}<div className="modal-actions">{step === 'context' ? <button className="button button-outline" type="button" onClick={() => setStep('details')}><ArrowLeft size={14} /> Back</button> : <button className="button button-outline" type="button" onClick={close}>Cancel</button>}{step === 'details' ? <button className="button button-primary" type="button" disabled={!draft.name.trim() || !draft.question.trim()} onClick={() => setStep('context')}>Continue <ArrowRight size={14} /></button> : <button className="button button-primary" type="button" disabled={Boolean(draft.participantLimit && (Number(draft.participantLimit) < 2 || Number(draft.participantLimit) > 100))} onClick={create}><Plus size={15} /> Create session</button>}</div></div> : <><small className="eyebrow">JOIN A SESSION</small><h2 id="modal-heading">Enter your invitation code.</h2><p>Preview the decision before joining. Joining adds this session to your list in this browser.</p><label className="field-label" htmlFor="join-code">Invitation code<input id="join-code" value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="Paste code or invitation link" autoFocus /></label>{matchedSession && <div className="join-preview"><small className="eyebrow">SESSION PREVIEW</small><h3>{matchedSession.name}</h3><p>{matchedSession.question}</p><span>{matchedSession.participants.length} {matchedSession.participants.length === 1 ? 'participant' : 'participants'} · {matchedSession.category ?? 'No category'}</span></div>}{alreadyJoined && <p className="form-hint">You already belong to this session. Open it to continue.</p>}{sessionFull && !alreadyJoined && <p className="form-message" role="alert">This session has reached its participant limit.</p>}{sessionUnavailable && !alreadyJoined && <p className="form-message" role="alert">This session is closed or unavailable.</p>}{message && <p className="form-message" role="alert">{message}</p>}{joinCode.trim() && !matchedSession && !message && <p className="form-hint">Enter the full code to preview an available session.</p>}<div className="local-disclosure form-disclosure"><LockKeyhole size={14} /> Local prototype: codes resolve only against sessions saved in this browser.</div><div className="modal-actions"><button className="button button-outline" onClick={close}>Cancel</button><button className="button button-primary" disabled={!joinCode.trim() || (!alreadyJoined && (sessionUnavailable || sessionFull))} onClick={join}>{alreadyJoined ? 'Open session' : matchedSession ? 'Join session' : 'Check code'} <ArrowRight size={14} /></button></div></>}</section></div>
}

function joinResultIsJoinable(session: Session) { return session.status !== 'closed' && session.status !== 'archived' }
function SectionTitle({ eyebrow, title, trailing }: { eyebrow: string; title: string; trailing?: string }) { return <div className="section-title"><div><small className="eyebrow">{eyebrow}</small><h3>{title}</h3></div>{trailing && <span className="title-trailing">{trailing}</span>}</div> }
function EmptyInline({ title, text, action, actionLabel }: { title: string; text: string; action?: () => void; actionLabel?: string }) { return <div className="inline-empty"><span className="empty-mark"><MessageSquareText size={17} /></span><b>{title}</b><p>{text}</p>{action && <button className="text-link" onClick={action}>{actionLabel} <ArrowRight size={14} /></button>}</div> }
function Intro({ eyebrow, title, desc, action }: { eyebrow: string; title: ReactNode; desc: string; action?: ReactNode }) { return <div className="page-intro"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{desc}</p></div>{action && <div className="intro-action">{action}</div>}</div> }
function statusFor(session: Session, userId: string): SessionStatus { return getSessionStatus(session, userId) }
function statusLabel(status: SessionStatus) { return ({ active: 'Active', awaiting: 'Awaiting input', reached: 'Decision reached', closed: 'Closed', archived: 'Archived' })[status] }
function initials(value: string) { return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'U' }
function optionVoteCounts(session: Session, optionId: string) { return session.participants.reduce<Record<string, string>>((result, participant) => ({ ...result, [participant.userId]: participant.votes[optionId] ?? 'pass' }), {}) }

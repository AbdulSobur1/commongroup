export type SessionStatus = 'active' | 'awaiting' | 'reached' | 'closed' | 'archived'
export type StoredSessionStatus = Exclude<SessionStatus, 'awaiting'>
export type AcceptanceStatus = 'pending' | 'accepted' | 'declined'

export type User = { id: string; displayName: string }
export type Constraint = { id: string; label: string; value: string; priority: 'must' | 'important' | 'flexible' }
export type Preference = { id: string; label: string; value: string }
export type PrivatePreferenceProfile = { notes: string; constraints: Constraint[]; preferences: Preference[] }
export type SharedContribution = { summary: string; priorities: string[]; sharedAt: string }
export type ParticipantAccommodation = { participantId: string; note: string }
export type Participant = {
  userId: string
  displayName: string
  role: 'organizer' | 'participant'
  joinedAt: string
  acceptance: AcceptanceStatus
  privateProfile: PrivatePreferenceProfile
  sharedContribution?: SharedContribution
  votes: Record<string, 'support' | 'pass'>
}
export type SharedPriority = { label: string; participantIds: string[] }
export type Conflict = { label: string; details: string }
export type GroupAnalysis = { summary: string; sharedPriorities: SharedPriority[]; conflicts: Conflict[]; updatedAt?: string }
export type CandidateOption = { id: string; title: string; description: string; cost?: string; accommodations: ParticipantAccommodation[]; createdAt: string }
export type Decision = { optionId?: string; status: 'open' | 'reached' | 'closed'; acceptance: Record<string, AcceptanceStatus>; updatedAt?: string }
export type Session = {
  id: string
  name: string
  question: string
  description: string
  category?: string
  creatorId: string
  creatorName: string
  invitationCode: string
  createdAt: string
  updatedAt: string
  status: StoredSessionStatus
  archivedFromStatus?: Exclude<StoredSessionStatus, 'archived'>
  deadline?: string
  participantLimit?: number
  participants: Participant[]
  analysis: GroupAnalysis
  options: CandidateOption[]
  decision: Decision
}

export type SessionDraft = {
  name: string
  question: string
  description: string
  category: string
  deadline: string
  participantLimit: string
}

const now = () => new Date().toISOString()
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `session-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
const makeCode = () => `CG-${globalThis.crypto?.randomUUID?.().replaceAll('-', '').slice(0, 6).toUpperCase() ?? Math.random().toString(36).slice(2, 8).toUpperCase()}`

export function createSession(draft: SessionDraft, creator: User, existing: Session[]): Session {
  const codeSet = new Set(existing.map((session) => session.invitationCode))
  let invitationCode = makeCode()
  while (codeSet.has(invitationCode)) invitationCode = makeCode()
  const timestamp = now()
  return {
    id: makeId(),
    name: draft.name.trim(),
    question: draft.question.trim(),
    description: draft.description.trim(),
    category: draft.category.trim() || undefined,
    creatorId: creator.id,
    creatorName: creator.displayName,
    invitationCode,
    createdAt: timestamp,
    updatedAt: timestamp,
    status: 'active',
    deadline: draft.deadline || undefined,
    participantLimit: draft.participantLimit ? Number(draft.participantLimit) : undefined,
    participants: [{ userId: creator.id, displayName: creator.displayName, role: 'organizer', joinedAt: timestamp, acceptance: 'pending', privateProfile: { notes: '', constraints: [], preferences: [] }, votes: {} }],
    analysis: { summary: '', sharedPriorities: [], conflicts: [] },
    options: [],
    decision: { status: 'open', acceptance: {} },
  }
}

export type JoinResult = { ok: true; session: Session } | { ok: false; reason: 'invalid' | 'already-joined' | 'unavailable' | 'full' }

export function normalizeInvitationCode(input: string): string {
  const value = input.trim()
  if (!value) return ''
  try {
    const url = new URL(value, 'https://commonground.invalid')
    const invite = url.searchParams.get('invite')
    if (invite) return invite.trim().toUpperCase()
  } catch {
    // Plain invitation codes are expected and need no URL parsing.
  }
  return value.toUpperCase()
}

export function joinSession(sessions: Session[], code: string, user: User): JoinResult {
  const normalizedCode = normalizeInvitationCode(code)
  const session = sessions.find((entry) => entry.invitationCode.toUpperCase() === normalizedCode)
  if (!session) return { ok: false, reason: 'invalid' }
  if (session.participants.some((participant) => participant.userId === user.id)) return { ok: false, reason: 'already-joined' }
  if (session.status === 'closed' || session.status === 'archived') return { ok: false, reason: 'unavailable' }
  if (session.participantLimit && session.participants.length >= session.participantLimit) return { ok: false, reason: 'full' }
  const timestamp = now()
  const participant: Participant = { userId: user.id, displayName: user.displayName, role: 'participant', joinedAt: timestamp, acceptance: 'pending', privateProfile: { notes: '', constraints: [], preferences: [] }, votes: {} }
  return { ok: true, session: { ...session, participants: [...session.participants, participant], updatedAt: timestamp } }
}

export function updateSession(sessions: Session[], updated: Session): Session[] {
  return sessions.map((session) => session.id === updated.id ? updated : session)
}

export function leaveSession(session: Session, userId: string): Session | null {
  if (session.creatorId === userId) return null
  const participants = session.participants.filter((participant) => participant.userId !== userId)
  return { ...session, participants, updatedAt: now() }
}

export function getSessionStatus(session: Session, userId: string): SessionStatus {
  if (session.status !== 'active') return session.status
  return session.participants.find((participant) => participant.userId === userId)?.sharedContribution ? 'active' : 'awaiting'
}

export function makeInvitationUrl(session: Session, origin: string): string {
  return `${origin}/?invite=${encodeURIComponent(session.invitationCode)}`
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export function listSessionsForUser(sessions: Session[], userId: string): Session[] {
  return sessions.filter((session) => session.participants.some((participant) => participant.userId === userId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function getSessionForUser(sessions: Session[], sessionId: string, userId: string): Session | undefined {
  const session = sessions.find((entry) => entry.id === sessionId)
  return session?.participants.some((participant) => participant.userId === userId) ? session : undefined
}

export function findSessionByInvitation(sessions: Session[], invitation: string): Session | undefined {
  const code = normalizeInvitationCode(invitation)
  return sessions.find((session) => session.invitationCode.toUpperCase() === code)
}

export function updatePrivateNotes(session: Session, userId: string, notes: string): Session {
  return { ...session, participants: session.participants.map((participant) => participant.userId === userId ? { ...participant, privateProfile: { ...participant.privateProfile, notes } } : participant), updatedAt: now() }
}

export function publishContribution(session: Session, userId: string, summary: string): Session {
  const sharedContribution: SharedContribution = { summary: summary.trim(), priorities: [], sharedAt: now() }
  return { ...session, participants: session.participants.map((participant) => participant.userId === userId ? { ...participant, sharedContribution } : participant), updatedAt: now() }
}

export function removeContribution(session: Session, userId: string): Session {
  return { ...session, participants: session.participants.map((participant) => participant.userId === userId ? { ...participant, sharedContribution: undefined } : participant), updatedAt: now() }
}

export function listSharedContributions(session: Session): Array<{ participantId: string; displayName: string; contribution: SharedContribution }> {
  return session.participants.flatMap((participant) => participant.sharedContribution ? [{ participantId: participant.userId, displayName: participant.displayName, contribution: participant.sharedContribution }] : [])
}

export function updateGroupAnalysis(session: Session, analysis: GroupAnalysis): Session {
  return { ...session, analysis: { ...analysis, updatedAt: now() }, updatedAt: now() }
}

export function addOption(session: Session, option: CandidateOption): Session {
  return { ...session, options: [...session.options, option], updatedAt: now() }
}

export function recordOptionVote(session: Session, userId: string, optionId: string): Session {
  return { ...session, participants: session.participants.map((participant) => participant.userId === userId ? { ...participant, votes: { ...participant.votes, [optionId]: participant.votes[optionId] === 'support' ? 'pass' : 'support' } } : participant), updatedAt: now() }
}

export function selectDecisionOption(session: Session, optionId: string): Session {
  return { ...session, decision: { ...session.decision, optionId: optionId || undefined, status: 'open', updatedAt: now() }, updatedAt: now() }
}

export function markDecisionReached(session: Session): Session {
  return { ...session, status: 'reached', decision: { ...session.decision, status: 'reached', updatedAt: now() }, updatedAt: now() }
}

export function reopenDecision(session: Session): Session {
  return { ...session, status: 'active', decision: { ...session.decision, status: 'open', updatedAt: now() }, updatedAt: now() }
}

export function setSessionClosed(session: Session, closed: boolean): Session {
  return { ...session, status: closed ? 'closed' : session.decision.status === 'reached' ? 'reached' : 'active', updatedAt: now() }
}

export function setSessionArchived(session: Session, archived: boolean): Session {
  const previousStatus: Exclude<StoredSessionStatus, 'archived'> = session.status === 'archived' ? session.archivedFromStatus ?? 'active' : session.status
  return archived
    ? { ...session, status: 'archived', archivedFromStatus: previousStatus, updatedAt: now() }
    : { ...session, status: previousStatus, archivedFromStatus: undefined, updatedAt: now() }
}

export function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Session>
  const validStatuses: StoredSessionStatus[] = ['active', 'reached', 'closed', 'archived']
  return typeof candidate.id === 'string' && typeof candidate.name === 'string' && typeof candidate.question === 'string' && typeof candidate.creatorId === 'string' && typeof candidate.invitationCode === 'string' && typeof candidate.createdAt === 'string' && typeof candidate.updatedAt === 'string' && validStatuses.includes(candidate.status as StoredSessionStatus) && Array.isArray(candidate.participants) && candidate.participants.every((participant) => Boolean(participant && typeof participant.userId === 'string' && typeof participant.displayName === 'string' && participant.privateProfile && typeof participant.privateProfile.notes === 'string' && participant.votes && typeof participant.votes === 'object')) && Array.isArray(candidate.options) && Boolean(candidate.decision && candidate.analysis)
}

export function loadLocalSessions(): { sessions: Session[]; recovered: boolean; unavailable: boolean } {
  if (typeof window === 'undefined') return { sessions: [], recovered: false, unavailable: false }
  let stored: string | null = null
  try {
    stored = window.localStorage.getItem(sessionStorageKey)
    if (!stored) return { sessions: [], recovered: false, unavailable: false }
    const parsed: unknown = JSON.parse(stored)
    if (!Array.isArray(parsed)) throw new Error('Saved sessions are not a list')
    const sessions = parsed.filter(isSession)
    const recovered = sessions.length !== parsed.length
    if (recovered) window.localStorage.setItem(`${sessionStorageKey}.recovery`, stored)
    return { sessions, recovered, unavailable: false }
  } catch {
    if (stored) {
      try {
        window.localStorage.setItem(`${sessionStorageKey}.recovery`, stored)
        return { sessions: [], recovered: true, unavailable: false }
      } catch {
        return { sessions: [], recovered: false, unavailable: true }
      }
    }
    return { sessions: [], recovered: false, unavailable: true }
  }
}

export function saveLocalSessions(sessions: Session[]): void {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(sessionStorageKey, JSON.stringify(sessions))
}

export function getOrCreateLocalUserId(): string {
  if (typeof window === 'undefined') return 'local-server'
  try {
    const stored = window.localStorage.getItem(localUserStorageKey)
    if (stored) return stored
    const created = globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}`
    window.localStorage.setItem(localUserStorageKey, created)
    return created
  } catch {
    return globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}`
  }
}

export const sessionStorageKey = 'commonground.sessions.v2'
export const localUserStorageKey = 'commonground.local-user.v1'

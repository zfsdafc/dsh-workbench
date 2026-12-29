import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const DEFAULT_HOME = path.join(os.homedir(), '.dsh-workbench')
const DIRS = [
  'server', 'dashboard', 'database', 'projects', 'tasks', 'messages',
  'conversations', 'handoffs', 'decisions', 'approvals', 'reports',
  'artifacts', 'logs', 'backups', 'config',
]

function pad(n) { return String(n).padStart(2, '0') }
function stamp(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}
function stampCompact(d = new Date()) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}
function cleanText(v) { return v == null ? '' : String(v) }
function threadFromUrl(url) {
  const m = String(url || '').match(/\/c\/([0-9a-fA-F-]{20,})/)
  return m ? m[1].toLowerCase() : ''
}

const SCHEMA = `
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS harness_status (
  id INTEGER PRIMARY KEY CHECK(id=1),
  phase TEXT NOT NULL DEFAULT '',
  doing TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT '',
  blocker TEXT NOT NULL DEFAULT '',
  jobs TEXT NOT NULL DEFAULT '',
  next_step TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  account_label TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'ChatGPT',
  role TEXT NOT NULL DEFAULT 'Design',
  is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0,1)),
  pending_confirm INTEGER NOT NULL DEFAULT 0 CHECK(pending_confirm IN (0,1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
  connected_verified INTEGER NOT NULL DEFAULT 0 CHECK(connected_verified IN (0,1)),
  notes TEXT NOT NULL DEFAULT '',
  last_verified_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_conversation
  ON conversations(is_active) WHERE is_active=1;
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'Harness',
  priority INTEGER NOT NULL DEFAULT 2,
  goal TEXT NOT NULL DEFAULT '',
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  execution_status TEXT NOT NULL DEFAULT 'pending',
  acceptance_status TEXT NOT NULL DEFAULT 'not_tested',
  release_status TEXT NOT NULL DEFAULT 'not_approved',
  result TEXT NOT NULL DEFAULT '',
  evidence_path TEXT NOT NULL DEFAULT '',
  evidence_sha256 TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL DEFAULT '',
  task_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'open',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  path TEXT NOT NULL,
  sha256 TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'reference',
  created_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'Harness',
  subject_id TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  detail_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS handoffs (
  id TEXT PRIMARY KEY,
  from_conversation_id TEXT NOT NULL DEFAULT '',
  to_conversation_id TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_confirm',
  path TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  confirmed_at TEXT NOT NULL DEFAULT ''
);
`

function migrateConversations(db) {
  const cols = db.prepare('PRAGMA table_info(conversations)').all()
  if (!cols.some(c => c.name === 'quota_status')) return
  db.exec('PRAGMA foreign_keys=OFF')
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(`CREATE TABLE conversations_new (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      account_label TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL DEFAULT 'ChatGPT',
      role TEXT NOT NULL DEFAULT 'Design',
      is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0,1)),
      pending_confirm INTEGER NOT NULL DEFAULT 0 CHECK(pending_confirm IN (0,1)),
      archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
      connected_verified INTEGER NOT NULL DEFAULT 0 CHECK(connected_verified IN (0,1)),
      notes TEXT NOT NULL DEFAULT '',
      last_verified_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    )`)
    db.exec(`INSERT INTO conversations_new
      (id,title,url,account_label,platform,role,is_active,pending_confirm,archived,connected_verified,notes,last_verified_at,created_at,updated_at)
      SELECT id,title,url,account_label,platform,role,is_active,pending_confirm,archived,connected_verified,notes,last_verified_at,created_at,updated_at FROM conversations`)
    db.exec('DROP TABLE conversations')
    db.exec('ALTER TABLE conversations_new RENAME TO conversations')
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_conversation ON conversations(is_active) WHERE is_active=1')
    db.exec('COMMIT')
    db.exec('PRAGMA foreign_keys=ON')
  } catch (err) {
    try { db.exec('ROLLBACK') } catch { /* ignore */ }
    db.exec('PRAGMA foreign_keys=ON')
    throw err
  }
}

export function resolveHome(root = process.env.DSH_WORKBENCH_HOME || DEFAULT_HOME) {
  return path.resolve(root)
}

export function openStore(root) {
  const home = resolveHome(root)
  const dirs = Object.fromEntries(DIRS.map(d => [d, path.join(home, d)]))
  for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true })
  const dbPath = path.join(dirs.database, 'workbench.db')
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  db.exec(SCHEMA)
  migrateConversations(db)
  if (!db.prepare('SELECT 1 FROM harness_status WHERE id=1').get()) {
    db.prepare('INSERT INTO harness_status (id,phase,doing,goal,blocker,jobs,next_step,updated_at) VALUES (1,?,?,?,?,?,?,?)')
      .run('Standby', 'Waiting for the Harness to update status', '', '', '', '', stamp())
  }

  const store = {
    home, dirs, db, dbPath,
    close() { db.close() },
    addEvent(kind, summary, { actor = 'Harness', subject = '', detail = {} } = {}) {
      const r = db.prepare('INSERT INTO events (ts,kind,actor,subject_id,summary,detail_json) VALUES (?,?,?,?,?,?)')
        .run(stamp(), kind, actor, subject, cleanText(summary), JSON.stringify(detail))
      return Number(r.lastInsertRowid)
    },
    getHarnessStatus() {
      const row = db.prepare('SELECT phase,doing,goal,blocker,jobs,next_step,updated_at FROM harness_status WHERE id=1').get()
      return row ? { ...row } : null
    },
    updateHarnessStatus(patch) {
      const current = store.getHarnessStatus() || {}
      const fields = ['phase', 'doing', 'goal', 'blocker', 'jobs', 'next_step']
      const next = { ...current }
      for (const f of fields) if (Object.prototype.hasOwnProperty.call(patch, f)) next[f] = cleanText(patch[f])
      db.prepare('UPDATE harness_status SET phase=?,doing=?,goal=?,blocker=?,jobs=?,next_step=?,updated_at=? WHERE id=1')
        .run(next.phase || '', next.doing || '', next.goal || '', next.blocker || '', next.jobs || '', next.next_step || '', stamp())
      store.addEvent('status_update', `Harness status updated: ${next.phase || ''} · ${next.doing || ''}`, { detail: { fields: Object.keys(patch) } })
      return store.getHarnessStatus()
    },
    listConversations(includeArchived = true) {
      const sql = includeArchived
        ? 'SELECT * FROM conversations ORDER BY archived ASC, is_active DESC, updated_at DESC'
        : 'SELECT * FROM conversations WHERE archived=0 ORDER BY is_active DESC, updated_at DESC'
      return db.prepare(sql).all().map(r => ({ ...r }))
    },
    addConversation(data) {
      const now = stamp()
      const id = data.id || `conv-${Date.now().toString(36)}`
      const title = cleanText(data.title).trim()
      if (!title) throw new Error('Conversation title is required')
      const exists = db.prepare('SELECT 1 FROM conversations WHERE id=?').get(id)
      if (exists) throw new Error('Conversation ID already exists')
      db.prepare('INSERT INTO conversations (id,title,url,account_label,platform,role,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .run(id, title, cleanText(data.url), cleanText(data.account_label), cleanText(data.platform || 'ChatGPT'), cleanText(data.role || 'Design'), cleanText(data.notes), now, now)
      store.addEvent('conversation_added', `Registered GPT conversation: ${title}`, { subject: id })
      return { ...db.prepare('SELECT * FROM conversations WHERE id=?').get(id) }
    },
    updateConversation(id, patch) {
      const row = db.prepare('SELECT * FROM conversations WHERE id=?').get(id)
      if (!row) throw new Error('Conversation not found')
      const allowed = ['title', 'url', 'account_label', 'notes']
      const next = { ...row }
      for (const f of allowed) if (Object.prototype.hasOwnProperty.call(patch, f)) next[f] = cleanText(patch[f])
      db.prepare('UPDATE conversations SET title=?,url=?,account_label=?,notes=?,updated_at=? WHERE id=?')
        .run(next.title, next.url, next.account_label, next.notes, stamp(), id)
      store.addEvent('conversation_updated', `Updated conversation registration: ${next.title}`, { subject: id })
      return { ...db.prepare('SELECT * FROM conversations WHERE id=?').get(id) }
    },
    switchConversation(targetId) {
      const target = db.prepare('SELECT * FROM conversations WHERE id=?').get(targetId)
      if (!target) throw new Error('Target conversation not found')
      if (target.archived) throw new Error('An archived conversation cannot be made the active conversation')
      if (target.is_active) throw new Error('That conversation is already active')
      const active = db.prepare('SELECT * FROM conversations WHERE is_active=1 AND archived=0').get() || null
      const snapshot = store.snapshot()
      const createdAt = stamp()
      const handoffId = `handoff-${stampCompact()}-${targetId.replace(/[^a-zA-Z0-9_-]/g, '_')}`
      const fileName = `${handoffId}.md`
      const filePath = path.join(dirs.handoffs, fileName)
      const md = renderHandoffMarkdown({ snapshot, target, active, createdAt, handoffId })
      fs.writeFileSync(filePath, md, 'utf8')
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare('UPDATE conversations SET pending_confirm=0 WHERE pending_confirm=1 AND id<>?').run(targetId)
        db.prepare('UPDATE conversations SET pending_confirm=1, updated_at=? WHERE id=?').run(createdAt, targetId)
        db.prepare('INSERT INTO handoffs (id,from_conversation_id,to_conversation_id,status,path,summary,snapshot_json,created_at) VALUES (?,?,?,?,?,?,?,?)')
          .run(handoffId, active ? active.id : '', targetId, 'pending_confirm', filePath, `Handoff ${target.title}: waiting for the new conversation to confirm receipt`, JSON.stringify(snapshot), createdAt)
        store.addEvent('conversation_switch_pending', `Handoff package generated; waiting for "${target.title}" to confirm receipt`, { subject: targetId, detail: { handoffId, path: filePath, from: active ? active.id : '' } })
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
      return { handoff: { id: handoffId, path: filePath, status: 'pending_confirm' }, target: { ...db.prepare('SELECT * FROM conversations WHERE id=?').get(targetId) } }
    },
    confirmSwitch(targetId) {
      const target = db.prepare('SELECT * FROM conversations WHERE id=?').get(targetId)
      if (!target) throw new Error('Target conversation not found')
      if (target.archived) throw new Error('An archived conversation cannot be made the active conversation')
      if (!target.pending_confirm) throw new Error('This conversation has no switch pending confirmation; request a switch and generate a handoff package first')
      const active = db.prepare('SELECT * FROM conversations WHERE is_active=1 AND archived=0').get() || null
      const handoff = db.prepare('SELECT * FROM handoffs WHERE to_conversation_id=? AND status=? ORDER BY created_at DESC LIMIT 1').get(targetId, 'pending_confirm')
      const now = stamp()
      db.exec('BEGIN IMMEDIATE')
      try {
        if (active && active.id !== targetId) db.prepare('UPDATE conversations SET is_active=0, updated_at=? WHERE id=?').run(now, active.id)
        db.prepare('UPDATE conversations SET is_active=1, pending_confirm=0, updated_at=? WHERE id=?').run(now, targetId)
        if (handoff) db.prepare('UPDATE handoffs SET status=?, confirmed_at=? WHERE id=?').run('confirmed', now, handoff.id)
        store.addEvent('conversation_switched', `Active conversation switched to "${target.title}"`, { subject: targetId, detail: { from: active ? active.id : '', handoff: handoff ? handoff.id : '' } })
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
      return { ...db.prepare('SELECT * FROM conversations WHERE id=?').get(targetId) }
    },
    archiveConversation(id) {
      const row = db.prepare('SELECT * FROM conversations WHERE id=?').get(id)
      if (!row) throw new Error('Conversation not found')
      if (row.is_active) throw new Error('The active conversation cannot be archived directly; switch to another conversation first')
      db.prepare('UPDATE conversations SET archived=1, pending_confirm=0, updated_at=? WHERE id=?').run(stamp(), id)
      store.addEvent('conversation_archived', `Archived conversation: ${row.title}`, { subject: id })
      return { ...db.prepare('SELECT * FROM conversations WHERE id=?').get(id) }
    },
    updateTask(id, patch) {
      const row = db.prepare('SELECT * FROM tasks WHERE id=?').get(id)
      if (!row) throw new Error('Task not found')
      const allowed = ['execution_status', 'acceptance_status', 'release_status', 'result', 'evidence_path', 'evidence_sha256', 'owner', 'acceptance_criteria']
      const next = { ...row }
      for (const f of allowed) if (Object.prototype.hasOwnProperty.call(patch, f)) next[f] = cleanText(patch[f])
      if (!['pending', 'in_progress', 'paused', 'blocked', 'done', 'cancelled'].includes(next.execution_status)) throw new Error('Invalid execution status')
      if (!['not_tested', 'pass', 'fail', 'conditional', 'blocked', 'unknown'].includes(next.acceptance_status)) throw new Error('Invalid acceptance status')
      if (!['not_approved', 'approved', 'blocked'].includes(next.release_status)) throw new Error('Invalid release status')
      db.prepare(`UPDATE tasks SET execution_status=?,acceptance_status=?,release_status=?,result=?,evidence_path=?,evidence_sha256=?,owner=?,acceptance_criteria=?,updated_at=? WHERE id=?`)
        .run(next.execution_status, next.acceptance_status, next.release_status, next.result, next.evidence_path, next.evidence_sha256, next.owner, next.acceptance_criteria, stamp(), id)
      store.addEvent('task_updated', `Task updated: ${row.title}`, { subject: id, detail: patch })
      return { ...db.prepare('SELECT * FROM tasks WHERE id=?').get(id) }
    },
    backupTo(target) {
      const abs = path.resolve(target)
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      if (fs.existsSync(abs)) throw new Error('Backup target already exists')
      const quoted = "'" + abs.replace(/'/g, "''") + "'"
      db.exec('VACUUM INTO ' + quoted)
      const check = new DatabaseSync(abs)
      try {
        const integrity = check.prepare('PRAGMA integrity_check').get()
        if (!integrity || integrity.integrity_check !== 'ok') throw new Error('Backup integrity check failed')
        const tables = check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get().n
        return { ok: true, path: abs, bytes: fs.statSync(abs).size, tables: Number(tables) }
      } finally { check.close() }
    },
    restoreFrom(backupPath) {
      const abs = path.resolve(backupPath)
      if (!fs.existsSync(abs)) throw new Error('Backup file not found')
      const check = new DatabaseSync(abs, { readOnly: true })
      const required = ['projects', 'tasks', 'conversations', 'handoffs', 'issues', 'evidence', 'events', 'harness_status']
      try {
        const integrity = check.prepare('PRAGMA integrity_check').get()
        if (!integrity || integrity.integrity_check !== 'ok') throw new Error('Backup integrity check failed')
        const names = new Set(check.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name))
        for (const n of required) if (!names.has(n)) throw new Error('Backup is missing table: ' + n)
      } finally { check.close() }
      const quoted = "'" + abs.replace(/'/g, "''") + "'"
      db.exec('PRAGMA foreign_keys=OFF')
      db.exec('ATTACH DATABASE ' + quoted + ' AS bak')
      try {
        db.exec('BEGIN IMMEDIATE')
        for (const t of required) {
          db.exec(`DELETE FROM main."${t}"`)
          db.exec(`INSERT INTO main."${t}" SELECT * FROM bak."${t}"`)
        }
        db.exec('COMMIT')
        store.addEvent('workbench_restored', `Restored database from backup: ${abs}`, { detail: { path: abs } })
        return { ok: true, path: abs }
      } catch (e) {
        try { db.exec('ROLLBACK') } catch { /* already rolled back */ }
        throw e
      } finally {
        try { db.exec('DETACH DATABASE bak') } catch { /* ignore */ }
        db.exec('PRAGMA foreign_keys=ON')
      }
    },
    snapshot() {
      const harness = store.getHarnessStatus()
      return {
        generated_at: stamp(),
        harness,
        active_conversation: db.prepare('SELECT * FROM conversations WHERE is_active=1 AND archived=0').get() || null,
        conversations: store.listConversations(),
        projects: db.prepare('SELECT * FROM projects ORDER BY sort ASC, id ASC').all().map(r => ({ ...r })),
        tasks: db.prepare('SELECT * FROM tasks ORDER BY priority ASC, updated_at DESC').all().map(r => ({ ...r })),
        issues: db.prepare('SELECT * FROM issues ORDER BY updated_at DESC').all().map(r => ({ ...r })),
        evidence: db.prepare('SELECT * FROM evidence ORDER BY created_at DESC').all().map(r => ({ ...r })),
        events: db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 80').all().map(r => ({ ...r })),
        handoffs: db.prepare('SELECT id,from_conversation_id,to_conversation_id,status,path,summary,created_at,confirmed_at FROM handoffs ORDER BY created_at DESC LIMIT 20').all().map(r => ({ ...r })),
      }
    },
    getBridgeState(limit = 30) {
      const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name))
      const hasRoutes = tables.has('bridge_routes')
      const hasMessages = tables.has('bridge_messages')
      const routes = hasRoutes
        ? db.prepare('SELECT thread_id,route_id,url,title,last_status,last_seen FROM bridge_routes ORDER BY last_seen DESC LIMIT 20').all().map(r => ({ ...r }))
        : []
      const messages = hasMessages
        ? db.prepare('SELECT id,thread_id,conversation_id,direction,role,text,status,created_at,delivered_at FROM bridge_messages ORDER BY id DESC LIMIT ?').all(limit).map(r => ({ ...r })).reverse()
        : []
      const pendingOutgoing = hasMessages
        ? Number(db.prepare("SELECT COUNT(*) n FROM bridge_messages WHERE direction='outgoing' AND status='pending'").get().n)
        : 0
      const incomingCount = hasMessages
        ? Number(db.prepare("SELECT COUNT(*) n FROM bridge_messages WHERE direction='incoming'").get().n)
        : 0
      const active = db.prepare('SELECT id,title,url FROM conversations WHERE is_active=1 AND archived=0').get() || null
      const activeThread = active ? threadFromUrl(active.url) : ''
      const activeRoute = activeThread ? routes.find(r => r.thread_id === activeThread) || null : null
      const lastSeenMs = activeRoute && activeRoute.last_seen ? Date.parse(activeRoute.last_seen) : 0
      // Edge throttles content-script timers in background tabs; a 15s heartbeat window made an open conversation look disconnected.
      const connected = Boolean(activeRoute && activeRoute.last_status === 'active' && lastSeenMs && (Date.now() - lastSeenMs) < 90000)
      return {
        available: hasRoutes || hasMessages,
        active_thread_id: activeThread,
        active_route: activeRoute,
        connected,
        last_seen: activeRoute ? activeRoute.last_seen : '',
        routes,
        messages,
        pending_outgoing: pendingOutgoing,
        incoming_count: incomingCount,
      }
    },
    getState() {
      const snap = store.snapshot()
      const bridge = store.getBridgeState()
      const openStatuses = new Set(['pending', 'in_progress', 'paused', 'blocked'])
      return {
        ...snap,
        counts: {
          tasks: snap.tasks.length,
          open_tasks: snap.tasks.filter(t => openStatuses.has(t.execution_status)).length,
          blocked_tasks: snap.tasks.filter(t => t.execution_status === 'blocked').length,
          open_issues: snap.issues.filter(i => !['resolved', 'closed'].includes(i.status)).length,
          conversations: snap.conversations.filter(c => !c.archived).length,
        },
        connection: {
          mode: 'local_bridge',
          chatgpt_bridge: 'edge_extension_polling',
          chatgpt_auto_control: 'extension_opt_in',
          quota_source: 'not_read',
          note: 'The workbench reads and writes only its local database; messages are exchanged with an open ChatGPT conversation through the local Chat Bridge (Edge extension); it does not read ChatGPT quota.',
        },
        bridge,
        db_path: dbPath,
        home,
      }
    },
  }
  return store
}

function renderHandoffMarkdown({ snapshot, target, active, createdAt, handoffId }) {
  const tasks = snapshot.tasks || []
  const issues = (snapshot.issues || []).filter(i => !['resolved', 'closed'].includes(i.status))
  const lines = [
    `# Workbench handoff package ${handoffId}`,
    '',
    `- Created: ${createdAt}`,
    `- Previous active conversation: ${active ? active.title : '(none)'}`,
    `- Target conversation: ${target.title}`,
    `- Status: awaiting receipt confirmation from the new conversation (the switch is not complete yet)`,
    '',
    '## How to use',
    'Hand this summary to the target ChatGPT conversation for confirmation; only then click "Confirm receipt and switch" in the Workbench.',
    'This file is a locally generated handoff package; it is not a message sent automatically to ChatGPT.',
    '',
    '## Current Harness status',
    `- Stage: ${snapshot.harness?.phase || ''}`,
    `- Doing: ${snapshot.harness?.doing || ''}`,
    `- Current goal: ${snapshot.harness?.goal || ''}`,
    `- Blocker: ${snapshot.harness?.blocker || ''}`,
    `- Next step: ${snapshot.harness?.next_step || ''}`,
    '',
    '## Open tasks',
  ]
  for (const t of tasks.filter(t => !['done', 'cancelled'].includes(t.execution_status))) {
    lines.push(`- [${t.id}] ${t.title} | execution=${t.execution_status} | acceptance=${t.acceptance_status} | release=${t.release_status}`)
    if (t.result) lines.push(`  Latest result: ${t.result}`)
    if (t.evidence_path) lines.push(`  Evidence: ${t.evidence_path}`)
  }
  lines.push('', '## Open issues')
  for (const i of issues) lines.push(`- [${i.id}] ${i.title} | ${i.severity}/${i.status} | related task=${i.task_id || 'none'}`)
  lines.push('', '## Recent events')
  for (const e of (snapshot.events || []).slice(0, 12)) lines.push(`- ${e.ts} [${e.kind}] ${e.summary}`)
  lines.push('', '## Boundaries', '- ChatGPT quota: never read automatically and never flagged by hand.', '- Conversation handoff: this file must be delivered to the new conversation for confirmation; running tasks are neither stopped nor restarted by a switch.', '- Browser bridge: local only, syncing through an Edge extension with an already open ChatGPT page; no external commands are executed and no external files are modified.')
  return lines.join('\n') + '\n'
}

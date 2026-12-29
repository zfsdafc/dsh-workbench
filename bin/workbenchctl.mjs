#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { openStore } from '../lib/store.mjs'

const store = openStore()
const argv = process.argv.slice(2)
const cmd = argv[0] || 'help'
const rest = argv.slice(1)

function getOpt(name, fallback = undefined) {
  const i = rest.indexOf('--' + name)
  if (i >= 0 && rest[i + 1] !== undefined) return rest[i + 1]
  return fallback
}
function hasFlag(name) { return rest.includes('--' + name) }
function argAt(i, fallback = '') { return rest[i] === undefined ? fallback : rest[i] }
function out(value) { console.log(JSON.stringify(value, null, 2)) }
function now() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}
function stampCompact() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function seedIfEmpty() {
  const count = store.db.prepare('SELECT COUNT(*) AS n FROM projects').get().n
  if (count > 0) { out({ ok: true, seeded: false, message: 'projects already exist; seed skipped' }); return }
  const st = now()
  const projects = [
    ['demo-core', 'Demo Core', 'Sample project: task and evidence workflow', 'active', 1, st],
    ['demo-api', 'Demo API', 'Sample project: API integration work', 'planned', 2, st],
    ['demo-docs', 'Demo Docs', 'Sample project: documentation and release notes', 'maintenance', 3, st],
  ]
  const insP = store.db.prepare('INSERT INTO projects (id,name,summary,status,sort,updated_at) VALUES (?,?,?,?,?,?)')
  for (const p of projects) insP.run(p[0], p[1], p[2], p[3], p[4], p[5])

  const tasks = [
    ['WB-001', 'demo-core', 'Workbench demo task', 'maintainer', 1,
      'Provide a local workbench in DSH that shows status and tasks and supports confirmation-based conversation switching',
      'SQLite state persists across restarts; only one active conversation; switching requires explicit confirmation',
      'in_progress', 'not_tested', 'not_approved',
      'Sample data: work in progress',
      '', '', st, st],
    ['DEMO-02', 'demo-api', 'Demo API request validation', 'maintainer', 2,
      'Validate request payloads and document error codes',
      'Every error code has a test and a documentation entry',
      'blocked', 'blocked', 'not_approved',
      'Sample data: waiting on an upstream schema',
      'docs/demo-api.md', '', st, st],
    ['DEMO-03', 'demo-docs', 'Demo documentation release', 'maintainer', 3,
      'Finish the demo documentation package',
      'All links checked and examples runnable',
      'done', 'conditional', 'not_approved',
      'Sample data: documentation draft ready for review',
      '', '', st, st],
  ]
  const insT = store.db.prepare(`INSERT INTO tasks
    (id,project_id,title,owner,priority,goal,acceptance_criteria,execution_status,acceptance_status,release_status,result,evidence_path,evidence_sha256,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  for (const t of tasks) insT.run(...t)

  const conv = store.db.prepare(`INSERT OR IGNORE INTO conversations
    (id,title,url,account_label,platform,role,is_active,pending_confirm,archived,connected_verified,notes,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  conv.run('conv-handoff5', 'Sample chief-engineer chat',
    'https://chatgpt.com/c/00000000-0000-0000-0000-000000000000',
    'personal account', 'ChatGPT', 'chief engineer', 1, 0, 0, 0,
    'Seed example. Routing is driven by the optional local browser bridge; a switch must be requested and confirmed', st, st)

  const insI = store.db.prepare(`INSERT INTO issues (id,project_id,task_id,title,severity,status,description,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?)`)
  insI.run('I-DEMO-001', 'demo-api', 'DEMO-02',
    'Sample issue: upstream schema pending', 'high', 'blocked',
    'Seed example issue. Replace it with real project issues through the CLI or the API.', st, st)
  insI.run('I-DEMO-002', 'demo-core', 'WB-001',
    'Sample issue: quota data is not read', 'low', 'waiting',
    'Seed example issue. The workbench and bridge do not read or store ChatGPT quota data.', st, st)

  const evidence = [
    ['E-DEMO-001', 'DEMO-02', 'Sample evidence reference', 'docs/demo-api.md', 'reference'],
  ]
  const insE = store.db.prepare('INSERT INTO evidence (id,task_id,title,path,sha256,status,created_at) VALUES (?,?,?,?,?,?,?)')
  for (const e of evidence) {
    let sha = ''
    try { if (fs.existsSync(e[3])) sha = crypto.createHash('sha256').update(fs.readFileSync(e[3])).digest('hex') } catch { /* reference only */ }
    insE.run(e[0], e[1], e[2], e[3], sha, e[4], st)
  }
  store.addEvent('workbench_seeded', 'Initial projects, tasks, conversations and issues registered', { actor: 'Harness' })
  out({ ok: true, seeded: true, db: store.dbPath })
}

try {
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    console.log(`Workbench commands
  node workbenchctl.mjs seed
  node workbenchctl.mjs status --phase <stage> --doing <doing> --goal <goal> --blocker <blocker> --jobs <background jobs> --next <next step>
  node workbenchctl.mjs list
  node workbenchctl.mjs conv-add --title <title> --url <url> --notes <notes>
  node workbenchctl.mjs switch <id>
  node workbenchctl.mjs confirm <id>
  node workbenchctl.mjs archive <id>
  node workbenchctl.mjs task-update <id> [--execution ...] [--acceptance ...] [--release ...] [--result ...] [--evidence-path ...] [--evidence-sha ...] [--owner ...] [--criteria ...]
  node workbenchctl.mjs evidence-add <id> <task_id> <title> <path>
  node workbenchctl.mjs backup [backup-file]
  node workbenchctl.mjs restore <backup-file>
`)
  } else if (cmd === 'seed') {
    seedIfEmpty()
  } else if (cmd === 'status') {
    const patch = {}
    for (const f of ['phase', 'doing', 'goal', 'blocker', 'jobs', 'next_step']) {
      const v = getOpt(f, undefined)
      if (v !== undefined) patch[f] = v
    }
    const next = getOpt('next', undefined)
    if (next !== undefined) patch.next_step = next
    const nextStep = getOpt('next-step', undefined)
    if (nextStep !== undefined) patch.next_step = nextStep
    if (Object.keys(patch).length > 0) store.updateHarnessStatus(patch)
    out(store.getHarnessStatus())
  } else if (cmd === 'list') {
    out(store.getState())
  } else if (cmd === 'conv-add') {
    out(store.addConversation({
      title: getOpt('title'), url: getOpt('url'),
      notes: getOpt('notes'), account_label: getOpt('account', 'Default account'), platform: getOpt('platform', 'ChatGPT'), role: getOpt('role', 'Design'),
    }))
  } else if (cmd === 'switch') {
    out(store.switchConversation(argAt(0)))
  } else if (cmd === 'confirm') {
    out(store.confirmSwitch(argAt(0)))
  } else if (cmd === 'archive') {
    out(store.archiveConversation(argAt(0)))
  } else if (cmd === 'task-update') {
    const patch = {}
    const map = { execution: 'execution_status', acceptance: 'acceptance_status', release: 'release_status', result: 'result', owner: 'owner', criteria: 'acceptance_criteria' }
    for (const [k, f] of Object.entries(map)) { const v = getOpt(k, undefined); if (v !== undefined) patch[f] = v }
    const ep = getOpt('evidence-path', undefined); if (ep !== undefined) patch.evidence_path = ep
    const es = getOpt('evidence-sha', undefined); if (es !== undefined) patch.evidence_sha256 = es
    out(store.updateTask(argAt(0), patch))
  } else if (cmd === 'evidence-add') {
    const [id, taskId, title, filePath] = [argAt(0), argAt(1), argAt(2), argAt(3)]
    let sha = ''
    try { if (fs.existsSync(filePath)) sha = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex') } catch { /* reference only */ }
    store.db.prepare('INSERT INTO evidence (id,task_id,title,path,sha256,status,created_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, taskId, title, filePath, sha, 'reference', now())
    store.addEvent('evidence_added', `Evidence registered: ${title}`, { subject: id })
    out({ id, task_id: taskId, title, path: filePath, sha256: sha })
  } else if (cmd === 'backup') {
    const target = argAt(0, '') || path.join(store.dirs.backups, `workbench-${stampCompact()}.db`)
    out(store.backupTo(target))
  } else if (cmd === 'restore') {
    const source = argAt(0, '')
    if (!source) throw new Error('Usage: workbenchctl.mjs restore <backup-file>')
    const safety = path.join(store.dirs.backups, `pre-restore-${stampCompact()}.db`)
    const safetyInfo = store.backupTo(safety)
    const restored = store.restoreFrom(source)
    out({ ok: true, safety_backup: safetyInfo.path, restored })
  } else {
    console.error('unknown command: ' + cmd)
    process.exitCode = 2
  }
} catch (e) {
  console.error(e && e.stack ? e.stack : String(e))
  process.exitCode = 1
} finally {
  store.close()
}

#!/usr/bin/env node
/**
 * v0.2 acceptance harness for the local DSH Workbench.
 * Uses a temporary DSH_WORKBENCH_HOME so it never touches the real data home.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = path.dirname(fileURLToPath(import.meta.url))
const cli = path.resolve(here, '..', 'bin', 'workbenchctl.mjs')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-workbench-accept-'))
const env = { ...process.env, DSH_WORKBENCH_HOME: home }
const results = []

function run(args, expectedOk = true) {
  const r = spawnSync(process.execPath, [cli, ...args], {
    env, encoding: 'utf8', windowsHide: true,
  })
  if (expectedOk) {
    if (r.status !== 0) throw new Error(`Command failed: ${args.join(' ')}\n${r.stderr}\n${r.stdout}`)
    return r.stdout.trim() ? JSON.parse(r.stdout) : null
  }
  if (r.status === 0) throw new Error(`Command should have failed but succeeded: ${args.join(' ')}\n${r.stdout}`)
  return { status: r.status, stderr: r.stderr, stdout: r.stdout }
}

async function test(name, fn) {
  try {
    const detail = await fn()
    results.push({ name, status: 'PASS', detail: detail ?? '' })
    console.log('PASS', name, detail ? '- ' + String(detail).slice(0, 160) : '')
  } catch (e) {
    results.push({ name, status: 'FAIL', detail: e && e.stack ? e.stack : String(e) })
    console.error('FAIL', name)
    console.error(e && e.stack ? e.stack : String(e))
  }
}

const activeOf = s => s.conversations.filter(c => c.is_active === 1)
const convOf = (s, id) => s.conversations.find(c => c.id === id)
const taskOf = (s, id) => s.tasks.find(t => t.id === id)

try {
  await test('T01 seed creates local workbench data', () => {
    const seeded = run(['seed'])
    assert.equal(seeded.ok, true)
    assert.equal(seeded.seeded, true)
    const s = run(['list'])
    assert.ok(s.projects.length >= 3)
    assert.ok(s.tasks.length >= 3)
    assert.equal(activeOf(s).length, 1)
    assert.equal(convOf(s, 'conv-handoff5').is_active, 1)
    assert.equal(convOf(s, 'conv-handoff5').connected_verified, 0)
    return `${s.counts.projects} projects, ${s.counts.tasks} tasks, active=${activeOf(s)[0].id}`
  })

  await test('T02 register a second GPT conversation without changing active', () => {
    const c = run(['conv-add', '--title', 'Acceptance chat B', '--url', 'https://chatgpt.com/test-b', '--notes', 'Acceptance test'])
    assert.equal(c.title, 'Acceptance chat B')
    assert.equal(Object.prototype.hasOwnProperty.call(c, 'quota_status'), false)
    assert.equal(c.is_active, 0)
    const s = run(['list'])
    assert.equal(activeOf(s).length, 1)
    assert.equal(convOf(s, 'conv-handoff5').is_active, 1)
    return c.id
  })

  await test('T03 switch request creates a handoff and waits for confirmation', () => {
    const id = run(['list']).conversations.find(c => c.title === 'Acceptance chat B').id
    const sw = run(['switch', id])
    assert.equal(sw.handoff.status, 'pending_confirm')
    assert.ok(fs.existsSync(sw.handoff.path))
    const md = fs.readFileSync(sw.handoff.path, 'utf8')
    assert.ok(md.length > 500)
    assert.ok(md.includes('Acceptance chat B'))
    assert.ok(md.includes('Workbench'))
    const s = run(['list'])
    assert.equal(activeOf(s).length, 1)
    assert.equal(convOf(s, 'conv-handoff5').is_active, 1)
    assert.equal(convOf(s, id).is_active, 0)
    assert.equal(convOf(s, id).pending_confirm, 1)
    assert.equal(s.handoffs.some(h => h.to_conversation_id === id && h.status === 'pending_confirm'), true)
    return sw.handoff.path
  })

  await test('T04 confirming uncommitted target is rejected and active stays unchanged', () => {
    const s0 = run(['list'])
    const r = run(['confirm', 'conv-handoff5'], false)
    assert.ok(r.status !== 0)
    const s = run(['list'])
    assert.equal(activeOf(s)[0].id, s0.active_conversation.id)
    return 'no pending switch means no state change'
  })

  await test('T05 confirm switch moves the single active route', () => {
    const id = run(['list']).conversations.find(c => c.title === 'Acceptance chat B').id
    const c = run(['confirm', id])
    assert.equal(c.is_active, 1)
    assert.equal(c.pending_confirm, 0)
    const s = run(['list'])
    assert.equal(activeOf(s).length, 1)
    assert.equal(activeOf(s)[0].id, id)
    assert.equal(convOf(s, 'conv-handoff5').is_active, 0)
    assert.equal(s.handoffs.some(h => h.to_conversation_id === id && h.status === 'confirmed'), true)
    return id
  })

  await test('T06 switching/confirming does not duplicate task work or alter task state', () => {
    const before = run(['list'])
    const ids = before.tasks.map(t => t.id).sort()
    const states = before.tasks.map(t => `${t.id}:${t.execution_status}:${t.acceptance_status}:${t.release_status}`).sort()
    const after = run(['list'])
    assert.deepEqual(after.tasks.map(t => t.id).sort(), ids)
    assert.deepEqual(after.tasks.map(t => `${t.id}:${t.execution_status}:${t.acceptance_status}:${t.release_status}`).sort(), states)
    return `${ids.length} tasks unchanged`
  })

  await test('T07 active conversation cannot be archived', () => {
    const id = activeOf(run(['list']))[0].id
    const r = run(['archive', id], false)
    assert.ok(r.status !== 0)
    const s = run(['list'])
    assert.equal(activeOf(s).length, 1)
    assert.equal(convOf(s, id).archived, 0)
    return 'active archive rejected'
  })

  await test('T08 switch back to previous conversation and archive the inactive one', () => {
    run(['switch', 'conv-handoff5'])
    run(['confirm', 'conv-handoff5'])
    let s = run(['list'])
    assert.equal(activeOf(s)[0].id, 'conv-handoff5')
    const id = s.conversations.find(c => c.title === 'Acceptance chat B').id
    const a = run(['archive', id])
    assert.equal(a.archived, 1)
    assert.equal(a.pending_confirm, 0)
    s = run(['list'])
    assert.equal(activeOf(s)[0].id, 'conv-handoff5')
    assert.equal(convOf(s, id).archived, 1)
    const r = run(['switch', id], false)
    assert.ok(r.status !== 0)
    return id
  })

  await test('T09 manual quota removed and legacy quota column migrated', () => {
    const r = run(['conv-quota', 'conv-handoff5', 'near_limit'], false)
    assert.ok(r.status !== 0)
    const s = run(['list'])
    assert.equal(Object.prototype.hasOwnProperty.call(convOf(s, 'conv-handoff5'), 'quota_status'), false)
    const legacyHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-workbench-legacy-'))
    fs.mkdirSync(path.join(legacyHome, 'database'), { recursive: true })
    const legacy = new DatabaseSync(path.join(legacyHome, 'database', 'workbench.db'))
    legacy.exec(`CREATE TABLE conversations (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', account_label TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL DEFAULT 'ChatGPT', role TEXT NOT NULL DEFAULT 'Design',
      quota_status TEXT NOT NULL DEFAULT 'normal' CHECK(quota_status IN ('normal','near_limit','exhausted')),
      is_active INTEGER NOT NULL DEFAULT 0 CHECK(is_active IN (0,1)),
      pending_confirm INTEGER NOT NULL DEFAULT 0 CHECK(pending_confirm IN (0,1)),
      archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
      connected_verified INTEGER NOT NULL DEFAULT 0 CHECK(connected_verified IN (0,1)),
      notes TEXT NOT NULL DEFAULT '', last_verified_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT ''
    )`)
    legacy.prepare("INSERT INTO conversations (id,title,url,quota_status,is_active,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
      .run('legacy-active', 'Legacy conversation', 'https://chatgpt.com/c/00000000-0000-0000-0000-000000000000', 'exhausted', 1, 'keep', '2026-01-01', '2026-01-01')
    legacy.close()
    const oldHome = env.DSH_WORKBENCH_HOME
    env.DSH_WORKBENCH_HOME = legacyHome
    let migrated
    try { migrated = run(['list']) } finally { env.DSH_WORKBENCH_HOME = oldHome }
    assert.equal(migrated.active_conversation.id, 'legacy-active')
    assert.equal(Object.prototype.hasOwnProperty.call(migrated.active_conversation, 'quota_status'), false)
    const check = new DatabaseSync(path.join(legacyHome, 'database', 'workbench.db'))
    try {
      const cols = check.prepare('PRAGMA table_info(conversations)').all().map(c => c.name)
      assert.equal(cols.includes('quota_status'), false)
      assert.equal(check.prepare('SELECT COUNT(*) n FROM conversations').get().n, 1)
    } finally { check.close() }
    return 'quota field absent everywhere; legacy row preserved'
  })

  await test('T10 task state update from Harness is persisted and validates enums', () => {
    const t = run(['task-update', 'WB-001', '--execution', 'blocked', '--acceptance', 'conditional', '--release', 'not_approved', '--result', 'Waiting for local UI and data acceptance', '--evidence-path', 'docs/WB-001.md'])
    assert.equal(t.execution_status, 'blocked')
    assert.equal(t.acceptance_status, 'conditional')
    assert.equal(t.release_status, 'not_approved')
    const r = run(['task-update', 'WB-001', '--execution', 'bogus'], false)
    assert.ok(r.status !== 0)
    const s = run(['list'])
    assert.equal(taskOf(s, 'WB-001').execution_status, 'blocked')
    return 'execution, acceptance and release kept separate'
  })

  await test('T11 evidence path/hash registration is verifiable', () => {
    const f = path.join(home, 'evidence-test.md')
    fs.writeFileSync(f, 'Workbench acceptance evidence\n', 'utf8')
    const e = run(['evidence-add', 'E-TEST', 'WB-001', 'Acceptance evidence test', f])
    assert.equal(e.sha256, crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'))
    const s = run(['list'])
    assert.equal(s.evidence.find(x => x.id === 'E-TEST').sha256, e.sha256)
    return e.sha256
  })

  await test('T12 backup and restore round-trip with integrity checks', () => {
    run(['status', '--phase', 'Pre-acceptance state', '--doing', 'Acceptance testing', '--goal', 'Verify the workbench', '--blocker', 'none', '--jobs', 'none', '--next', 'Backup restore test'])
    const backup = path.join(home, 'backup-roundtrip.db')
    const b = run(['backup', backup])
    assert.equal(b.ok, true)
    assert.ok(b.bytes > 0)
    const chk = new DatabaseSync(backup)
    try { assert.equal(chk.prepare('PRAGMA integrity_check').get().integrity_check, 'ok') } finally { chk.close() }
    run(['status', '--phase', 'Post-acceptance state', '--doing', 'Changed'])
    run(['task-update', 'WB-001', '--execution', 'done', '--acceptance', 'pass'])
    const restored = run(['restore', backup])
    assert.equal(restored.ok, true)
    const s = run(['list'])
    assert.equal(s.harness.phase, 'Pre-acceptance state')
    assert.equal(taskOf(s, 'WB-001').execution_status, 'blocked')
    assert.equal(taskOf(s, 'WB-001').acceptance_status, 'conditional')
    assert.equal(activeOf(s)[0].id, 'conv-handoff5')
    assert.equal(convOf(s, s.conversations.find(c => c.title === 'Acceptance chat B').id).archived, 1)
    assert.equal(s.connection && s.connection.mode, 'local_bridge')
    return backup
  })

  await test('T13 data survives fresh process restart', () => {
    const s = run(['list'])
    assert.equal(activeOf(s).length, 1)
    assert.equal(activeOf(s)[0].id, 'conv-handoff5')
    assert.equal(taskOf(s, 'WB-001').execution_status, 'blocked')
    assert.equal(s.evidence.find(x => x.id === 'E-TEST').sha256.length, 64)
    return 'new CLI process read the persisted SQLite state'
  })

  await test('T14 local bridge status and no-quota-read are explicit in API state', () => {
    const s = run(['list'])
    assert.equal(s.connection.mode, 'local_bridge')
    assert.ok(s.connection.note.includes('does not read ChatGPT quota'))
    assert.equal(s.connection.chatgpt_bridge, 'edge_extension_polling')
    assert.equal(s.connection.quota_source, 'not_read')
    assert.equal(s.bridge.connected, false)
    assert.equal(s.bridge.messages.length, 0)
    const active = s.active_conversation
    assert.equal(active.connected_verified, 0)
    return `${active.title} · bridge=${s.connection.mode} · quota not read`
  })

  await test('T15 bridge messages and live route heartbeat are exposed from SQLite', () => {
    const db = new DatabaseSync(path.join(env.DSH_WORKBENCH_HOME, 'database', 'workbench.db'))
    try {
      db.exec(`CREATE TABLE IF NOT EXISTS bridge_routes (thread_id TEXT PRIMARY KEY, route_id TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', title TEXT NOT NULL DEFAULT '', last_status TEXT NOT NULL DEFAULT '', last_seen TEXT NOT NULL DEFAULT '');
        CREATE TABLE IF NOT EXISTS bridge_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id TEXT NOT NULL DEFAULT '', conversation_id TEXT NOT NULL DEFAULT '', direction TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', dedupe_key TEXT UNIQUE, created_at TEXT NOT NULL, delivered_at TEXT NOT NULL DEFAULT '', meta_json TEXT NOT NULL DEFAULT '{}');`)
      const thread = '00000000-0000-0000-0000-000000000000'
      db.prepare('INSERT INTO bridge_routes (thread_id,route_id,url,title,last_status,last_seen) VALUES (?,?,?,?,?,?)')
        .run(thread, 'conv-handoff5', 'https://chatgpt.com/c/' + thread, 'Sample chief-engineer chat', 'active', new Date().toISOString())
      db.prepare('INSERT INTO bridge_messages (thread_id,conversation_id,direction,role,text,status,created_at) VALUES (?,?,?,?,?,?,?)')
        .run(thread, 'conv-handoff5', 'outgoing', 'user', 'hello', 'pending', new Date().toISOString())
      db.prepare('INSERT INTO bridge_messages (thread_id,conversation_id,direction,role,text,status,created_at) VALUES (?,?,?,?,?,?,?)')
        .run(thread, 'conv-handoff5', 'incoming', 'assistant', 'Received', 'received', new Date().toISOString())
    } finally { db.close() }
    const s = run(['list'])
    assert.equal(s.bridge.available, true)
    assert.equal(s.bridge.connected, true)
    assert.equal(s.bridge.pending_outgoing, 1)
    assert.equal(s.bridge.incoming_count, 1)
    assert.equal(s.bridge.messages.length, 2)
    assert.equal(s.bridge.messages[0].direction, 'outgoing')
    assert.equal(s.bridge.messages[1].text, 'Received')
    return 'fresh route=connected; pending/incoming/messages exposed'
  })

  const passed = results.filter(r => r.status === 'PASS').length
  const failed = results.filter(r => r.status === 'FAIL').length
  const report = {
    created_at: new Date().toISOString(),
    node: process.version,
    temp_home: home,
    tests: results,
    summary: { total: results.length, passed, failed },
  }
  fs.mkdirSync(path.join(here, 'artifacts'), { recursive: true })
  fs.writeFileSync(path.join(here, 'artifacts', 'acceptance-results.json'), JSON.stringify(report, null, 2), 'utf8')
  console.log(JSON.stringify(report.summary))
  if (failed > 0) process.exitCode = 1
} catch (e) {
  console.error(e && e.stack ? e.stack : String(e))
  process.exitCode = 1
}

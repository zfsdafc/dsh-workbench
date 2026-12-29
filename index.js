/** Host half of the DSH Workbench: local API over the SQLite state store. */
import { openStore } from './lib/store.mjs'
import fs from 'node:fs'
import path from 'node:path'

export const name = 'dsh-workbench'
export const inject = ['webServer']

const PREFIX = '/dsh-workbench'

function json(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > 65536) { reject(new Error('request body too large')); req.destroy(); return }
      data += chunk.toString('utf8')
    })
    req.on('end', () => {
      if (!data.trim()) { resolve({}); return }
      try { resolve(JSON.parse(data)) } catch { reject(new Error('invalid JSON body')) }
    })
    req.on('error', reject)
  })
}

function routePath(req) {
  const u = new URL(req.url || '/', 'http://127.0.0.1')
  let p = decodeURIComponent(u.pathname)
  if (p === PREFIX || p.startsWith(PREFIX + '/')) p = p.slice(PREFIX.length) || '/'
  return p.replace(/\/+$/, '') || '/'
}

async function sendThroughBridge(store, text) {
  const tokenPath = path.join(store.home, 'config', 'bridge-token.txt')
  if (!fs.existsSync(tokenPath)) throw new Error('Local bridge token not found; start Chat Bridge first')
  const token = fs.readFileSync(tokenPath, 'utf8').trim()
  if (!token) throw new Error('Local bridge token is empty')
  const port = Number(process.env.WORKBENCH_BRIDGE_PORT || 8765)
  let response
  try {
    response = await fetch(`http://127.0.0.1:${port}/api/outgoing`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-workbench-token': token },
      body: JSON.stringify({ text }),
    })
  } catch (err) {
    throw new Error('Local bridge service is not running or unreachable: ' + (err && err.message ? err.message : String(err)))
  }
  let data
  try { data = await response.json() } catch { data = {} }
  if (!response.ok || !data.ok) throw new Error(data.error || `Bridge service returned ${response.status}`)
  return data
}

export function apply(ctx) {
  const store = openStore()
  ctx.effect(() => () => store.close(), 'dsh-workbench.store')

  const handler = async (req, res) => {
    try {
      const path = routePath(req)
      const method = (req.method || 'GET').toUpperCase()
      if (method === 'GET' && path === '/api/health') {
        json(res, 200, { ok: true, service: 'dsh-workbench', db: store.dbPath, read_only: false })
        return
      }
      if (method === 'GET' && path === '/api/state') {
        json(res, 200, store.getState())
        return
      }
      if (method !== 'POST') {
        json(res, 405, { ok: false, error: 'method not allowed' })
        return
      }
      // Mutations require a same-origin custom header. A cross-site form cannot send it.
      if (req.headers['x-workbench-console'] !== '1') {
        json(res, 403, { ok: false, error: 'missing local console header' })
        return
      }
      let body
      try { body = await readBody(req) } catch (e) { json(res, 400, { ok: false, error: e.message }); return }

      if (path === '/api/status') {
        json(res, 200, { ok: true, harness: store.updateHarnessStatus(body) })
        return
      }

      let m = path.match(/^\/api\/conversations\/([^/]+)\/switch$/)
      if (m) {
        json(res, 200, { ok: true, ...store.switchConversation(m[1]) })
        return
      }
      m = path.match(/^\/api\/conversations\/([^/]+)\/confirm$/)
      if (m) {
        json(res, 200, { ok: true, conversation: store.confirmSwitch(m[1]), state: store.getState() })
        return
      }
      m = path.match(/^\/api\/conversations\/([^/]+)\/archive$/)
      if (m) {
        json(res, 200, { ok: true, conversation: store.archiveConversation(m[1]), state: store.getState() })
        return
      }
      m = path.match(/^\/api\/conversations\/([^/]+)\/update$/)
      if (m) {
        json(res, 200, { ok: true, conversation: store.updateConversation(m[1], body), state: store.getState() })
        return
      }
      if (path === '/api/conversations') {
        json(res, 200, { ok: true, conversation: store.addConversation(body), state: store.getState() })
        return
      }
      if (path === '/api/bridge/send') {
        const text = String(body.text == null ? '' : body.text).trim()
        if (!text) throw new Error('Message cannot be empty')
        if (text.length > 12000) throw new Error('Message cannot exceed 12000 characters')
        const result = await sendThroughBridge(store, text)
        json(res, 200, { ok: true, bridge_send: result, state: store.getState() })
        return
      }
      m = path.match(/^\/api\/tasks\/([^/]+)$/)
      if (m) {
        json(res, 200, { ok: true, task: store.updateTask(m[1], body), state: store.getState() })
        return
      }
      json(res, 404, { ok: false, error: 'not found' })
    } catch (err) {
      json(res, 400, { ok: false, error: err && err.message ? err.message : String(err) })
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: PREFIX,
    handler,
  }), 'dsh-workbench.routes')
}

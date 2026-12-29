/**
 * DSH Workbench: a local, read/write status console inside DSH.
 * It does not read ChatGPT account quota or run external commands; optional messages cross a local, opt-in bridge only.
 */
window.__ModuleLoader__.load({
  id: 'dsh-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useMemo } = React
    const API = '/dsh-workbench/api'

    const EXEC = {
      pending: 'Pending', in_progress: 'In progress', paused: 'Paused',
      blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled',
    }
    const ACCEPT = {
      not_tested: 'Not tested', pass: 'PASS', fail: 'FAIL',
      conditional: 'CONDITIONAL', blocked: 'BLOCKED', unknown: 'UNKNOWN',
    }
    const RELEASE = { not_approved: 'Not approved', approved: 'Approved', blocked: 'Release blocked' }
    const ISSUE = { open: 'Open', waiting: 'Waiting', blocked: 'Blocked', resolved: 'Resolved', closed: 'Closed' }
    const TABS = [
      ['overview', 'Overview'], ['me', 'My Status'], ['tasks', 'Tasks'],
      ['conversations', 'Handoffs'], ['issues', 'Issues'], ['evidence', 'Evidence'],
    ]

    const CSS = `
      .wb-root { height: 100%; overflow: auto; box-sizing: border-box; padding: 24px 30px 40px; color: inherit; font-size: 14px; line-height: 1.55; }
      .wb-head { display:flex; justify-content:space-between; gap:16px; align-items:flex-start; }
      .wb-title { margin:0; font-size:23px; letter-spacing:.2px; }
      .wb-sub { opacity:.6; font-size:12px; margin-top:3px; }
      .wb-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; justify-content:flex-end; }
      .wb-grid { display:grid; gap:12px; }
      .wb-grid.c2 { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .wb-grid.c3 { grid-template-columns:repeat(3,minmax(0,1fr)); }
      .wb-grid.c4 { grid-template-columns:repeat(4,minmax(0,1fr)); }
      @media(max-width:1000px){ .wb-grid.c4,.wb-grid.c3{grid-template-columns:repeat(2,minmax(0,1fr));} }
      @media(max-width:680px){ .wb-grid.c2,.wb-grid.c3,.wb-grid.c4{grid-template-columns:1fr;} .wb-kv{grid-template-columns:110px minmax(0,1fr);} .wb-root{padding:16px;} }
      .wb-card { border:1px solid var(--wb-line); border-radius:12px; padding:14px 16px; background:var(--wb-panel); min-width:0; }
      .wb-card h3 { margin:0 0 8px; font-size:14px; font-weight:650; }
      .wb-card p { margin:5px 0; }
      .wb-muted { opacity:.62; }
      .wb-small { font-size:12px; }
      .wb-kv { display:grid; grid-template-columns:144px minmax(0,1fr); gap:7px 12px; align-items:start; }
      .wb-kv dt { opacity:.58; font-size:12px; padding-top:1px; }
      .wb-kv dd { margin:0; overflow-wrap:anywhere; }
      .wb-line { border:0; border-top:1px solid var(--wb-line); margin:12px 0; }
      .wb-badge { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; border:1px solid var(--wb-line); font-size:11px; line-height:1.6; white-space:nowrap; }
      .wb-green { color:#6ec89a; border-color:rgba(110,200,154,.45); background:rgba(110,200,154,.08); }
      .wb-red { color:#e28a8a; border-color:rgba(226,138,138,.45); background:rgba(226,138,138,.08); }
      .wb-amber { color:#e0b06a; border-color:rgba(224,176,106,.45); background:rgba(224,176,106,.08); }
      .wb-blue { color:#7fb6f0; border-color:rgba(127,182,240,.45); background:rgba(127,182,240,.08); }
      .wb-gray { opacity:.72; }
      .wb-btn { border:1px solid var(--wb-line); background:transparent; color:inherit; padding:5px 11px; border-radius:8px; cursor:pointer; font:inherit; font-size:12px; }
      .wb-btn:hover:not(:disabled) { background:var(--wb-hover); }
      .wb-btn:disabled { opacity:.45; cursor:default; }
      .wb-btn.primary { background:rgba(110,200,154,.14); border-color:rgba(110,200,154,.55); color:#8bd6ae; }
      .wb-btn.warn { border-color:rgba(226,138,138,.5); color:#e28a8a; }
      .wb-note { margin:14px 0 16px; padding:9px 12px; border-radius:9px; border:1px solid rgba(224,176,106,.35); background:rgba(224,176,106,.07); font-size:12px; }
      .wb-tabs { display:flex; gap:4px; border-bottom:1px solid var(--wb-line); margin:16px 0 18px; flex-wrap:wrap; }
      .wb-tab { background:transparent; color:inherit; border:0; border-bottom:2px solid transparent; padding:8px 11px; cursor:pointer; font:inherit; opacity:.65; }
      .wb-tab.on { opacity:1; border-bottom-color:#d9954a; font-weight:650; }
      .wb-section-title { font-size:12px; letter-spacing:.08em; opacity:.55; text-transform:uppercase; margin:18px 0 9px; }
      .wb-task { margin-bottom:10px; }
      .wb-task-head { display:flex; justify-content:space-between; gap:10px; align-items:flex-start; flex-wrap:wrap; }
      .wb-task-title { font-weight:650; }
      .wb-path { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:11.5px; overflow-wrap:anywhere; opacity:.82; }
      .wb-url { font-size:11px; opacity:.55; overflow-wrap:anywhere; }
      .wb-table { border-collapse:collapse; width:100%; font-size:12px; }
      .wb-table th, .wb-table td { text-align:left; border-bottom:1px solid var(--wb-line); padding:7px 8px; vertical-align:top; }
      .wb-table th { opacity:.6; font-weight:500; }
      .wb-form { display:grid; grid-template-columns:110px minmax(0,1fr); gap:8px 12px; align-items:center; margin-top:10px; }
      .wb-input, .wb-select { width:100%; box-sizing:border-box; border:1px solid var(--wb-line); border-radius:8px; background:var(--wb-panel); color:inherit; padding:6px 8px; font:inherit; font-size:12px; }
      .wb-textarea { min-height:64px; resize:vertical; font-family:inherit; }
      .wb-row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
      .wb-empty { opacity:.55; font-size:12px; padding:6px 0; }
      .wb-ok-text { color:#6ec89a; }
      .wb-err { color:#e28a8a; font-size:12px; margin:8px 0; overflow-wrap:anywhere; }
      .wb-clickable { cursor:pointer; }
      .wb-root { --wb-line: color-mix(in srgb, currentColor 17%, transparent); --wb-panel: color-mix(in srgb, currentColor 4%, transparent); --wb-hover: color-mix(in srgb, currentColor 9%, transparent); }
    `

    function badge(label, tone) {
      return h('span', { className: `wb-badge ${tone || 'wb-gray'}` }, label)
    }
    function execTone(s) { return s === 'done' ? 'wb-green' : s === 'blocked' ? 'wb-red' : s === 'in_progress' ? 'wb-blue' : s === 'pending' ? 'wb-amber' : 'wb-gray' }
    function acceptTone(s) { return s === 'pass' ? 'wb-green' : s === 'fail' || s === 'blocked' ? 'wb-red' : s === 'conditional' ? 'wb-amber' : s === 'not_tested' ? 'wb-gray' : 'wb-blue' }
    function issueTone(s) { return s === 'resolved' || s === 'closed' ? 'wb-green' : s === 'blocked' ? 'wb-red' : s === 'waiting' ? 'wb-amber' : 'wb-blue' }
    function fmtTime(s) { return s ? String(s).replace('T', ' ').slice(0, 19) : '—' }

    async function api(path, options = {}) {
      const headers = { ...(options.headers || {}) }
      if (options.body && !headers['content-type']) headers['content-type'] = 'application/json'
      if (options.method && options.method !== 'GET') headers['x-workbench-console'] = '1'
      const response = await fetch(API + path, { ...options, headers })
      let data = null
      try { data = await response.json() } catch { /* non-JSON */ }
      if (!response.ok || (data && data.ok === false)) throw new Error(data && data.error ? data.error : `Request failed (${response.status})`)
      return data
    }

    function BadgeLine({ children }) { return h('div', { className: 'wb-row', style: { gap: 6 } }, children) }

    function TaskCard({ t, projects }) {
      const project = (projects || []).find(p => p.id === t.project_id)
      return h('div', { className: 'wb-card wb-task' },
        h('div', { className: 'wb-task-head' },
          h('div', null,
            h('div', { className: 'wb-task-title' }, t.title),
            h('div', { className: 'wb-small wb-muted' }, `${project ? project.name : t.project_id || 'Unassigned'} · ${t.id} · Owner ${t.owner || '—'}`)
          ),
          h(BadgeLine, null,
            badge('Execution: ' + (EXEC[t.execution_status] || t.execution_status), execTone(t.execution_status)),
            badge('Acceptance: ' + (ACCEPT[t.acceptance_status] || t.acceptance_status), acceptTone(t.acceptance_status)),
            badge(RELEASE[t.release_status] || t.release_status, t.release_status === 'approved' ? 'wb-green' : t.release_status === 'blocked' ? 'wb-red' : 'wb-gray')
          )
        ),
        h('hr', { className: 'wb-line' }),
        h('dl', { className: 'wb-kv' },
          t.goal && h(React.Fragment, null, h('dt', null, 'Goal'), h('dd', null, t.goal)),
          t.acceptance_criteria && h(React.Fragment, null, h('dt', null, 'Acceptance criteria'), h('dd', null, t.acceptance_criteria)),
          h('dt', null, 'Latest result'), h('dd', null, t.result || '—'),
          h('dt', null, 'Evidence'), h('dd', null, t.evidence_path ? h('span', { className: 'wb-path' }, t.evidence_path) : '—'),
          h('dt', null, 'Evidence SHA-256'), h('dd', { className: 'wb-path' }, t.evidence_sha256 || '—'),
          h('dt', null, 'Updated'), h('dd', { className: 'wb-muted' }, fmtTime(t.updated_at))
        )
      )
    }

    function WorkbenchPanel() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [tab, setTab] = useState('overview')
      const [busy, setBusy] = useState(false)
      const [notice, setNotice] = useState('')
      const [taskFilter, setTaskFilter] = useState('open')
      const [showAdd, setShowAdd] = useState(false)
      const [handoff, setHandoff] = useState(null)
      const [form, setForm] = useState({ title: '', url: '', notes: '' })
      const [msgText, setMsgText] = useState('')
      const alive = useRef(true)

      async function load() {
        setLoading(true)
        try {
          const data = await api('/state')
          if (alive.current) { setState(data); setError('') }
        } catch (e) {
          if (alive.current) setError('Failed to load the local workbench: ' + e.message)
        } finally {
          if (alive.current) setLoading(false)
        }
      }
      useEffect(() => {
        alive.current = true
        load()
        const timer = setInterval(() => { if (document.visibilityState === 'visible') load() }, 8000)
        return () => { alive.current = false; clearInterval(timer) }
      }, [])
      useEffect(() => {
        if (!notice) return undefined
        const t = setTimeout(() => setNotice(''), 5000)
        return () => clearTimeout(t)
      }, [notice])

      async function mutate(path, body, message) {
        setBusy(true); setError('')
        try {
          const data = await api(path, { method: 'POST', body: JSON.stringify(body || {}) })
          if (data && data.state) setState(data.state)
          else await load()
          if (message) setNotice(message)
          return data
        } catch (e) {
          setError(e.message)
          return null
        } finally { setBusy(false) }
      }

      async function switchConversation(id, title) {
        if (!window.confirm(`Generate a handoff package for "${title}" and mark it as pending confirmation?\n\nNote: this does not send anything to ChatGPT, and the active conversation will not switch yet.`)) return
        const data = await mutate(`/conversations/${encodeURIComponent(id)}/switch`, {}, 'Handoff package generated; waiting for the target conversation to confirm receipt')
        if (data && data.handoff) setHandoff(data.handoff)
      }
      async function confirmSwitch(id, title) {
        if (!window.confirm(`Confirm that "${title}" has received the handoff package and make it the active conversation?`)) return
        await mutate(`/conversations/${encodeURIComponent(id)}/confirm`, {}, `Active conversation switched to "${title}"`)
        setHandoff(null)
      }
      async function archiveConversation(id, title) {
        if (!window.confirm(`Archive conversation "${title}"? Once archived, it can no longer be the active conversation.`)) return
        await mutate(`/conversations/${encodeURIComponent(id)}/archive`, {}, 'Conversation archived')
      }
      async function addConversation() {
        if (!form.title.trim()) { setError('Enter a conversation title'); return }
        const data = await mutate('/conversations', form, 'Conversation registered (manual)')
        if (data) { setShowAdd(false); setForm({ title: '', url: '', notes: '' }) }
      }
      async function sendBridgeMessage() {
        if (!msgText.trim()) { setError('Enter a message to send to the active conversation'); return }
        const data = await mutate('/bridge/send', { text: msgText }, 'Message queued for the bridge; it will be sent when the open ChatGPT page is ready')
        if (data) setMsgText('')
      }

      if (!state) {
        return h('div', { className: 'wb-root' },
          h('style', null, CSS),
          h('h1', { className: 'wb-title' }, 'Workbench'),
          error && h('div', { className: 'wb-err' }, error),
          h('div', { className: 'wb-muted', style: { marginTop: 12 } }, loading ? 'Loading local database…' : 'No state data yet.')
        )
      }

      const harness = state.harness || {}
      const active = state.active_conversation
      const bridge = state.bridge || { connected: false, messages: [] }
      const bridgeConnected = Boolean(bridge.connected)
      const tasks = state.tasks || []
      const issues = state.issues || []
      const projects = state.projects || []
      const visibleTasks = tasks.filter(t => {
        if (taskFilter === 'all') return true
        if (taskFilter === 'open') return !['done', 'cancelled'].includes(t.execution_status)
        return t.execution_status === taskFilter
      })
      const title = (projectId) => projects.find(p => p.id === projectId) || { name: projectId || 'Unassigned' }

      const header = h('div', null,
        h('div', { className: 'wb-head' },
          h('div', null,
            h('h1', { className: 'wb-title' }, 'Workbench'),
            h('div', { className: 'wb-sub' }, 'Chat Bridge · Local Workbench v0.2 · Harness status and task view')
          ),
          h('div', { className: 'wb-actions' },
            badge(state.connection && state.connection.mode === 'local_bridge' ? 'Local bridge' : 'Unknown mode', 'wb-blue'),
            badge(bridgeConnected ? 'ChatGPT page connected' : 'ChatGPT page not connected', bridgeConnected ? 'wb-green' : 'wb-amber'),
            badge(loading ? 'Refreshing' : 'Local database connected', loading ? 'wb-amber' : 'wb-green'),
            h('button', { className: 'wb-btn', onClick: load, disabled: loading || busy }, 'Refresh')
          )
        ),
        h('div', { className: 'wb-note' },
          'Boundary: this page reads and writes the local workbench database; messages are exchanged with an open ChatGPT conversation through the local Chat Bridge (Edge extension); it does not read ChatGPT quota, run any commands, or modify any external file. "Connected" on this page only means the local database; whether the ChatGPT page is online is determined by the bridge heartbeat.'
        ),
        error && h('div', { className: 'wb-err' }, error),
        notice && h('div', { className: 'wb-ok-text wb-small', style: { marginBottom: 8 } }, notice)
      )

      const topCards = h('div', { className: 'wb-grid c4', style: { marginBottom: 16 } },
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, 'Harness current stage'),
          h('div', { style: { fontSize: 18, fontWeight: 650, margin: '5px 0' } }, harness.phase || 'Standby'),
          h('div', { className: 'wb-small' }, harness.doing || '—'),
          h('div', { className: 'wb-small wb-muted', style: { marginTop: 6 } }, 'Updated ' + fmtTime(harness.updated_at))
        ),
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, 'Active GPT conversation'),
          h('div', { style: { fontSize: 16, fontWeight: 650, margin: '5px 0' } }, active ? active.title : 'Not selected'),
          h('div', { className: 'wb-row' },
            badge(bridgeConnected ? 'Bridge connected' : 'Browser not connected', bridgeConnected ? 'wb-green' : 'wb-amber')
          ),
          h('div', { className: 'wb-small wb-muted', style: { marginTop: 6 } }, bridgeConnected ? 'Last heartbeat ' + fmtTime(bridge.last_seen) : 'Open this conversation in Edge with the Chat Bridge extension enabled')
        ),
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, 'Tasks'),
          h('div', { style: { fontSize: 22, fontWeight: 700, margin: '2px 0' } }, `${state.counts.open_tasks} / ${state.counts.tasks}`),
          h('div', { className: 'wb-small' }, 'Open / total tasks'),
          h('div', { className: 'wb-small wb-muted' }, `Blocked ${state.counts.blocked_tasks} · Open issues ${state.counts.open_issues}`)
        ),
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, 'Current blocker'),
          h('div', { style: { fontWeight: 600, margin: '5px 0' } }, harness.blocker || 'None'),
          h('div', { className: 'wb-small wb-muted' }, 'Next: ' + (harness.next_step || '—'))
        )
      )

      const tabs = h('div', { className: 'wb-tabs' },
        TABS.map(([id, label]) => h('button', {
          key: id, className: 'wb-tab' + (tab === id ? ' on' : ''),
          onClick: () => setTab(id),
        }, label))
      )

      let body = null
      if (tab === 'overview') {
        body = h('div', null,
          h('div', { className: 'wb-section-title' }, 'Projects'),
          h('div', { className: 'wb-grid c3' },
            projects.map(p => h('div', { key: p.id, className: 'wb-card' },
              h('div', { className: 'wb-task-head' },
                h('div', { className: 'wb-task-title' }, p.name),
                badge(p.status || 'Unset', /done|completed|released|passed|approved|healthy/i.test(p.status || '') ? 'wb-green' : /blocked|failed|missed|error/i.test(p.status || '') ? 'wb-red' : /research|progress|active/i.test(p.status || '') ? 'wb-blue' : 'wb-gray')
              ),
              h('p', { className: 'wb-small wb-muted' }, p.summary || '—'),
              h('div', { className: 'wb-small wb-muted' }, 'Updated ' + fmtTime(p.updated_at))
            ))
          ),
          h('div', { className: 'wb-section-title' }, 'Current focus'),
          h('div', { className: 'wb-grid c2' },
            h('div', { className: 'wb-card' },
              h('h3', null, 'What the Harness is doing'),
              h('dl', { className: 'wb-kv' },
                h('dt', null, 'Current goal'), h('dd', null, harness.goal || '—'),
                h('dt', null, 'Doing'), h('dd', null, harness.doing || '—'),
                h('dt', null, 'Background jobs'), h('dd', null, harness.jobs || 'None'),
                h('dt', null, 'Blocker'), h('dd', null, harness.blocker || 'None')
              )
            ),
            h('div', { className: 'wb-card' },
              h('h3', null, 'Open issues'),
              issues.filter(i => !['resolved', 'closed'].includes(i.status)).length === 0
                ? h('div', { className: 'wb-empty' }, 'No open issues')
                : issues.filter(i => !['resolved', 'closed'].includes(i.status)).slice(0, 6).map(i =>
                  h('div', { key: i.id, style: { marginBottom: 8 } },
                    h('div', { className: 'wb-row' }, h('span', null, i.title), badge(ISSUE[i.status] || i.status, issueTone(i.status))),
                    h('div', { className: 'wb-small wb-muted' }, `${i.severity} · Related task ${i.task_id || 'none'}`)
                  ))
            )
          ),
          h('div', { className: 'wb-section-title' }, 'Recent events'),
          h('div', { className: 'wb-card' },
            (state.events || []).length === 0 ? h('div', { className: 'wb-empty' }, 'No events yet') :
              h('div', null, state.events.slice(0, 12).map(e =>
                h('div', { key: e.id, className: 'wb-row', style: { padding: '5px 0', borderBottom: '1px solid var(--wb-line)' } },
                  h('span', { className: 'wb-small wb-muted', style: { minWidth: 138 } }, fmtTime(e.ts)),
                  badge(e.kind, 'wb-blue'),
                  h('span', null, e.summary)
                )))
          )
        )
      } else if (tab === 'me') {
        body = h('div', null,
          h('div', { className: 'wb-note' }, 'This page shows the self-status that the Harness writes to the local database. Status is updated through the workbench CLI; the page reads the local database every 8 seconds, not from any ChatGPT web cache.'),
          h('div', { className: 'wb-card' },
            h('h3', null, 'Harness status'),
            h('dl', { className: 'wb-kv' },
              h('dt', null, 'Stage'), h('dd', null, harness.phase || '—'),
              h('dt', null, 'Doing'), h('dd', null, harness.doing || '—'),
              h('dt', null, 'Current goal'), h('dd', null, harness.goal || '—'),
              h('dt', null, 'Blocker'), h('dd', null, harness.blocker || '—'),
              h('dt', null, 'Background jobs'), h('dd', null, harness.jobs || 'None'),
              h('dt', null, 'Next step'), h('dd', null, harness.next_step || '—'),
              h('dt', null, 'Last updated'), h('dd', null, fmtTime(harness.updated_at))
            )
          ),
          h('div', { className: 'wb-section-title' }, 'Operating constraints'),
          h('div', { className: 'wb-grid c2' },
            h('div', { className: 'wb-card' }, h('h3', null, 'Safety boundary'), h('p', { className: 'wb-small' }, 'The local workbench reads and writes only its own SQLite database in the browser. It does not run commands, modify external files, or control web pages.')),
            h('div', { className: 'wb-card' }, h('h3', null, 'Unverified'), h('p', { className: 'wb-small' }, 'Automatic ChatGPT messaging and the long-term stability of the DSH sidebar interface are not yet shipped capabilities in this version.'))
          )
        )
      } else if (tab === 'tasks') {
        const filters = [['open', 'Open'], ['all', 'All'], ['in_progress', 'In progress'], ['pending', 'Pending'], ['blocked', 'Blocked'], ['done', 'Done']]
        body = h('div', null,
          h('div', { className: 'wb-row', style: { marginBottom: 12 } },
            filters.map(([id, label]) => h('button', {
              key: id, className: 'wb-btn' + (taskFilter === id ? ' primary' : ''),
              onClick: () => setTaskFilter(id),
            }, `${label} (${id === 'open' ? tasks.filter(t => !['done', 'cancelled'].includes(t.execution_status)).length : id === 'all' ? tasks.length : tasks.filter(t => t.execution_status === id).length})`)),
            h('span', { className: 'wb-small wb-muted' }, 'Source: local SQLite; task states are written by the Harness')
          ),
          visibleTasks.length === 0 ? h('div', { className: 'wb-card wb-empty' }, 'No tasks match the current filter') :
            visibleTasks.map(t => h(TaskCard, { key: t.id, t, projects }))
        )
      } else if (tab === 'conversations') {
        body = h('div', null,
          h('div', { className: 'wb-note' }, 'Only one conversation can be active at a time. Switch flow: generate a handoff package for the target conversation → wait for the target to confirm receipt → click "Confirm receipt and switch" on this page; the original active conversation stays active until then. Open conversation pages in Edge are routed to the active conversation through the local bridge; routing does not change before you confirm.'),
          h('div', { className: 'wb-card', style: { marginBottom: 12 } },
            h('div', { className: 'wb-task-head' },
              h('div', { className: 'wb-task-title' }, 'Browser bridge messages'),
              h('div', { className: 'wb-row' },
                badge(bridgeConnected ? 'ChatGPT page connected' : 'ChatGPT page not connected', bridgeConnected ? 'wb-green' : 'wb-amber'),
                badge('Queued ' + (bridge.pending_outgoing || 0), bridge.pending_outgoing ? 'wb-amber' : 'wb-gray'),
                badge('Received ' + (bridge.incoming_count || 0), 'wb-blue')
              )
            ),
            h('div', { className: 'wb-small wb-muted' }, 'Active conversation: ' + (active ? active.title : 'Not selected') + ' · ' + (bridge.active_route ? 'Route ' + bridge.active_route.route_id + ' · Heartbeat ' + fmtTime(bridge.last_seen) : 'No active route heartbeat') + ' · Synced through the local Edge extension only; quota is not read'),
            (bridge.messages || []).length === 0 ? h('div', { className: 'wb-empty' }, 'No bridge messages yet') :
              h('div', { style: { marginTop: 8 } }, bridge.messages.slice(-12).map(m => h('div', { key: m.id, style: { padding: '5px 0', borderBottom: '1px solid var(--wb-line)' } },
                h('div', { className: 'wb-row' },
                  badge(m.direction === 'outgoing' ? 'Sent' : 'Reply', m.direction === 'outgoing' ? 'wb-blue' : 'wb-green'),
                  h('span', { className: 'wb-small wb-muted' }, fmtTime(m.created_at)),
                  h('span', { className: 'wb-small wb-muted' }, m.status || '')
                ),
                h('div', { className: 'wb-small', style: { marginTop: 3, whiteSpace: 'pre-wrap' } }, m.text)
              ))),
            h('div', { className: 'wb-row', style: { marginTop: 10, alignItems: 'flex-start' } },
              h('textarea', { className: 'wb-textarea', style: { flex: 1, minHeight: 60 }, value: msgText, placeholder: 'Send a message to the active GPT conversation (requires that conversation to be open in Edge with the extension enabled)', onChange: e => setMsgText(e.target.value) }),
              h('button', { className: 'wb-btn primary', disabled: busy || !msgText.trim(), onClick: sendBridgeMessage }, busy ? 'Sending…' : 'Send via bridge')
            )
          ),
          h('div', { className: 'wb-row', style: { marginBottom: 12 } },
            h('button', { className: 'wb-btn primary', onClick: () => setShowAdd(v => !v) }, showAdd ? 'Hide form' : '＋ Register GPT conversation'),
            h('span', { className: 'wb-small wb-muted' }, 'You can register a ChatGPT project or conversation URL; connection status is entered manually')
          ),
          showAdd && h('div', { className: 'wb-card', style: { marginBottom: 12 } },
            h('h3', null, 'Register a GPT conversation'),
            h('div', { className: 'wb-form' },
              h('label', null, 'Title'), h('input', { className: 'wb-input', value: form.title, placeholder: 'e.g. Handoff 5', onChange: e => setForm({ ...form, title: e.target.value }) }),
              h('label', null, 'Conversation URL'), h('input', { className: 'wb-input', value: form.url, placeholder: 'https://chatgpt.com/...', onChange: e => setForm({ ...form, url: e.target.value }) }),
              h('label', null, 'Notes'), h('textarea', { className: 'wb-textarea', value: form.notes, onChange: e => setForm({ ...form, notes: e.target.value }) })
            ),
            h('div', { className: 'wb-row', style: { marginTop: 10 } },
              h('button', { className: 'wb-btn primary', disabled: busy, onClick: addConversation }, busy ? 'Saving…' : 'Register conversation'),
              h('button', { className: 'wb-btn', onClick: () => setShowAdd(false) }, 'Cancel')
            )
          ),
          handoff && h('div', { className: 'wb-note' },
            h('strong', null, 'Handoff package awaiting confirmation: '), h('span', null, handoff.status === 'pending_confirm' ? 'Generated; the active conversation has not been switched yet.' : 'Confirmed.'),
            h('div', { className: 'wb-path', style: { marginTop: 4 } }, handoff.path || ''),
            h('div', { className: 'wb-small', style: { marginTop: 4 } }, 'Give the handoff package to the target conversation. Once it confirms receipt, click "Confirm receipt and switch" below.')
          ),
          h('div', { className: 'wb-section-title' }, 'Registered conversations'),
          (state.conversations || []).length === 0 ? h('div', { className: 'wb-card wb-empty' }, 'No conversations registered yet') :
            state.conversations.map(c => h('div', { key: c.id, className: 'wb-card', style: { marginBottom: 10, opacity: c.archived ? .62 : 1 } },
              h('div', { className: 'wb-task-head' },
                h('div', null,
                  h('div', { className: 'wb-row' },
                    h('span', { className: 'wb-task-title' }, c.title),
                    c.is_active ? badge('Active conversation', 'wb-green') : null,
                    c.pending_confirm ? badge('Awaiting receipt confirmation', 'wb-amber') : null,
                    c.archived ? badge('Archived', 'wb-gray') : null,
                    c.is_active ? badge(bridgeConnected ? 'Bridge connected' : 'Browser not connected', bridgeConnected ? 'wb-green' : 'wb-amber') : badge('Pending switch', 'wb-gray')
                  ),
                  c.url && h('div', { className: 'wb-url' }, c.url),
                  h('div', { className: 'wb-small wb-muted' }, `${c.platform || 'ChatGPT'} · ${c.account_label || 'Default account'} · ${c.role || 'Design'}`),
                  c.notes && h('div', { className: 'wb-small' }, c.notes)
                ),
                h('div', { className: 'wb-row' })
              ),
              h('div', { className: 'wb-row', style: { marginTop: 10 } },
                !c.archived && !c.is_active && !c.pending_confirm && h('button', { className: 'wb-btn primary', disabled: busy, onClick: () => switchConversation(c.id, c.title) }, 'Request switch (generate handoff package)'),
                !c.archived && c.pending_confirm && h('button', { className: 'wb-btn primary', disabled: busy, onClick: () => confirmSwitch(c.id, c.title) }, 'Confirm receipt and switch'),
                !c.archived && !c.is_active && h('button', { className: 'wb-btn warn', disabled: busy, onClick: () => archiveConversation(c.id, c.title) }, 'Archive')
              ),
              h('div', { className: 'wb-small wb-muted', style: { marginTop: 6 } }, `ID ${c.id} · Last updated ${fmtTime(c.updated_at)}`)
            ))
        )
      } else if (tab === 'issues') {
        body = h('div', null,
          (issues.length === 0) ? h('div', { className: 'wb-card wb-empty' }, 'No issues yet') :
            issues.map(i => h('div', { key: i.id, className: 'wb-card', style: { marginBottom: 10 } },
              h('div', { className: 'wb-task-head' },
                h('div', { className: 'wb-task-title' }, i.title),
                h('div', { className: 'wb-row' }, badge(i.severity, i.severity === 'high' ? 'wb-red' : i.severity === 'low' ? 'wb-gray' : 'wb-amber'), badge(ISSUE[i.status] || i.status, issueTone(i.status)))
              ),
              h('dl', { className: 'wb-kv', style: { marginTop: 8 } },
                h('dt', null, 'Description'), h('dd', null, i.description || '—'),
                h('dt', null, 'Related task'), h('dd', null, i.task_id || 'none'),
                h('dt', null, 'Updated'), h('dd', null, fmtTime(i.updated_at))
              )
            ))
        )
      } else if (tab === 'evidence') {
        body = h('div', null,
          h('div', { className: 'wb-note' }, 'Evidence files are local research or test artifacts; paths and SHA-256 values are references only and are never executed. Refer to the files and archived reports themselves.'),
          (state.evidence || []).length === 0 ? h('div', { className: 'wb-card wb-empty' }, 'No evidence registered yet') :
            h('div', { className: 'wb-card' },
              h('table', { className: 'wb-table' },
                h('thead', null, h('tr', null, h('th', null, 'Evidence'), h('th', null, 'Task'), h('th', null, 'Path'), h('th', null, 'SHA-256'), h('th', null, 'Status'))),
                h('tbody', null, state.evidence.map(e => h('tr', { key: e.id },
                  h('td', null, e.title), h('td', null, e.task_id || '—'),
                  h('td', { className: 'wb-path' }, e.path),
                  h('td', { className: 'wb-path' }, e.sha256 || '—'),
                  h('td', null, badge(e.status || 'reference', e.status === 'verified' ? 'wb-green' : 'wb-gray'))
                )))
              )
            ),
          h('div', { className: 'wb-small wb-muted', style: { marginTop: 10 } }, 'Local database: ' + (state.db_path || '—'))
        )
      }

      return h('div', { className: 'wb-root', 'data-wb': 'workbench' },
        h('style', null, CSS),
        header,
        topCards,
        tabs,
        body,
        h('div', { className: 'wb-small wb-muted', style: { marginTop: 20 } }, 'Workbench v0.2 · Local SQLite state store · Optional browser bridge · No external commands executed')
      )
    }

    function PanelIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { display: 'block' } },
        h('path', { d: 'M5 3l6 17 2-6 6-2L5 3z' }),
        h('path', { d: 'M11 14l4 4' })
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: 'dsh-workbench',
        }, WorkbenchPanel)), 'dsh-workbench.panel')
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'dsh-workbench', order: 30, label: 'Workbench',
        }, PanelIcon)), 'dsh-workbench.panellist')
      },
    }
  },
})

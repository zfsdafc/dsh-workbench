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
      pending: '待处理', in_progress: '进行中', paused: '暂停',
      blocked: '阻塞', done: '已执行', cancelled: '已取消',
    }
    const ACCEPT = {
      not_tested: '未验收', pass: 'PASS', fail: 'FAIL',
      conditional: 'CONDITIONAL', blocked: 'BLOCKED', unknown: 'UNKNOWN',
    }
    const RELEASE = { not_approved: '未批准发布', approved: '已批准发布', blocked: '发布阻塞' }
    const ISSUE = { open: '待处理', waiting: '待答复', blocked: '阻塞', resolved: '已解决', closed: '已关闭' }
    const TABS = [
      ['overview', '总览'], ['me', '我的状态'], ['tasks', '任务中心'],
      ['conversations', '对话交接'], ['issues', '技术会诊'], ['evidence', '证据/报告'],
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
      @media(max-width:680px){ .wb-grid.c2,.wb-grid.c3,.wb-grid.c4{grid-template-columns:1fr;} .wb-root{padding:16px;} }
      .wb-card { border:1px solid var(--wb-line); border-radius:12px; padding:14px 16px; background:var(--wb-panel); min-width:0; }
      .wb-card h3 { margin:0 0 8px; font-size:14px; font-weight:650; }
      .wb-card p { margin:5px 0; }
      .wb-muted { opacity:.62; }
      .wb-small { font-size:12px; }
      .wb-kv { display:grid; grid-template-columns:88px minmax(0,1fr); gap:7px 12px; align-items:start; }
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
      if (!response.ok || (data && data.ok === false)) throw new Error(data && data.error ? data.error : `请求失败 (${response.status})`)
      return data
    }

    function BadgeLine({ children }) { return h('div', { className: 'wb-row', style: { gap: 6 } }, children) }

    function TaskCard({ t, projects }) {
      const project = (projects || []).find(p => p.id === t.project_id)
      return h('div', { className: 'wb-card wb-task' },
        h('div', { className: 'wb-task-head' },
          h('div', null,
            h('div', { className: 'wb-task-title' }, t.title),
            h('div', { className: 'wb-small wb-muted' }, `${project ? project.name : t.project_id || '未归项目'} · ${t.id} · 负责人 ${t.owner || '—'}`)
          ),
          h(BadgeLine, null,
            badge('执行：' + (EXEC[t.execution_status] || t.execution_status), execTone(t.execution_status)),
            badge('验收：' + (ACCEPT[t.acceptance_status] || t.acceptance_status), acceptTone(t.acceptance_status)),
            badge(RELEASE[t.release_status] || t.release_status, t.release_status === 'approved' ? 'wb-green' : t.release_status === 'blocked' ? 'wb-red' : 'wb-gray')
          )
        ),
        h('hr', { className: 'wb-line' }),
        h('dl', { className: 'wb-kv' },
          t.goal && h(React.Fragment, null, h('dt', null, '目标'), h('dd', null, t.goal)),
          t.acceptance_criteria && h(React.Fragment, null, h('dt', null, '验收标准'), h('dd', null, t.acceptance_criteria)),
          h('dt', null, '最近结果'), h('dd', null, t.result || '—'),
          h('dt', null, '证据'), h('dd', null, t.evidence_path ? h('span', { className: 'wb-path' }, t.evidence_path) : '—'),
          h('dt', null, '证据哈希'), h('dd', { className: 'wb-path' }, t.evidence_sha256 || '—'),
          h('dt', null, '更新时间'), h('dd', { className: 'wb-muted' }, fmtTime(t.updated_at))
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
          if (alive.current) setError('读取本地工作台失败：' + e.message)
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
        if (!window.confirm(`为「${title}」生成交接包并进入待确认状态？\n\n注意：这不会自动向 ChatGPT 发送消息，也不会立刻把活动对话切过去。`)) return
        const data = await mutate(`/conversations/${encodeURIComponent(id)}/switch`, {}, '已生成交接包，等待目标对话确认接收')
        if (data && data.handoff) setHandoff(data.handoff)
      }
      async function confirmSwitch(id, title) {
        if (!window.confirm(`确认「${title}」已经收到交接包并设为当前活动对话？`)) return
        await mutate(`/conversations/${encodeURIComponent(id)}/confirm`, {}, `当前对接对话已切换为「${title}」`)
        setHandoff(null)
      }
      async function archiveConversation(id, title) {
        if (!window.confirm(`归档对话「${title}」？归档后它不能再作为活动对接对话。`)) return
        await mutate(`/conversations/${encodeURIComponent(id)}/archive`, {}, '对话已归档')
      }
      async function addConversation() {
        if (!form.title.trim()) { setError('请填写对话标题'); return }
        const data = await mutate('/conversations', form, '对话已登记（手动）')
        if (data) { setShowAdd(false); setForm({ title: '', url: '', notes: '' }) }
      }
      async function sendBridgeMessage() {
        if (!msgText.trim()) { setError('请输入要发送给当前活动对话的消息'); return }
        const data = await mutate('/bridge/send', { text: msgText }, '消息已加入桥接队列，等待已打开的 ChatGPT 页面发送')
        if (data) setMsgText('')
      }

      if (!state) {
        return h('div', { className: 'wb-root' },
          h('style', null, CSS),
          h('h1', { className: 'wb-title' }, '工作台'),
          error && h('div', { className: 'wb-err' }, error),
          h('div', { className: 'wb-muted', style: { marginTop: 12 } }, loading ? '正在读取本地数据库…' : '暂无状态数据。')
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
      const title = (projectId) => projects.find(p => p.id === projectId) || { name: projectId || '未归项目' }

      const header = h('div', null,
        h('div', { className: 'wb-head' },
          h('div', null,
            h('h1', { className: 'wb-title' }, '工作台'),
            h('div', { className: 'wb-sub' }, 'Chat Bridge · 本地工作台 v0.2 · Harness 状态与任务视图')
          ),
          h('div', { className: 'wb-actions' },
            badge(state.connection && state.connection.mode === 'local_bridge' ? '本地桥接' : '模式未知', 'wb-blue'),
            badge(bridgeConnected ? 'ChatGPT 页面已连接' : 'ChatGPT 页面未连接', bridgeConnected ? 'wb-green' : 'wb-amber'),
            badge(loading ? '刷新中' : '已连接本地数据库', loading ? 'wb-amber' : 'wb-green'),
            h('button', { className: 'wb-btn', onClick: load, disabled: loading || busy }, '刷新')
          )
        ),
        h('div', { className: 'wb-note' },
          '边界声明：本页读写本机工作台数据库；经本地 Chat Bridge（Edge 扩展）与已打开的 ChatGPT 对话同步消息；不读取 ChatGPT 额度，不执行任何命令，不修改任何外部文件。页面显示的“已连接”只代表本地数据库；ChatGPT 页面是否在线以桥接心跳为准。'
        ),
        error && h('div', { className: 'wb-err' }, error),
        notice && h('div', { className: 'wb-ok-text wb-small', style: { marginBottom: 8 } }, notice)
      )

      const topCards = h('div', { className: 'wb-grid c4', style: { marginBottom: 16 } },
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, 'Harness 当前阶段'),
          h('div', { style: { fontSize: 18, fontWeight: 650, margin: '5px 0' } }, harness.phase || '待命'),
          h('div', { className: 'wb-small' }, harness.doing || '—'),
          h('div', { className: 'wb-small wb-muted', style: { marginTop: 6 } }, '更新 ' + fmtTime(harness.updated_at))
        ),
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, '当前对接 GPT 对话'),
          h('div', { style: { fontSize: 16, fontWeight: 650, margin: '5px 0' } }, active ? active.title : '未选择'),
          h('div', { className: 'wb-row' },
            badge(bridgeConnected ? '桥接已连接' : '浏览器未连接', bridgeConnected ? 'wb-green' : 'wb-amber')
          ),
          h('div', { className: 'wb-small wb-muted', style: { marginTop: 6 } }, bridgeConnected ? '最近心跳 ' + fmtTime(bridge.last_seen) : '需在 Edge 打开该对话并启用 Chat Bridge 扩展')
        ),
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, '任务'),
          h('div', { style: { fontSize: 22, fontWeight: 700, margin: '2px 0' } }, `${state.counts.open_tasks} / ${state.counts.tasks}`),
          h('div', { className: 'wb-small' }, '未结束 / 全部任务'),
          h('div', { className: 'wb-small wb-muted' }, `阻塞 ${state.counts.blocked_tasks} · 待处理问题 ${state.counts.open_issues}`)
        ),
        h('div', { className: 'wb-card' },
          h('div', { className: 'wb-small wb-muted' }, '当前阻塞'),
          h('div', { style: { fontWeight: 600, margin: '5px 0' } }, harness.blocker || '无'),
          h('div', { className: 'wb-small wb-muted' }, '下一步：' + (harness.next_step || '—'))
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
          h('div', { className: 'wb-section-title' }, '项目状态'),
          h('div', { className: 'wb-grid c3' },
            projects.map(p => h('div', { key: p.id, className: 'wb-card' },
              h('div', { className: 'wb-task-head' },
                h('div', { className: 'wb-task-title' }, p.name),
                badge(p.status || '未设置', /完成|已发布|通过/.test(p.status || '') ? 'wb-green' : /阻塞|失败|未达/.test(p.status || '') ? 'wb-red' : /研究|进行/.test(p.status || '') ? 'wb-blue' : 'wb-gray')
              ),
              h('p', { className: 'wb-small wb-muted' }, p.summary || '—'),
              h('div', { className: 'wb-small wb-muted' }, '更新 ' + fmtTime(p.updated_at))
            ))
          ),
          h('div', { className: 'wb-section-title' }, '当前焦点'),
          h('div', { className: 'wb-grid c2' },
            h('div', { className: 'wb-card' },
              h('h3', null, 'Harness 正在做什么'),
              h('dl', { className: 'wb-kv' },
                h('dt', null, '当前目标'), h('dd', null, harness.goal || '—'),
                h('dt', null, '正在做'), h('dd', null, harness.doing || '—'),
                h('dt', null, '后台任务'), h('dd', null, harness.jobs || '无'),
                h('dt', null, '阻塞'), h('dd', null, harness.blocker || '无')
              )
            ),
            h('div', { className: 'wb-card' },
              h('h3', null, '未关闭技术问题'),
              issues.filter(i => !['resolved', 'closed'].includes(i.status)).length === 0
                ? h('div', { className: 'wb-empty' }, '暂无未关闭问题')
                : issues.filter(i => !['resolved', 'closed'].includes(i.status)).slice(0, 6).map(i =>
                  h('div', { key: i.id, style: { marginBottom: 8 } },
                    h('div', { className: 'wb-row' }, h('span', null, i.title), badge(ISSUE[i.status] || i.status, issueTone(i.status))),
                    h('div', { className: 'wb-small wb-muted' }, `${i.severity} · 关联任务 ${i.task_id || '无'}`)
                  ))
            )
          ),
          h('div', { className: 'wb-section-title' }, '最近事件'),
          h('div', { className: 'wb-card' },
            (state.events || []).length === 0 ? h('div', { className: 'wb-empty' }, '暂无事件') :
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
          h('div', { className: 'wb-note' }, '此页显示 Harness 写入本地数据库的自我状态。v0.1 中状态由 Harness 通过工作台命令更新；页面每 8 秒读取本地数据库，不来自 ChatGPT 网页缓存。'),
          h('div', { className: 'wb-card' },
            h('h3', null, 'Harness 状态'),
            h('dl', { className: 'wb-kv' },
              h('dt', null, '阶段'), h('dd', null, harness.phase || '—'),
              h('dt', null, '正在做'), h('dd', null, harness.doing || '—'),
              h('dt', null, '当前目标'), h('dd', null, harness.goal || '—'),
              h('dt', null, '阻塞'), h('dd', null, harness.blocker || '—'),
              h('dt', null, '后台任务'), h('dd', null, harness.jobs || '无'),
              h('dt', null, '下一步'), h('dd', null, harness.next_step || '—'),
              h('dt', null, '最近更新'), h('dd', null, fmtTime(harness.updated_at))
            )
          ),
          h('div', { className: 'wb-section-title' }, '运行约束'),
          h('div', { className: 'wb-grid c2' },
            h('div', { className: 'wb-card' }, h('h3', null, '安全边界'), h('p', { className: 'wb-small' }, '本地工作台只在浏览器内读写自己的 SQLite 数据库，不执行命令、不修改外部文件，也不自动控制网页。')),
            h('div', { className: 'wb-card' }, h('h3', null, '未验证项'), h('p', { className: 'wb-small' }, 'ChatGPT 自动通信、DSH 侧栏接口的长期稳定性在当前版本中仍未作为已上线能力。'))
          )
        )
      } else if (tab === 'tasks') {
        const filters = [['open', '未结束'], ['all', '全部'], ['in_progress', '进行中'], ['pending', '待处理'], ['blocked', '阻塞'], ['done', '已执行']]
        body = h('div', null,
          h('div', { className: 'wb-row', style: { marginBottom: 12 } },
            filters.map(([id, label]) => h('button', {
              key: id, className: 'wb-btn' + (taskFilter === id ? ' primary' : ''),
              onClick: () => setTaskFilter(id),
            }, `${label} (${id === 'open' ? tasks.filter(t => !['done', 'cancelled'].includes(t.execution_status)).length : id === 'all' ? tasks.length : tasks.filter(t => t.execution_status === id).length})`)),
            h('span', { className: 'wb-small wb-muted' }, '状态来源：本地 SQLite；任务状态更新由 Harness 写入')
          ),
          visibleTasks.length === 0 ? h('div', { className: 'wb-card wb-empty' }, '没有符合条件的任务') :
            visibleTasks.map(t => h(TaskCard, { key: t.id, t, projects }))
        )
      } else if (tab === 'conversations') {
        body = h('div', null,
          h('div', { className: 'wb-note' }, '一个活动对话同时只能有一个。切换流程：为目标对话生成交接包 → 等待目标对话确认接收 → 在本页点“确认接收并切换”；确认前原活动对话保持不变。Edge 上打开的对话页面通过本地桥接按活动对话路由；未确认前不会把活动路由改过去。'),
          h('div', { className: 'wb-card', style: { marginBottom: 12 } },
            h('div', { className: 'wb-task-head' },
              h('div', { className: 'wb-task-title' }, '浏览器桥接消息'),
              h('div', { className: 'wb-row' },
                badge(bridgeConnected ? 'ChatGPT 页面已连接' : 'ChatGPT 页面未连接', bridgeConnected ? 'wb-green' : 'wb-amber'),
                badge('待发送 ' + (bridge.pending_outgoing || 0), bridge.pending_outgoing ? 'wb-amber' : 'wb-gray'),
                badge('已收到 ' + (bridge.incoming_count || 0), 'wb-blue')
              )
            ),
            h('div', { className: 'wb-small wb-muted' }, '当前活动对话：' + (active ? active.title : '未选择') + ' · ' + (bridge.active_route ? '路由 ' + bridge.active_route.route_id + ' · 心跳 ' + fmtTime(bridge.last_seen) : '尚无活动路由心跳') + ' · 仅经本机 Edge 扩展同步，不读取额度'),
            (bridge.messages || []).length === 0 ? h('div', { className: 'wb-empty' }, '暂无桥接消息') :
              h('div', { style: { marginTop: 8 } }, bridge.messages.slice(-12).map(m => h('div', { key: m.id, style: { padding: '5px 0', borderBottom: '1px solid var(--wb-line)' } },
                h('div', { className: 'wb-row' },
                  badge(m.direction === 'outgoing' ? '发出' : '回复', m.direction === 'outgoing' ? 'wb-blue' : 'wb-green'),
                  h('span', { className: 'wb-small wb-muted' }, fmtTime(m.created_at)),
                  h('span', { className: 'wb-small wb-muted' }, m.status || '')
                ),
                h('div', { className: 'wb-small', style: { marginTop: 3, whiteSpace: 'pre-wrap' } }, m.text)
              ))),
            h('div', { className: 'wb-row', style: { marginTop: 10, alignItems: 'flex-start' } },
              h('textarea', { className: 'wb-textarea', style: { flex: 1, minHeight: 60 }, value: msgText, placeholder: '向当前活动 GPT 对话发送消息（需 Edge 打开该对话并启用扩展）', onChange: e => setMsgText(e.target.value) }),
              h('button', { className: 'wb-btn primary', disabled: busy || !msgText.trim(), onClick: sendBridgeMessage }, busy ? '发送中…' : '经桥接发送')
            )
          ),
          h('div', { className: 'wb-row', style: { marginBottom: 12 } },
            h('button', { className: 'wb-btn primary', onClick: () => setShowAdd(v => !v) }, showAdd ? '收起登记表' : '＋ 登记 GPT 对话'),
            h('span', { className: 'wb-small wb-muted' }, '登记可以使用 ChatGPT 项目/对话链接；连接状态为手工登记')
          ),
          showAdd && h('div', { className: 'wb-card', style: { marginBottom: 12 } },
            h('h3', null, '登记一个 GPT 对话'),
            h('div', { className: 'wb-form' },
              h('label', null, '标题'), h('input', { className: 'wb-input', value: form.title, placeholder: '例如：对话交接5', onChange: e => setForm({ ...form, title: e.target.value }) }),
              h('label', null, '对话链接'), h('input', { className: 'wb-input', value: form.url, placeholder: 'https://chatgpt.com/...', onChange: e => setForm({ ...form, url: e.target.value }) }),
              h('label', null, '备注'), h('textarea', { className: 'wb-textarea', value: form.notes, onChange: e => setForm({ ...form, notes: e.target.value }) })
            ),
            h('div', { className: 'wb-row', style: { marginTop: 10 } },
              h('button', { className: 'wb-btn primary', disabled: busy, onClick: addConversation }, busy ? '保存中…' : '登记对话'),
              h('button', { className: 'wb-btn', onClick: () => setShowAdd(false) }, '取消')
            )
          ),
          handoff && h('div', { className: 'wb-note' },
            h('strong', null, '待确认交接包：'), h('span', null, handoff.status === 'pending_confirm' ? '已生成，尚未切换活动对话。' : '已确认。'),
            h('div', { className: 'wb-path', style: { marginTop: 4 } }, handoff.path || ''),
            h('div', { className: 'wb-small', style: { marginTop: 4 } }, '把交接包内容交给目标对话，待其确认接收后，在下方点击“确认接收并切换”。')
          ),
          h('div', { className: 'wb-section-title' }, '已登记对话'),
          (state.conversations || []).length === 0 ? h('div', { className: 'wb-card wb-empty' }, '尚未登记任何对话') :
            state.conversations.map(c => h('div', { key: c.id, className: 'wb-card', style: { marginBottom: 10, opacity: c.archived ? .62 : 1 } },
              h('div', { className: 'wb-task-head' },
                h('div', null,
                  h('div', { className: 'wb-row' },
                    h('span', { className: 'wb-task-title' }, c.title),
                    c.is_active ? badge('当前活动对话', 'wb-green') : null,
                    c.pending_confirm ? badge('待确认接收', 'wb-amber') : null,
                    c.archived ? badge('已归档', 'wb-gray') : null,
                    c.is_active ? badge(bridgeConnected ? '桥接已连接' : '浏览器未连接', bridgeConnected ? 'wb-green' : 'wb-amber') : badge('待切换', 'wb-gray')
                  ),
                  c.url && h('div', { className: 'wb-url' }, c.url),
                  h('div', { className: 'wb-small wb-muted' }, `${c.platform || 'ChatGPT'} · ${c.account_label || '默认账号'} · ${c.role || '设计'}`),
                  c.notes && h('div', { className: 'wb-small' }, c.notes)
                ),
                h('div', { className: 'wb-row' })
              ),
              h('div', { className: 'wb-row', style: { marginTop: 10 } },
                !c.archived && !c.is_active && !c.pending_confirm && h('button', { className: 'wb-btn primary', disabled: busy, onClick: () => switchConversation(c.id, c.title) }, '发起切换（生成交接包）'),
                !c.archived && c.pending_confirm && h('button', { className: 'wb-btn primary', disabled: busy, onClick: () => confirmSwitch(c.id, c.title) }, '确认接收并切换'),
                !c.archived && !c.is_active && h('button', { className: 'wb-btn warn', disabled: busy, onClick: () => archiveConversation(c.id, c.title) }, '归档')
              ),
              h('div', { className: 'wb-small wb-muted', style: { marginTop: 6 } }, `ID ${c.id} · 最近更新 ${fmtTime(c.updated_at)}`)
            ))
        )
      } else if (tab === 'issues') {
        body = h('div', null,
          (issues.length === 0) ? h('div', { className: 'wb-card wb-empty' }, '暂无技术问题') :
            issues.map(i => h('div', { key: i.id, className: 'wb-card', style: { marginBottom: 10 } },
              h('div', { className: 'wb-task-head' },
                h('div', { className: 'wb-task-title' }, i.title),
                h('div', { className: 'wb-row' }, badge(i.severity, i.severity === 'high' ? 'wb-red' : i.severity === 'low' ? 'wb-gray' : 'wb-amber'), badge(ISSUE[i.status] || i.status, issueTone(i.status)))
              ),
              h('dl', { className: 'wb-kv', style: { marginTop: 8 } },
                h('dt', null, '描述'), h('dd', null, i.description || '—'),
                h('dt', null, '关联任务'), h('dd', null, i.task_id || '无'),
                h('dt', null, '更新时间'), h('dd', null, fmtTime(i.updated_at))
              )
            ))
        )
      } else if (tab === 'evidence') {
        body = h('div', null,
          h('div', { className: 'wb-note' }, '证据文件为本地研究/测试产物；路径和 SHA-256 只是引用，不会自动执行。请以对应文件与归档报告为准。'),
          (state.evidence || []).length === 0 ? h('div', { className: 'wb-card wb-empty' }, '暂无登记证据') :
            h('div', { className: 'wb-card' },
              h('table', { className: 'wb-table' },
                h('thead', null, h('tr', null, h('th', null, '证据'), h('th', null, '任务'), h('th', null, '路径'), h('th', null, 'SHA-256'), h('th', null, '状态'))),
                h('tbody', null, state.evidence.map(e => h('tr', { key: e.id },
                  h('td', null, e.title), h('td', null, e.task_id || '—'),
                  h('td', { className: 'wb-path' }, e.path),
                  h('td', { className: 'wb-path' }, e.sha256 || '—'),
                  h('td', null, badge(e.status || 'reference', e.status === 'verified' ? 'wb-green' : 'wb-gray'))
                )))
              )
            ),
          h('div', { className: 'wb-small wb-muted', style: { marginTop: 10 } }, '本地数据库：' + (state.db_path || '—'))
        )
      }

      return h('div', { className: 'wb-root', 'data-wb': 'workbench' },
        h('style', null, CSS),
        header,
        topCards,
        tabs,
        body,
        h('div', { className: 'wb-small wb-muted', style: { marginTop: 20 } }, '工作台 v0.2 · 本地 SQLite 状态源 · 可选浏览器桥接 · 不执行外部命令')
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
          name: 'sidebar.panellist', id: 'dsh-workbench', order: 30, label: '工作台',
        }, PanelIcon)), 'dsh-workbench.panellist')
      },
    }
  },
})

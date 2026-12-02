import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  adminIsAuthed,
  adminLogin,
  adminLogout,
  deleteResponse,
  fetchResponses,
  fetchStats,
  followupPriority,
  updateFollowupStatus,
} from '../lib/api'
import { exportCSV, exportExcel } from '../lib/excel'
import {
  BATCHES,
  CAMP_BATCHES,
  LEGACY_BATCHES,
  batchLabel,
  buildSurveyLink,
  findOptionLabels,
  getQuestion,
} from '../data/survey'
import type { SurveyRecord } from '../types'
import { FOLLOWUP_STATUS_LABEL } from '../types'
import { ResponseDetail } from '../components/ResponseDetail'
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal'
import { ORIGINAL_PROJECT_ID, PROJECT_TABS, SUPER_PROJECT, SUPER_PROJECT_ID } from '../data/projects'

type StatusFilter = 'all' | SurveyRecord['followup_status']
type SortDir = 'asc' | 'desc'
type Qid = 'q1' | 'q2' | 'q3' | 'q4'
type LeadFilter = 'all' | 'HIGH' | 'MEDIUM' | 'FOLLOW_UP' | 'LOW'

const CLOSING_CHART_OPTIONS: Record<'q3' | 'q4', { key: string; label: string; icon: string }[]> = {
  q3: [
    { key: '3_6', label: '3–6 歲（幼兒園）', icon: '🌱' },
    { key: '7_9', label: '7–9 歲（國小低年級）', icon: '📚' },
    { key: '10_12', label: '10–12 歲（國小高年級）', icon: '🌟' },
    { key: '13_15', label: '13–15 歲（國中）', icon: '🧭' },
    { key: '16_18', label: '16–18 歲（高中）', icon: '🚀' },
    { key: 'other', label: '其他', icon: '✏️' },
  ],
  q4: [
    { key: 'stable', label: '心裡穩定了，能放鬆一些', icon: '🌿' },
    { key: 'see_self_child', label: '照見自己，也看見孩子', icon: '💛' },
    { key: 'accompany', label: '3 不陪、3 要陪的陪伴方法', icon: '🤝' },
    { key: 'ai_family', label: 'AI 快速變化的時代，家庭可以給孩子什麼', icon: '💡' },
    { key: 'experience', label: 'Eric 和 Kelin 的真實經驗', icon: '🎤' },
    { key: 'other', label: '其他', icon: '✏️' },
  ],
}
type SurveyType = 'start' | 'closing'

function isSuperRecord(record: SurveyRecord) {
  return record.project_id === SUPER_PROJECT_ID
}

function recordParent(record: SurveyRecord) {
  if (isSuperRecord(record) && record.survey_type === 'closing') return '結束問券填寫者'
  return isSuperRecord(record) ? (record.super_parent_name ?? '') : record.parent_name
}

function recordChild(record: SurveyRecord) {
  if (isSuperRecord(record) && record.survey_type === 'closing') return '平凡爸媽 Super'
  return isSuperRecord(record) ? (record.super_line_name ?? '') : record.child_name
}

function recordSearchValues(record: SurveyRecord) {
  return [
    recordParent(record),
    recordChild(record),
    record.feedback,
    record.super_feedback,
    ...(record.q1_feature ?? []),
    ...(record.q2_change ?? []),
    ...(record.q3_expectation ?? []),
    ...(record.q4_assistance ?? []),
    ...(record.super_child_ages ?? []),
    ...(record.super_stuck_points ?? []),
    record.super_source,
    ...(record.closing_child_ages ?? []),
    ...(record.closing_biggest_gain ?? []),
    record.closing_expectation,
    record.closing_future_interest,
    ...(record.closing_next_topic ?? []),
    record.closing_feedback,
    record.closing_action,
  ]
}

export default function AdminPage() {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [loginUser, setLoginUser] = useState('')
  const [loginPass, setLoginPass] = useState('')
  const [loginError, setLoginError] = useState('')
  const [rows, setRows] = useState<SurveyRecord[]>([])
  const [search, setSearch] = useState('')
  const [batchFilter, setBatchFilter] = useState('all')
  const [leadFilter, setLeadFilter] = useState<LeadFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [projectId, setProjectId] = useState(ORIGINAL_PROJECT_ID)
  const [surveyType, setSurveyType] = useState<SurveyType>('start')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [detail, setDetail] = useState<SurveyRecord | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState<'none' | 'excel' | 'csv'>('none')
  const [confirmDelete, setConfirmDelete] = useState<SurveyRecord | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [showBatchManager, setShowBatchManager] = useState(false)
  const [batchCounts, setBatchCounts] = useState<Record<string, number> | null>(null)
  const [batchCountsLoading, setBatchCountsLoading] = useState(false)
  const [copiedBatch, setCopiedBatch] = useState('')

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice({ type, text })
    noticeTimer.current = setTimeout(() => setNotice(null), 4000)
  }, [])
  const [stats, setStats] = useState<{
    total: number
    today: number
    week: number
    consulted: number
  } | null>(null)

  const refreshProject = useCallback(async (id: string, type: SurveyType = 'start') => {
    const [list, s] = await Promise.all([fetchResponses(id, type), fetchStats(id, type)])
    setRows(list)
    setStats(s)
  }, [])

  const refresh = useCallback(() => refreshProject(projectId, surveyType), [projectId, surveyType, refreshProject])

  // 梯次管理：開啟時讀取 7 日營全部資料，計算各梯次填寫數（與目前分頁的篩選無關）
  useEffect(() => {
    if (!showBatchManager) return
    let alive = true
    const allBatchIds = [...LEGACY_BATCHES, ...CAMP_BATCHES.map((b) => b.id)]
    fetchResponses(ORIGINAL_PROJECT_ID)
      .then((list) => {
        if (!alive) return
        const counts: Record<string, number> = {}
        for (const id of allBatchIds) counts[id] = 0
        for (const r of list) counts[r.batch] = (counts[r.batch] ?? 0) + 1
        setBatchCounts(counts)
      })
      .catch(() => {
        if (alive) setBatchCounts(null)
      })
      .finally(() => {
        if (alive) setBatchCountsLoading(false)
      })
    return () => {
      alive = false
    }
  }, [showBatchManager])

  const toggleBatchManager = useCallback(() => {
    const next = !showBatchManager
    setShowBatchManager(next)
    if (next) setBatchCountsLoading(true)
  }, [showBatchManager])

  const handleCopyBatchLink = useCallback(
    async (batchId: string) => {
      const link = buildSurveyLink(batchId)
      try {
        await navigator.clipboard.writeText(link)
      } catch {
        const ta = document.createElement('textarea')
        ta.value = link
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      }
      setCopiedBatch(batchId)
      showNotice('ok', `已複製「${batchLabel(batchId)}」的專屬問卷連結。`)
    },
    [showNotice],
  )

  const handleFilterByBatch = useCallback(
    (batchId: string) => {
      setProjectId(ORIGINAL_PROJECT_ID)
      setSurveyType('start')
      setBatchFilter(batchId)
      setLeadFilter('all')
      setStatusFilter('all')
      setSearch('')
      setDetail(null)
      setShowBatchManager(false)
      setLoading(true)
      refreshProject(ORIGINAL_PROJECT_ID, 'start').finally(() => setLoading(false))
    },
    [refreshProject],
  )

  useEffect(() => {
    let alive = true
    ;(async () => {
      const ok = await adminIsAuthed()
      if (!alive) return
      setAuthed(ok)
      if (ok) {
        try {
          await refresh()
        } catch {
          setLoginError('連線資料庫失敗，請確認 Supabase 設定與環境變數。')
          setAuthed(false)
        }
      }
      setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [refresh])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginError('')
    const res = await adminLogin(loginUser.trim(), loginPass)
    if (res.ok) {
      setAuthed(true)
      setLoading(true)
      try {
        await refresh()
      } catch {
        setLoginError('登入成功，但讀取資料失敗。請確認後台帳號權限（survey_admins）與環境變數。')
        setAuthed(false)
      }
      setLoading(false)
    } else {
      setLoginError(res.error ?? '登入失敗')
    }
  }

  const handleLogout = async () => {
    await adminLogout()
    setAuthed(false)
    setRows([])
    setStats(null)
  }

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase()
    return rows
      .filter((r) => r.project_id === projectId)
      .filter((r) => (batchFilter === 'all' ? true : r.batch === batchFilter))
      .filter((r) => (leadFilter === 'all' ? true : (r.lead_status || '') === leadFilter))
      .filter((r) => (statusFilter === 'all' ? true : r.followup_status === statusFilter))
      .filter((r) =>
        s
          ? recordSearchValues(r)
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .includes(s)
          : true,
      )
      .sort((a, b) => {
        const t = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        return sortDir === 'asc' ? t : -t
      })
  }, [rows, search, batchFilter, leadFilter, statusFilter, sortDir, projectId])

  const handleExport = async (kind: 'excel' | 'csv') => {
    setExporting(kind)
    try {
      const data = filtered.length ? filtered : await fetchResponses(projectId)
      if (kind === 'excel') exportExcel(data)
      else exportCSV(data)
    } catch (err) {
      window.alert('匯出失敗：' + (err instanceof Error ? err.message : '未知錯誤'))
    } finally {
      setExporting('none')
    }
  }

  const handleConfirmDelete = async () => {
    if (!confirmDelete || deleting) return
    setDeleting(true)
    try {
      await deleteResponse(confirmDelete.id)
      setConfirmDelete(null)
      setDetail(null)
      // 以 Supabase 實際資料重新載入（列表／統計／圖表／篩選全數同步）
      await refresh()
      showNotice('ok', '已成功刪除這筆問券資料。')
    } catch {
      showNotice('err', '刪除失敗，資料尚未移除，請稍後再試或確認管理員權限。')
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    }
  }, [])

  // ---------- 登入畫面 ----------
  if (authed === false) {
    return (
      <div className="login-wrap">
        <div className="login-box">
          <span className="brand-logo">🔐</span>
          <h1 className="login-title">iEnglish 結營問券 · 後台</h1>
          <form onSubmit={handleLogin}>
            <div className="field">
              <label className="field-label">帳號（或 Email）</label>
              <input
                className="field-input"
                type="text"
                autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label">密碼</label>
              <input
                className="field-input"
                type="password"
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
              />
            </div>
            {loginError && (
              <div className="banner banner--err" role="alert">
                ⚠️ {loginError}
              </div>
            )}
            <button className="btn btn--primary btn--block" type="submit">
              登入後台
            </button>
          </form>
        </div>
      </div>
    )
  }

  if (authed === null || loading) {
    return (
      <div className="login-wrap">
        <div className="spinner spinner--dark" />
      </div>
    )
  }

  // ---------- Dashboard ----------
  const projectBatches = rows.filter((r) => r.project_id === projectId).map((r) => r.batch)
  const batches = ['all', ...new Set([...BATCHES, ...projectBatches])]
  if (!batches.includes(batchFilter)) batches.push(batchFilter)

  return (
    <div className="admin-page">
      <div className="admin-shell">
        <div className="admin-topbar">
          <div>
            <h1>📊 問券管理後台</h1>
            <div className="project-tabs" role="tablist" aria-label="問券專案">
              {PROJECT_TABS.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  role="tab"
                  aria-selected={projectId === project.id}
                  className={`project-tab ${projectId === project.id ? 'active' : ''}`}
                  onClick={() => {
                    setProjectId(project.id)
                    setSurveyType('start')
                    setBatchFilter('all')
                    setLeadFilter('all')
                    setStatusFilter('all')
                    setSearch('')
                    setDetail(null)
                    setLoading(true)
                    refreshProject(project.id, 'start').finally(() => setLoading(false))
                  }}
                >
                  {project.name}
                </button>
              ))}
            </div>
            {projectId === SUPER_PROJECT_ID && (
              <div className="project-tabs survey-type-tabs" role="tablist" aria-label="Super 問券類型">
                {([
                  ['start', '開始問券'],
                  ['closing', '結束問券'],
                ] as const).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    role="tab"
                    aria-selected={surveyType === type}
                    className={`project-tab ${surveyType === type ? 'active' : ''}`}
                    onClick={() => {
                      setSurveyType(type)
                      setBatchFilter('all')
                      setSearch('')
                      setDetail(null)
                      setLoading(true)
                      refreshProject(projectId, type).finally(() => setLoading(false))
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="admin-actions">
            <button
              className={`btn btn--sm ${showBatchManager ? 'btn--primary' : 'btn--ghost'}`}
              onClick={toggleBatchManager}
              aria-pressed={showBatchManager}
            >
              📋 梯次管理
            </button>
            <button className="btn btn--ghost btn--sm" onClick={refresh}>
              ⟳ 重新整理
            </button>
            <button className="btn btn--ghost btn--sm" onClick={handleLogout}>
              登出
            </button>
          </div>
        </div>

        {notice && (
          <div className={`notice notice--${notice.type}`} role="status">
            {notice.type === 'ok' ? '✅' : '⚠️'} {notice.text}
          </div>
        )}

        {/* 統計卡片 */}
        {stats && (
          <div className="stat-grid">
            <StatCard num={stats.total} label="總填寫數" />
            <StatCard num={stats.today} label="今日填寫" />
            <StatCard num={stats.week} label="本週填寫" />
            <StatCard num={stats.consulted} label="希望顧問聯繫" isGreen />
          </div>
        )}

        {/* 各題分布 */}
        <div className="chart-block">
          {(projectId === SUPER_PROJECT_ID ? (['q3', 'q4'] as Qid[]) : (['q1', 'q2', 'q3', 'q4'] as Qid[])).map((qid) => (
            <QDistribution key={qid} qid={qid} rows={filtered} />
          ))}
        </div>

        {/* 梯次管理 */}
        {showBatchManager && (
          <div className="batch-manager" role="region" aria-label="梯次管理">
            <div className="batch-manager-head">
              <h3>📋 梯次管理</h3>
              <button className="btn btn--ghost btn--sm" onClick={() => setShowBatchManager(false)}>
                收合
              </button>
            </div>
            <p className="batch-manager-tip">
              以下為各梯次專屬問卷連結，可直接發送給該梯次的家長。家長開啟後系統會自動辨識梯次，
              不需自行選擇；送出的資料會記錄在「梯次」欄位，於下方篩選器切換即可分梯次查詢與匯出。
            </p>
            <div className="table-wrap">
              <table className="responses batch-table">
                <thead>
                  <tr>
                    <th style={{ cursor: 'default' }}>梯次名稱</th>
                    <th style={{ cursor: 'default' }}>開營日期</th>
                    <th style={{ cursor: 'default' }}>結營日期</th>
                    <th style={{ cursor: 'default' }}>填寫數</th>
                    <th style={{ cursor: 'default' }}>專屬問卷連結</th>
                    <th style={{ cursor: 'default' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {CAMP_BATCHES.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.name}</strong>
                        <div className="batch-id">{b.id}</div>
                      </td>
                      <td>{b.startDate}</td>
                      <td>{b.endDate}</td>
                      <td>
                        <span className="status-chip status-wait">
                          {batchCountsLoading ? '…' : (batchCounts?.[b.id] ?? 0)} 筆
                        </span>
                      </td>
                      <td className="batch-link-cell">
                        <code>{buildSurveyLink(b.id)}</code>
                      </td>
                      <td>
                        <div className="batch-actions">
                          <button
                            className="btn btn--primary btn--sm"
                            onClick={() => handleCopyBatchLink(b.id)}
                          >
                            {copiedBatch === b.id ? '已複製 ✓' : '複製連結'}
                          </button>
                          <button
                            className="btn btn--ghost btn--sm"
                            onClick={() => handleFilterByBatch(b.id)}
                          >
                            查看資料
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="batch-legacy">
              既有梯次（仍可於「梯次」篩選器查詢與匯出）：
              {LEGACY_BATCHES.map((id) => (
                <span key={id} className="status-chip status-wait">
                  {id}：{batchCountsLoading ? '…' : (batchCounts?.[id] ?? 0)} 筆
                </span>
              ))}
            </p>
          </div>
        )}

        {/* 工具列 */}
        <div className="admin-tools">
          <div className="admin-tool-row">
            <input
              className="admin-search"
              type="search"
              placeholder="🔎 搜尋家長稱呼、孩子稱呼、回饋內容…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="admin-select"
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
            >
              {batches.map((b) => (
                <option key={b} value={b}>
                  {b === 'all'
                    ? '全部梯次'
                    : batchLabel(b) === b
                      ? `梯次 ${b}`
                      : `${batchLabel(b)}（${b}）`}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-tool-row">
            <select
              className="admin-select"
              value={leadFilter}
              onChange={(e) => setLeadFilter(e.target.value as LeadFilter)}
            >
              <option value="all">全部 Lead 分類</option>
              <option value="HIGH">🔥 HIGH</option>
              <option value="MEDIUM">🟡 MEDIUM</option>
              <option value="FOLLOW_UP">🔵 FOLLOW_UP</option>
              <option value="LOW">⚪ LOW</option>
            </select>
            <select
              className="admin-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">全部跟進狀態</option>
              {(Object.keys(FOLLOWUP_STATUS_LABEL) as (keyof typeof FOLLOWUP_STATUS_LABEL)[]).map(
                (k) => (
                  <option key={k} value={k}>
                    {FOLLOWUP_STATUS_LABEL[k]}
                  </option>
                ),
              )}
            </select>
            <span style={{ flex: 1 }} />
            <button
              className="btn btn--primary btn--sm"
              onClick={() => handleExport('excel')}
              disabled={exporting !== 'none' || filtered.length === 0}
            >
              {exporting === 'excel' ? '匯出中…' : '📥 匯出 Excel'}
            </button>
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => handleExport('csv')}
              disabled={exporting !== 'none' || filtered.length === 0}
            >
              {exporting === 'csv' ? '匯出中…' : '📄 匯出 CSV'}
            </button>
          </div>
        </div>

        {/* 資料表 */}
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0 }}>
              {rows.length === 0 ? '目前還沒有問券資料。' : '沒有符合條件的資料。'}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="responses">
              <thead>
                <tr>
                  <th onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}>
                    ID {<span className="sort">{sortDir === 'asc' ? '△' : '▽'}</span>}
                  </th>
                  <th>填寫時間</th>
                  <th>家長稱呼</th>
                  <th>孩子稱呼</th>
                  <th>Q1 特色</th>
                  <th>Q4 希望協助</th>
                  <th>梯次</th>
                  <th>Lead</th>
                  <th>跟進排序</th>
                  <th>跟進狀態</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const p = followupPriority(r)
                  return (
                    <tr key={r.id} className="clickable" onClick={() => setDetail(r)}>
                      <td style={{ fontFamily: 'monospace', fontSize: 12 }}>
                        {r.id.slice(0, 8)}
                      </td>
                      <td>{fmtDate(r.created_at)}</td>
                      <td>
                        <strong>{recordParent(r)}</strong>
                      </td>
                      <td>{recordChild(r)}</td>
                      <td className="fade">
                        {isSuperRecord(r)
                          ? r.survey_type === 'closing'
                            ? (r.closing_child_ages ?? []).join('、')
                            : (r.super_child_ages ?? []).join('、')
                          : findOptionLabels('q1', r.q1_feature ?? [])}
                      </td>
                      <td className="fade">
                        {isSuperRecord(r)
                          ? r.survey_type === 'closing'
                            ? (r.closing_biggest_gain ?? []).join('、')
                            : (r.super_stuck_points ?? []).join('、')
                          : findOptionLabels('q4', r.q4_assistance ?? [])}
                      </td>
                      <td>
                        <span className="status-chip status-wait">{batchLabel(r.batch)}</span>
                        {batchLabel(r.batch) !== r.batch && <div className="batch-id">{r.batch}</div>}
                      </td>
                      <td>
                        <LeadChip status={r.lead_status || ''} />
                      </td>
                      <td>
                        <PriorityChip pKey={p.key} label={p.label} />
                      </td>
                      <td>
                        <select
                          className="admin-select"
                          style={{ minHeight: 34, fontSize: 13, padding: '2px 8px' }}
                          value={r.followup_status}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            e.stopPropagation()
                            updateFollowup(e, r.id, e.target.value)
                          }}
                        >
                          {(Object.keys(FOLLOWUP_STATUS_LABEL) as (keyof typeof FOLLOWUP_STATUS_LABEL)[]).map(
                            (k) => (
                              <option key={k} value={k}>
                                {FOLLOWUP_STATUS_LABEL[k]}
                              </option>
                            ),
                          )}
                        </select>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="row-delete"
                          onClick={(e) => {
                            e.stopPropagation()
                            setConfirmDelete(r)
                          }}
                        >
                          刪除
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <p style={{ textAlign: 'center', marginTop: 18, fontSize: 12.5, color: '#93a0ac' }}>
          點擊任一列可查看完整資料 · 共 {filtered.length} 筆
          {batchFilter !== 'all' ? `（梯次 ${batchFilter}）` : ''}
        </p>
      </div>

      {detail && (
        <ResponseDetail
          record={detail}
          onClose={() => setDetail(null)}
          onDelete={() => setConfirmDelete(detail)}
        />
      )}

      <ConfirmDeleteModal
        record={confirmDelete}
        deleting={deleting}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )

  async function updateFollowup(
    e: React.ChangeEvent<HTMLSelectElement>,
    id: string,
    status: string,
  ) {
    e.preventDefault()
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, followup_status: status } : r)),
    )
    try {
      await updateFollowupStatus(id, status)
    } catch (err) {
      window.alert('更新狀態失敗：' + (err instanceof Error ? err.message : '未知錯誤'))
    }
  }
}

function StatCard({
  num,
  label,
  isGreen,
}: {
  num: number
  label: string
  isGreen?: boolean
}) {
  return (
    <div className="stat-card">
      <div className={`num ${isGreen ? 'is-green' : ''}`}>{num}</div>
      <div className="label">{label}</div>
    </div>
  )
}

function LeadChip({ status }: { status: string }) {
  const cls =
    status === 'HIGH'
      ? 'lead-high'
      : status === 'MEDIUM'
        ? 'lead-medium'
        : status === 'FOLLOW_UP'
          ? 'lead-followup'
          : 'lead-low'
  const label =
    status === 'HIGH'
      ? '🔥 HIGH'
      : status === 'MEDIUM'
        ? '🟡 MEDIUM'
        : status === 'FOLLOW_UP'
          ? '🔵 FOLLOW_UP'
          : '⚪ LOW'
  return <span className={`lead-chip ${cls}`}>{label}</span>
}

function PriorityChip({ pKey, label }: { pKey: string; label: string }) {
  const emoji =
    pKey === 'hot' ? '🔥' : pKey === 'warm' ? '🟡' : pKey === 'wait' ? '🔵' : '⚪'
  const cls =
    pKey === 'hot'
      ? 'status-hot'
      : pKey === 'warm'
        ? 'status-warm'
        : pKey === 'wait'
          ? 'status-wait'
          : 'status-low'
  return (
    <span className={`status-chip ${cls}`}>
      {emoji} {label}
    </span>
  )
}

function QDistribution({ qid, rows }: { qid: Qid; rows: SurveyRecord[] }) {
  const superMode = rows.some((r) => r.project_id === SUPER_PROJECT_ID)
  const closingMode = superMode && rows.some((r) => r.survey_type === 'closing')
  const q = closingMode && (qid === 'q3' || qid === 'q4')
    ? { options: CLOSING_CHART_OPTIONS[qid] }
    : superMode
      ? SUPER_PROJECT.questions.find((item) => item.id === qid)
      : getQuestion(qid)
  if (!q) return null
  const counts = new Map<string, number>()
  for (const r of rows) {
    const sourceField = 'field' in q ? q.field : qid
    const raw = superMode
      ? r.survey_type === 'closing'
        ? qid === 'q3'
          ? r.closing_child_ages ?? []
          : r.closing_biggest_gain ?? []
        : qid === 'q3'
          ? r.super_child_ages ?? []
          : r.super_stuck_points ?? []
      : (r as unknown as Record<string, unknown>)[sourceField] ?? []
    const arr = Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : []
    for (const v of arr) counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  const max = Math.max(1, ...[...counts.values()])
  const sorted = (q.options ?? []).filter((o) => counts.has(o.key))

  const titleMap: Record<string, string> = {
    q1: 'Q1 最符合孩子需求的特色',
    q2: 'Q2 孩子 7 日後的變化',
    q3: superMode
      ? rows.some((r) => r.survey_type === 'closing') ? '結束問券｜孩子年齡' : '開始問券｜孩子年齡'
      : 'Q3 最期待的改變',
    q4: superMode
      ? rows.some((r) => r.survey_type === 'closing') ? '結束問券｜今天最大的收穫' : '開始問券｜最常卡住的地方'
      : 'Q4 希望提供的協助',
  }

  if (sorted.length === 0) {
    return (
      <div className="chart-card">
        <h3>{titleMap[qid]}</h3>
        <p style={{ color: '#93a0ac', fontSize: 13, margin: 0 }}>尚無資料</p>
      </div>
    )
  }

  return (
    <div className="chart-card">
      <h3>{titleMap[qid]}</h3>
      {sorted.map((opt) => {
        const cnt = counts.get(opt.key) ?? 0
        const color = opt.key === 'other' ? '#7d9de0' : 'var(--brand-blue)'
        return (
          <div className="bar-row" key={opt.key}>
            <div className="bar-label">
              <span className="name">
                {opt.icon} {opt.label}
              </span>
              <span className="val">{cnt}</span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{ width: `${(cnt / max) * 100}%`, background: color }}
              />
            </div>
          </div>
        )
      })}
      {'allowsOther' in q && q.allowsOther && counts.has('other') && (
        <p style={{ fontSize: 12.5, color: '#93a0ac', margin: 0 }}>
          其他：{(counts.get('other') ?? 0)} 份
        </p>
      )}
    </div>
  )
}

function fmtDate(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

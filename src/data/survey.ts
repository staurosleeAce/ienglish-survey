import type { SurveyQuestion } from '../types'

export const CAMPAIGN = '7day_english_camp'

export const DEFAULT_BATCH = '2026-10-06'

/** 早期已發送過的舊梯次（保留，僅供篩選與匯出） */
export const LEGACY_BATCHES = ['2026-10-06', '2026-10-20', '2026-11-10']

export interface CampBatch {
  /** 梯次識別碼：會寫入資料庫 batch 欄位 */
  id: string
  name: string
  startDate: string
  endDate: string
}

/** 新建立的 5 個梯次：各有專屬問卷連結 */
export const CAMP_BATCHES: CampBatch[] = [
  { id: '2026-12-08', name: '十二月第一梯次', startDate: '2026/12/08（二）', endDate: '2026/12/14（一）' },
  { id: '2026-12-22', name: '十二月第二梯次', startDate: '2026/12/22（二）', endDate: '2026/12/28（一）' },
  { id: '2027-01-05', name: '一月第一梯次', startDate: '2027/01/05（二）', endDate: '2027/01/11（一）' },
  { id: '2027-01-19', name: '一月第二梯次', startDate: '2027/01/19（二）', endDate: '2027/01/25（一）' },
  { id: '2027-02-16', name: '二月梯次', startDate: '2027/02/16（二）', endDate: '2027/02/22（一）' },
]

/** 全部已知梯次（舊梯次在前、新梯次在後） */
export const BATCHES = [...LEGACY_BATCHES, ...CAMP_BATCHES.map((b) => b.id)]

/** 梯次識別碼 → 名稱（查無資料時回傳原識別碼） */
export function batchLabel(batchId: string): string {
  return CAMP_BATCHES.find((b) => b.id === batchId)?.name ?? batchId
}

/**
 * 產生可直接發送給家長的梯次專屬問卷連結。
 * 網址結構沿用現有 HashRouter：`#/?project=...&batch=...`
 */
export function buildSurveyLink(batchId: string): string {
  const base =
    typeof window !== 'undefined' && window.location.origin
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://staurosleeace.github.io/ienglish-survey/'
  return `${base}#/?project=${CAMPAIGN}&batch=${batchId}`
}

export function normalizeBatch(raw: string | null | undefined): string {
  const value = (raw ?? '').trim()
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  // 相容 ?batch=20261208 這類 8 碼日期寫法，統一存成 YYYY-MM-DD
  if (/^\d{8}$/.test(value)) {
    return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`
  }
  return DEFAULT_BATCH
}

export const OPTION_OTHER_KEY = 'other'

/** 全部題目皆為複選 */
export const QUESTIONS: SurveyQuestion[] = [
  {
    id: 'q1',
    field: 'q1_feature',
    title: '這 7 天實際體驗下來，您覺得小 i 哪一個特色最符合孩子目前的需要？',
    multi: true,
    options: [
      { key: 'smart_level', label: '會依孩子程度，智能安排適合的內容', icon: '🎯' },
      { key: 'daily_habit', label: '每天都有機會接觸英文，慢慢建立習慣', icon: '🗓️' },
      { key: 'variety', label: '有很多不同類型的英文內容可以閱讀', icon: '📚' },
      { key: 'speaking', label: '透過聽、跟讀與語音練習，幫助孩子開口', icon: '🎤' },
      { key: 'self_operate', label: '孩子可以自己操作，不需要家長一直陪在旁邊', icon: '🙌' },
      { key: 'observing', label: '目前還在觀察，還沒有特別明顯的感受', icon: '🔍' },
    ],
    allowsOther: true,
  },
  {
    id: 'q2',
    field: 'q2_change',
    title: '經過這 7 天，您覺得孩子在哪一方面出現了比較明顯的變化？',
    multi: true,
    options: [
      { key: 'initiative', label: '願意主動拿起小 i', icon: '🌟' },
      { key: 'willing', label: '比較願意接觸英文', icon: '😊' },
      { key: 'reading', label: '閱讀時間或閱讀量增加', icon: '📖' },
      { key: 'speaking', label: '願意跟著英文一起說／跟讀', icon: '🗣️' },
      { key: 'confidence', label: '對英文內容的理解比較有信心', icon: '💪' },
      { key: 'habit', label: '開始養成每天接觸英文的習慣', icon: '⏰' },
      { key: 'no_change', label: '暫時還看不出明顯變化', icon: '🤔' },
    ],
    allowsOther: true,
  },
  {
    id: 'q3',
    field: 'q3_expectation',
    title: '如果孩子繼續使用小 i，您最期待它可以幫孩子做到哪一件事？',
    multi: true,
    options: [
      { key: 'daily_habit', label: '建立每天接觸英文的習慣', icon: '🌅' },
      { key: 'read_more', label: '增加英文閱讀量與詞彙量', icon: '📈' },
      { key: 'speak_out', label: '讓孩子更敢開口說英文', icon: '🎙️' },
      { key: 'self_learn', label: '讓孩子可以自己學，不需要家長一直陪', icon: '🧒' },
      { key: 'right_level', label: '找到適合孩子程度的英文學習方式', icon: '🧩' },
      { key: 'less_resist', label: '希望孩子對英文不再那麼排斥', icon: '🌈' },
      { key: 'no_expect', label: '目前還沒有特別期待', icon: '🍀' },
    ],
    allowsOther: true,
  },
  {
    id: 'q4',
    field: 'q4_assistance',
    title: '體驗7天後，如果希望孩子繼續使用小i，接下來您最希望我們提供哪一項協助呢？',
    hint: '（可複選）',
    multi: true,
    options: [
      { key: 'plan_cost', label: '想了解適合孩子的正式方案與費用', icon: '💰' },
      { key: 'results', label: '想了解孩子7日的學習成果', icon: '📊' },
      { key: 'agent', label: '希望專人說明正式使用方式', icon: '🤝' },
      { key: 'consult', label: '還有一些問題，希望與客服／顧問聊聊', icon: '💬' },
      { key: 'observe', label: '想再觀察孩子一段時間', icon: '👀' },
    ],
    allowsOther: true,
  },
]

export function findOptionLabel(questionId: string, key: string): string {
  const q = QUESTIONS.find((item) => item.id === questionId)
  const opt = q?.options.find((o) => o.key === key)
  return opt ? opt.label : key
}

/** 多選欄位：將多個 key 轉成中文 label，以「；」串接 */
export function findOptionLabels(questionId: string, keys: string[]): string {
  return (keys ?? [])
    .map((k) => {
      if (k === OPTION_OTHER_KEY) return '其他'
      return findOptionLabel(questionId, k)
    })
    .join('；')
}

export function getQuestion(questionId: string): SurveyQuestion | undefined {
  return QUESTIONS.find((q) => q.id === questionId)
}
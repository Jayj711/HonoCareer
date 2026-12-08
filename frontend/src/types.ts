/** 与后端契约（yapi）对齐的类型定义。 */

export type Mode = 'interview' | 'defense'
export type Scene =
  | 'employment'
  | 'volunteer'
  | 'club'
  | 'thesis'
  | 'research'
  | 'course'
export type Modality = 'text' | 'voice'
export type SessionStatus =
  | 'active'
  | 'generating_report'
  | 'completed'
  | 'failed'
  | 'cancelled'
export type ReportStatus = 'pending' | 'ready' | 'failed'
export type MessageKind = 'answer' | 'presentation' | 'question' | 'feedback'
export type MessageRole = 'user' | 'assistant'
export type MessageSendStatus =
  | 'queued'
  | 'thinking'
  | 'generating'
  | 'completed'
  | 'failed'
export type AssetStatus =
  | 'uploaded'
  | 'queued'
  | 'processing'
  | 'review_required'
  | 'confirmed'
  | 'failed'
export type ProfileType = 'employment' | 'volunteer' | 'club' | 'defense'
export type ClientType = 'harmonyos' | 'android' | 'ios'

export interface Page<T> {
  items: T[]
  nextCursor: string | null
  hasMore: boolean
}

export interface UserVO {
  userId: string
  nickname?: string | null
  avatarUrl?: string | null
}

export interface UserMeVO extends UserVO {
  phoneMasked?: string | null
  emailMasked?: string | null
  createdAt?: string | null
}

export interface LoginVO {
  accessToken: string
  refreshToken: string
  expiresIn: number
  user: UserVO
}

export interface TokenVO {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export interface BaseInfo {
  name?: string
  school?: string
  department?: string
  major?: string
  degree?: string
  grade?: string
  enrollmentYear?: number
  expectedGraduationYear?: number
}

export interface Profile {
  profileId: string
  type: ProfileType
  displayName: string
  baseInfo?: BaseInfo | null
  detail?: Record<string, unknown> | null
  completionStatus: 'draft' | 'ready'
  version: number
  createdAt?: string | null
  updatedAt?: string | null
}

export interface ProfileMatch {
  profileId: string
  type: ProfileType
  matchReason?: string | null
  isRecommended?: boolean | null
}

export interface ParsedResume {
  status: AssetStatus
  education: unknown[]
  projects: unknown[]
  skills: unknown[]
  certificates: unknown[]
  warnings: unknown[]
}

export interface Resume {
  resumeId: string
  fileName: string
  mimeType?: string | null
  size?: number | null
  status: AssetStatus
  createdAt?: string | null
}

export interface ParsedMaterial {
  status: AssetStatus
  topic: string
  outline: unknown[]
  keyPoints: unknown[]
  methods: unknown[]
  results: unknown[]
  possibleQuestions: unknown[]
  warnings: unknown[]
}

export interface Material {
  materialId: string
  fileName: string
  mimeType?: string | null
  size?: number | null
  status: AssetStatus
  createdAt?: string | null
}

export interface SessionItem {
  sessionId: string
  title?: string | null
  mode: Mode
  scene: Scene
  status: SessionStatus
  startedAt?: string | null
  endedAt?: string | null
  overallScore?: number | null
}

export interface SessionDetail {
  sessionId: string
  mode?: Mode | null
  scene?: Scene | null
  sceneConfig?: Record<string, unknown> | null
  profileSnapshotSummary?: Record<string, unknown> | null
  stage?: string | null
  status: SessionStatus
  messagePageUrl?: string | null
  reportStatus?: ReportStatus | null
}

export interface SessionCreated {
  sessionId: string
  mode: Mode
  scene: Scene
  status: SessionStatus
  stage: string
  profileSnapshotVersion?: number | null
  createdAt?: string | null
  firstPrompt?: string | null
}

export interface FinishVO {
  status: SessionStatus
  reportId?: string | null
}

export interface ChatMessage {
  messageId: string
  sessionId: string
  seq: number
  role: MessageRole
  kind: MessageKind
  content: string
  inputMode?: Modality | null
  stage?: string | null
  createdAt?: string | null
  asrConfidence?: number | null
}

export interface SendVO {
  userMessageId: string
  responseId: string
  status: MessageSendStatus
}

export interface ReportDimension {
  key: string
  label: string
  score: number
  evidence: string[]
  strengths: string[]
  issues: string[]
  suggestions: string[]
}

export interface Report {
  reportId: string
  sessionId: string
  mode: Mode
  status: ReportStatus
  overallScore?: number | null
  dimensions: ReportDimension[]
  summary?: string | null
  actionItems: string[]
  weakPointTags: string[]
  generatedAt?: string | null
}

export interface WeakPoint {
  weakPointId: string
  sessionId?: string | null
  dimensionKey: string
  messageIds?: string[] | null
  note?: string | null
  createdAt?: string | null
}

export interface MemoryItem {
  memoryId: string
  content: string
  source?: string | null
  createdAt?: string | null
}

export interface MemorySettings {
  enabled: boolean
  retentionPolicy?: string | null
}

export interface AsrVO {
  audioId: string
  text: string
  confidence?: number | null
  durationMs?: number | null
}

export interface TtsVO {
  audioUrl: string
  audioId: string
  expiresAt?: string | null
}

/** 评分维度（与后端 scorecard.py 的封闭枚举一致） */
export const DIMENSIONS: Record<Mode, { key: string; label: string }[]> = {
  interview: [
    { key: 'communication', label: '沟通表达' },
    { key: 'professional', label: '专业能力' },
    { key: 'logic', label: '逻辑思维' },
    { key: 'fit', label: '岗位匹配' },
    { key: 'learning', label: '学习能力' },
  ],
  defense: [
    { key: 'topic_value', label: '选题价值' },
    { key: 'research_depth', label: '研究深度' },
    { key: 'expression', label: '答辩表达' },
    { key: 'adaptability', label: '临场应变' },
  ],
}

export const INTERVIEW_SCENES: Scene[] = ['employment', 'volunteer', 'club']
export const DEFENSE_SCENES: Scene[] = ['thesis', 'research', 'course']

export const SCENE_LABELS: Record<Scene, string> = {
  employment: '就业面试',
  volunteer: '志愿者面试',
  club: '社团面试',
  thesis: '毕业论文答辩',
  research: '科研答辩',
  course: '课程答辩',
}

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  uploaded: '已上传',
  queued: '排队中',
  processing: '解析中',
  review_required: '待确认',
  confirmed: '已确认',
  failed: '失败',
}

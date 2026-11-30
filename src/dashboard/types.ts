export type PageKey =
  | 'today'
  | 'schedule'
  | 'habits'
  | 'goals'
  | 'assistant'
  | 'progress'
  | 'settings'

export interface AuthUser {
  email: string
  timezone: string
}

export interface Task {
  id: string
  title: string
  date: string
  occurrenceDate?: string
  time: string | null
  duration: number
  priority: number // 0 ordinary, 1-3 top
  kind: 'task' | 'fixed' | 'flex'
  status: 'open' | 'complete' | 'skipped' | 'postponed'
  repeat: 'none' | 'daily' | 'weekly'
  notes: string
  deadline: string | null
  allowDowntime: boolean
  parentId: string | null
  goalId: string | null
  habitId: string | null
}

export interface Reminder {
  id: string
  title: string
  due: number
  repeat: 'none' | 'daily' | 'weekly' | 'monthly'
  status: 'active' | 'paused' | 'dismissed'
  category: string
  taskId: string | null
  onlyIncomplete: boolean
}

export interface TimeEntry {
  id: string
  title: string
  category: string
  start: number
  end: number | null
  taskId: string | null
  goalId: string | null
  habitId: string | null
  status: 'running' | 'paused' | 'stopped'
  minutes: number
}

export interface DayResponse {
  date: string
  tasks: Task[]
  reminders: Reminder[]
  timer: TimeEntry | null
}

export interface TimeResponse {
  entries: TimeEntry[]
  timer: TimeEntry | null
  dayMinutes: number
}

export type HabitType = 'build' | 'reduce' | 'abstain' | 'maintain' | 'challenge'
export type HabitMode =
  | 'boolean'
  | 'minutes'
  | 'hours'
  | 'quantity'
  | 'frequency'
  | 'upper'
  | 'lower'
  | 'abstinence'

export interface Habit {
  id: string
  title: string
  type: HabitType
  state: 'active' | 'paused' | 'archived'
  startDate: string
  endDate?: string | null
  frequency: 'daily' | 'weekly' | 'weekdays'
  weekdays?: number[]
  restDays?: number[]
  mode: HabitMode
  target: number
  unit?: string
  minimum?: number | null
  cue?: string
  replacement?: string
  reward?: string
  reminder?: string
  behaviorPlan?: Record<string, unknown>
}

export interface HabitEntryPayload {
  value?: number
  status?: 'success' | 'partial' | 'failed' | 'skipped'
  notes?: string
  timeEntryId?: string
  date?: string
  target?: number
}

export interface HabitPeriod {
  date: string
  through: string
  status: 'success' | 'partial' | 'failed' | 'skipped' | 'missing' | 'upcoming' | 'rest'
  target: number
  entry: HabitEntryPayload | null
}

export interface HabitHistory {
  periods: HabitPeriod[]
  counts: Record<string, number>
  recorded: number
  scheduled?: number
  elapsed?: number
  completionRate: number | null
  streak: number
  bestStreak: number
  suggestedStrategyId?: string | null
}

export interface HabitProgressSummary extends HabitHistory {
  habit: Habit
}

export interface QuranRecord {
  id: string
  date: string
  unit: 'ayah' | 'page' | 'duration'
  kind: 'memorization' | 'revision'
  surah?: number
  startAyah?: number
  endAyah?: number
  edition?: string
  startPage?: number
  endPage?: number
  minutes?: number
  dueDate: string
  revisions?: Array<{ id: string; date: string; recall: number; minutes?: number; notes?: string }>
}

export interface GoalRecord {
  id: string
  title: string
  areaId?: string
  target?: number
  value?: number
  unit?: string
  deadline?: string
}

export interface ReviewRecord {
  id: string
  date: string
  period?: 'daily' | 'weekly' | 'monthly'
  focus?: number
  energy?: number
  sleepMinutes?: number
  notes?: string
}

export interface ProgressResponse {
  from: string
  to: string
  habits: HabitProgressSummary[]
  quranDue: QuranRecord[]
  goals: GoalRecord[]
  reviews?: ReviewRecord[]
  selfReported?: string[]
}

export interface ResistResult {
  strategy: string
  checkInMinutes: number
}

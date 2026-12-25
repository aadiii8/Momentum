import type { CategoryClassification } from '@/domain/models'

export interface DefaultCategorySeed {
  id: string
  name: string
  color: string
  classification: CategoryClassification
}

export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { id: 'default-work', name: 'Work', color: '#3b82f6', classification: 'productive' },
  { id: 'default-learning', name: 'Learning', color: '#8b5cf6', classification: 'productive' },
  { id: 'default-coding', name: 'Coding', color: '#10b981', classification: 'productive' },
  { id: 'default-entertainment', name: 'Entertainment', color: '#f59e0b', classification: 'break' },
  { id: 'default-social', name: 'Social', color: '#ec4899', classification: 'break' },
  { id: 'default-personal', name: 'Personal', color: '#64748b', classification: 'neutral' },
] as const

export const DEFAULT_SETTINGS_ID = 'app-settings'
export const DEFAULT_GOAL_ID = 'default'

export const DEFAULT_PRODUCTIVE_TARGET_MS = 4 * 60 * 60 * 1000
export const DEFAULT_FOCUS_TARGET_MS = 2 * 60 * 60 * 1000
export const DEFAULT_FOCUS_DURATION_MS = 25 * 60 * 1000
export const DEFAULT_MIN_SESSION_THRESHOLD_MS = 10 * 1000

export interface CategoryColorOption {
  label: string
  value: string
}

export const CATEGORY_COLOR_PALETTE: readonly CategoryColorOption[] = [
  { label: 'Blue', value: '#3b82f6' },
  { label: 'Violet', value: '#8b5cf6' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Cyan', value: '#06b6d4' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Rose', value: '#f43f5e' },
  { label: 'Pink', value: '#ec4899' },
  { label: 'Slate', value: '#64748b' },
] as const

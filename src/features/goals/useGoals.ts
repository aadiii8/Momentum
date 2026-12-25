import { trackingNow } from '@/domain/tracking-clock'
import { useCallback, useEffect, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import type { DailyGoal } from '@/domain/models'
import { formatLocalDateKey, isValidDateKey } from '@/domain/validation'
import type { DailyGoalTargetsInput } from '@/repositories/contracts'

export interface UseGoalsResult {
  templateGoal: DailyGoal | null
  selectedDateKey: string
  loadedDateKey: string | null
  dateOverride: DailyGoal | null
  effectiveGoal: DailyGoal | null
  isLoading: boolean
  isSubmitting: boolean
  error: string | null
  successMessage: string | null
  selectDateKey: (dateKey: string) => void
  saveTemplate: (input: DailyGoalTargetsInput) => Promise<void>
  saveDateOverride: (dateKey: string, input: DailyGoalTargetsInput) => Promise<void>
  removeDateOverride: (dateKey: string) => Promise<void>
}

/** Encapsulates daily goal template and date-specific override management. */
export function useGoals(initialDateKey: string = formatLocalDateKey(trackingNow())): UseGoalsResult {
  const { dailyGoals: goalRepo } = useRepositories()
  const [templateGoal, setTemplateGoal] = useState<DailyGoal | null>(null)
  const [selectedDateKey, setSelectedDateKey] = useState(initialDateKey)
  const [loadedDateKey, setLoadedDateKey] = useState<string | null>(null)
  const [dateOverride, setDateOverride] = useState<DailyGoal | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    async function loadTemplate() {
      setIsLoading(true)
      setError(null)
      try {
        const template = await goalRepo.getTemplate()
        if (!active) {
          return
        }
        setTemplateGoal(template)
      } catch (err) {
        if (!active) {
          return
        }
        setError(err instanceof Error ? err.message : 'Failed to load daily goals.')
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }
    void loadTemplate()
    return () => {
      active = false
    }
  }, [goalRepo])

  useEffect(() => {
    let active = true
    async function loadDateOverride() {
      if (!isValidDateKey(selectedDateKey)) {
        setDateOverride(null)
        setLoadedDateKey(selectedDateKey)
        return
      }
      try {
        const override = await goalRepo.getByDateKey(selectedDateKey)
        if (!active) {
          return
        }
        setDateOverride(override)
        setLoadedDateKey(selectedDateKey)
      } catch (err) {
        if (!active) {
          return
        }
        setError(err instanceof Error ? err.message : 'Failed to load date override.')
      }
    }
    void loadDateOverride()
    return () => {
      active = false
    }
  }, [goalRepo, selectedDateKey])

  const selectDateKey = useCallback((nextDateKey: string) => {
    setError(null)
    setSuccessMessage(null)
    setSelectedDateKey(nextDateKey)
  }, [])

  const saveTemplate = useCallback(
    async (input: DailyGoalTargetsInput) => {
      setIsSubmitting(true)
      setError(null)
      setSuccessMessage(null)
      try {
        const updated = await goalRepo.updateTemplate(input)
        setTemplateGoal(updated)
        setSuccessMessage('Default daily goals saved.')
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save default goals.'
        setError(msg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [goalRepo],
  )

  const saveDateOverride = useCallback(
    async (dateKey: string, input: DailyGoalTargetsInput) => {
      setIsSubmitting(true)
      setError(null)
      setSuccessMessage(null)
      try {
        const saved = await goalRepo.upsertForDate(dateKey, input)
        if (dateKey === selectedDateKey) {
          setDateOverride(saved)
          setLoadedDateKey(dateKey)
        }
        setSuccessMessage(`Goal override saved for ${dateKey}.`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save date override.'
        setError(msg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [goalRepo, selectedDateKey],
  )

  const removeDateOverride = useCallback(
    async (dateKey: string) => {
      setIsSubmitting(true)
      setError(null)
      setSuccessMessage(null)
      try {
        await goalRepo.deleteForDate(dateKey)
        if (dateKey === selectedDateKey) {
          setDateOverride(null)
          setLoadedDateKey(dateKey)
        }
        setSuccessMessage(`Removed override for ${dateKey}; reverted to default template.`)
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to remove date override.'
        setError(msg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [goalRepo, selectedDateKey],
  )

  return {
    templateGoal,
    selectedDateKey,
    loadedDateKey,
    dateOverride,
    effectiveGoal: dateOverride ?? templateGoal,
    isLoading,
    isSubmitting,
    error,
    successMessage,
    selectDateKey,
    saveTemplate,
    saveDateOverride,
    removeDateOverride,
  }
}

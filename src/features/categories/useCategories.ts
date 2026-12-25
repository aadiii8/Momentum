import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRepositories } from '@/app/RepositoryContext'
import type { Category } from '@/domain/models'
import type {
  CategoryUsageCount,
  CreateCategoryInput,
  UpdateCategoryInput,
} from '@/repositories/contracts'

export interface UseCategoriesResult {
  allCategories: Category[]
  defaultCategories: Category[]
  activeCustomCategories: Category[]
  archivedCustomCategories: Category[]
  usageCounts: Record<string, CategoryUsageCount>
  isLoading: boolean
  isSubmitting: boolean
  error: string | null
  successMessage: string | null
  clearFeedback: () => void
  reload: () => Promise<void>
  createCategory: (input: CreateCategoryInput) => Promise<Category>
  updateCategory: (id: string, patch: UpdateCategoryInput) => Promise<Category>
  archiveCategory: (id: string) => Promise<void>
  restoreCategory: (id: string) => Promise<void>
  deleteCategory: (id: string, reassignToCategoryId?: string) => Promise<void>
}

/** Encapsulates category state and persistence operations via CategoryRepository. */
export function useCategories(): UseCategoriesResult {
  const { categories: categoryRepo } = useRepositories()
  const [allCategories, setAllCategories] = useState<Category[]>([])
  const [usageCounts, setUsageCounts] = useState<Record<string, CategoryUsageCount>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [list, counts] = await Promise.all([
        categoryRepo.getAll({ includeArchived: true }),
        categoryRepo.getUsageCounts(),
      ])
      setAllCategories(list)
      setUsageCounts(counts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load categories.')
    } finally {
      setIsLoading(false)
    }
  }, [categoryRepo])

  useEffect(() => {
    void reload()
  }, [reload])

  const defaultCategories = useMemo(
    () => allCategories.filter((cat) => cat.isDefault),
    [allCategories],
  )
  const activeCustomCategories = useMemo(
    () => allCategories.filter((cat) => !cat.isDefault && !cat.isArchived),
    [allCategories],
  )
  const archivedCustomCategories = useMemo(
    () => allCategories.filter((cat) => !cat.isDefault && cat.isArchived),
    [allCategories],
  )

  const clearFeedback = useCallback(() => {
    setError(null)
    setSuccessMessage(null)
  }, [])

  const runMutation = useCallback(
    async <T,>(action: () => Promise<T>, message: string): Promise<T> => {
      setIsSubmitting(true)
      setError(null)
      setSuccessMessage(null)
      try {
        const result = await action()
        const [list, counts] = await Promise.all([
          categoryRepo.getAll({ includeArchived: true }),
          categoryRepo.getUsageCounts(),
        ])
        setAllCategories(list)
        setUsageCounts(counts)
        setSuccessMessage(message)
        return result
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Category operation failed.'
        setError(errMsg)
        throw err
      } finally {
        setIsSubmitting(false)
      }
    },
    [categoryRepo],
  )

  const createCategory = useCallback(
    (input: CreateCategoryInput) =>
      runMutation(() => categoryRepo.create(input), `Category "${input.name.trim()}" created.`),
    [categoryRepo, runMutation],
  )

  const updateCategory = useCallback(
    (id: string, patch: UpdateCategoryInput) =>
      runMutation(() => categoryRepo.update(id, patch), 'Category updated.'),
    [categoryRepo, runMutation],
  )

  const archiveCategory = useCallback(
    async (id: string) => {
      await runMutation(() => categoryRepo.archive(id), 'Category archived.')
    },
    [categoryRepo, runMutation],
  )

  const restoreCategory = useCallback(
    async (id: string) => {
      await runMutation(
        () => categoryRepo.update(id, { isArchived: false }),
        'Category restored.',
      )
    },
    [categoryRepo, runMutation],
  )

  const deleteCategory = useCallback(
    async (id: string, reassignToCategoryId?: string) => {
      await runMutation(
        () =>
          categoryRepo.delete(
            id,
            reassignToCategoryId ? { reassignToCategoryId } : undefined,
          ),
        'Category deleted.',
      )
    },
    [categoryRepo, runMutation],
  )

  return {
    allCategories,
    defaultCategories,
    activeCustomCategories,
    archivedCustomCategories,
    usageCounts,
    isLoading,
    isSubmitting,
    error,
    successMessage,
    clearFeedback,
    reload,
    createCategory,
    updateCategory,
    archiveCategory,
    restoreCategory,
    deleteCategory,
  }
}

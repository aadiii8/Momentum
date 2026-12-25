import { trackingNow } from '@/domain/tracking-clock'
import { v4 as uuidv4 } from 'uuid'
import { MomentumDataError } from '@/domain/errors'
import type { Category } from '@/domain/models'
import { normalizeCategoryName, validateCategoryRecord } from '@/domain/validation'
import type {
  CategoryRepository,
  CategoryUsageCount,
  CreateCategoryInput,
  DeleteCategoryOptions,
  UpdateCategoryInput,
} from '@/repositories/contracts'
import type { MomentumDatabase } from '@/repositories/dexie/database'
import { runPersistenceOp } from '@/repositories/dexie/dexie-errors'

export class DexieCategoryRepository implements CategoryRepository {
  private readonly db: MomentumDatabase

  constructor(db: MomentumDatabase) {
    this.db = db
  }

  async getById(id: string): Promise<Category | null> {
    return runPersistenceOp(
      async () => (await this.db.categories.get(id)) ?? null,
      'WRITE_FAILED',
      `Failed to fetch category "${id}"`,
    )
  }

  async getAll(options?: { includeArchived?: boolean }): Promise<Category[]> {
    const includeArchived = options?.includeArchived ?? false
    return runPersistenceOp(async () => {
      const all = await this.db.categories.orderBy('nameNormalized').toArray()
      return includeArchived ? all : all.filter((cat) => !cat.isArchived)
    }, 'WRITE_FAILED', 'Failed to list categories')
  }

  async getUsageCounts(): Promise<Record<string, CategoryUsageCount>> {
    return runPersistenceOp(async () => {
      const [activities, focusSessions] = await Promise.all([
        this.db.activities.toArray(),
        this.db.focusSessions.toArray(),
      ])

      const counts: Record<string, CategoryUsageCount> = {}
      for (const activity of activities) {
        const entry = (counts[activity.categoryId] ??= {
          activitiesCount: 0,
          focusSessionsCount: 0,
        })
        entry.activitiesCount += 1
      }
      for (const session of focusSessions) {
        const entry = (counts[session.categoryId] ??= {
          activitiesCount: 0,
          focusSessionsCount: 0,
        })
        entry.focusSessionsCount += 1
      }
      return counts
    }, 'WRITE_FAILED', 'Failed to count category references')
  }

  async create(input: CreateCategoryInput): Promise<Category> {
    return runPersistenceOp(async () => {
      const now = trackingNow()
      const name = input.name.trim()
      const nameNormalized = normalizeCategoryName(name)
      const category: Category = {
        id: input.id ?? uuidv4(),
        name,
        nameNormalized,
        color: input.color,
        classification: input.classification,
        isDefault: input.isDefault ?? false,
        isArchived: input.isArchived ?? false,
        createdAt: now,
        updatedAt: now,
      }
      validateCategoryRecord(category)

      return this.db.transaction('rw', this.db.categories, async () => {
        const existingId = await this.db.categories.get(category.id)
        if (existingId) {
          throw new MomentumDataError(
            'DUPLICATE_ID',
            `Category with id "${category.id}" already exists.`,
          )
        }

        const existingName = await this.db.categories
          .where('nameNormalized')
          .equals(category.nameNormalized)
          .first()
        if (existingName) {
          throw new MomentumDataError(
            'DUPLICATE_NAME',
            `Category "${category.name}" already exists.`,
          )
        }

        await this.db.categories.add(category)
        return category
      })
    }, 'WRITE_FAILED', 'Failed to create category')
  }

  async update(id: string, patch: UpdateCategoryInput): Promise<Category> {
    return runPersistenceOp(async () => {
      return this.db.transaction('rw', this.db.categories, async () => {
        const existing = await this.db.categories.get(id)
        if (!existing) {
          throw new MomentumDataError('NOT_FOUND', `Category "${id}" was not found.`)
        }
        if (existing.isDefault) {
          throw new MomentumDataError(
            'REFERENTIAL_INTEGRITY',
            'Protected default categories cannot be modified.',
          )
        }

        const nextName = patch.name !== undefined ? patch.name.trim() : existing.name
        const nextNormalized = normalizeCategoryName(nextName)

        if (nextNormalized !== existing.nameNormalized) {
          const duplicate = await this.db.categories
            .where('nameNormalized')
            .equals(nextNormalized)
            .first()
          if (duplicate && duplicate.id !== id) {
            throw new MomentumDataError(
              'DUPLICATE_NAME',
              `Category "${nextName}" already exists.`,
            )
          }
        }

        const updated: Category = {
          ...existing,
          name: nextName,
          nameNormalized: nextNormalized,
          color: patch.color ?? existing.color,
          classification: patch.classification ?? existing.classification,
          isArchived: patch.isArchived ?? existing.isArchived,
          updatedAt: trackingNow(),
        }
        validateCategoryRecord(updated)

        await this.db.categories.put(updated)
        return updated
      })
    }, 'WRITE_FAILED', `Failed to update category "${id}"`)
  }

  async archive(id: string): Promise<Category> {
    return this.update(id, { isArchived: true })
  }

  async delete(id: string, options?: DeleteCategoryOptions): Promise<void> {
    return runPersistenceOp(async () => {
      await this.db.transaction(
        'rw',
        [this.db.categories, this.db.activities, this.db.focusSessions],
        async () => {
          const existing = await this.db.categories.get(id)
          if (!existing) {
            throw new MomentumDataError('NOT_FOUND', `Category "${id}" was not found.`)
          }

          if (existing.isDefault) {
            throw new MomentumDataError(
              'REFERENTIAL_INTEGRITY',
              'Protected default categories cannot be deleted.',
            )
          }

          const [linkedActivitiesCount, linkedSessionsCount] = await Promise.all([
            this.db.activities.where('categoryId').equals(id).count(),
            this.db.focusSessions.where('categoryId').equals(id).count(),
          ])

          const hasLinkedRecords = linkedActivitiesCount > 0 || linkedSessionsCount > 0
          if (hasLinkedRecords) {
            const targetId = options?.reassignToCategoryId
            if (!targetId) {
              throw new MomentumDataError(
                'REFERENTIAL_INTEGRITY',
                `Category "${id}" is referenced by existing records. Provide reassignToCategoryId or archive it.`,
              )
            }
            if (targetId === id) {
              throw new MomentumDataError(
                'VALIDATION_ERROR',
                'Cannot reassign records to the category being deleted.',
              )
            }
            const targetCategory = await this.db.categories.get(targetId)
            if (!targetCategory) {
              throw new MomentumDataError(
                'REFERENTIAL_INTEGRITY',
                `Reassignment category "${targetId}" does not exist.`,
              )
            }

            const now = trackingNow()
            await Promise.all([
              this.db.activities
                .where('categoryId')
                .equals(id)
                .modify({ categoryId: targetId, updatedAt: now }),
              this.db.focusSessions
                .where('categoryId')
                .equals(id)
                .modify({ categoryId: targetId, updatedAt: now }),
            ])
          }

          await this.db.categories.delete(id)
        },
      )
    }, 'WRITE_FAILED', `Failed to delete category "${id}"`)
  }
}

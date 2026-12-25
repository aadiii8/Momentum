import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Lock, Pencil, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBanner } from '@/components/ui/status-banner'
import type { Category, CategoryClassification } from '@/domain/models'
import { CategoryFormDialog } from '@/features/categories/CategoryFormDialog'
import { useCategories } from '@/features/categories/useCategories'

const CLASSIFICATION_LABEL: Record<CategoryClassification, string> = {
  productive: 'Productive',
  neutral: 'Neutral',
  break: 'Break',
}

const CLASSIFICATION_VARIANT: Record<
  CategoryClassification,
  'default' | 'secondary' | 'outline'
> = {
  productive: 'default',
  neutral: 'secondary',
  break: 'outline',
}

/** Rize-inspired Categories management table separating custom and protected default categories. */
export function CategoriesPage() {
  const {
    allCategories,
    defaultCategories,
    activeCustomCategories,
    archivedCustomCategories,
    usageCounts,
    isLoading,
    isSubmitting,
    error,
    successMessage,
    createCategory,
    updateCategory,
    archiveCategory,
    restoreCategory,
    deleteCategory,
  } = useCategories()

  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editingCategory, setEditingCategory] = useState<Category | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<Category | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null)
  const [reassignTargetId, setReassignTargetId] = useState<string>('')

  const deleteUsage = useMemo(() => {
    if (!deleteTarget) {
      return { activitiesCount: 0, focusSessionsCount: 0 }
    }
    return usageCounts[deleteTarget.id] ?? { activitiesCount: 0, focusSessionsCount: 0 }
  }, [deleteTarget, usageCounts])

  const hasLinkedRecords =
    deleteUsage.activitiesCount > 0 || deleteUsage.focusSessionsCount > 0

  const reassignmentOptions = useMemo(() => {
    if (!deleteTarget) {
      return []
    }
    return allCategories.filter((cat) => !cat.isArchived && cat.id !== deleteTarget.id)
  }, [allCategories, deleteTarget])

  function openCreateDialog() {
    setFormMode('create')
    setEditingCategory(null)
    setFormOpen(true)
  }

  function openEditDialog(category: Category) {
    setFormMode('edit')
    setEditingCategory(category)
    setFormOpen(true)
  }

  function openDeleteDialog(category: Category) {
    setDeleteTarget(category)
    const fallback = allCategories.find((cat) => !cat.isArchived && cat.id !== category.id)
    setReassignTargetId(fallback?.id ?? '')
  }

  async function handleFormSubmit(values: {
    name: string
    color: string
    classification: CategoryClassification
  }) {
    if (formMode === 'create') {
      await createCategory(values)
    } else if (editingCategory) {
      await updateCategory(editingCategory.id, values)
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) {
      return
    }
    await archiveCategory(archiveTarget.id)
    setArchiveTarget(null)
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) {
      return
    }
    await deleteCategory(deleteTarget.id, hasLinkedRecords ? reassignTargetId : undefined)
    setDeleteTarget(null)
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[16px] font-semibold tracking-tight">Categories</h1>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Manage custom labels and productivity classifications.
          </p>
        </div>
        <Button type="button" size="sm" onClick={openCreateDialog} disabled={isLoading}>
          <Plus className="h-3.5 w-3.5" />
          New Category
        </Button>
      </div>

      {error ? <StatusBanner variant="error" message={error} /> : null}
      {successMessage ? <StatusBanner variant="success" message={successMessage} /> : null}

      {isLoading ? (
        <div className="rounded-[6px] border border-border bg-card px-4 py-6 text-[13px] text-muted-foreground">
          Loading categories...
        </div>
      ) : (
        <div className="space-y-5">
          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Custom Categories</h2>
                <p className="text-[12px] text-muted-foreground">
                  Create, edit, archive, or remove custom categories.
                </p>
              </div>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {activeCustomCategories.length} active
              </span>
            </div>

            {activeCustomCategories.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-3 px-4 py-5 sm:flex-row sm:items-center">
                <div>
                  <p className="text-[13px] font-medium">No custom categories yet</p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    Add categories for specific projects, study topics, or routines.
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={openCreateDialog}>
                  <Plus className="h-3.5 w-3.5" />
                  Create Category
                </Button>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {activeCustomCategories.map((category) => {
                  const usage = usageCounts[category.id]
                  const totalRefs =
                    (usage?.activitiesCount ?? 0) + (usage?.focusSessionsCount ?? 0)
                  return (
                    <li
                      key={category.id}
                      className="flex flex-col justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-center"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: category.color }}
                          aria-hidden="true"
                        />
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="truncate text-[13px] font-medium">{category.name}</span>
                          <Badge variant={CLASSIFICATION_VARIANT[category.classification]}>
                            {CLASSIFICATION_LABEL[category.classification]}
                          </Badge>
                          {totalRefs > 0 ? (
                            <span className="text-[11px] tabular-nums text-muted-foreground">
                              Used by {totalRefs} saved {totalRefs === 1 ? 'record' : 'records'}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => openEditDialog(category)}
                          aria-label={`Edit ${category.name}`}
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setArchiveTarget(category)}
                          aria-label={`Archive ${category.name}`}
                        >
                          <Archive className="h-3 w-3" />
                          Archive
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          className="text-red-400 hover:text-red-300"
                          onClick={() => openDeleteDialog(category)}
                          aria-label={`Delete ${category.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          <div className="overflow-hidden rounded-[6px] border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 className="text-[13px] font-medium">Default Categories</h2>
                <p className="text-[12px] text-muted-foreground">
                  Protected built-in categories used for baseline classifications.
                </p>
              </div>
              <span className="text-[12px] tabular-nums text-muted-foreground">
                {defaultCategories.length} built-in
              </span>
            </div>

            <ul className="divide-y divide-border">
              {defaultCategories.map((category) => (
                <li
                  key={category.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: category.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[13px] font-medium">{category.name}</span>
                    <Badge variant={CLASSIFICATION_VARIANT[category.classification]}>
                      {CLASSIFICATION_LABEL[category.classification]}
                    </Badge>
                  </div>
                  <Badge variant="outline" className="gap-1 text-muted-foreground">
                    <Lock className="h-2.5 w-2.5" />
                    Protected
                  </Badge>
                </li>
              ))}
            </ul>
          </div>

          {archivedCustomCategories.length > 0 ? (
            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="border-b border-border px-4 py-3">
                <h2 className="text-[13px] font-medium">Archived Categories</h2>
                <p className="text-[12px] text-muted-foreground">
                  Archived categories stay on past records and can be restored anytime.
                </p>
              </div>

              <ul className="divide-y divide-border">
                {archivedCustomCategories.map((category) => (
                  <li
                    key={category.id}
                    className="flex flex-col justify-between gap-3 px-4 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full opacity-55"
                        style={{ backgroundColor: category.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[13px] font-medium text-muted-foreground">
                        {category.name}
                      </span>
                      <Badge variant="secondary">Archived</Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={isSubmitting}
                        onClick={() => void restoreCategory(category.id)}
                        aria-label={`Restore ${category.name}`}
                      >
                        <ArchiveRestore className="h-3 w-3" />
                        Restore
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="text-red-400 hover:text-red-300"
                        disabled={isSubmitting}
                        onClick={() => openDeleteDialog(category)}
                        aria-label={`Delete ${category.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}

      <CategoryFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        mode={formMode}
        initialCategory={editingCategory}
        existingCategories={allCategories}
        isSubmitting={isSubmitting}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={archiveTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setArchiveTarget(null)
          }
        }}
        title="Archive Category"
        description={
          archiveTarget
            ? `Archive "${archiveTarget.name}"? Existing history will stay intact, and you can restore it later.`
            : ''
        }
        confirmLabel="Archive"
        confirmVariant="default"
        isPending={isSubmitting}
        onConfirm={handleConfirmArchive}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
        title="Delete Category"
        description={
          deleteTarget
            ? hasLinkedRecords
              ? `"${deleteTarget.name}" is linked to ${deleteUsage.activitiesCount} ${
                  deleteUsage.activitiesCount === 1 ? 'activity' : 'activities'
                } and ${deleteUsage.focusSessionsCount} focus ${
                  deleteUsage.focusSessionsCount === 1 ? 'session' : 'sessions'
                }. Choose a replacement category before deleting.`
              : `Permanently delete "${deleteTarget.name}"? This cannot be undone.`
            : ''
        }
        confirmLabel={hasLinkedRecords ? 'Reassign & Delete' : 'Delete Category'}
        confirmDisabled={hasLinkedRecords && !reassignTargetId}
        isPending={isSubmitting}
        onConfirm={handleConfirmDelete}
      >
        {hasLinkedRecords ? (
          <div className="space-y-2">
            <Label htmlFor="reassign-category-select">Reassign linked records to</Label>
            <Select value={reassignTargetId} onValueChange={setReassignTargetId}>
              <SelectTrigger id="reassign-category-select">
                <SelectValue placeholder="Select replacement category" />
              </SelectTrigger>
              <SelectContent>
                {reassignmentOptions.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </ConfirmDialog>
    </section>
  )
}

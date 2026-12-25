import { desktop } from '@/services/desktop'
import { plan, type Progress } from '@/services/planner'
import Planner from '@/features/planner/Planner'
import { useMemo, useState } from 'react'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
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



/** Projects management view backed by existing Category records (zero DB migration needed). */
export function ProjectsPage() {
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

  const [opened,open]=useState<Category>()
  const [warning,warn]=useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editingProject, setEditingProject] = useState<Category | null>(null)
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
    setEditingProject(null)
    setFormOpen(true)
  }

  function openEditDialog(project: Category) {
    setFormMode('edit')
    setEditingProject(project)
    setFormOpen(true)
  }

  function openDeleteDialog(project: Category) {
    setDeleteTarget(project)
    const fallback = allCategories.find((cat) => !cat.isArchived && cat.id !== project.id)
    setReassignTargetId(fallback?.id ?? '')
  }

  async function handleFormSubmit(values: {
    name: string
    color: string
    classification: CategoryClassification
  }) {
    if (formMode === 'create') {
      await createCategory(values)
    } else if (editingProject) {
      await updateCategory(editingProject.id, values)
    }
    window.dispatchEvent(new Event('projects-updated'))
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) {
      return
    }
    await archiveCategory(archiveTarget.id)
    window.dispatchEvent(new Event('projects-updated'))
    setArchiveTarget(null)
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) {
      return
    }
    if(desktop){
      try{
        const counts=await plan<Progress[]>('report',{first:'1900-01-01',last:'2199-12-31'})
        if(counts.some(c=>c.project===deleteTarget.id)){
          warn('Archive this project to keep its task history.')
          setDeleteTarget(null)
          return
        }
      }catch{warn('Unable to check task history.');setDeleteTarget(null);return}
    }
    await deleteCategory(deleteTarget.id, hasLinkedRecords ? reassignTargetId : undefined)
    window.dispatchEvent(new Event('projects-updated'))
    setDeleteTarget(null)
  }

  if(opened)return <Planner project={opened} back={()=>open(undefined)}/>
  const allActiveProjects = [...activeCustomCategories, ...defaultCategories]

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h1 className="text-[18px] font-semibold tracking-tight">Projects</h1>
        </div>
        <Button type="button" size="sm" onClick={openCreateDialog} disabled={isLoading}>
          <Plus className="h-3.5 w-3.5" />
          New Project
        </Button>
      </div>

      {warning&&<p role="alert">{warning}</p>}
      {error ? <StatusBanner variant="error" message={error} /> : null}
      {successMessage ? <StatusBanner variant="success" message={successMessage} /> : null}

      {isLoading ? (
        <div aria-busy="true"/>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[500px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground [&_th]:font-medium">
                  <th className="px-2 py-3">Project</th>
                  <th className="px-2 py-3">Classification</th>
                  <th className="px-2 py-3">Manual records</th>
                  
                  <th className="px-2 py-3 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {allActiveProjects.map((project) => {
                  const usage = usageCounts[project.id]
                  const totalRefs =
                    (usage?.activitiesCount ?? 0) + (usage?.focusSessionsCount ?? 0)
                  return (
                    <tr key={project.id} className="transition-colors hover:bg-white/[0.015]">
                      <td className="px-2 py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: project.color }}
                            aria-hidden="true"
                          />
                          {desktop?<button className="project-link" onClick={()=>open(project)}>{project.name}</button>:<span>{project.name}</span>}
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <span className="text-muted-foreground">{CLASSIFICATION_LABEL[project.classification]}</span>
                      </td>
                      <td className="px-2 py-3 text-[12px] tabular-nums text-muted-foreground">
                        {totalRefs}
                      </td>
                      <td className="px-2 py-3 text-right">
                        {project.isDefault ? (
                          <span className="text-[11px] text-muted-foreground">Default</span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => openEditDialog(project)}
                              aria-label={`Edit ${project.name}`}
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setArchiveTarget(project)}
                              aria-label={`Archive ${project.name}`}
                            >
                              <Archive className="h-3 w-3" />
                              Archive
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              className="text-red-400 hover:text-red-300"
                              onClick={() => openDeleteDialog(project)}
                              aria-label={`Delete ${project.name}`}
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {archivedCustomCategories.length > 0 ? (
            <div className="overflow-hidden rounded-[6px] border border-border bg-card">
              <div className="border-b border-border px-2 py-3">
                <h2 className="text-[13px] font-medium">Archived Projects</h2>
              </div>
              <ul className="divide-y divide-border">
                {archivedCustomCategories.map((project) => (
                  <li
                    key={project.id}
                    className="flex items-center justify-between gap-3 px-2 py-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full opacity-55"
                        style={{ backgroundColor: project.color }}
                      />
                      <span className="truncate text-[13px] font-medium text-muted-foreground">
                        {desktop?<button onClick={()=>open(project)}>{project.name}</button>:project.name}
                      </span>
                      <Badge variant="secondary">Archived</Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        disabled={isSubmitting}
                        onClick={() => void restoreCategory(project.id).then(()=>window.dispatchEvent(new Event('projects-updated')))}
                        aria-label={`Restore ${project.name}`}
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
                        onClick={() => openDeleteDialog(project)}
                        aria-label={`Delete ${project.name}`}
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
        initialCategory={editingProject}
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
        title="Archive Project"
        description={
          archiveTarget
            ? `Archive "${archiveTarget.name}"? Existing history stays intact, and you can restore it anytime.`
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
        title="Delete Project"
        description={
          deleteTarget
            ? hasLinkedRecords
              ? `"${deleteTarget.name}" is linked to ${deleteUsage.activitiesCount} ${
                  deleteUsage.activitiesCount === 1 ? 'activity' : 'activities'
                } and ${deleteUsage.focusSessionsCount} focus ${
                  deleteUsage.focusSessionsCount === 1 ? 'session' : 'sessions'
                }. Choose a replacement project before deleting.`
              : `Permanently delete "${deleteTarget.name}"? This cannot be undone.`
            : ''
        }
        confirmLabel={hasLinkedRecords ? 'Reassign & Delete' : 'Delete Project'}
        confirmDisabled={hasLinkedRecords && !reassignTargetId}
        isPending={isSubmitting}
        onConfirm={handleConfirmDelete}
      >
        {hasLinkedRecords ? (
          <div className="space-y-2">
            <Label htmlFor="reassign-project-select">Reassign linked records to</Label>
            <Select value={reassignTargetId} onValueChange={setReassignTargetId}>
              <SelectTrigger id="reassign-project-select">
                <SelectValue placeholder="Select replacement project" />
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

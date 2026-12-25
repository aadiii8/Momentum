import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { StatusBanner } from '@/components/ui/status-banner'
import { CATEGORY_COLOR_PALETTE } from '@/domain/defaults'
import type { Category, CategoryClassification } from '@/domain/models'
import { validateCategoryFormInput } from '@/domain/validation'
import { cn } from '@/lib/utils'

interface CategoryFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit'
  initialCategory?: Category | null
  existingCategories: readonly Category[]
  isSubmitting: boolean
  onSubmit: (values: {
    name: string
    color: string
    classification: CategoryClassification
  }) => Promise<void>
}

const DEFAULT_COLOR = CATEGORY_COLOR_PALETTE[0]?.value ?? '#3b82f6'

export function CategoryFormDialog({
  open,
  onOpenChange,
  mode,
  initialCategory,
  existingCategories,
  isSubmitting,
  onSubmit,
}: CategoryFormDialogProps) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(DEFAULT_COLOR)
  const [classification, setClassification] = useState<CategoryClassification>('productive')
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    if (mode === 'edit' && initialCategory) {
      setName(initialCategory.name)
      setColor(initialCategory.color)
      setClassification(initialCategory.classification)
    } else {
      setName('')
      setColor(DEFAULT_COLOR)
      setClassification('productive')
    }
    setFormError(null)
  }, [open, mode, initialCategory])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validationError = validateCategoryFormInput(
      name,
      existingCategories,
      mode === 'edit' ? initialCategory?.id : undefined,
    )
    if (validationError) {
      setFormError(validationError)
      return
    }

    setFormError(null)
    try {
      await onSubmit({
        name: name.trim(),
        color,
        classification,
      })
      onOpenChange(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save category.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === 'create' ? 'Create Custom Category' : 'Edit Custom Category'}
          </DialogTitle>
          <DialogDescription>
            {mode === 'create'
              ? 'Add a category and set how it counts toward productive or break time.'
              : 'Update this custom category name, classification, or accent color.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError ? <StatusBanner variant="error" message={formError} /> : null}

          <div className="space-y-2">
            <Label htmlFor="category-name-input">Category name</Label>
            <Input
              id="category-name-input"
              value={name}
              onChange={(e) => {
                setName(e.target.value)
                if (formError) {
                  setFormError(null)
                }
              }}
              placeholder="e.g., Deep Work, Design, Reading"
              maxLength={40}
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="category-classification-select">Productivity classification</Label>
            <Select
              value={classification}
              onValueChange={(value) => setClassification(value as CategoryClassification)}
            >
              <SelectTrigger id="category-classification-select">
                <SelectValue placeholder="Select classification" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="productive">Productive</SelectItem>
                <SelectItem value="neutral">Neutral</SelectItem>
                <SelectItem value="break">Break</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Color accent</Label>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Category color">
              {CATEGORY_COLOR_PALETTE.map((option) => {
                const isSelected = color === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={option.label}
                    onClick={() => setColor(option.value)}
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-md border transition-colors',
                      isSelected
                        ? 'border-foreground ring-2 ring-ring/50'
                        : 'border-border hover:border-foreground/50',
                    )}
                  >
                    <span
                      className="h-4 w-4 rounded-full"
                      style={{ backgroundColor: option.value }}
                    />
                  </button>
                )
              })}
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Create Category'
                  : 'Save Changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

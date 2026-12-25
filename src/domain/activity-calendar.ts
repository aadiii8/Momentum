import { applicationOf } from '@/domain/desktop'
import { appName, type Span } from '@/domain/recorded-time'
import type { Activity } from '@/domain/models'

export const hourMs = 3600000

export interface CalendarItem {
  label: string
  icon?: string
  activity?: Activity
  color?: string
  ms: number
}

export interface CalendarBlock {
  start: number
  end: number
  total: number
  items: CalendarItem[]
}

// Group only for display. Gaps occupy calendar space but never count as tracked time.
export function calendarBlocks(spans: Span[], automatic: boolean, hourHeight: number) {
  const blocks: CalendarBlock[] = []
  const minimum = 26 * hourMs / hourHeight
  let entries = new Map<string, CalendarItem>()
  for (const span of spans) {
    const { start, end, auto, activity, focus, project } = span
    if (automatic ? !auto : !activity && !focus) continue

    let block = blocks.at(-1)
    const gap = automatic ? 5 * 60000 : 0
    if (!block || (start > block.end + gap && start >= block.start + minimum) ||
        (!automatic && start === block.end && start >= block.start + minimum &&
         (block.items[0]?.activity !== activity || block.items[0]?.label !== span.title))) {
      block = { start, end, total: 0, items: [] }
      blocks.push(block)
      entries = new Map()
    }
    block.end = end
    block.total += end - start
    const icon = automatic && auto ? applicationOf(auto) : undefined
    const label = automatic && auto ? (icon ? appName(icon) : auto.name) : span.title
    const key = automatic ? icon! : focus ? 'focus:' + label : activity!.id
    let item = entries.get(key)
    if (!item) {
      item = { label, icon, activity: automatic || focus ? undefined : activity, color: project?.color, ms: 0 }
      entries.set(key, item)
      block.items.push(item)
    }
    item.ms += end - start
  }
  for (const block of blocks) block.items.sort((a,b) => b.ms - a.ms)
  return blocks
}

import { z } from 'zod'
import { domainOf } from './domain-name'

export const appOrigin = 'http://localhost:4173'
export const batchSize = 100
export const approvalMs = 90_000
export const sessionMs = 15 * 60_000
const timestamp = z.int().positive().max(8_640_000_000_000_000)
const interval = z.strictObject({
  version: z.literal(1),
  source: z.literal('browser'),
  producerId: z.uuid(),
  intervalId: z.uuid(),
  domain: z.string().min(1).max(253).refine(value => domainOf('https://' + value) === value),
  startedAt: timestamp,
  endedAt: timestamp,
  durationMs: timestamp,
}).refine(row => row.endedAt - row.startedAt === row.durationMs)

const base = { version: z.literal(1), token: z.uuid() }
export const requestSchema = z.discriminatedUnion('op', [
  z.strictObject({ ...base, op: z.literal('pair') }),
  z.strictObject({ ...base, op: z.literal('pull') }),
  z.strictObject({ ...base, op: z.literal('ack'), receipt: z.uuid() }),
  z.strictObject({ ...base, op: z.literal('disconnect') }),
])
export type Request = z.infer<typeof requestSchema>

export const batchSchema = z.strictObject({
  version: z.literal(1),
  status: z.literal('batch'),
  receipt: z.uuid(),
  rows: z.array(interval).min(1).max(batchSize),
}).refine(({ rows }) => {
  const producer = rows[0]?.producerId
  return new Set(rows.map(r => r.intervalId)).size === rows.length &&
    rows.every((r, i) => r.producerId === producer && r.startedAt >= (rows[i - 1]?.endedAt ?? 0))
})
export type Batch = z.infer<typeof batchSchema>
export const responseSchema = z.union([batchSchema, z.strictObject({
  version: z.literal(1),
  status: z.enum(['pending', 'empty', 'acked', 'denied', 'busy', 'disconnected']),
})])
export type Response = z.infer<typeof responseSchema>

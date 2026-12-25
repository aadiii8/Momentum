export type MomentumDataErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'DUPLICATE_ID'
  | 'DUPLICATE_NAME'
  | 'ACTIVE_TIMER_CONFLICT'
  | 'REFERENTIAL_INTEGRITY'
  | 'STORAGE_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'DATABASE_INIT_FAILED'
  | 'WRITE_FAILED'

/** Typed error raised by the domain validation and persistence layers. */
export class MomentumDataError extends Error {
  readonly code: MomentumDataErrorCode
  override readonly cause?: unknown

  constructor(code: MomentumDataErrorCode, message: string, cause?: unknown) {
    super(message)
    this.name = 'MomentumDataError'
    this.code = code
    if (cause !== undefined) {
      this.cause = cause
    }
  }
}

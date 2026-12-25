import { MomentumDataError, type MomentumDataErrorCode } from '@/domain/errors'

function isNamedError(error: unknown, name: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === name
  )
}

/** Converts Dexie/IndexedDB exceptions into structured MomentumDataError instances. */
export function mapPersistenceError(
  error: unknown,
  fallbackCode: MomentumDataErrorCode,
  contextMessage: string,
): MomentumDataError {
  if (error instanceof MomentumDataError) {
    return error
  }

  if (isNamedError(error, 'QuotaExceededError')) {
    return new MomentumDataError(
      'QUOTA_EXCEEDED',
      `${contextMessage}: Browser storage quota exceeded.`,
      error,
    )
  }

  if (isNamedError(error, 'ConstraintError')) {
    return new MomentumDataError(
      'DUPLICATE_ID',
      `${contextMessage}: Record violates a unique constraint.`,
      error,
    )
  }

  if (isNamedError(error, 'OpenFailedError') || isNamedError(error, 'MissingAPIError')) {
    return new MomentumDataError(
      'DATABASE_INIT_FAILED',
      `${contextMessage}: IndexedDB failed to open.`,
      error,
    )
  }

  return new MomentumDataError(fallbackCode, contextMessage, error)
}

/** Executes a persistence operation and guarantees typed error propagation. */
export async function runPersistenceOp<T>(
  operation: () => Promise<T>,
  fallbackCode: MomentumDataErrorCode,
  contextMessage: string,
): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    throw mapPersistenceError(error, fallbackCode, contextMessage)
  }
}

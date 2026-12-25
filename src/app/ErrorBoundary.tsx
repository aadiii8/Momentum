import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string | null
}

/** Top-level error boundary preventing unrecoverable blank screens on runtime faults. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    }
  }

  override componentDidCatch(_error: Error, _errorInfo: ErrorInfo): void {
    // Error details remain local; no external telemetry is configured in V1.
  }

  private handleReload = (): void => {
    window.location.reload()
  }

  private handleResetBoundary = (): void => {
    this.setState({ hasError: false, errorMessage: null })
  }

  override render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground"
      >
        <div className="w-full max-w-md space-y-4 rounded-[6px] border border-border bg-card p-5">
          <div className="space-y-1">
            <h1 className="text-[15px] font-semibold tracking-tight">Something went wrong</h1>
            <p className="text-[12px] text-muted-foreground">
              Momentum encountered an unexpected error. Your local IndexedDB data remains intact.
            </p>
          </div>
          {this.state.errorMessage ? (
            <div className="rounded-[5px] border border-destructive/40 bg-destructive/10 px-3 py-2 font-mono text-[12px] text-destructive-foreground">
              {this.state.errorMessage}
            </div>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={this.handleResetBoundary}>
              Try Again
            </Button>
            <Button type="button" size="sm" onClick={this.handleReload}>
              Reload App
            </Button>
          </div>
        </div>
      </div>
    )
  }
}

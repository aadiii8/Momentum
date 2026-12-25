import { AppRouter } from '@/app/AppRouter'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { RepositoryProvider } from '@/app/RepositoryContext'
import type { MomentumRepositories } from '@/repositories'

interface AppProps {
  repositories?: MomentumRepositories
}

export function App({ repositories }: AppProps) {
  return (
    <ErrorBoundary>
      <RepositoryProvider repositories={repositories}>
        <AppRouter />
      </RepositoryProvider>
    </ErrorBoundary>
  )
}

import { Component, type ErrorInfo, type ReactNode } from 'react'
import { GlassButton } from '@/components/liquid-glass/glass-button'

interface RouteErrorBoundaryProps {
  children: ReactNode
  /** Changing this clears a previous error when the user navigates to another route. */
  resetKey?: string
  onGoHome: () => void
}

interface RouteErrorBoundaryState {
  error: Error | null
}

/** Keeps a crashed route from taking down the whole app. */
export class RouteErrorBoundary extends Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): RouteErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('CampusSwap route error:', error, info.componentStack)
  }

  componentDidUpdate(previous: RouteErrorBoundaryProps): void {
    if (previous.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null })
    }
  }

  private reset = (): void => this.setState({ error: null })

  private goHome = (): void => {
    this.reset()
    this.props.onGoHome()
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children

    return (
      <main className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-4 overflow-x-clip px-3.5 pt-2 pb-28 sm:px-5">
        <section className="min-w-0 rounded-3xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-6 text-center shadow-[var(--cs-shadow-card)]">
          <h1 className="text-lg font-bold text-[var(--cs-ink)]">Something went wrong</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--cs-ink-muted)]">
            This screen could not be displayed. You can try again or return to the home screen.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <GlassButton onClick={this.reset}>Try again</GlassButton>
            <GlassButton material="clear" onClick={this.goHome}>Go Home</GlassButton>
          </div>
        </section>
      </main>
    )
  }
}

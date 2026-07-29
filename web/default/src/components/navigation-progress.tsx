import { useEffect, useRef } from 'react'
import { useRouterState } from '@tanstack/react-router'
import LoadingBar, { type LoadingBarRef } from 'react-top-loading-bar'

export function NavigationProgress() {
  const ref = useRef<LoadingBarRef>(null)
  const state = useRouterState()

  useEffect(() => {
    let startTimer: number | undefined

    if (state.status === 'pending') {
      startTimer = window.setTimeout(() => {
        ref.current?.continuousStart()
      }, 160)
    } else {
      if (startTimer) {
        window.clearTimeout(startTimer)
      }
      ref.current?.complete()
    }

    return () => {
      if (startTimer) {
        window.clearTimeout(startTimer)
      }
    }
  }, [state.status])

  return (
    <LoadingBar
      color='var(--muted-foreground)'
      ref={ref}
      shadow={true}
      height={2}
    />
  )
}

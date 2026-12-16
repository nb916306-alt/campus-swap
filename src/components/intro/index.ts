import { lazy } from 'react'

/** Loaded only when the intro is actually shown, so it never ships in the initial bundle. */
export const IntroSplash = lazy(() => import('./IntroSplash'))

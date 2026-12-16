import { motion, useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'

const SESSION_KEY = 'campusswap-intro-shown'
// 2.15s of motion + the 0.25s exit fade below = 2.4s total.
const FULL_MS = 2150
const MIN_MS = 1600
const MAX_MS = 3000
const TAGLINE = 'Your Campus. Your Community. Your Marketplace.'

// Geometry copied from the final public/logo/campusswap-symbol.svg — never redraw it here.
const ARROW_A_BAND = 'M 178.5 200.1 A 88 88 0 1 1 178.5 55.9 L 164.7 75.6 A 64 64 0 1 0 164.7 180.4 Z'
const ARROW_A_HEAD = 'M 184 46 L 148 52 L 170 79 Z'
const ARROW_B_BAND = 'M 156.7 87.0 A 50 50 0 1 1 156.7 169.0 L 147.5 155.9 A 34 34 0 1 0 147.5 100.1 Z'
const ARROW_B_HEAD = 'M 181 206 L 143 202 L 165 174 Z'

function LogoMark({ animate = false, reduce = false }: { animate?: boolean; reduce?: boolean }) {
  const enter = { opacity: 0, x: 0, y: 0, rotate: 0 }
  const atRest = { opacity: 1, x: 0, y: 0, rotate: 0 }
  const spring = { type: 'spring' as const, stiffness: 170, damping: 18, mass: 0.7 }

  return (
    <svg viewBox="0 0 256 256" className="size-full" role="img" aria-label="CampusSwap">
      <defs>
        <linearGradient id="cs-intro-gradient" gradientUnits="userSpaceOnUse" x1="32" y1="32" x2="224" y2="224">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#E85D3F" />
        </linearGradient>
      </defs>
      <motion.g
        id="arrow-a"
        fill="url(#cs-intro-gradient)"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        initial={animate && !reduce ? { ...enter, x: -46, y: 38, rotate: -60 } : atRest}
        animate={atRest}
        transition={animate && !reduce ? { ...spring, delay: 0.12 } : { duration: 0 }}
      >
        <path d={ARROW_A_BAND} />
        <path d={ARROW_A_HEAD} />
      </motion.g>
      <motion.g
        id="arrow-b"
        fill="url(#cs-intro-gradient)"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        initial={animate && !reduce ? { ...enter, x: 46, y: -38, rotate: 60 } : atRest}
        animate={atRest}
        transition={animate && !reduce ? { ...spring, delay: 0.24 } : { duration: 0 }}
      >
        <path d={ARROW_B_BAND} />
        <path d={ARROW_B_HEAD} />
      </motion.g>
    </svg>
  )
}

function Wordmark({ dark }: { dark: boolean }) {
  return (
    <div className="flex items-baseline justify-center text-[clamp(26px,8vw,42px)] font-bold tracking-[-0.03em]">
      <span className={dark ? 'text-[#F3F1ED]' : 'text-[#171615]'}>Campus</span>
      <span className="text-[#E85D3F]">Swap</span>
    </div>
  )
}

/** Intro splash. Supabase's session check runs in AuthProvider behind it. */
export default function IntroSplash({ onDone }: { onDone: () => void }) {
  const { loading } = useAuth()
  const { resolvedTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  const reduce = useReducedMotion() ?? false
  const started = useRef(Date.now())
  const done = useRef(false)
  const timer = useRef<number | null>(null)
  const [skipped, setSkipped] = useState(false)

  const finish = useCallback(() => {
    if (done.current) return
    done.current = true
    try {
      window.sessionStorage.setItem(SESSION_KEY, '1')
    } catch {
      /* sessionStorage unavailable: intro simply shows again next launch */
    }
    if (timer.current !== null) window.clearTimeout(timer.current)
    onDone()
  }, [onDone])

  useEffect(() => {
    // 2.15s of motion + 0.25s exit = 2.4s, comfortably above the 1.6s floor.
    // Reduced motion is only the 300ms fade itself, so it has no pre-exit wait.
    const target = skipped ? 0 : reduce ? 0 : Math.max(MIN_MS, FULL_MS)
    const check = () => {
      const elapsed = Date.now() - started.current
      if (elapsed >= MAX_MS || (!loading && elapsed >= target)) {
        finish()
        return
      }
      timer.current = window.setTimeout(check, 60)
    }
    check()
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [loading, reduce, skipped, finish])

  const surface = {
    backgroundColor: dark ? '#0D0E11' : '#F7F5F2',
    backgroundImage: dark
      ? 'radial-gradient(circle at 82% 18%, rgba(232,93,63,0.22), transparent 46%), radial-gradient(circle at 18% 84%, rgba(79,70,229,0.26), transparent 50%)'
      : 'radial-gradient(circle at 82% 18%, rgba(232,93,63,0.18), transparent 46%), radial-gradient(circle at 18% 84%, rgba(79,70,229,0.16), transparent 50%)',
  }

  const enter = { opacity: 0, y: reduce ? 0 : 12 }

  if (reduce) {
    return (
      <motion.div
        className="fixed inset-0 z-[9999] flex touch-manipulation items-center justify-center overflow-hidden px-5"
        style={surface}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
        onPointerDown={() => setSkipped(true)}
        role="status"
        aria-label="Opening CampusSwap"
      >
        <div className="flex w-full max-w-[340px] flex-col items-center">
          <div className="size-[140px] max-w-[40vw]"><LogoMark reduce /></div>
          <div className="mt-5"><Wordmark dark={dark} /></div>
          <p className="mt-2 text-center text-[12px] font-medium text-[var(--cs-ink-muted)]">{TAGLINE}</p>
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div
      className="fixed inset-0 z-[9999] flex touch-manipulation items-center justify-center overflow-hidden px-5"
      style={surface}
      initial={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      onPointerDown={() => setSkipped(true)}
      role="status"
      aria-label="Opening CampusSwap"
    >
      <div className="relative flex w-full max-w-[340px] flex-col items-center">
        <motion.div
          className="relative size-[152px] max-w-[42vw]"
          initial={{ scale: 1 }}
          animate={{ scale: [1, 1, 1.04, 1] }}
          transition={{ times: [0, 0.62, 0.72, 0.84], duration: FULL_MS / 1000 }}
        >
          <LogoMark animate />
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
            initial={{ opacity: 0, x: '-120%' }}
            animate={{ opacity: [0, 0.85, 0], x: ['-120%', '120%', '120%'] }}
            transition={{ times: [0, 0.5, 1], duration: 0.55, delay: 0.95, ease: 'easeInOut' }}
            style={{
              WebkitMaskImage: 'radial-gradient(circle at center, #000 54%, transparent 72%)',
              maskImage: 'radial-gradient(circle at center, #000 54%, transparent 72%)',
              background: 'linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.85) 50%, transparent 80%)',
            }}
          />
        </motion.div>

        <motion.div
          className="mt-6"
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 1.25 }}
        >
          <Wordmark dark={dark} />
        </motion.div>
        <motion.p
          className="mt-2 max-w-[300px] text-center text-[12px] font-medium text-[var(--cs-ink-muted)]"
          initial={enter}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 1.62 }}
        >
          {TAGLINE}
        </motion.p>
        <p className="mt-10 text-[10px] text-[var(--cs-ink-muted)] opacity-70">Tap to skip</p>
      </div>
    </motion.div>
  )
}

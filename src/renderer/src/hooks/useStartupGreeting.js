import { useState, useEffect, useRef, useCallback } from 'react'
import { getGreetingForTime, getTimePeriod } from '../utils/greeting.js'

const STARTUP_GREETING_DELAY_MS = 250
const PERIOD_CHECK_INTERVAL_MS = 30000

/**
 * useStartupGreeting
 *
 * Coordinates Milu's compact Time-of-Day Greeting pill across all 3 lifecycle triggers:
 * 1. App startup / boot (~250ms post-mount so cold paint is never delayed).
 * 2. Laptop wake from sleep / screen unlock (via main-process powerMonitor IPC).
 * 3. Live time-of-day period transitions (30s interval checking Morning/Afternoon/Evening/Night).
 *
 * Preserves Milu's exact compact greeting + companion eye-closing/wave sequence (~3800ms total),
 * never steals focus, and never interrupts the expanded dock.
 */
export function useStartupGreeting({ onComplete, isNavigationOpenRef } = {}) {
  const [greetingPhase, setGreetingPhase] = useState('IDLE')
  const [greetingText, setGreetingText] = useState('')
  const [greetingPeriod, setGreetingPeriod] = useState(() => getTimePeriod().period)
  const [isGreetingActive, setIsGreetingActive] = useState(false)
  const [showGreetingText, setShowGreetingText] = useState(false)
  const [isGreetingExiting, setIsGreetingExiting] = useState(false)
  const [isGreetingWider, setIsGreetingWider] = useState(false)
  const [isWaving, setIsWaving] = useState(false)
  const [hasGreetingCompleted, setHasGreetingCompleted] = useState(false)

  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  const timersRef = useRef([])
  const greetingPhaseRef = useRef('IDLE')
  const isRunningRef = useRef(false)
  const hasGreetingCompletedRef = useRef(false)
  const lastGreetedPeriodRef = useRef(null)

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
  }, [])

  const runSequence = useCallback(
    (options = {}) => {
      clearAllTimers()
      isRunningRef.current = true

      const { period, greeting } = getTimePeriod(options.dateOrTime)
      const text = options.text || greeting
      setGreetingPeriod(period)
      setGreetingText(text)
      lastGreetedPeriodRef.current = period

      setIsGreetingActive(true)
      setIsGreetingWider(true)
      setShowGreetingText(true)
      setIsGreetingExiting(false)
      setIsWaving(false)
      setGreetingPhase('GREETING')
      greetingPhaseRef.current = 'GREETING'

      // Smoothly fade out greeting text at 2000ms
      const t1 = setTimeout(() => {
        setGreetingPhase('FADING')
        greetingPhaseRef.current = 'FADING'
        setIsGreetingExiting(true)
      }, 2000)
      timersRef.current.push(t1)

      // Restore companion eyes & standard compact width at 2200ms
      const t2 = setTimeout(() => {
        setShowGreetingText(false)
        setIsGreetingExiting(false)
        setIsGreetingWider(false)
        setGreetingPhase('RESTORE_EYES')
        greetingPhaseRef.current = 'RESTORE_EYES'
      }, 2200)
      timersRef.current.push(t2)

      // Perform companion eye-closing + palm wave at 2350ms
      const t3 = setTimeout(() => {
        setGreetingPhase('WAVING')
        greetingPhaseRef.current = 'WAVING'
        setIsWaving(true)
      }, 2350)
      timersRef.current.push(t3)

      // Complete sequence cleanly at 3800ms
      const t4 = setTimeout(() => {
        setIsWaving(false)
        setIsGreetingWider(false)
        setIsGreetingActive(false)
        setGreetingPhase('DONE')
        greetingPhaseRef.current = 'DONE'
        hasGreetingCompletedRef.current = true
        setHasGreetingCompleted(true)
        isRunningRef.current = false
        onCompleteRef.current?.()
      }, 3800)
      timersRef.current.push(t4)
    },
    [clearAllTimers]
  )

  // Trigger A: Initial startup trigger (~250ms after mount so cold paint stays instant)
  // Trigger B: Main-process wake / unlock IPC ('island:show-greeting')
  useEffect(() => {
    let canceled = false

    const startupTimer = setTimeout(async () => {
      if (canceled || isRunningRef.current) return
      if (isNavigationOpenRef?.current) {
        lastGreetedPeriodRef.current = getTimePeriod().period
        hasGreetingCompletedRef.current = true
        setHasGreetingCompleted(true)
        return
      }
      try {
        const claim = await window.api?.greeting?.claimStartupGreeting?.()
        if (!canceled) {
          if (claim?.shouldGreet) {
            runSequence({ reason: 'startup' })
          } else {
            lastGreetedPeriodRef.current = getTimePeriod().period
            hasGreetingCompletedRef.current = true
            setHasGreetingCompleted(true)
          }
        }
      } catch (err) {
        console.warn('[StartupGreeting] Error claiming startup greeting:', err)
        lastGreetedPeriodRef.current = getTimePeriod().period
        hasGreetingCompletedRef.current = true
        setHasGreetingCompleted(true)
      }
    }, STARTUP_GREETING_DELAY_MS)

    // Delayed startup greeting (e.g. if Milu launched while fullscreen was active, then exited fullscreen)
    const cleanupDelayed = window.api?.greeting?.onTriggerDelayed?.(async () => {
      if (canceled || isRunningRef.current || hasGreetingCompletedRef.current) return
      if (isNavigationOpenRef?.current) return
      if (window.__MILU_POMODORO_STATUS === 'running') return
      try {
        const claim = await window.api?.greeting?.claimStartupGreeting?.()
        if (!canceled && claim?.shouldGreet) {
          runSequence({ reason: 'startup-delayed' })
        }
      } catch (err) {
        console.warn('[StartupGreeting] Error claiming delayed greeting:', err)
      }
    })

    // Wake / Unlock greeting triggered from main-process powerMonitor
    const cleanupShowGreeting = window.api?.greeting?.onShowGreeting?.(async (payload) => {
      if (canceled || isRunningRef.current) return
      if (isNavigationOpenRef?.current) return
      if (window.__MILU_POMODORO_STATUS === 'running') return
      try {
        const canShow = await window.api?.greeting?.canShowGreeting?.()
        if (canShow === false || canceled || isNavigationOpenRef?.current) return
      } catch {}
      runSequence({ reason: payload?.reason || 'wake' })
    })

    return () => {
      canceled = true
      clearTimeout(startupTimer)
      cleanupDelayed?.()
      cleanupShowGreeting?.()
    }
  }, [runSequence, isNavigationOpenRef])

  // Trigger C: Lightweight 30s interval watching live time-of-day period transitions
  useEffect(() => {
    const interval = setInterval(async () => {
      if (!hasGreetingCompletedRef.current || isRunningRef.current) return
      if (isNavigationOpenRef?.current) return
      if (document.hidden) return
      if (window.__MILU_POMODORO_STATUS === 'running') return

      const { period } = getTimePeriod(new Date())
      if (lastGreetedPeriodRef.current === null) {
        lastGreetedPeriodRef.current = period
        return
      }
      if (period === lastGreetedPeriodRef.current) return

      try {
        const canShow = await window.api?.greeting?.canShowGreeting?.()
        if (canShow === false) return
      } catch {}

      if (!isNavigationOpenRef?.current && !isRunningRef.current) {
        runSequence({ reason: 'period-transition' })
      }
    }, PERIOD_CHECK_INTERVAL_MS)

    return () => clearInterval(interval)
  }, [runSequence, isNavigationOpenRef])

  // Cleanup active sequence timers on unmount
  useEffect(() => {
    return () => {
      clearAllTimers()
    }
  }, [clearAllTimers])

  // Expose inspection & testing hooks
  useEffect(() => {
    window.__MILU_TRIGGER_GREETING = (opts) => runSequence(opts)
    window.__MILU_GET_GREETING_STATE = () => ({
      phase: greetingPhaseRef.current,
      isGreetingActive,
      showGreetingText,
      isGreetingExiting,
      isWaving,
      isGreetingWider,
      hasGreetingCompleted,
      greetingText,
      greetingPeriod,
      lastGreetedPeriod: lastGreetedPeriodRef.current
    })
    window.__MILU_GET_GREETING_FOR_TIME = getGreetingForTime
    window.__MILU_GET_TIME_PERIOD = getTimePeriod
  }, [
    runSequence,
    isGreetingActive,
    showGreetingText,
    isGreetingExiting,
    isWaving,
    isGreetingWider,
    hasGreetingCompleted,
    greetingText,
    greetingPeriod
  ])

  return {
    greetingPhase,
    greetingText,
    greetingPeriod,
    isGreetingActive,
    showGreetingText,
    isGreetingExiting,
    isWaving,
    isGreetingWider,
    hasGreetingCompleted,
    runSequence
  }
}

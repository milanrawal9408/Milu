import { useState, useEffect, useRef, useCallback } from 'react'
import { getGreetingForTime } from '../utils/greeting.js'

/**
 * useStartupGreeting
 *
 * Coordinates the Milu compact startup greeting sequence:
 * 1. Milu launches in its normal compact idle state.
 * 2. The island smoothly widens horizontally to accommodate the greeting.
 * 3. The companion eyes and any hand are completely hidden.
 * 4. Display the time-based greeting in Borel, with the approved greeting background gradient.
 * 5. After approximately 2 seconds, smoothly fade out the greeting.
 * 6. Restore the companion's eyes.
 * 7. Perform the existing eye-closing and palm-only waving animation.
 * 8. When the wave finishes, return to the normal compact idle state.
 *
 * Important rules:
 * - Never show the greeting and companion simultaneously.
 * - Never show the hand during the greeting.
 * - The hand appears only during the wave phase.
 * - Do not expand the island vertically.
 * - Restore the original compact width after the sequence.
 * - If media is playing, show the Now Playing layout after the greeting and wave finish.
 * - Do not repeat the greeting on React re-renders or module switches.
 * - Preserve the existing time-based greeting logic and once-per-launch behaviour.
 */
export function useStartupGreeting({ onComplete } = {}) {
  const [greetingPhase, setGreetingPhase] = useState('IDLE')
  const [greetingText, setGreetingText] = useState('')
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

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout)
    timersRef.current = []
  }, [])

  const runSequence = useCallback(
    (options = {}) => {
      clearAllTimers()
      isRunningRef.current = true

      const text = options.text || getGreetingForTime(options.dateOrTime)
      setGreetingText(text)

      // Step 2, 3, 4:
      // - Island smoothly widens horizontally.
      // - Companion eyes and any hand are completely hidden.
      // - Display the time-based greeting in Borel with the approved greeting background gradient.
      setIsGreetingActive(true)
      setIsGreetingWider(true)
      setShowGreetingText(true)
      setIsGreetingExiting(false)
      setIsWaving(false)
      setGreetingPhase('GREETING')
      greetingPhaseRef.current = 'GREETING'

      // Step 5: After approximately 2 seconds (2000ms), smoothly fade out the greeting
      const t1 = setTimeout(() => {
        setGreetingPhase('FADING')
        greetingPhaseRef.current = 'FADING'
        setIsGreetingExiting(true)
      }, 2000)
      timersRef.current.push(t1)

      // Step 6: Restore the companion's eyes once greeting has faded out (T = 2250ms)
      const t2 = setTimeout(() => {
        setShowGreetingText(false)
        setIsGreetingExiting(false)
        setIsGreetingWider(false) // Smoothly restore standard idle pill width before and during wave animation
        setGreetingPhase('RESTORE_EYES')
        greetingPhaseRef.current = 'RESTORE_EYES'
      }, 2250)
      timersRef.current.push(t2)

      // Step 7: Perform the existing eye-closing and palm-only waving animation (T = 2500ms)
      const t3 = setTimeout(() => {
        setGreetingPhase('WAVING')
        greetingPhaseRef.current = 'WAVING'
        setIsWaving(true)
      }, 2500)
      timersRef.current.push(t3)

      // Step 8: When the wave finishes (wave is 1450ms, T = 2500 + 1450 = 3950ms):
      // - Return to normal compact idle state.
      // - Restore original compact width.
      const t4 = setTimeout(() => {
        setIsWaving(false)
        setIsGreetingWider(false)
        setIsGreetingActive(false)
        setGreetingPhase('DONE')
        greetingPhaseRef.current = 'DONE'
        setHasGreetingCompleted(true)
        isRunningRef.current = false
        onCompleteRef.current?.()
      }, 3950)
      timersRef.current.push(t4)
    },
    [clearAllTimers]
  )

  // Initial startup trigger: runs once when genuine application launches and renderer has settled
  useEffect(() => {
    let canceled = false

    const startupTimer = setTimeout(async () => {
      if (canceled || isRunningRef.current) return
      try {
        const claim = await window.api?.greeting?.claimStartupGreeting?.()
        if (!canceled) {
          if (claim?.shouldGreet) {
            runSequence()
          } else {
            setHasGreetingCompleted(true)
          }
        }
      } catch (err) {
        console.warn('[StartupGreeting] Error claiming startup greeting:', err)
        setHasGreetingCompleted(true)
      }
    }, 350)

    // Listen for delayed greeting trigger (e.g. if Milu launched while a fullscreen app was active, then exited fullscreen)
    const cleanupDelayed = window.api?.greeting?.onTriggerDelayed?.(async () => {
      if (canceled || isRunningRef.current || hasGreetingCompleted) return
      // Never interrupt if a Pomodoro session or timer is active
      if (window.__MILU_POMODORO_STATUS === 'running') return
      try {
        const claim = await window.api?.greeting?.claimStartupGreeting?.()
        if (!canceled && claim?.shouldGreet) {
          runSequence()
        }
      } catch (err) {
        console.warn('[StartupGreeting] Error claiming delayed greeting:', err)
      }
    })

    return () => {
      canceled = true
      clearTimeout(startupTimer)
      cleanupDelayed?.()
    }
  }, [runSequence])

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
      greetingText
    })
    window.__MILU_GET_GREETING_FOR_TIME = getGreetingForTime
  }, [
    runSequence,
    isGreetingActive,
    showGreetingText,
    isGreetingExiting,
    isWaving,
    isGreetingWider,
    hasGreetingCompleted,
    greetingText
  ])

  return {
    greetingPhase,
    greetingText,
    isGreetingActive,
    showGreetingText,
    isGreetingExiting,
    isWaving,
    isGreetingWider,
    hasGreetingCompleted,
    runSequence
  }
}

import { useState, useEffect, useRef, useCallback } from 'react'
import { getGreetingForTime } from '../utils/greeting.js'

/**
 * useStartupGreeting
 *
 * Coordinates the Milu startup greeting sequence:
 * 1. Compact initial mount.
 * 2. Island smoothly expands.
 * 3. Greeting appears prominently with minimal Apple "Hello" style typography.
 * 4. Brief reading dwell, then fades out.
 * 5. Island smoothly collapses back to compact.
 * 6. Companion's eyes gently shrink vertically (friendly closed-eye smile/blink).
 * 7. Small animated hand appears beside companion and performs a friendly wave.
 * 8. Hand disappears and eyes smoothly reopen to normal idle appearance.
 *
 * Runs once per actual application launch via Electron IPC.
 * Fully compatible with React 18 StrictMode and handles delayed triggers when fullscreen exits.
 */
export function useStartupGreeting({ onExpand, onCollapse, onComplete }) {
  const [greetingPhase, setGreetingPhase] = useState('IDLE')
  const [greetingText, setGreetingText] = useState('')
  const [isGreetingActive, setIsGreetingActive] = useState(false)
  const [isWaving, setIsWaving] = useState(false)

  const onExpandRef = useRef(onExpand)
  const onCollapseRef = useRef(onCollapse)
  const onCompleteRef = useRef(onComplete)
  onExpandRef.current = onExpand
  onCollapseRef.current = onCollapse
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
      setGreetingPhase('EXPANDING')
      greetingPhaseRef.current = 'EXPANDING'
      setIsGreetingActive(true)

      // Step 1: Smoothly expand the island (T = 0ms)
      onExpandRef.current?.()

      // Step 2: Show greeting with upward fade (after 250ms expansion, T = 250ms)
      const t1 = setTimeout(() => {
        setGreetingPhase('SHOWING')
        greetingPhaseRef.current = 'SHOWING'
      }, 250)
      timersRef.current.push(t1)

      // Step 3: Fade out greeting (after 1450ms reading hold, T = 1700ms)
      const t2 = setTimeout(() => {
        setGreetingPhase('FADING')
        greetingPhaseRef.current = 'FADING'
      }, 1700)
      timersRef.current.push(t2)

      // Step 4: Smoothly collapse the island back to compact (T = 1950ms)
      const t3 = setTimeout(() => {
        setGreetingPhase('COLLAPSING')
        greetingPhaseRef.current = 'COLLAPSING'
        onCollapseRef.current?.()
      }, 1950)
      timersRef.current.push(t3)

      // Step 5: Island back in compact mode; companion eyes shrink & hand appears and waves (T = 2200ms)
      const t4 = setTimeout(() => {
        setIsGreetingActive(false)
        setGreetingPhase('WAVING')
        greetingPhaseRef.current = 'WAVING'
        setIsWaving(true)
      }, 2200)
      timersRef.current.push(t4)

      // Step 6: Waving completed (1.45s wave); hand disappears, eyes reopen, resume normal idle (T = 3650ms)
      const t5 = setTimeout(() => {
        setIsWaving(false)
        setGreetingPhase('DONE')
        greetingPhaseRef.current = 'DONE'
        isRunningRef.current = false
        onCompleteRef.current?.()
      }, 3650)
      timersRef.current.push(t5)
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
        if (!canceled && claim?.shouldGreet) {
          runSequence()
        }
      } catch (err) {
        console.warn('[StartupGreeting] Error claiming startup greeting:', err)
      }
    }, 350)

    // Listen for delayed greeting trigger (e.g. if Milu launched while a fullscreen app was active, then exited fullscreen)
    const cleanupDelayed = window.api?.greeting?.onTriggerDelayed?.(async () => {
      if (canceled || isRunningRef.current) return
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
      isWaving,
      greetingText
    })
    window.__MILU_GET_GREETING_FOR_TIME = getGreetingForTime
  }, [runSequence, isGreetingActive, isWaving, greetingText])

  return {
    greetingPhase,
    greetingText,
    isGreetingActive,
    isWaving,
    runSequence
  }
}

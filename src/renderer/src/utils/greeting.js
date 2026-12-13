/**
 * Greeting utility for determining time-based periods and greetings from local system time.
 *
 * Schedule:
 * - 05:00 - 11:59 -> period: 'morning',   greeting: 'Good Morning'
 * - 12:00 - 16:59 -> period: 'afternoon', greeting: 'Good Afternoon'
 * - 17:00 - 20:59 -> period: 'evening',   greeting: 'Good Evening'
 * - 21:00 - 04:59 -> period: 'night',     greeting: 'Good Night'
 */

/**
 * Computes both the canonical period key and human-readable greeting string.
 *
 * @param {Date | number | string | { hours: number, minutes?: number }} [dateOrTime=new Date()]
 * @returns {{ period: 'morning' | 'afternoon' | 'evening' | 'night', greeting: 'Good Morning' | 'Good Afternoon' | 'Good Evening' | 'Good Night' }}
 */
export function getTimePeriod(dateOrTime = new Date()) {
  let hours = 0

  if (dateOrTime && typeof dateOrTime === 'object' && !(dateOrTime instanceof Date)) {
    hours = typeof dateOrTime.hours === 'number' ? dateOrTime.hours : 0
  } else {
    const d = dateOrTime instanceof Date ? dateOrTime : new Date(dateOrTime)
    hours = d.getHours()
  }

  if (hours >= 5 && hours < 12) {
    return { period: 'morning', greeting: 'Good Morning' }
  }
  if (hours >= 12 && hours < 17) {
    return { period: 'afternoon', greeting: 'Good Afternoon' }
  }
  if (hours >= 17 && hours < 21) {
    return { period: 'evening', greeting: 'Good Evening' }
  }
  return { period: 'night', greeting: 'Good Night' }
}

/**
 * Determines the time-based greeting for a given Date, timestamp, or hour/minute representation.
 *
 * @param {Date | number | string | { hours: number, minutes?: number }} [dateOrTime=new Date()]
 * @returns {'Good Morning' | 'Good Afternoon' | 'Good Evening' | 'Good Night'}
 */
export function getGreetingForTime(dateOrTime = new Date()) {
  return getTimePeriod(dateOrTime).greeting
}

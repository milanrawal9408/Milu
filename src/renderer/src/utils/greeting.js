/**
 * Greeting utility for determining time-based greetings based on Windows local machine time.
 *
 * Requirements:
 * - 05:00–11:59: "Good Morning"
 * - 12:00–12:59: "Good Noon"
 * - 13:00–16:59: "Good Afternoon"
 * - 17:00–04:59: "Good Evening" (handles midnight seamlessly)
 */

/**
 * Determines the time-based greeting for a given Date, timestamp, or hour/minute representation.
 *
 * @param {Date | number | string | { hours: number, minutes?: number }} [dateOrTime=new Date()]
 * @returns {"Good Morning" | "Good Noon" | "Good Afternoon" | "Good Evening"}
 */
export function getGreetingForTime(dateOrTime = new Date()) {
  let hours = 0
  let minutes = 0

  if (dateOrTime && typeof dateOrTime === 'object' && !(dateOrTime instanceof Date)) {
    hours = typeof dateOrTime.hours === 'number' ? dateOrTime.hours : 0
    minutes = typeof dateOrTime.minutes === 'number' ? dateOrTime.minutes : 0
  } else {
    const d = dateOrTime instanceof Date ? dateOrTime : new Date(dateOrTime)
    hours = d.getHours()
    minutes = d.getMinutes()
  }

  // Normalize into total minutes elapsed since midnight: 0 to 1439
  const totalMinutes = hours * 60 + minutes

  // 05:00 (300 min) to 11:59 (719 min inclusive) -> Good Morning
  if (totalMinutes >= 5 * 60 && totalMinutes < 12 * 60) {
    return 'Good Morning'
  }

  // 12:00 (720 min) to 12:59 (779 min inclusive) -> Good Noon
  if (totalMinutes >= 12 * 60 && totalMinutes < 13 * 60) {
    return 'Good Noon'
  }

  // 13:00 (780 min) to 16:59 (1019 min inclusive) -> Good Afternoon
  if (totalMinutes >= 13 * 60 && totalMinutes < 17 * 60) {
    return 'Good Afternoon'
  }

  // 17:00 (1020 min) to 04:59 (299 min inclusive) -> Good Evening
  // Covers late evening (17:00–23:59), midnight (00:00), and early morning hours (00:01–04:59)
  return 'Good Evening'
}

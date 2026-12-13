/**
 * Weather Service for Milu
 * Connects to Open-Meteo API (free, zero API key required, privacy-first)
 * Uses Node 24 built-in fetch with in-memory caching and graceful offline handling.
 */

const weatherCache = new Map()
const CACHE_TTL_MS = 20 * 60 * 1000 // 20 minutes

/**
 * Maps standard WMO Weather interpretation codes to human-readable labels and Lucide icon keys.
 */
export function mapWeatherCode(code, isDay = 1) {
  const numericCode = Number(code)
  switch (numericCode) {
    case 0:
      return { label: 'Clear', icon: isDay ? 'Sun' : 'Moon' }
    case 1:
      return { label: 'Mainly Clear', icon: isDay ? 'CloudSun' : 'CloudMoon' }
    case 2:
      return { label: 'Partly Cloudy', icon: isDay ? 'CloudSun' : 'CloudMoon' }
    case 3:
      return { label: 'Overcast', icon: 'Cloud' }
    case 45:
    case 48:
      return { label: 'Fog', icon: 'CloudFog' }
    case 51:
    case 53:
    case 55:
      return { label: 'Drizzle', icon: 'CloudDrizzle' }
    case 56:
    case 57:
      return { label: 'Freezing Drizzle', icon: 'CloudSnow' }
    case 61:
    case 63:
      return { label: 'Rain', icon: 'CloudRain' }
    case 65:
      return { label: 'Heavy Rain', icon: 'CloudRain' }
    case 66:
    case 67:
      return { label: 'Freezing Rain', icon: 'CloudSnow' }
    case 71:
    case 73:
      return { label: 'Snow', icon: 'Snowflake' }
    case 75:
      return { label: 'Heavy Snow', icon: 'Snowflake' }
    case 77:
      return { label: 'Snow Grains', icon: 'Snowflake' }
    case 80:
    case 81:
      return { label: 'Showers', icon: 'CloudRain' }
    case 82:
      return { label: 'Heavy Showers', icon: 'CloudRain' }
    case 85:
    case 86:
      return { label: 'Snow Showers', icon: 'Snowflake' }
    case 95:
      return { label: 'Thunderstorm', icon: 'CloudLightning' }
    case 96:
    case 99:
      return { label: 'Thunderstorm w/ Hail', icon: 'CloudLightning' }
    default:
      return { label: 'Cloudy', icon: 'Cloud' }
  }
}

/**
 * Search cities using Open-Meteo Geocoding API.
 * @param {string} query
 * @returns {Promise<{ ok: boolean, results: Array, error?: string }>}
 */
export async function searchCities(query) {
  if (!query || typeof query !== 'string' || query.trim().length < 2) {
    return { ok: true, results: [] }
  }

  const cleanQuery = query.trim()
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    cleanQuery
  )}&count=5&language=en&format=json`

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Milu-Dynamic-Island/1.0'
      }
    })

    if (!res.ok) {
      return {
        ok: false,
        error: `Geocoding HTTP ${res.status}`,
        results: []
      }
    }

    const data = await res.json()
    const rawResults = Array.isArray(data.results) ? data.results : []

    const normalized = rawResults.map((item) => ({
      id: item.id || `${item.latitude}_${item.longitude}`,
      name: item.name || '',
      admin1: item.admin1 || '',
      country: item.country || '',
      latitude: item.latitude,
      longitude: item.longitude,
      timezone: item.timezone || 'auto'
    }))

    return { ok: true, results: normalized }
  } catch (err) {
    console.error('[WeatherService] searchCities error:', err)
    return {
      ok: false,
      error: err.name === 'TimeoutError' ? 'Search timed out' : err.message || 'Network error',
      results: []
    }
  }
}

/**
 * Fetch current weather and mini forecast for given coordinates.
 * @param {{ latitude: number, longitude: number, unit?: string, forceRefresh?: boolean }} params
 * @returns {Promise<{ ok: boolean, data?: object, fromCache?: boolean, error?: string }>}
 */
export async function getWeather({ latitude, longitude, unit = 'celsius', forceRefresh = false } = {}) {
  const lat = Number(latitude)
  const lon = Number(longitude)

  if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return { ok: false, error: 'Invalid coordinates' }
  }

  const cacheKey = `${lat.toFixed(3)}_${lon.toFixed(3)}`
  const now = Date.now()

  if (!forceRefresh && weatherCache.has(cacheKey)) {
    const cached = weatherCache.get(cacheKey)
    if (now - cached.timestamp < CACHE_TTL_MS) {
      return { ok: true, fromCache: true, data: cached.data }
    }
  }

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day&hourly=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=2`

  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Milu-Dynamic-Island/1.0'
      }
    })

    if (!res.ok) {
      return {
        ok: false,
        error: `Weather HTTP ${res.status}`
      }
    }

    const data = await res.json()
    const cur = data.current || {}

    const tempC = Math.round(cur.temperature_2m ?? 0)
    const tempF = Math.round(((cur.temperature_2m ?? 0) * 9) / 5 + 32)
    const feelsLikeC = Math.round(cur.apparent_temperature ?? tempC)
    const feelsLikeF = Math.round(((cur.apparent_temperature ?? tempC) * 9) / 5 + 32)
    const humidity = Math.round(cur.relative_humidity_2m ?? 0)
    const windKmh = Math.round(cur.wind_speed_10m ?? 0)
    const windMph = Math.round(windKmh * 0.621371)
    const isDay = cur.is_day !== 0
    const mapped = mapWeatherCode(cur.weather_code ?? 0, isDay ? 1 : 0)

    // Build mini-forecast: upcoming +3h, +6h, +9h slots
    const hourlyTimes = Array.isArray(data.hourly?.time) ? data.hourly.time : []
    const hourlyTemps = Array.isArray(data.hourly?.temperature_2m) ? data.hourly.temperature_2m : []
    const hourlyCodes = Array.isArray(data.hourly?.weather_code) ? data.hourly.weather_code : []
    const hourlyIsDay = Array.isArray(data.hourly?.is_day) ? data.hourly.is_day : []

    const curIso = cur.time || new Date().toISOString()
    let curIdx = hourlyTimes.findIndex((t) => t >= curIso)
    if (curIdx === -1) {
      curIdx = 0
    }

    const forecastSlots = [3, 6, 9].map((offsetHours) => {
      const targetIdx = curIdx + offsetHours
      const slotTime = hourlyTimes[targetIdx] || ''
      const slotTempC = targetIdx < hourlyTemps.length ? Math.round(hourlyTemps[targetIdx]) : tempC
      const slotTempF = Math.round((slotTempC * 9) / 5 + 32)
      const code = targetIdx < hourlyCodes.length ? hourlyCodes[targetIdx] : 0

      let timeLabel = `+${offsetHours}h`
      let slotHour = null
      if (slotTime) {
        try {
          const d = new Date(slotTime)
          if (!isNaN(d.getTime())) {
            const h = d.getHours()
            slotHour = h
            const ampm = h >= 12 ? 'PM' : 'AM'
            const h12 = h % 12 || 12
            timeLabel = `${h12} ${ampm}`
          }
        } catch {}
      }

      // Check is_day from Open-Meteo hourly array, or fallback to hour range (6 AM - 7 PM)
      let isDaySlot = true
      if (targetIdx < hourlyIsDay.length && typeof hourlyIsDay[targetIdx] === 'number') {
        isDaySlot = hourlyIsDay[targetIdx] === 1
      } else if (slotHour !== null) {
        isDaySlot = slotHour >= 6 && slotHour < 19
      }

      const slotMapped = mapWeatherCode(code, isDaySlot ? 1 : 0)
      return {
        offset: `+${offsetHours}h`,
        timeLabel,
        tempC: slotTempC,
        tempF: slotTempF,
        weatherCode: code,
        isDay: Boolean(isDaySlot),
        condition: slotMapped.label,
        iconKey: slotMapped.icon
      }
    })

    const payload = {
      tempC,
      tempF,
      feelsLikeC,
      feelsLikeF,
      humidity,
      windKmh,
      windMph,
      isDay,
      weatherCode: cur.weather_code ?? 0,
      condition: mapped.label,
      iconKey: mapped.icon,
      forecast: forecastSlots,
      updatedAt: now
    }

    weatherCache.set(cacheKey, { timestamp: now, data: payload })
    return { ok: true, data: payload }
  } catch (err) {
    console.error('[WeatherService] getWeather error:', err)
    return {
      ok: false,
      error: err.name === 'TimeoutError' ? 'Weather request timed out' : err.message || 'Network error'
    }
  }
}

/**
 * Clear in-memory cache (for testing or manual cache bust)
 */
export function clearWeatherCache() {
  weatherCache.clear()
}

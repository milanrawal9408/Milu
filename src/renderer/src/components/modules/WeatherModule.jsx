import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Sun,
  Moon,
  Cloud,
  CloudSun,
  CloudMoon,
  CloudRain,
  CloudLightning,
  CloudFog,
  CloudDrizzle,
  CloudSnow,
  Snowflake,
  RefreshCw,
  SlidersHorizontal,
  MapPin,
  Search,
  Clock,
  X
} from 'lucide-react'

const CONFIG_STORAGE_KEY = 'milu_weather_config_v1'

const DEFAULT_WEATHER_CONFIG = {
  city: null, // { name, admin1, country, latitude, longitude, timezone }
  unit: 'celsius', // 'celsius' | 'fahrenheit'
  clockFormat: '12h', // '12h' | '24h'
  showSeconds: false,
  cachedWeather: null
}

function loadWeatherConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      return {
        ...DEFAULT_WEATHER_CONFIG,
        ...(parsed || {})
      }
    }
  } catch {}
  return DEFAULT_WEATHER_CONFIG
}

/**
 * Pixel-aligned weather icon component.
 * Uses only even integer sizes (14, 16, 22) and geometricPrecision for razor-sharp rendering on Windows DPI.
 */
function WeatherIcon({ iconKey, isDay = true, size = 16, className = '' }) {
  const iconProps = {
    size,
    strokeWidth: 1.8,
    shapeRendering: 'geometricPrecision'
  }

  switch (iconKey) {
    case 'Sun':
      return <Sun {...iconProps} className={className || 'text-amber-400'} />
    case 'Moon':
      return <Moon {...iconProps} className={className || 'text-indigo-300'} />
    case 'CloudSun':
      return <CloudSun {...iconProps} className={className || 'text-amber-300'} />
    case 'CloudMoon':
      return <CloudMoon {...iconProps} className={className || 'text-indigo-300'} />
    case 'Cloud':
      return <Cloud {...iconProps} className={className || 'text-slate-300'} />
    case 'CloudFog':
      return <CloudFog {...iconProps} className={className || 'text-slate-400'} />
    case 'CloudDrizzle':
      return <CloudDrizzle {...iconProps} className={className || 'text-cyan-300'} />
    case 'CloudRain':
      return <CloudRain {...iconProps} className={className || 'text-blue-400'} />
    case 'CloudLightning':
      return <CloudLightning {...iconProps} className={className || 'text-yellow-400'} />
    case 'CloudSnow':
    case 'Snowflake':
      return <Snowflake {...iconProps} className={className || 'text-sky-200'} />
    default:
      return isDay ? (
        <CloudSun {...iconProps} className={className || 'text-amber-300'} />
      ) : (
        <CloudMoon {...iconProps} className={className || 'text-indigo-300'} />
      )
  }
}

export default function WeatherModule() {
  const [config, setConfig] = useState(() => loadWeatherConfig())
  const [isConfiguring, setIsConfiguring] = useState(false)
  const [weather, setWeather] = useState(() => config.cachedWeather || null)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isOffline, setIsOffline] = useState(false)

  // Live Clock state (ticks every 1s, cleans up on unmount)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  // City Search State (for Configure panel)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState(null)
  const searchTimeoutRef = useRef(null)

  const saveConfig = useCallback((newConfig) => {
    setConfig(newConfig)
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(newConfig))
    } catch {}
  }, [])

  // Weather Fetch helper
  const fetchWeather = useCallback(
    async (city, forceRefresh = false) => {
      if (!city || typeof city.latitude !== 'number' || typeof city.longitude !== 'number') {
        return
      }

      setIsRefreshing(true)
      try {
        const res = await window.api?.weather?.getWeather?.({
          latitude: city.latitude,
          longitude: city.longitude,
          forceRefresh
        })

        if (res && res.ok && res.data) {
          setWeather(res.data)
          setIsOffline(false)
          // Update cachedWeather in localStorage
          saveConfig({
            ...config,
            city,
            cachedWeather: res.data
          })
        } else {
          // If fetch fails, keep cached weather if available
          if (config.cachedWeather) {
            setWeather(config.cachedWeather)
            setIsOffline(true)
          }
        }
      } catch (err) {
        console.error('[WeatherModule] fetchWeather error:', err)
        if (config.cachedWeather) {
          setWeather(config.cachedWeather)
          setIsOffline(true)
        }
      } finally {
        setIsRefreshing(false)
      }
    },
    [config, saveConfig]
  )

  // Fetch on mount or city change
  useEffect(() => {
    if (config.city) {
      fetchWeather(config.city, false)
    }
  }, [config.city?.latitude, config.city?.longitude])

  // Debounced City Search handler
  useEffect(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current)
    }

    if (!searchQuery || searchQuery.trim().length < 2) {
      setSearchResults([])
      setIsSearching(false)
      setSearchError(null)
      return
    }

    setIsSearching(true)
    setSearchError(null)

    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const res = await window.api?.weather?.searchCities?.(searchQuery.trim())
        if (res && res.ok && Array.isArray(res.results)) {
          setSearchResults(res.results)
        } else {
          setSearchResults([])
          if (res?.error) setSearchError(res.error)
        }
      } catch (err) {
        setSearchResults([])
        setSearchError('Search failed')
      } finally {
        setIsSearching(false)
      }
    }, 350)

    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current)
    }
  }, [searchQuery])

  const handleSelectCity = (city) => {
    const updated = {
      ...config,
      city
    }
    saveConfig(updated)
    setSearchQuery('')
    setSearchResults([])
    setIsConfiguring(false)
    fetchWeather(city, true)
  }

  const handleToggleUnit = (unit) => {
    const updated = { ...config, unit }
    saveConfig(updated)
  }

  const handleToggleClockFormat = (clockFormat) => {
    const updated = { ...config, clockFormat }
    saveConfig(updated)
  }

  const handleToggleSeconds = () => {
    const updated = { ...config, showSeconds: !config.showSeconds }
    saveConfig(updated)
  }

  // Format Clock display
  let hours = now.getHours()
  const minutes = String(now.getMinutes()).padStart(2, '0')
  const seconds = String(now.getSeconds()).padStart(2, '0')
  let ampm = ''

  if (config.clockFormat === '12h') {
    ampm = hours >= 12 ? 'PM' : 'AM'
    hours = hours % 12 || 12
  } else {
    hours = String(hours).padStart(2, '0')
  }

  const timeString = `${hours}:${minutes}`
  const dateString = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  }).format(now)

  // Format Temperature values based on active unit
  const isF = config.unit === 'fahrenheit'
  const displayTemp = weather
    ? `${isF ? weather.tempF ?? Math.round((weather.tempC * 9) / 5 + 32) : weather.tempC}°`
    : '--°'
  const displayFeels = weather
    ? `${isF ? weather.feelsLikeF ?? Math.round((weather.feelsLikeC * 9) / 5 + 32) : weather.feelsLikeC}°`
    : '--°'
  const displayWind = weather
    ? isF
      ? `${weather.windMph ?? Math.round(weather.windKmh * 0.621371)} mph`
      : `${weather.windKmh} km/h`
    : '--'

  return (
    <div
      data-testid="weather-module"
      className="w-full h-full flex flex-col justify-between py-0.5 select-none text-white pointer-events-auto"
    >
      {/* 1. Header Row (NO neon dot, matching Clipboard & Shelf typography) */}
      <div className="h-6 shrink-0 mb-1 flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-bold tracking-wider uppercase text-white/90">
            WEATHER
          </span>
          <button
            type="button"
            data-testid="weather-configure-btn"
            aria-label="Configure Clock & Weather"
            onClick={() => setIsConfiguring((prev) => !prev)}
            className={`p-1 rounded transition-colors cursor-pointer ${
              isConfiguring
                ? 'text-cyan-400 bg-white/10'
                : 'text-white/40 hover:text-white/80 hover:bg-white/[0.06]'
            }`}
          >
            <SlidersHorizontal size={14} strokeWidth={1.8} shapeRendering="geometricPrecision" />
          </button>
          {!isConfiguring && config.city && (
            <span
              data-testid="weather-city-label"
              className="text-[10px] text-white/50 font-normal truncate max-w-[150px] ml-0.5"
            >
              {config.city.name}
              {config.city.country ? `, ${config.city.country}` : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isOffline && (
            <span
              data-testid="weather-offline-badge"
              className="text-[8.5px] font-mono font-medium text-white/40 bg-white/[0.05] border border-white/10 px-1.5 py-0.5 rounded-full"
            >
              Offline
            </span>
          )}
          {config.city && (
            <button
              type="button"
              data-testid="weather-refresh-btn"
              aria-label="Refresh weather forecast"
              onClick={() => fetchWeather(config.city, true)}
              disabled={isRefreshing}
              className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/[0.06] transition-colors disabled:opacity-40 cursor-pointer"
            >
              <RefreshCw
                size={12}
                strokeWidth={1.8}
                shapeRendering="geometricPrecision"
                className={isRefreshing ? 'animate-spin text-cyan-400' : ''}
              />
            </button>
          )}
        </div>
      </div>

      {/* 2. Body: Inline Configure Panel vs 2-Column Bento Dashboard */}
      {isConfiguring ? (
        /* =========================================================================
            INLINE CONFIGURE PANEL (City search, Unit, Clock format, zero overflow)
            ========================================================================= */
        <div
          data-testid="weather-configure-panel"
          className="w-full flex-1 min-h-0 flex flex-col justify-between py-1 px-2.5 bg-white/[0.03] border border-white/15 rounded-xl overflow-hidden"
        >
          {/* Header without duplicate SlidersHorizontal icon */}
          <div className="shrink-0 flex items-center justify-between pb-1 border-b border-white/10">
            <span className="text-[9.5px] font-bold tracking-wider uppercase text-white/80">
              Location & Display
            </span>
            <button
              type="button"
              data-testid="weather-config-done-btn"
              onClick={() => setIsConfiguring(false)}
              className="text-[9.5px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30 px-2.5 py-0.5 rounded-full transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>

          {/* City Search Bar & Results: flex-1 min-h-0 */}
          <div className="flex-1 min-h-0 flex flex-col py-0.5">
            <div className="shrink-0 relative flex items-center px-2 py-0.5 rounded-lg bg-black/50 border border-white/15 focus-within:border-cyan-400/50 transition-colors">
              <Search size={14} strokeWidth={1.8} shapeRendering="geometricPrecision" className="text-white/40 shrink-0 mr-1.5" />
              <input
                type="text"
                data-testid="weather-city-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search city (e.g. London, Tokyo, Ahmedabad)..."
                className="w-full bg-transparent text-[10px] text-white placeholder-white/30 focus:outline-none select-text"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-white/40 hover:text-white/80 p-0.5"
                >
                  <X size={12} strokeWidth={1.8} shapeRendering="geometricPrecision" />
                </button>
              )}
            </div>

            {/* Dropdown Results / Active City */}
            <div className="flex-1 min-h-0 mt-0.5 overflow-y-auto">
              {isSearching ? (
                <div className="text-[9px] text-white/40 italic py-0.5 flex items-center gap-1">
                  <RefreshCw size={12} strokeWidth={1.8} shapeRendering="geometricPrecision" className="animate-spin text-cyan-400" />
                  <span>Searching locations...</span>
                </div>
              ) : searchResults.length > 0 ? (
                <div className="space-y-0.5" data-testid="weather-search-results">
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`city-result-${item.id}`}
                      onClick={() => handleSelectCity(item)}
                      className="w-full text-left px-1.5 py-0.5 rounded bg-white/[0.04] hover:bg-cyan-500/20 border border-transparent hover:border-cyan-400/30 flex items-center justify-between text-[9.5px] text-white/90 transition-colors cursor-pointer"
                    >
                      <span className="truncate">
                        {item.name}
                        {item.admin1 ? `, ${item.admin1}` : ''}
                      </span>
                      <span className="text-[8.5px] text-white/40 shrink-0 ml-1 font-mono">
                        {item.country}
                      </span>
                    </button>
                  ))}
                </div>
              ) : searchQuery.trim().length >= 2 ? (
                <div className="text-[9px] text-white/40 italic py-0.5">
                  {searchError || 'No matching locations found'}
                </div>
              ) : (
                <div className="text-[9px] text-white/50 flex items-center gap-1.5 py-0.5">
                  <MapPin size={12} strokeWidth={1.8} shapeRendering="geometricPrecision" className="text-cyan-400 shrink-0" />
                  <span className="truncate">
                    Current:{' '}
                    <strong className="text-white/80 font-medium">
                      {config.city
                        ? `${config.city.name}${config.city.country ? ', ' + config.city.country : ''}`
                        : 'No city set'}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Quick Options Strip: Unit & Clock format */}
          <div className="shrink-0 pt-1 border-t border-white/10 flex items-center justify-between gap-2">
            {/* Unit Toggle */}
            <div className="flex items-center gap-1">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-white/40 mr-0.5">
                UNIT
              </span>
              <button
                type="button"
                data-testid="weather-unit-c"
                onClick={() => handleToggleUnit('celsius')}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors cursor-pointer ${
                  !isF
                    ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                    : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                }`}
              >
                °C
              </button>
              <button
                type="button"
                data-testid="weather-unit-f"
                onClick={() => handleToggleUnit('fahrenheit')}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors cursor-pointer ${
                  isF
                    ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                    : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                }`}
              >
                °F
              </button>
            </div>

            {/* Clock Format Toggle */}
            <div className="flex items-center gap-1">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-white/40 mr-0.5">
                CLOCK
              </span>
              <button
                type="button"
                data-testid="clock-format-12h"
                onClick={() => handleToggleClockFormat('12h')}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors cursor-pointer ${
                  config.clockFormat === '12h'
                    ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                    : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                }`}
              >
                12H
              </button>
              <button
                type="button"
                data-testid="clock-format-24h"
                onClick={() => handleToggleClockFormat('24h')}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors cursor-pointer ${
                  config.clockFormat === '24h'
                    ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                    : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                }`}
              >
                24H
              </button>
              <button
                type="button"
                data-testid="clock-toggle-seconds"
                onClick={handleToggleSeconds}
                className={`px-1.5 py-0.5 rounded text-[9px] font-medium border transition-colors cursor-pointer ${
                  config.showSeconds
                    ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300'
                    : 'bg-white/[0.03] border-white/10 text-white/40 hover:text-white/70'
                }`}
              >
                :SS
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* =========================================================================
            DASHBOARD VIEW: 2-Column Bento (Left: Clock ~42%, Right: Weather ~58%)
            ========================================================================= */
        <div className="w-full flex-1 min-h-0 grid grid-cols-[42%_58%] gap-2 items-stretch">
          {/* -----------------------------------------------------------------------
              LEFT CARD: LIVE CLOCK
              ----------------------------------------------------------------------- */}
          <div
            data-testid="weather-card-clock"
            className="bg-white/[0.04] border border-white/15 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative w-full h-full"
          >
            {/* Clock Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-white/70">
                <Clock size={14} strokeWidth={1.8} shapeRendering="geometricPrecision" className="shrink-0 text-cyan-400" />
                <span className="text-[10px] font-bold tracking-wider uppercase">CLOCK</span>
              </div>
              <span
                data-testid="clock-mode-badge"
                className="text-[9px] font-mono text-white/40 bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/5"
              >
                {config.clockFormat.toUpperCase()}
              </span>
            </div>

            {/* Time Readout */}
            <div className="my-0.5">
              <div className="flex items-baseline">
                <span
                  data-testid="clock-time-display"
                  className="text-[25px] font-bold tracking-tight font-mono leading-none text-white"
                >
                  {timeString}
                </span>
                {config.showSeconds && (
                  <span
                    data-testid="clock-seconds-display"
                    className="text-[13px] font-mono text-white/40 ml-0.5"
                  >
                    :{seconds}
                  </span>
                )}
                {config.clockFormat === '12h' && (
                  <span
                    data-testid="clock-ampm-display"
                    className="text-[10px] font-bold text-cyan-400/90 ml-1 tracking-tight"
                  >
                    {ampm}
                  </span>
                )}
              </div>
              <div
                data-testid="clock-date-display"
                className="text-[10.5px] font-medium text-white/60 mt-1"
              >
                {dateString}
              </div>
            </div>

            {/* Minute Progress Indicator Bar */}
            <div
              data-testid="clock-progress-bar"
              className="w-full h-1 bg-white/10 rounded-full overflow-hidden mt-0.5"
              title={`Second ${now.getSeconds() + 1} of 60`}
            >
              <div
                className="h-full bg-cyan-400/80 rounded-full transition-all duration-300"
                style={{ width: `${((now.getSeconds() + 1) / 60) * 100}%` }}
              />
            </div>
          </div>

          {/* -----------------------------------------------------------------------
              RIGHT CARD: WEATHER
              ----------------------------------------------------------------------- */}
          <div
            data-testid="weather-card-forecast"
            className="bg-white/[0.04] border border-white/15 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative w-full h-full"
          >
            {!config.city ? (
              /* State A: No city configured yet */
              <div
                data-testid="weather-empty-state"
                className="w-full h-full flex flex-col items-center justify-center text-center p-2"
              >
                <MapPin size={16} strokeWidth={1.8} shapeRendering="geometricPrecision" className="text-white/40 mb-1" />
                <span className="text-[10.5px] text-white/60 mb-1.5 font-medium">
                  No city configured
                </span>
                <button
                  type="button"
                  data-testid="weather-set-city-prompt-btn"
                  onClick={() => setIsConfiguring(true)}
                  className="text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-500/30 px-2.5 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                >
                  <MapPin size={12} strokeWidth={1.8} shapeRendering="geometricPrecision" />
                  <span>Set your city</span>
                </button>
              </div>
            ) : weather ? (
              /* State B: Configured & Weather Loaded */
              <>
                {/* Top Row: Icon + Temp + Condition */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <WeatherIcon
                      iconKey={weather.iconKey}
                      isDay={weather.isDay}
                      size={22}
                      className="shrink-0"
                    />
                    <span
                      data-testid="weather-temp-display"
                      className="text-[22px] font-bold font-mono text-white leading-none tracking-tight"
                    >
                      {displayTemp}
                    </span>
                  </div>
                  <span
                    data-testid="weather-condition-label"
                    className="text-[10.5px] font-medium text-white/80 truncate max-w-[100px] text-right"
                  >
                    {weather.condition}
                  </span>
                </div>

                {/* Middle Stats Strip with tightened vertical balance */}
                <div
                  data-testid="weather-stats-strip"
                  className="text-[9.5px] font-mono text-white/50 truncate flex items-center gap-1.5 my-1"
                >
                  <span>Feels {displayFeels}</span>
                  <span className="text-white/20">·</span>
                  <span>{weather.humidity}% hum</span>
                  <span className="text-white/20">·</span>
                  <span>{displayWind}</span>
                </div>

                {/* Bottom Mini-Forecast Strip (3 upcoming slots with crisp borders & clean padding) */}
                <div
                  data-testid="weather-mini-forecast"
                  className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-white/10"
                >
                  {Array.isArray(weather.forecast) && weather.forecast.length > 0 ? (
                    weather.forecast.slice(0, 3).map((slot, idx) => {
                      const slotTemp = isF
                        ? `${slot.tempF ?? Math.round((slot.tempC * 9) / 5 + 32)}°`
                        : `${slot.tempC}°`

                      return (
                        <div
                          key={idx}
                          data-testid={`forecast-slot-${idx}`}
                          className="flex flex-col items-center justify-center py-1 px-1 rounded-lg bg-white/[0.03] border border-white/10"
                        >
                          <span className="text-[8.5px] font-mono text-white/40 leading-none">
                            {slot.timeLabel || slot.offset}
                          </span>
                          <div className="my-1 flex items-center justify-center">
                            <WeatherIcon iconKey={slot.iconKey} isDay={slot.isDay} size={14} />
                          </div>
                          <span className="text-[9.5px] font-mono font-medium text-white/85 leading-none">
                            {slotTemp}
                          </span>
                        </div>
                      )
                    })
                  ) : (
                    <div className="col-span-3 text-center text-[9px] text-white/30 py-1 font-mono">
                      No forecast slots
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* State C: Loading Initial Weather */
              <div
                data-testid="weather-loading-state"
                className="w-full h-full flex flex-col items-center justify-center text-center p-2 text-white/40"
              >
                <RefreshCw size={16} strokeWidth={1.8} shapeRendering="geometricPrecision" className="animate-spin text-cyan-400 mb-1" />
                <span className="text-[10px] font-mono">Fetching weather...</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

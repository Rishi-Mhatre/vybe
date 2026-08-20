import React, {useState, useEffect, useRef} from 'react'
import NowPlaying from './components/NowPlaying'

const BASE = 'https://api.audius.co/v1'
const LIMIT = 20

function getSystemTheme(){
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App(){
  const [query, setQuery] = useState('')
  const [items, setItems] = useState([])
  const [offset, setOffset] = useState(0)
  const [mode, setMode] = useState('trending')
  const [loading, setLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState(null)
  const sentinelRef = useRef(null)

  const audioRef = useRef(new Audio())
  const [current, setCurrent] = useState(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [playerExpanded, setPlayerExpanded] = useState(false)
  const [themePreference, setThemePreference] = useState(() => localStorage.getItem('vybe-theme') || 'system')
  const [systemTheme, setSystemTheme] = useState(getSystemTheme)

  const currentArtwork = current?.artwork && (current.artwork['480x480'] || current.artwork)
  const activeTheme = themePreference === 'system' ? systemTheme : themePreference

  useEffect(() => {
    localStorage.setItem('vybe-theme', themePreference)
  }, [themePreference])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const onThemeChange = event => setSystemTheme(event.matches ? 'dark' : 'light')
    mediaQuery.addEventListener?.('change', onThemeChange)
    return () => mediaQuery.removeEventListener?.('change', onThemeChange)
  }, [])

  useEffect(() => { fetchTrending(0) }, [])

  useEffect(() => {
    const audio = audioRef.current
    const onTime = () => {
      setCurrentTime(audio.currentTime)
      setDuration(audio.duration || 0)
      setPlaying(!audio.paused)
    }
    const onEnded = () => setPlaying(false)

    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('ended', onEnded)
    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('ended', onEnded)
    }
  }, [])

  useEffect(() => {
    const observer = new IntersectionObserver(
      entries => {
        if (entries[0]?.isIntersecting && !loading && hasMore) {
          loadMore()
        }
      },
      { rootMargin: '300px 0px' }
    )

    const node = sentinelRef.current
    if (node) observer.observe(node)
    return () => node && observer.unobserve(node)
  }, [loading, hasMore, mode, query, offset])

  async function fetchTracks(url, off = 0, append = false){
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`${url}&limit=${LIMIT}&offset=${off}`)
      const json = await res.json()
      const data = json.data || json || []
      if (append) setItems(prev => [...prev, ...data])
      else setItems(data)
      setHasMore(data.length >= LIMIT)
    } catch (err) {
      console.error(err)
      setError(err)
    } finally {
      setLoading(false)
    }
  }

  function fetchTrending(off = 0, append = false){
    return fetchTracks(`${BASE}/tracks/trending?`, off, append)
  }

  function fetchLatest(off = 0, append = false){
    return fetchTracks(`${BASE}/tracks/latest?`, off, append)
  }

  function fetchPlaylists(off = 0, append = false){
    return fetchTracks(`${BASE}/playlists/trending?`, off, append)
  }

  function fetchSearch(q, off = 0, append = false){
    return fetchTracks(`${BASE}/tracks/search?query=${encodeURIComponent(q)}`, off, append)
  }

  async function doSearch(e){
    e && e.preventDefault()
    if (!query) return
    setMode('search')
    setOffset(0)
    await fetchSearch(query, 0, false)
  }

  async function loadMore(){
    const nextOffset = offset + LIMIT
    setOffset(nextOffset)
    if (mode === 'search') await fetchSearch(query, nextOffset, true)
    else if (mode === 'latest') await fetchLatest(nextOffset, true)
    else if (mode === 'playlists') await fetchPlaylists(nextOffset, true)
    else await fetchTrending(nextOffset, true)
  }

  function playTrack(t){
    setCurrent(t)
    const url = `${BASE}/tracks/${t.id}/stream`
    const audio = audioRef.current
    audio.src = url
    audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }

  function togglePlay(){
    const audio = audioRef.current
    if (!audio.src) return
    if (audio.paused) {
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    } else {
      audio.pause()
      setPlaying(false)
    }
  }

  function seek(percent){
    const audio = audioRef.current
    if (!audio.duration) return
    audio.currentTime = audio.duration * percent
  }

  return (
    <div className="app-shell" data-theme={activeTheme} style={{'--ambient-artwork': currentArtwork ? `url("${currentArtwork}")` : 'none'}}>
      <div className={`ambient-backdrop ${playing ? 'is-playing' : ''}`} aria-hidden="true">
        <div className="ambient-waveform">
          {Array.from({length: 28}, (_, index) => <span key={index} style={{'--bar-delay': `${index * 0.055}s`, '--bar-height': `${28 + ((index * 17) % 64)}%`}} />)}
        </div>
      </div>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">∮</div>
          <span>VYBE</span>
        </div>

        <nav className="nav">
          <button className={`nav-item ${mode === 'trending' ? 'active' : ''}`} onClick={async () => { setMode('trending'); setOffset(0); await fetchTrending(0, false) }}>Browse</button>
          <button className={`nav-item ${mode === 'latest' ? 'active' : ''}`} onClick={async () => { setMode('latest'); setOffset(0); await fetchLatest(0, false) }}>Latest</button>
          <button className={`nav-item ${mode === 'playlists' ? 'active' : ''}`} onClick={async () => { setMode('playlists'); setOffset(0); await fetchPlaylists(0, false) }}>Playlists</button>
          <button className={`nav-item ${mode === 'albums' ? 'active' : ''}`} onClick={async () => { setMode('albums'); setOffset(0); await fetchLatest(0, false) }}>Albums</button>
          <button className={`nav-item settings-nav-item ${mode === 'settings' ? 'active' : ''}`} onClick={() => setMode('settings')} aria-label="Settings" title="Settings">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        </nav>
      </aside>

      <div className="main-panel">
        <header className="topbar">
          <div className="topbar-title"></div>
          {mode !== 'settings' && <form onSubmit={doSearch} className="search-wrap">
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search songs, artists, albums" />
            <button className="search-button" type="submit" aria-label="Search">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m16 16 4.2 4.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          </form>}
        </header>

        <main className="content">
          {mode !== 'settings' && <section className="hero">
            <div>
              <div className="eyebrow">Curated for you</div>
              <h2>New sound, new mood</h2>
              <p>Discover tracks tailored to your taste with a clean, immersive listening flow.</p>
            </div>
            <button className="hero-btn">Play mix</button>
          </section>}

          {mode === 'settings' ? (
            <section className="settings-panel">
              <div className="settings-heading">
                <div className="eyebrow">Personalize VYBE</div>
                <h2>Settings</h2>
                <p>Choose how VYBE should look on this device.</p>
              </div>
              <div className="settings-group">
                <div>
                  <h3>Appearance</h3>
                  <p>Theme preference</p>
                </div>
                <div className="theme-options" role="group" aria-label="Theme preference">
                  {['light', 'dark', 'system'].map(option => (
                    <button key={option} className={`theme-option ${themePreference === option ? 'active' : ''}`} onClick={() => setThemePreference(option)} aria-pressed={themePreference === option}>
                      <span className={`theme-icon theme-icon-${option}`} aria-hidden="true" />
                      <span>{option[0].toUpperCase() + option.slice(1)}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          ) : <>
          {error && <div className="error-box">Error: {error.message || String(error)}</div>}

          <section className="section-header">
            <h3>{mode === 'playlists' ? 'Playlists' : mode === 'latest' ? 'Latest music' : mode === 'search' ? 'Search results' : 'Trending now'}</h3>
          </section>

          <div className="results-grid">
            {items.map(item => {
              const key = item.id || item.playlist_id || item.track_id || `${item.title || item.playlist_name || 'item'}-${Math.random()}`
              const image = item.artwork ? (item.artwork['150x150'] || item.artwork['480x480'] || item.artwork) : (item.playlist_image ? (item.playlist_image['150x150'] || item.playlist_image) : '')
              const title = item.title || item.playlist_name || item.name || 'Untitled'
              const subtitle = item.user?.name || item.artist || 'OpenMusic'

              return (
                <article key={key} className="music-card" onClick={() => mode === 'playlists' ? null : playTrack(item)}>
                  <div className="album-art"><img src={image} alt={title} /></div>
                  <div className="card-copy">
                    <div className="card-title">{title}</div>
                    <div className="card-subtitle">{subtitle}</div>
                  </div>
                </article>
              )
            })}
          </div>

          {(!items || items.length === 0) && !loading && <div className="empty-state">No results</div>}
          <div ref={sentinelRef} className="scroll-sentinel" aria-hidden="true" />
          {loading && <div className="loading-row">Loading…</div>}
          </>}
        </main>
      </div>

      <NowPlaying current={current} playing={playing} onToggle={togglePlay} currentTime={currentTime} duration={duration} onSeek={seek} expanded={playerExpanded} onExpand={() => setPlayerExpanded(true)} onClose={() => setPlayerExpanded(false)} />
    </div>
  )
}

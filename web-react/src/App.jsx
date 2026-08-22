import React, {useState, useEffect, useRef} from 'react'
import NowPlaying from './components/NowPlaying'

const BASE = 'https://api.audius.co/v1'
const LIMIT = 20

async function readJsonResponse(response){
  const text = await response.text()
  try {
    return text ? JSON.parse(text) : { error: `Server returned an empty response (${response.status})` }
  } catch {
    return { error: `Server returned an invalid response (${response.status})` }
  }
}

function getSystemTheme(){
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function getTimeGreeting(){
  const hour = new Date().getHours()
  if (hour < 12) return 'morning'
  if (hour < 17) return 'afternoon'
  if (hour < 21) return 'evening'
  return 'night'
}

function ClickPointer({className, label}){
  return <span className={`tour-click-pointer ${className || ''}`} aria-hidden="true">
    <svg viewBox="0 0 24 24"><path d="M6 3.5v12.2l3.3-3.2 2.2 5.6 2.1-.9-2.2-5.4h4.8L6 3.5Z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /><circle cx="18.5" cy="5.5" r="1.2" fill="currentColor" /><circle cx="21" cy="9" r="1.1" fill="currentColor" /></svg>
    {label && <span className="tour-action-label">{label}</span>}
  </span>
}

export default function App(){
  const [query, setQuery] = useState('')
  const [items, setItems] = useState([])
  const [offset, setOffset] = useState(0)
  const [mode, setMode] = useState('trending')
  const [loading, setLoading] = useState(false)
  const [tabLoading, setTabLoading] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState(null)
  const sentinelRef = useRef(null)

  const audioRef = useRef(new Audio())
  const playlistQueueRef = useRef([])
  const [current, setCurrent] = useState(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [playerExpanded, setPlayerExpanded] = useState(false)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [guest, setGuest] = useState(() => JSON.parse(localStorage.getItem('vybe-guest') || 'null'))
  const [guestLoading, setGuestLoading] = useState(false)
  const [guestError, setGuestError] = useState(null)
  const guestLoginStarted = useRef(false)
  const [playlists, setPlaylists] = useState([])
  const [playlistName, setPlaylistName] = useState('')
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('')
  const [playlistError, setPlaylistError] = useState(null)
  const [trackToAdd, setTrackToAdd] = useState(null)
  const [playlistToDelete, setPlaylistToDelete] = useState(null)
  const [playlistTutorialStep, setPlaylistTutorialStep] = useState(() => localStorage.getItem('vybe-playlist-tutorial-seen') ? null : null)
  const tutorialPlaybackTimer = useRef(null)
  const [profilePromptOpen, setProfilePromptOpen] = useState(false)
  const [profilePromptForPlaylists, setProfilePromptForPlaylists] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [profileSubmitting, setProfileSubmitting] = useState(false)
  const [themePreference, setThemePreference] = useState(() => localStorage.getItem('vybe-theme') || 'system')
  const [systemTheme, setSystemTheme] = useState(getSystemTheme)

  const currentArtwork = current?.artwork && (current.artwork['480x480'] || current.artwork)
  const activeTheme = themePreference === 'system' ? systemTheme : themePreference
  const playlistAccess = guest?.profileDecision === 'accepted' && guest?.playlistRestricted === false
  const welcomeName = guest?.profileCompleted && guest.name && guest.name !== 'Guest' ? guest.name : null
  const timeGreeting = getTimeGreeting()

  useEffect(() => {
    localStorage.setItem('vybe-theme', themePreference)
  }, [themePreference])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const onThemeChange = event => setSystemTheme(event.matches ? 'dark' : 'light')
    mediaQuery.addEventListener?.('change', onThemeChange)
    return () => mediaQuery.removeEventListener?.('change', onThemeChange)
  }, [])

  useEffect(() => {
    const onKeyDown = event => {
      const target = event.target
      const isTyping = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      if (event.key === 'ArrowUp' && !isTyping && window.scrollY > 0) {
        event.preventDefault()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 240)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => { fetchTrending(0) }, [])

  useEffect(() => {
    if (guestLoginStarted.current) return
    guestLoginStarted.current = true
    ensureGuestSession()
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    const onTime = () => {
      setCurrentTime(audio.currentTime)
      setDuration(audio.duration || 0)
      setPlaying(!audio.paused)
    }
    const onEnded = () => {
      const nextTrack = playlistQueueRef.current.shift()
      if (nextTrack) playTrack(nextTrack, true)
      else setPlaying(false)
    }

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
    setTabLoading(!append)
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
      setTabLoading(false)
    }
  }

  function fetchTrending(off = 0, append = false){
    return fetchTracks(`${BASE}/tracks/trending?`, off, append)
  }

  function fetchLatest(off = 0, append = false){
    return fetchTracks(`${BASE}/tracks/latest?`, off, append)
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
    if (mode === 'playlists') return
    const nextOffset = offset + LIMIT
    setOffset(nextOffset)
    if (mode === 'search') await fetchSearch(query, nextOffset, true)
    else if (mode === 'latest') await fetchLatest(nextOffset, true)
    else await fetchTrending(nextOffset, true)
  }

  function getDeviceId(){
    return localStorage.getItem('vybe-device-id')
  }

  async function loadPlaylists(){
    const deviceId = getDeviceId()
    if (!deviceId) return
    setTabLoading(true)
    setPlaylistError(null)
    try {
      const response = await fetch(`/playlists?deviceId=${encodeURIComponent(deviceId)}`)
      const data = await readJsonResponse(response)
      if (!response.ok) throw new Error(data.error || 'Unable to load playlists')
      setPlaylists(data)
      setSelectedPlaylistId(currentId => currentId || data[0]?._id || '')
    } catch (error) {
      setPlaylistError(error.message)
    } finally {
      setTabLoading(false)
    }
  }

  async function createPlaylist(event){
    event.preventDefault()
    const name = playlistName.trim()
    const deviceId = getDeviceId()
    if (!name || !deviceId) return
    setPlaylistError(null)
    try {
      const response = await fetch('/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, name })
      })
      const data = await readJsonResponse(response)
      if (!response.ok) throw new Error(data.error || 'Unable to create playlist')
      setPlaylists(current => [data, ...current])
      setSelectedPlaylistId(data._id)
      setPlaylistName('')
      if (playlistTutorialStep === 1) {
        setPlaylistTutorialStep(2)
        setMode('trending')
      }
    } catch (error) {
      setPlaylistError(error.message)
    }
  }

  async function addToPlaylist(track, playlistId = selectedPlaylistId){
    const deviceId = getDeviceId()
    if (!deviceId || !playlistId) return
    setPlaylistError(null)
    try {
      const response = await fetch(`/playlists/${playlistId}/tracks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, track })
      })
      const data = await readJsonResponse(response)
      if (!response.ok) throw new Error(data.error || 'Unable to add song')
      setPlaylists(current => current.map(playlist => playlist._id === data._id ? data : playlist))
      setTrackToAdd(null)
      if (playlistTutorialStep === 3) {
        setPlaylistTutorialStep(4)
        setMode('playlists')
      }
    } catch (error) {
      setPlaylistError(error.message)
    }
  }

  async function removeFromPlaylist(trackId, playlistId = selectedPlaylistId){
    const deviceId = getDeviceId()
    if (!deviceId || !playlistId) return
    setPlaylistError(null)
    try {
      const response = await fetch(`/playlists/${playlistId}/tracks/${encodeURIComponent(trackId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId })
      })
      const data = await readJsonResponse(response)
      if (!response.ok) throw new Error(data.error || 'Unable to remove song')
      setPlaylists(current => current.map(playlist => playlist._id === data._id ? data : playlist))
      return true
    } catch (error) {
      setPlaylistError(error.message)
      return false
    }
  }

  async function removePlaylist(playlistId){
    const deviceId = getDeviceId()
    if (!deviceId) return
    setPlaylistError(null)
    try {
      const response = await fetch(`/playlists/${playlistId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId })
      })
      const data = await readJsonResponse(response)
      if (!response.ok && response.status !== 204) throw new Error(data.error || 'Unable to delete playlist')
      setPlaylists(current => current.filter(playlist => playlist._id !== playlistId))
      setSelectedPlaylistId(current => current === playlistId ? '' : current)
      setPlaylistToDelete(null)
    } catch (error) {
      setPlaylistError(error.message)
    }
  }

  function playTrack(t, preserveQueue = false){
    if (!preserveQueue) playlistQueueRef.current = []
    setCurrent(t)
    const url = `${BASE}/tracks/${t.id}/stream`
    const audio = audioRef.current
    audio.src = url
    audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
  }

  function playBrowseTrack(track){
    const browseTracks = items.filter(item => item.id)
    const trackIndex = browseTracks.findIndex(item => item.id === track.id)
    if (trackIndex < 0) return playTrack(track)
    playlistQueueRef.current = browseTracks.slice(trackIndex + 1)
    playTrack(track, true)
  }

  function playPlaylist(tracks){
    if (!tracks?.length) return
    playlistQueueRef.current = tracks.slice(1)
    playTrack(tracks[0], true)
  }

  function playTutorialTrack(track){
    playTrack(track)
  }

  function playTutorialPlaylist(tracks){
    playPlaylist(tracks)
    if (playlistTutorialStep !== 4) return
    clearTimeout(tutorialPlaybackTimer.current)
    tutorialPlaybackTimer.current = setTimeout(() => {
      audioRef.current.pause()
      setPlaying(false)
      setPlaylistTutorialStep(5)
    }, 3000)
  }

  async function removeTutorialTrack(trackId){
    const removed = await removeFromPlaylist(trackId)
    if (removed && playlistTutorialStep === 5) {
      closePlaylistTutorial()
      setMode('trending')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  function playRandomMix(){
    const playableTracks = items.filter(item => item.id)
    if (!playableTracks.length) return
    const randomIndex = Math.floor(Math.random() * playableTracks.length)
    playlistQueueRef.current = playableTracks.slice(randomIndex + 1)
    playTrack(playableTracks[randomIndex], true)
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

  async function ensureGuestSession(){
    setGuestLoading(true)
    setGuestError(null)
    try {
      let deviceId = localStorage.getItem('vybe-device-id')
      if (!deviceId) {
        deviceId = crypto.randomUUID()
        localStorage.setItem('vybe-device-id', deviceId)
      }

      let geo = null
      if (navigator.geolocation) {
        geo = await new Promise(resolve => navigator.geolocation.getCurrentPosition(
          position => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }),
          () => resolve(null),
          { timeout: 5000, maximumAge: 300000 }
        ))
      }

      const response = await fetch('/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, geo })
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Guest login failed')
      localStorage.setItem('vybe-guest', JSON.stringify(data))
      setGuest(data)
      if (data.profileDecision === null) {
        setProfilePromptForPlaylists(false)
        setProfilePromptOpen(true)
      }
      if (data.profileDecision === 'accepted' && data.playlistRestricted === false) await loadPlaylists()
    } catch (error) {
      setGuestError(error.message)
    } finally {
      setGuestLoading(false)
    }
  }

  async function submitProfileDecision(profileAction){
    if (profileAction === 'accept' && !profileName.trim()) return
    const deviceId = getDeviceId()
    if (!deviceId) return
    setProfileSubmitting(true)
    setGuestError(null)
    try {
      const response = await fetch('/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, profileAction, name: profileName.trim() })
      })
      const data = await readJsonResponse(response)
      if (!response.ok) throw new Error(data.error || 'Unable to update profile')
      const updatedGuest = { ...guest, ...data }
      localStorage.setItem('vybe-guest', JSON.stringify(updatedGuest))
      setGuest(updatedGuest)
      setProfilePromptOpen(false)
      setProfileName('')
      if (profileAction === 'accept') {
        await loadPlaylists()
        setPlaylistTutorialStep(profilePromptForPlaylists ? 0 : null)
        if (profilePromptForPlaylists) {
          setMode('playlists')
          setOffset(0)
          setHasMore(false)
        }
      }
    } catch (error) {
      setGuestError(error.message)
    } finally {
      setProfileSubmitting(false)
    }
  }

  function closePlaylistTutorial(){
    clearTimeout(tutorialPlaybackTimer.current)
    localStorage.setItem('vybe-playlist-tutorial-seen', 'true')
    setPlaylistTutorialStep(null)
  }

  function nextPlaylistTutorialStep(){
    if (playlistTutorialStep >= 2) closePlaylistTutorial()
    else setPlaylistTutorialStep(current => current + 1)
  }

  return (
    <div className={`app-shell ${playlistTutorialStep !== null && playlistAccess ? 'playlist-tour-active' : ''}`} data-theme={activeTheme} style={{'--ambient-artwork': currentArtwork ? `url("${currentArtwork}")` : 'none'}}>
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
          <button className={`nav-item ${mode === 'playlists' ? 'active' : ''} ${!playlistAccess ? 'is-locked' : ''} ${playlistTutorialStep === -1 ? 'playlist-tour-target' : ''}`} onClick={async () => { if (!playlistAccess) { setProfilePromptForPlaylists(true); setProfilePromptOpen(true); return }; if (playlistTutorialStep === -1) setPlaylistTutorialStep(0); setMode('playlists'); setOffset(0); setHasMore(false); await loadPlaylists() }}>
            Playlists {!playlistAccess && <span className="lock-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span>}{playlistTutorialStep === -1 && <span className="tour-hand-pointer nav-pointer" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-2.25a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tour-action-label">Start here</span></span>}
          </button>
          <button className={`nav-item ${mode === 'albums' ? 'active' : ''}`} onClick={async () => { setMode('albums'); setOffset(0); await fetchLatest(0, false) }}>Albums</button>
          <button className={`nav-item settings-nav-item ${mode === 'settings' ? 'active' : ''}`} onClick={() => setMode('settings')} aria-label="Settings" title="Settings">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        </nav>
      </aside>

      <div className="main-panel">
        <header className="topbar">
          <div className="topbar-title"></div>
          {mode !== 'settings' && mode !== 'playlists' && <form onSubmit={doSearch} className="search-wrap">
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search songs, artists, albums" />
            <button className="search-button" type="submit" aria-label="Search">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m16 16 4.2 4.2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          </form>}
        </header>

        <main className="content">
          {tabLoading && <div className="tab-loader" role="status" aria-live="polite"><span className="loader-spinner" aria-hidden="true" />Loading</div>}
          {guestError && <div className="error-box guest-error">{guestError}</div>}
          {mode !== 'settings' && mode !== 'playlists' && <section className="hero">
            <div>
              <div className="eyebrow">Welcome back</div>
              <h2>{welcomeName ? `Hi ${welcomeName}` : 'New sound, new mood'}</h2>
              <p>{welcomeName ? `Good ${timeGreeting}. Discover tracks tailored to your taste with a clean, immersive listening flow.` : 'Discover tracks tailored to your taste with a clean, immersive listening flow.'}</p>
            </div>
            <button className="hero-btn" onClick={playRandomMix}>Play mix</button>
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
          ) : mode === 'playlists' ? <section className="playlist-panel">
            <div className="playlist-heading">
              <div>
                <div className="eyebrow">Your collection</div>
                <h2>Mood playlists</h2>
                <p>Create as many playlists as you need, then add songs from Browse.</p>
              </div>
              <form className="playlist-create" onSubmit={createPlaylist}>
                <input className={playlistTutorialStep === 0 ? 'playlist-tour-target' : ''} value={playlistName} onChange={event => { setPlaylistName(event.target.value); if (playlistTutorialStep === 0 && event.target.value.trim()) setPlaylistTutorialStep(1) }} placeholder="enter playlist name" maxLength="80" aria-label="Playlist name" />
                {playlistTutorialStep === 0 && <span className="tour-hand-pointer input-pointer" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-2.25a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tour-action-label">Enter a name</span></span>}
                <button type="submit" className={`create-playlist-btn ${playlistTutorialStep === 1 ? 'playlist-tour-target' : ''}`} disabled={!playlistName.trim()} aria-label="Create playlist" title="Create playlist">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
                </button>
                {playlistTutorialStep === 1 && <span className="tour-hand-pointer plus-pointer" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-2.25a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tour-action-label">Create playlist</span></span>}
              </form>
            </div>
            {playlistError && <div className="error-box">{playlistError}</div>}
            {playlists.length > 0 ? <>
              <div className="playlist-list">
                {playlists.map(playlist => <div key={playlist._id} className={`playlist-card ${selectedPlaylistId === playlist._id ? 'active' : ''}`}>
                  <button className="playlist-card-select" onClick={() => setSelectedPlaylistId(playlist._id)}><strong>{playlist.name}</strong><span>{playlist.tracks?.length || 0} songs</span></button>
                  <button className="playlist-delete-btn" onClick={() => setPlaylistToDelete(playlist)} aria-label={`Delete ${playlist.name} playlist`} title="Delete playlist">×</button>
                </div>)}
              </div>
              {playlists.find(playlist => playlist._id === selectedPlaylistId)?.tracks?.length > 0 && <div className="playlist-songs">
                <div className="playlist-songs-heading"><h3>{playlists.find(playlist => playlist._id === selectedPlaylistId).name}</h3><span className="play-all-wrap"><button className={`play-all-btn ${playlistTutorialStep === 4 ? 'playlist-tour-target' : ''}`} onClick={() => playTutorialPlaylist(playlists.find(playlist => playlist._id === selectedPlaylistId).tracks)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l11-7-11-7Z" fill="currentColor" /><path d="M4 5v14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>Play all</button>{playlistTutorialStep === 4 && <span className="tour-hand-pointer play-pointer" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tour-action-label">Play this song</span></span>}</span></div>
                {playlists.find(playlist => playlist._id === selectedPlaylistId).tracks.map((track, trackIndex) => <div key={track.id} className="playlist-song">
                  <button className="playlist-song-main" onClick={() => playTrack(track)}><img src={track.artwork || '/fallback-artwork.svg'} alt="" onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/fallback-artwork.svg' }} /><span>{track.title}</span><small>{track.artist}</small></button>
                  <span className="remove-wrap"><button className={`playlist-remove-btn ${playlistTutorialStep === 5 && trackIndex === 0 ? 'playlist-tour-target' : ''}`} onClick={() => removeTutorialTrack(track.id)} aria-label={`Remove ${track.title} from playlist`} title="Remove from playlist">×</button>{playlistTutorialStep === 5 && trackIndex === 0 && <span className="tour-hand-pointer remove-pointer" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tour-action-label">Remove song</span></span>}</span>
                </div>)}
              </div>}
            </> : !tabLoading && <div className="empty-state">Create your first playlist above.</div>}
          </section> : <>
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
                <article key={key} className="music-card" onClick={() => mode === 'trending' ? playBrowseTrack(item) : playTrack(item)}>
                  <div className="album-art"><img src={image || '/fallback-artwork.svg'} alt={title} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = '/fallback-artwork.svg' }} /></div>
                  <div className="card-copy">
                    <div className="card-title">{title}</div>
                    <div className="card-subtitle">{subtitle}</div>
                    {playlistTutorialStep === 2 && item === items.find(track => track.id) && <div className="song-tour-label"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-2.25a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg><span>Tap the add icon to save this song</span></div>}
                    {playlists.length > 0 && <button className={`add-playlist-btn ${playlistTutorialStep === 2 && item === items.find(track => track.id) ? 'playlist-tour-target' : ''}`} onClick={event => { event.stopPropagation(); setTrackToAdd(item); if (playlistTutorialStep === 2) setPlaylistTutorialStep(3) }} aria-label={`Add ${title} to a playlist`} title="Add to playlist">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h10M4 17.5h7M17 14v6M14 17h6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </button>}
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
      {profilePromptOpen && <div className="playlist-dialog-backdrop" role="presentation">
        <section className="playlist-dialog profile-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-dialog-title">
          <div className="dialog-icon profile-dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0M18 4v5M15.5 6.5h5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
          <div className="eyebrow">Unlock your VYBE</div>
          <h2 id="profile-dialog-title">Create your minimal profile</h2>
          <p>To enjoy playlists and all future features, please authorize us to create a minimal profile.</p>
          <label className="profile-name-label" htmlFor="profile-name">Your name</label>
          <input id="profile-name" className="profile-name-input" value={profileName} onChange={event => setProfileName(event.target.value)} placeholder="Enter your name" maxLength="80" autoFocus />
          <div className="dialog-actions profile-actions">
            <button className="dialog-cancel" onClick={() => submitProfileDecision('decline')} disabled={profileSubmitting}>Not now</button>
            <button className="dialog-delete profile-allow" onClick={() => submitProfileDecision('accept')} disabled={profileSubmitting || !profileName.trim()}>{profileSubmitting ? 'Saving…' : 'Allow & continue'}</button>
          </div>
        </section>
      </div>}
      {trackToAdd && <div className="playlist-dialog-backdrop" role="presentation" onClick={() => setTrackToAdd(null)}>
        <section className="playlist-dialog" role="dialog" aria-modal="true" aria-labelledby="playlist-dialog-title" onClick={event => event.stopPropagation()}>
          <button className="playlist-dialog-close" onClick={() => setTrackToAdd(null)} aria-label="Close playlist chooser">×</button>
          <div className="eyebrow">Save song</div>
          <h2 id="playlist-dialog-title">Which playlist?</h2>
          <p>{trackToAdd.title || 'This song'} will be added to:</p>
          <div className="playlist-chooser">
            {playlists.map((playlist, playlistIndex) => <button key={playlist._id} className={playlistTutorialStep === 3 && playlistIndex === 0 ? 'playlist-tour-target chooser-target' : ''} onClick={() => addToPlaylist(trackToAdd, playlist._id)}>
              <span>{playlist.name}</span><small>{playlist.tracks?.length || 0} songs</small>{playlistTutorialStep === 3 && playlistIndex === 0 && <span className="tour-hand-pointer chooser-pointer" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7.5 11.5V5.75a1.75 1.75 0 0 1 3.5 0v4.5-6a1.75 1.75 0 0 1 3.5 0v6.25-4.5a1.75 1.75 0 0 1 3.5 0v6.25-2.25a1.75 1.75 0 0 1 3.5 0v3.25c0 4.42-2.58 7-7 7h-2.25a5.4 5.4 0 0 1-4-1.78L4.6 15.3a1.8 1.8 0 0 1 2.55-2.55l.35.35Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>}
            </button>)}
          </div>
        </section>
      </div>}
      {playlistToDelete && <div className="playlist-dialog-backdrop" role="presentation" onClick={() => setPlaylistToDelete(null)}>
        <section className="playlist-dialog delete-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-playlist-title" onClick={event => event.stopPropagation()}>
          <button className="playlist-dialog-close" onClick={() => setPlaylistToDelete(null)} aria-label="Close delete confirmation">×</button>
          <div className="dialog-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
          <h2 id="delete-playlist-title">Delete playlist?</h2>
          <p><strong>{playlistToDelete.name}</strong> and all its saved songs will be removed.</p>
          <div className="dialog-actions">
            <button className="dialog-cancel" onClick={() => setPlaylistToDelete(null)}>Cancel</button>
            <button className="dialog-delete" onClick={() => removePlaylist(playlistToDelete._id)}>Delete playlist</button>
          </div>
        </section>
      </div>}
      {showScrollTop && <button className="scroll-top-btn" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="Scroll to top" title="Scroll to top">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 14 6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>}
    </div>
  )
}

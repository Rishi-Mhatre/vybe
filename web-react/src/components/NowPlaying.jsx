import React from 'react'

export default function NowPlaying({current, playing, onToggle, currentTime, duration, onSeek, expanded, onExpand, onClose}){
  if (!current) return null

  const fallbackArtwork = '/fallback-artwork.svg'
  const artwork = (current.artwork && (current.artwork['480x480'] || current.artwork)) || fallbackArtwork
  const title = current.title || 'Untitled'
  const artist = current.user && current.user.name
  const playIcon = playing ? (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="4" height="16" rx="1.5" fill="white" /><rect x="15" y="4" width="4" height="16" rx="1.5" fill="white" /></svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l11-7.5-11-7.5Z" fill="white" /></svg>
  )

  const progress = (
    <div className="np-progress-wrap">
      <input className="np-progress" type="range" min="0" max="100" value={duration ? (currentTime / duration) * 100 : 0} onChange={e => onSeek(e.target.value / 100)} />
      <div className="np-time-row">
        <span>{Math.floor(currentTime / 60)}:{String(Math.floor(currentTime % 60)).padStart(2, '0')}</span>
        <span>{Math.floor(duration / 60)}:{String(Math.floor(duration % 60)).padStart(2, '0')}</span>
      </div>
    </div>
  )

  return (
    <>
      <div className={`nowplaying ${expanded ? 'is-expanded' : ''}`} style={{'--np-background-image': `url("${artwork}")`}}>
        {expanded && <button className="np-close" onClick={onClose} aria-label="Close expanded player">X</button>}
        <img className="np-artwork" src={artwork} alt={`${title} artwork`} onError={event => { event.currentTarget.onerror = null; event.currentTarget.src = fallbackArtwork }} onClick={onExpand} />
        <div className="np-meta">
          <div className="np-title">{title}</div>
          <div className="np-artist">{artist}</div>
        </div>

        {expanded ? (
          <div className="np-expanded-controls">
            {progress}
            <div className="np-expanded-play">
              <button className="np-play np-play-large" onClick={onToggle} aria-label="Play/Pause">{playIcon}</button>
            </div>
          </div>
        ) : (
          <div className="np-controls">
            <button className="np-play" onClick={onToggle} aria-label="Play/Pause">{playIcon}</button>
            <div className="np-time">{Math.floor(currentTime / 60)}:{String(Math.floor(currentTime % 60)).padStart(2, '0')}</div>
            <input className="np-progress" type="range" min="0" max="100" value={duration ? (currentTime / duration) * 100 : 0} onChange={e => onSeek(e.target.value / 100)} />
            <div className="np-duration">{Math.floor(duration / 60)}:{String(Math.floor(duration % 60)).padStart(2, '0')}</div>
          </div>
        )}
      </div>
    </>
  )
}

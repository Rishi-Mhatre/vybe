const BASE = 'https://api.audius.co/v1'
const limit = 20
let offset = 0
let currentQuery = ''
let selected = null
let mode = 'trending' // 'trending' | 'latest' | 'search'
let isLoading = false
let hasMore = true

const refs = {
  form: document.getElementById('searchForm'),
  input: document.getElementById('searchInput'),
  results: document.getElementById('results'),
  loadMore: document.getElementById('loadMoreBtn'),
  trendingBtn: document.getElementById('trendingBtn'),
  latestBtn: document.getElementById('latestBtn'),
  player: document.getElementById('player'),
  art: document.getElementById('art'),
  title: document.getElementById('title'),
  artist: document.getElementById('artist'),
  playBtn: document.getElementById('play'),
  time: document.getElementById('time'),
  progress: document.getElementById('progress')
}

const audio = new Audio()
audio.crossOrigin = 'anonymous'

refs.form.addEventListener('submit', e => { e.preventDefault(); doSearch(); })
refs.loadMore.addEventListener('click', () => { if(!isLoading && hasMore){ offset += limit; loadMore() } })
refs.trendingBtn.addEventListener('click', () => { currentQuery=''; offset=0; mode='trending'; fetchTrending() })
refs.latestBtn.addEventListener('click', () => { currentQuery=''; offset=0; mode='latest'; fetchLatest() })
refs.playBtn.addEventListener('click', togglePlay)
refs.progress.addEventListener('input', (e)=>{ if(audio.duration) audio.currentTime = audio.duration * (e.target.value/100) })

audio.addEventListener('timeupdate', ()=>{
  if(!audio.duration) return
  const pct = (audio.currentTime / audio.duration) * 100
  refs.progress.value = pct
  refs.time.textContent = formatTime(audio.currentTime) + ' / ' + formatTime(audio.duration)
})

audio.addEventListener('ended', ()=>{ refs.playBtn.textContent = 'Play' })

function formatTime(s){
  const m = Math.floor(s/60)
  const sec = Math.floor(s%60).toString().padStart(2,'0')
  return `${m}:${sec}`
}

async function doSearch(){
  const q = refs.input.value.trim()
  if(!q) return
  currentQuery = q
  offset = 0
  mode = 'search'
  refs.results.innerHTML = ''
  await fetchSearch(q, offset)
}

async function fetchSearch(q, off){
  setLoading(true)
  try{
    const res = await fetch(`${BASE}/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&offset=${off}`)
    const json = await res.json()
    const items = json.data || json
    if(off===0) refs.results.innerHTML = ''
    renderResults(items)
    hasMore = (items && items.length >= limit)
  }catch(err){ showError(err) }
  finally{ setLoading(false) }
}

async function fetchTrending(){
  setLoading(true)
  try{
    const res = await fetch(`${BASE}/tracks/trending?limit=${limit}&offset=${offset}`)
    const json = await res.json()
    const items = json.data || json
    if(offset===0) refs.results.innerHTML = ''
    renderResults(items)
    hasMore = (items && items.length >= limit)
  }catch(err){ showError(err) }
  finally{ setLoading(false) }
}

async function fetchLatest(){
  setLoading(true)
  try{
    const res = await fetch(`${BASE}/tracks/latest?limit=${limit}&offset=${offset}`)
    const json = await res.json()
    const items = json.data || json
    if(offset===0) refs.results.innerHTML = ''
    renderResults(items)
    hasMore = (items && items.length >= limit)
  }catch(err){ showError(err) }
  finally{ setLoading(false) }
}

async function loadMore(){
  if(currentQuery) await fetchSearch(currentQuery, offset)
  else if(mode === 'latest') await fetchLatest()
  else await fetchTrending()
}

function renderResults(items){
  if(!items || items.length===0){
    if(offset===0) refs.results.innerHTML = '<p>No results</p>'
    return
  }
  for(const t of items){
    const el = document.createElement('div')
    el.className = 'track'
    const art = (t.artwork && (t.artwork['150x150'] || t.artwork['480x480'])) || t.artwork || ''
    el.innerHTML = `
      <img src="${art}" onerror="this.style.display='none'">
      <div class='info'>
        <div class='title'>${escapeHtml(t.title || t.track_name || '')}</div>
        <div class='subtitle'>${escapeHtml((t.user && t.user.name) || (t.artist) || '')}</div>
      </div>`
    el.addEventListener('click', ()=> selectTrack(t))
    refs.results.appendChild(el)
  }
}

function escapeHtml(s){
  return String(s||'').replace(/[&<>"']/g, c => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
    return map[c] || c
  })
}

function setLoading(v){
  isLoading = !!v
  refs.loadMore.disabled = isLoading
  refs.trendingBtn.disabled = isLoading
  refs.latestBtn.disabled = isLoading
  if(isLoading){ refs.loadMore.textContent = 'Loading...' }
  else { refs.loadMore.textContent = hasMore ? 'Load more' : 'No more' }
}

function showError(err){
  console.error(err)
  refs.results.innerHTML = `<p style="color:salmon">Error: ${escapeHtml(err.message || String(err))}</p>`
}

function selectTrack(t){
  selected = t
  refs.player.classList.remove('hidden')
  refs.art.src = (t.artwork && t.artwork['480x480']) || t.artwork || ''
  refs.title.textContent = t.title || t.track_name || 'Untitled'
  refs.artist.textContent = (t.user && t.user.name) || t.artist || ''
  const streamUrl = `${BASE}/tracks/${t.id}/stream`
  audio.src = streamUrl
  audio.play().then(()=> refs.playBtn.textContent='Pause').catch(()=> refs.playBtn.textContent='Play')
}

function togglePlay(){
  if(audio.paused) { audio.play(); refs.playBtn.textContent='Pause' }
  else { audio.pause(); refs.playBtn.textContent='Play' }
}

// On load: show trending
fetchTrending()

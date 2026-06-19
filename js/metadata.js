/* ══════════════════════════════════════════════════════
   RADIO PRO — Metadata & Now Playing UI Controller
   Updates all "Now Playing" displays, album art, and
   visualizer states across all pages
   ══════════════════════════════════════════════════════ */

window.RadioMetadata = (function () {
  let currentTrack = null;
  let isPlaying = false;

  function init() {
    // Listen for player events
    RadioPlayer.on('trackChange', onTrackChange);
    RadioPlayer.on('playStateChange', onPlayStateChange);
  }

  function onTrackChange(data) {
    currentTrack = data.track;
    updateAllDisplays();
  }

  function onPlayStateChange(playing) {
    isPlaying = playing;
    updatePlayState();
  }

  function updateAllDisplays() {
    if (!currentTrack) {
      resetDisplays();
      return;
    }

    // ─── Player Bar ───
    updatePlayerBar();

    // ─── Hero / Home Page ───
    updateHero();

    // ─── Highlight current track in library ───
    highlightCurrentTrack();

    // ─── Update play/pause icon ───
    updatePlayPauseIcon();
  }

  function updatePlayerBar() {
    const titleEl = document.getElementById('player-title');
    const artistEl = document.getElementById('player-artist');
    const artEl = document.getElementById('player-album-art');

    if (titleEl) titleEl.textContent = currentTrack.name;
    if (artistEl) artistEl.textContent = currentTrack.artist || 'Unknown Artist';

    if (artEl) {
      if (currentTrack.art) {
        artEl.innerHTML = `<img src="${currentTrack.art}" alt="Album Art">`;
      } else {
        artEl.innerHTML = `<div class="album-placeholder-sm" style="background:${currentTrack.gradient || ''};font-size:18px;">🎵</div>`;
      }
    }

    // Update document title
    document.title = `${currentTrack.name} — ${currentTrack.artist || 'Radio Pro'} | Radio Pro`;
  }

  function updateHero() {
    const titleEl = document.getElementById('hero-track-title');
    const artistEl = document.getElementById('hero-track-artist');
    const albumEl = document.getElementById('hero-track-album');
    const artEl = document.getElementById('hero-album-art');

    if (titleEl) titleEl.textContent = currentTrack.name;
    if (artistEl) artistEl.textContent = currentTrack.artist || 'Unknown Artist';
    if (albumEl) albumEl.textContent = currentTrack.album || '';

    if (artEl) {
      if (currentTrack.art) {
        artEl.innerHTML = `<img src="${currentTrack.art}" alt="Album Art">`;
      } else {
        artEl.innerHTML = `<div class="album-placeholder-large" style="background:${currentTrack.gradient || ''};">🎵</div>`;
      }
    }
  }

  function updatePlayState() {
    const eq = document.getElementById('hero-equalizer');
    if (eq) {
      eq.classList.toggle('playing', isPlaying);
    }
    updatePlayPauseIcon();
  }

  function updatePlayPauseIcon() {
    const playIcon = document.getElementById('play-icon');
    const pauseIcon = document.getElementById('pause-icon');
    if (playIcon) playIcon.style.display = isPlaying ? 'none' : 'block';
    if (pauseIcon) pauseIcon.style.display = isPlaying ? 'block' : 'none';
  }

  function highlightCurrentTrack() {
    // Remove old highlights
    document.querySelectorAll('.track-card.playing, .track-list-item.playing').forEach(el => {
      el.classList.remove('playing');
    });

    if (!currentTrack) return;

    // Add highlight to matching track cards
    document.querySelectorAll(`[data-track-id="${currentTrack.id}"]`).forEach(el => {
      el.classList.add('playing');
    });
  }

  function resetDisplays() {
    const titleEl = document.getElementById('hero-track-title');
    const artistEl = document.getElementById('hero-track-artist');
    const albumEl = document.getElementById('hero-track-album');

    if (titleEl) titleEl.textContent = 'No Track Loaded';
    if (artistEl) artistEl.textContent = 'Add music in Library';
    if (albumEl) albumEl.textContent = '';

    const playerTitle = document.getElementById('player-title');
    const playerArtist = document.getElementById('player-artist');
    if (playerTitle) playerTitle.textContent = 'No Track';
    if (playerArtist) playerArtist.textContent = '—';

    document.title = 'Radio Pro';

    const eq = document.getElementById('hero-equalizer');
    if (eq) eq.classList.remove('playing');
  }

  return {
    init,
    updateAllDisplays,
    highlightCurrentTrack,
    updatePlayState,
  };
})();
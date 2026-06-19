/* ══════════════════════════════════════════════════════
   RADIO PRO — Audio Player Engine
   Handles playback, queue, shuffle, repeat, volume, seek
   ══════════════════════════════════════════════════════ */

window.RadioPlayer = (function () {
  // ──── State ────
  const state = {
    queue: [],          // Array of track IDs
    queueIndex: -1,
    isPlaying: false,
    shuffle: false,
    repeat: 'off',      // 'off' | 'one' | 'all'
    volume: 0.75,
    isMuted: false,
    shuffleHistory: [],  // For shuffle "previous" support
  };

  let audio = null;
  let silenceTimer = null;
  let shuffleOrder = [];
  let shufflePos = -1;

  // ──── DOM refs (set on init) ────
  const dom = {};

  // ──── Callbacks ────
  const listeners = {
    trackChange: [],
    playStateChange: [],
    timeUpdate: [],
    volumeChange: [],
    queueChange: [],
    trackEnd: [],
  };

  function on(event, fn) {
    if (listeners[event]) listeners[event].push(fn);
  }
  function emit(event, data) {
    (listeners[event] || []).forEach(fn => fn(data));
  }

  // ──── Silence Item Support ────
  const SILENCE_PREFIX = 'silence_';

  function isSilenceId(id) {
    return typeof id === 'string' && id.startsWith(SILENCE_PREFIX);
  }

  function getSilenceDuration(id) {
    // ID format: "silence_3000" for 3 seconds
    const ms = parseInt(id.slice(SILENCE_PREFIX.length), 10);
    return isNaN(ms) ? 5000 : ms; // default 5s
  }

  function createSilenceTrack(durationMs, customId) {
    const seconds = (durationMs / 1000).toFixed(1);
    return {
      id: customId || (SILENCE_PREFIX + durationMs),
      name: `🔇 Silence (${seconds}s)`,
      artist: 'Silence',
      album: 'Silence',
      duration: durationMs / 1000,
      art: null,
      gradient: 'linear-gradient(135deg, #333, #222)',
      isSilence: true,
      silenceDuration: durationMs,
    };
  }

  // ──── Helpers ────
  function getTrack(id) {
    // Check if it's a silence item first
    if (isSilenceId(id)) {
      return createSilenceTrack(getSilenceDuration(id));
    }
    const lib = RadioLibrary.getLibrary();
    return lib.find(t => t.id === id);
  }

  function createObjectURL(track) {
    if (track.fileData) {
      // Reconstruct blob from stored data
      const blob = base64ToBlob(track.fileData, track.mimeType || 'audio/mpeg');
      return URL.createObjectURL(blob);
    }
    return null;
  }

  function base64ToBlob(base64, type) {
    const byteChars = atob(base64);
    const byteArr = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteArr[i] = byteChars.charCodeAt(i);
    }
    return new Blob([byteArr], { type });
  }

  // ──── Shuffle Logic ────
  function generateShuffleOrder() {
    shuffleOrder = [...state.queue.keys()];
    // Fisher-Yates shuffle
    for (let i = shuffleOrder.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffleOrder[i], shuffleOrder[j]] = [shuffleOrder[j], shuffleOrder[i]];
    }
    // Ensure current track is first
    if (state.queueIndex >= 0) {
      const currentPos = shuffleOrder.indexOf(state.queueIndex);
      if (currentPos > 0) {
        [shuffleOrder[0], shuffleOrder[currentPos]] = [shuffleOrder[currentPos], shuffleOrder[0]];
      }
    }
    shufflePos = 0;
  }

  // ──── Silence Timer ────
  function clearSilenceTimer() {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  }

  function startSilenceTimer(durationMs) {
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      silenceTimer = null;
      // Silence finished, auto-advance
      next();
    }, durationMs);
    // Emit time updates during silence for UI feedback
    emitSilenceTimeUpdates(durationMs);
  }

  let silenceUpdateInterval = null;

  function emitSilenceTimeUpdates(durationMs) {
    if (silenceUpdateInterval) {
      clearInterval(silenceUpdateInterval);
      silenceUpdateInterval = null;
    }
    const startTime = Date.now();
    silenceUpdateInterval = setInterval(() => {
      if (!state.isPlaying || !silenceTimer) {
        clearInterval(silenceUpdateInterval);
        silenceUpdateInterval = null;
        return;
      }
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, durationMs - elapsed);
      const current = elapsed / 1000;
      const total = durationMs / 1000;
      emit('timeUpdate', { current, duration: total });
    }, 200);
  }

  function stopSilenceUpdates() {
    if (silenceUpdateInterval) {
      clearInterval(silenceUpdateInterval);
      silenceUpdateInterval = null;
    }
  }

  // ──── Playback Controls ────
  function play(trackIds, startIndex) {
    if (!audio) return;

    clearSilenceTimer();
    stopSilenceUpdates();

    if (trackIds) {
      state.queue = [...trackIds];
      state.queueIndex = startIndex || 0;
      if (state.shuffle) generateShuffleOrder();
    }

    if (state.queue.length === 0) return;

    state.queueIndex = Math.max(0, Math.min(state.queueIndex, state.queue.length - 1));
    playCurrent();
  }

  function playCurrent() {
    const trackId = state.queue[state.queueIndex];
    const track = getTrack(trackId);
    if (!track) return;

    // Handle silence tracks
    if (track.isSilence) {
      state.isPlaying = true;
      emit('playStateChange', true);
      emit('trackChange', { track, index: state.queueIndex, queue: state.queue });
      updateMediaSession(track);
      startSilenceTimer(track.silenceDuration);
      return;
    }

    const url = createObjectURL(track);
    if (!url) return;

    audio.src = url;
    audio.load();
    audio.play().then(() => {
      state.isPlaying = true;
      emit('playStateChange', true);
      emit('trackChange', { track, index: state.queueIndex, queue: state.queue });
      updateMediaSession(track);
    }).catch(err => {
      console.warn('Playback failed:', err);
    });
  }

  function resume() {
    if (!audio) return;

    // If currently on a silence track, just restart silence timer
    const trackId = state.queue[state.queueIndex];
    if (trackId && isSilenceId(trackId)) {
      const track = getTrack(trackId);
      if (track) {
        state.isPlaying = true;
        emit('playStateChange', true);
        startSilenceTimer(track.silenceDuration);
      }
      return;
    }

    audio.play().then(() => {
      state.isPlaying = true;
      emit('playStateChange', true);
    }).catch(() => {});
  }

  function pause() {
    clearSilenceTimer();
    stopSilenceUpdates();
    if (!audio) return;
    audio.pause();
    state.isPlaying = false;
    emit('playStateChange', false);
  }

  function togglePlay() {
    if (state.isPlaying) {
      pause();
    } else {
      if (state.queue.length === 0) {
        // Play entire library
        const lib = RadioLibrary.getLibrary();
        if (lib.length > 0) {
          play(lib.map(t => t.id), 0);
          return;
        }
      }
      resume();
    }
  }

  function next() {
    if (state.queue.length === 0) return;

    clearSilenceTimer();
    stopSilenceUpdates();

    if (state.repeat === 'one') {
      if (isSilenceId(state.queue[state.queueIndex])) {
        // For silence, restart silence timer
        const track = getTrack(state.queue[state.queueIndex]);
        if (track) {
          state.isPlaying = true;
          emit('playStateChange', true);
          startSilenceTimer(track.silenceDuration);
        }
        return;
      }
      audio.currentTime = 0;
      audio.play();
      return;
    }

    if (state.shuffle) {
      shufflePos++;
      if (shufflePos >= shuffleOrder.length) {
        if (state.repeat === 'all') {
          generateShuffleOrder();
          shufflePos = 0;
        } else {
          pause();
          emit('trackEnd');
          return;
        }
      }
      state.queueIndex = shuffleOrder[shufflePos];
    } else {
      state.queueIndex++;
      if (state.queueIndex >= state.queue.length) {
        if (state.repeat === 'all') {
          state.queueIndex = 0;
        } else {
          state.queueIndex = state.queue.length - 1;
          pause();
          emit('trackEnd');
          return;
        }
      }
    }

    playCurrent();
  }

  function prev() {
    if (state.queue.length === 0) return;

    clearSilenceTimer();
    stopSilenceUpdates();

    // If past 3 seconds, restart track
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }

    if (state.shuffle) {
      shufflePos--;
      if (shufflePos < 0) shufflePos = 0;
      state.queueIndex = shuffleOrder[shufflePos];
    } else {
      state.queueIndex--;
      if (state.queueIndex < 0) state.queueIndex = 0;
    }

    playCurrent();
  }

  function seek(percent) {
    if (!audio || !audio.duration) return;
    audio.currentTime = (percent / 1000) * audio.duration;
  }

  function setVolume(val) {
    state.volume = Math.max(0, Math.min(1, val));
    if (audio) audio.volume = state.volume;
    state.isMuted = state.volume === 0;
    emit('volumeChange', { volume: state.volume, muted: state.isMuted });
    saveSettings();
  }

  function toggleMute() {
    if (state.isMuted) {
      state.isMuted = false;
      audio.volume = state.volume || 0.75;
    } else {
      state.isMuted = true;
      audio.volume = 0;
    }
    emit('volumeChange', { volume: state.isMuted ? 0 : state.volume, muted: state.isMuted });
  }

  function toggleShuffle() {
    state.shuffle = !state.shuffle;
    if (state.shuffle) {
      generateShuffleOrder();
    }
    emit('queueChange', getQueueInfo());
    saveSettings();
  }

  function toggleRepeat() {
    const modes = ['off', 'all', 'one'];
    const idx = modes.indexOf(state.repeat);
    state.repeat = modes[(idx + 1) % modes.length];
    emit('queueChange', getQueueInfo());
    saveSettings();
  }

  // ──── Queue Management ────
  function addToQueue(trackIds) {
    if (!Array.isArray(trackIds)) trackIds = [trackIds];
    state.queue.push(...trackIds);
    emit('queueChange', getQueueInfo());
  }

  function removeFromQueue(index) {
    if (index < 0 || index >= state.queue.length) return;
    state.queue.splice(index, 1);
    if (index < state.queueIndex) state.queueIndex--;
    if (state.queueIndex >= state.queue.length) state.queueIndex = state.queue.length - 1;
    emit('queueChange', getQueueInfo());
  }

  function clearQueue() {
    clearSilenceTimer();
    stopSilenceUpdates();
    state.queue = [];
    state.queueIndex = -1;
    pause();
    emit('queueChange', getQueueInfo());
    emit('trackChange', { track: null, index: -1, queue: [] });
  }

  function getQueueInfo() {
    return {
      queue: state.queue,
      index: state.queueIndex,
      shuffle: state.shuffle,
      repeat: state.repeat,
    };
  }

  function getCurrentTrack() {
    if (state.queueIndex < 0 || state.queueIndex >= state.queue.length) return null;
    return getTrack(state.queue[state.queueIndex]);
  }

  // ──── Media Session API ────
  function updateMediaSession(track) {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.name,
      artist: track.artist || 'Unknown Artist',
      album: track.album || 'Radio Pro',
      artwork: track.art ? [
        { src: track.art, sizes: '512x512', type: 'image/png' }
      ] : []
    });
  }

  // ──── Persistence ────
  function saveSettings() {
    const data = {
      volume: state.volume,
      shuffle: state.shuffle,
      repeat: state.repeat,
    };
    localStorage.setItem('radiopro_settings', JSON.stringify(data));
  }

  function loadSettings() {
    try {
      const data = JSON.parse(localStorage.getItem('radiopro_settings'));
      if (data) {
        state.volume = data.volume ?? 0.75;
        state.shuffle = data.shuffle ?? false;
        state.repeat = data.repeat || 'off';
      }
    } catch (e) {}
  }

  function saveQueue() {
    const data = {
      queue: state.queue,
      queueIndex: state.queueIndex,
      shuffleOrder,
      shufflePos,
    };
    localStorage.setItem('radiopro_queue', JSON.stringify(data));
  }

  function loadQueue() {
    try {
      const data = JSON.parse(localStorage.getItem('radiopro_queue'));
      if (data && data.queue && data.queue.length > 0) {
        state.queue = data.queue;
        state.queueIndex = data.queueIndex || 0;
        shuffleOrder = data.shuffleOrder || [];
        shufflePos = data.shufflePos || 0;
        return true;
      }
    } catch (e) {}
    return false;
  }

  // ──── Init ────
  function init() {
    audio = document.getElementById('audio-engine');
    if (!audio) return;

    loadSettings();
    loadQueue();

    // Set initial volume
    audio.volume = state.volume;

    // DOM refs
    dom.btnPlay = document.getElementById('btn-play');
    dom.btnPrev = document.getElementById('btn-prev');
    dom.btnNext = document.getElementById('btn-next');
    dom.btnShuffle = document.getElementById('btn-shuffle');
    dom.btnRepeat = document.getElementById('btn-repeat');
    dom.btnMute = document.getElementById('btn-mute');
    dom.progressRange = document.getElementById('progress-range');
    dom.progressBar = document.getElementById('progress-bar');
    dom.progressHandle = document.getElementById('progress-handle');
    dom.volumeRange = document.getElementById('volume-range');
    dom.timeCurrent = document.getElementById('time-current');
    dom.timeTotal = document.getElementById('time-total');
    dom.playIcon = document.getElementById('play-icon');
    dom.pauseIcon = document.getElementById('pause-icon');
    dom.volumeIcon = document.getElementById('volume-icon');
    dom.muteIcon = document.getElementById('mute-icon');

    // Bind events
    dom.btnPlay.addEventListener('click', togglePlay);
    dom.btnPrev.addEventListener('click', prev);
    dom.btnNext.addEventListener('click', next);
    dom.btnShuffle.addEventListener('click', toggleShuffle);
    dom.btnRepeat.addEventListener('click', toggleRepeat);
    dom.btnMute.addEventListener('click', toggleMute);

    dom.volumeRange.addEventListener('input', (e) => {
      setVolume(parseInt(e.target.value) / 100);
    });

    dom.progressRange.addEventListener('input', (e) => {
      seek(parseInt(e.target.value));
    });

    // Audio events
    audio.addEventListener('timeupdate', () => {
      if (!audio.duration) return;
      const pct = (audio.currentTime / audio.duration) * 1000;
      dom.progressRange.value = pct;
      dom.progressBar.style.width = (pct / 10) + '%';
      dom.progressHandle.style.left = (pct / 10) + '%';
      dom.timeCurrent.textContent = formatTime(audio.currentTime);
      dom.timeTotal.textContent = formatTime(audio.duration);
      emit('timeUpdate', { current: audio.currentTime, duration: audio.duration });
    });

    audio.addEventListener('ended', () => {
      next();
    });

    audio.addEventListener('error', (e) => {
      console.warn('Audio error:', e);
    });

    // Update volume UI
    dom.volumeRange.value = state.volume * 100;

    // Update shuffle/repeat button states
    updateControlStates();

    // If we had a queue, restore the track info display (but don't auto-play)
    if (state.queue.length > 0 && state.queueIndex >= 0) {
      const track = getCurrentTrack();
      if (track) {
        emit('trackChange', { track, index: state.queueIndex, queue: state.queue });
      }
    }

    // Keyboard shortcuts
    document.addEventListener('keydown', handleKeyboard);
  }

  function handleKeyboard(e) {
    // Don't trigger if typing in input
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;

    switch (e.code) {
      case 'Space':
        e.preventDefault();
        togglePlay();
        break;
      case 'KeyN':
        next();
        break;
      case 'KeyP':
        prev();
        break;
      case 'KeyM':
        toggleMute();
        break;
      case 'KeyS':
        toggleShuffle();
        break;
      case 'KeyR':
        toggleRepeat();
        break;
      case 'ArrowRight':
        if (e.shiftKey) next();
        else if (audio && audio.duration) audio.currentTime = Math.min(audio.duration, audio.currentTime + 10);
        break;
      case 'ArrowLeft':
        if (e.shiftKey) prev();
        else if (audio) audio.currentTime = Math.max(0, audio.currentTime - 10);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setVolume(Math.min(1, state.volume + 0.05));
        dom.volumeRange.value = state.volume * 100;
        break;
      case 'ArrowDown':
        e.preventDefault();
        setVolume(Math.max(0, state.volume - 0.05));
        dom.volumeRange.value = state.volume * 100;
        break;
    }
  }

  function updateControlStates() {
    if (dom.btnShuffle) dom.btnShuffle.classList.toggle('active', state.shuffle);
    if (dom.btnRepeat) {
      dom.btnRepeat.classList.toggle('active', state.repeat !== 'off');
      dom.btnRepeat.title = `Repeat: ${state.repeat} (R)`;
    }
  }

  function formatTime(sec) {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  // ──── Public API ────
  return {
    init,
    on,
    play,
    pause,
    resume,
    togglePlay,
    next,
    prev,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    toggleRepeat,
    addToQueue,
    removeFromQueue,
    clearQueue,
    getQueueInfo,
    getCurrentTrack,
    getState: () => ({ ...state }),
    updateControlStates,
    formatTime,
    // Silence support
    isSilenceId,
    getSilenceDuration,
    createSilenceTrack,
  };
})();
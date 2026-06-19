/* ══════════════════════════════════════════════════════
   RADIO PRO — Library & Playlist Management
   Handles file upload, track storage, playlists CRUD
   ══════════════════════════════════════════════════════ */

window.RadioLibrary = (function () {
  const STORAGE_KEY = 'radiopro_library';
  const PLAYLISTS_KEY = 'radiopro_playlists';

  let library = [];
  let playlists = [];

  // ──── Callbacks ────
  const listeners = {
    libraryChange: [],
    playlistsChange: [],
  };

  function on(event, fn) {
    if (listeners[event]) listeners[event].push(fn);
  }
  function emit(event, data) {
    (listeners[event] || []).forEach(fn => fn(data));
  }

  // ──── Persistence ────
  function saveLibrary() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
    } catch (e) {
      console.error('Failed to save library:', e);
      // If quota exceeded, show toast
      if (e.name === 'QuotaExceededError') {
        showToast('Storage full. Try removing some tracks.', 'error');
      }
    }
  }

  function loadLibrary() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      library = data ? JSON.parse(data) : [];
    } catch (e) {
      library = [];
    }
  }

  function savePlaylists() {
    try {
      localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
    } catch (e) {
      console.error('Failed to save playlists:', e);
    }
  }

  function loadPlaylists() {
    try {
      const data = localStorage.getItem(PLAYLISTS_KEY);
      playlists = data ? JSON.parse(data) : [];
    } catch (e) {
      playlists = [];
    }
  }

  // ──── Library CRUD ────
  function getLibrary() {
    return library;
  }

  function getTrack(id) {
    return library.find(t => t.id === id);
  }

  function generateId() {
    return 'trk_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6);
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        // Remove data URL prefix, keep just the base64
        const base64 = reader.result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function generateGradient(name) {
    // Generate a consistent gradient based on name
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h1 = Math.abs(hash % 360);
    const h2 = (h1 + 40) % 360;
    return `linear-gradient(135deg, hsl(${h1}, 60%, 30%), hsl(${h2}, 70%, 20%))`;
  }

  async function addFiles(files) {
    const added = [];
    for (const file of files) {
      if (!file.type.startsWith('audio/')) continue;

      const fileData = await fileToBase64(file);

      // Try to get duration from audio element
      const duration = await getAudioDuration(file);

      // Extract name from filename
      const name = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');

      const track = {
        id: generateId(),
        name: name,
        artist: 'Unknown Artist',
        album: 'Local Library',
        duration: duration,
        fileData: fileData,
        mimeType: file.type,
        art: null,
        gradient: generateGradient(name),
        addedAt: new Date().toISOString(),
        size: file.size,
      };

      library.push(track);
      added.push(track);
    }

    if (added.length > 0) {
      saveLibrary();
      emit('libraryChange', library);
    }

    return added;
  }

  function getAudioDuration(file) {
    return new Promise((resolve) => {
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      audio.src = url;
      audio.addEventListener('loadedmetadata', () => {
        resolve(audio.duration);
        URL.revokeObjectURL(url);
      });
      audio.addEventListener('error', () => {
        resolve(0);
        URL.revokeObjectURL(url);
      });
      // Timeout fallback
      setTimeout(() => {
        resolve(0);
        URL.revokeObjectURL(url);
      }, 5000);
    });
  }

  function updateTrack(id, updates) {
    const idx = library.findIndex(t => t.id === id);
    if (idx === -1) return null;
    Object.assign(library[idx], updates);
    saveLibrary();
    emit('libraryChange', library);
    return library[idx];
  }

  function removeTrack(id) {
    library = library.filter(t => t.id !== id);
    // Also remove from all playlists
    playlists.forEach(pl => {
      pl.trackIds = pl.trackIds.filter(tid => tid !== id);
    });
    saveLibrary();
    savePlaylists();
    emit('libraryChange', library);
    emit('playlistsChange', playlists);
  }

  function clearLibrary() {
    library = [];
    playlists = [];
    saveLibrary();
    savePlaylists();
    emit('libraryChange', library);
    emit('playlistsChange', playlists);
  }

  function searchTracks(query) {
    if (!query) return library;
    const q = query.toLowerCase();
    return library.filter(t =>
      t.name.toLowerCase().includes(q) ||
      (t.artist && t.artist.toLowerCase().includes(q)) ||
      (t.album && t.album.toLowerCase().includes(q))
    );
  }

  // ──── Playlists CRUD ────
  function getPlaylists() {
    return playlists;
  }

  function getPlaylist(id) {
    return playlists.find(p => p.id === id);
  }

  function createPlaylist(name) {
    const pl = {
      id: 'pl_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6),
      name: name,
      trackIds: [],
      createdAt: new Date().toISOString(),
    };
    playlists.push(pl);
    savePlaylists();
    emit('playlistsChange', playlists);
    return pl;
  }

  function updatePlaylist(id, updates) {
    const idx = playlists.findIndex(p => p.id === id);
    if (idx === -1) return null;
    Object.assign(playlists[idx], updates);
    savePlaylists();
    emit('playlistsChange', playlists);
    return playlists[idx];
  }

  function deletePlaylist(id) {
    playlists = playlists.filter(p => p.id !== id);
    savePlaylists();
    emit('playlistsChange', playlists);
  }

  function addToPlaylist(playlistId, trackIds) {
    const pl = playlists.find(p => p.id === playlistId);
    if (!pl) return;
    if (!Array.isArray(trackIds)) trackIds = [trackIds];
    trackIds.forEach(id => {
      if (!pl.trackIds.includes(id)) {
        pl.trackIds.push(id);
      }
    });
    savePlaylists();
    emit('playlistsChange', playlists);
  }

  function removeFromPlaylist(playlistId, trackId) {
    const pl = playlists.find(p => p.id === playlistId);
    if (!pl) return;
    pl.trackIds = pl.trackIds.filter(id => id !== trackId);
    savePlaylists();
    emit('playlistsChange', playlists);
  }

  function reorderPlaylist(playlistId, fromIndex, toIndex) {
    const pl = playlists.find(p => p.id === playlistId);
    if (!pl) return;
    const item = pl.trackIds.splice(fromIndex, 1)[0];
    pl.trackIds.splice(toIndex, 0, item);
    savePlaylists();
    emit('playlistsChange', playlists);
  }

  function getPlaylistTracks(playlistId) {
    const pl = playlists.find(p => p.id === playlistId);
    if (!pl) return [];
    return pl.trackIds.map(id => {
      // Silence IDs are virtual - get the track from player, passing the exact ID
      if (isSilenceId(id)) {
        return RadioPlayer.createSilenceTrack(getSilenceDuration(id), id);
      }
      return library.find(t => t.id === id);
    }).filter(Boolean);
  }

  // ──── Silence Item Support ────
  const SILENCE_PREFIX = 'silence_';

  function isSilenceId(id) {
    return typeof id === 'string' && id.startsWith(SILENCE_PREFIX);
  }

  function generateSilenceIds(durationMs, count) {
    const ids = [];
    for (let i = 0; i < count; i++) {
      ids.push(SILENCE_PREFIX + durationMs + (count > 1 ? '_' + i : ''));
    }
    return ids;
  }

  function getSilenceDuration(id) {
    // ID format: "silence_3000" for single or "silence_3000_0" for multiple
    const withoutPrefix = id.slice(SILENCE_PREFIX.length);
    const parts = withoutPrefix.split('_');
    const ms = parseInt(parts[0], 10);
    return isNaN(ms) ? 5000 : ms;
  }

  // ──── Init ────
  function init() {
    loadLibrary();
    loadPlaylists();
  }

  return {
    init,
    on,
    getLibrary,
    getTrack,
    addFiles,
    updateTrack,
    removeTrack,
    clearLibrary,
    searchTracks,
    getPlaylists,
    getPlaylist,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addToPlaylist,
    removeFromPlaylist,
    reorderPlaylist,
    getPlaylistTracks,
    // Silence item support
    isSilenceId,
    generateSilenceIds,
    getSilenceDuration,
  };
})();

// ──── Toast utility (used by library and elsewhere) ────
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, 3000);
}
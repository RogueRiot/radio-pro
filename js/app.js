/* ══════════════════════════════════════════════════════
   RADIO PRO — Main App Controller
   SPA Router, page rendering, event wiring, UI state
   ══════════════════════════════════════════════════════ */

(function () {
  'use strict';

  // ──── State ────
  let currentPage = '/';
  let currentScheduleDay = null;
  let currentPlaylistId = null;
  let contextMenuTrackId = null;

  // ═══════════════════════════════════════════════════
  // INITIALIZATION
  // ═══════════════════════════════════════════════════

  document.addEventListener('DOMContentLoaded', () => {
    // Initialize all modules
    RadioLibrary.init();
    RadioSchedule.init();
    RadioPlayer.init();
    RadioMetadata.init();

    // Set default schedule day to today
    const today = new Date();
    const dayIndex = (today.getDay() + 6) % 7;
    currentScheduleDay = RadioSchedule.DAYS[dayIndex];

    // Wire up all UI events
    setupNavigation();
    setupLibrary();
    setupSchedule();
    setupSettings();
    setupModals();
    setupContextMenu();
    setupMobileNav();

    // Subscribe to data changes
    RadioLibrary.on('libraryChange', () => {
      renderTrackGrid();
      renderQuickTracks();
      updateCounts();
    });
    RadioLibrary.on('playlistsChange', () => {
      renderPlaylistList();
      updateCounts();
    });
    RadioSchedule.on('scheduleChange', () => {
      renderScheduleGrid();
      renderOnAirCards();
    });
    RadioPlayer.on('trackChange', () => {
      renderTrackGrid(); // Update playing highlight
    });

    // Auto-play scheduler events
    RadioSchedule.on('showAutoPlay', (data) => {
      const { show } = data;
      if (show.audioTrackId) {
        RadioPlayer.play([show.audioTrackId], 0);
        showToast(`🔴 Auto-playing: ${show.name}`, 'success');
      } else if (show.playlistId) {
        const tracks = RadioLibrary.getPlaylistTracks(show.playlistId);
        if (tracks.length > 0) {
          RadioPlayer.play(tracks.map(t => t.id), 0);
          showToast(`🔴 Auto-playing playlist: ${show.name}`, 'success');
        }
      }
    });
    RadioSchedule.on('showAutoStop', (data) => {
      RadioPlayer.pause();
      showToast(`⏹️ Show ended: ${data.show.name}`, 'info');
    });

    // Start the auto-play scheduler
    RadioSchedule.startScheduler();

    // Wire up custom time picker events
    setupTimePickerEvents();

    // Initial route
    navigateTo(location.hash.slice(1) || '/');
  });

  // ═══════════════════════════════════════════════════
  // SPA ROUTER
  // ═══════════════════════════════════════════════════

  function setupNavigation() {
    window.addEventListener('hashchange', () => {
      const route = location.hash.slice(1) || '/';
      navigateTo(route);
    });

    document.querySelectorAll('.nav-link').forEach(link => {
      link.addEventListener('click', (e) => {
        // Close mobile nav
        document.querySelector('.nav-links').classList.remove('open');
      });
    });
  }

  function navigateTo(route) {
    currentPage = route;

    // Hide all pages
    document.querySelectorAll('.page').forEach(p => {
      p.style.display = 'none';
    });

    // Show target page
    const page = document.querySelector(`[data-page="${route}"]`);
    if (page) {
      page.style.display = 'block';
      // Re-trigger animation
      page.style.animation = 'none';
      page.offsetHeight; // Force reflow
      page.style.animation = '';
    }

    // Update nav active state
    document.querySelectorAll('.nav-link').forEach(link => {
      link.classList.toggle('active', link.getAttribute('data-route') === route);
    });

    // Scroll to top
    window.scrollTo(0, 0);

    // Render page content
    switch (route) {
      case '/':
        renderHomePage();
        break;
      case '/library':
        renderTrackGrid();
        renderPlaylistList();
        updateCounts();
        break;
      case '/schedule':
        renderScheduleGrid();
        setupDaySelector();
        break;
      case '/settings':
        loadSettingsUI();
        break;
    }
  }

  // ═══════════════════════════════════════════════════
  // HOME PAGE
  // ═══════════════════════════════════════════════════

  function renderHomePage() {
    renderOnAirCards();
    renderQuickTracks();
    RadioMetadata.updateAllDisplays();
    RadioMetadata.updatePlayState();
  }

  function renderOnAirCards() {
    const container = document.getElementById('on-air-cards');
    if (!container) return;

    const result = RadioSchedule.getCurrentShow();

    if (!result) {
      container.innerHTML = `
        <div class="on-air-card current">
          <div class="on-air-badge">OFF AIR</div>
          <h3 class="on-air-show-name">No Shows Scheduled</h3>
          <p class="on-air-dj">Add shows in Schedule</p>
        </div>
        <div class="on-air-card next">
          <div class="on-air-badge">UP NEXT</div>
          <h3 class="on-air-show-name">—</h3>
          <p class="on-air-dj">—</p>
        </div>`;
      return;
    }

    const { show: currentShow, isLive } = result;
    const upcoming = RadioSchedule.getUpcomingShows(5);
    const nextEntry = upcoming.find(u => u.show.id !== currentShow.id);
    const nextShow = nextEntry ? nextEntry.show : null;

    const currentAudioTrack = currentShow.audioTrackId ? RadioLibrary.getTrack(currentShow.audioTrackId) : null;
    const nextAudioTrack = nextShow && nextShow.audioTrackId ? RadioLibrary.getTrack(nextShow.audioTrackId) : null;

    container.innerHTML = `
      <div class="on-air-card current">
        <div class="on-air-badge live">${isLive ? '● LIVE' : 'SCHEDULED'}</div>
        <h3 class="on-air-show-name">${escHtml(currentShow.name)}${currentAudioTrack ? ' <span class="show-audio-badge">🎶</span>' : ''}</h3>
        <p class="on-air-dj">🎤 ${escHtml(currentShow.dj)}</p>
        <p class="on-air-time">${RadioSchedule.formatTime12(currentShow.start)} – ${RadioSchedule.formatTime12(currentShow.end)}</p>
        ${currentShow.genre ? `<span class="show-genre ${RadioSchedule.getGenreClass(currentShow.genre)}">${escHtml(currentShow.genre)}</span>` : ''}
        ${currentAudioTrack ? `<p class="show-audio-label">🎵 ${escHtml(currentAudioTrack.name)}</p>` : ''}
      </div>
      <div class="on-air-card next">
        <div class="on-air-badge">UP NEXT</div>
        <h3 class="on-air-show-name">${nextShow ? escHtml(nextShow.name) : '—'}${nextAudioTrack ? ' <span class="show-audio-badge">🎶</span>' : ''}</h3>
        <p class="on-air-dj">${nextShow ? '🎤 ' + escHtml(nextShow.dj) : '—'}</p>
        <p class="on-air-time">${nextShow ? RadioSchedule.formatTime12(nextShow.start) + ' – ' + RadioSchedule.formatTime12(nextShow.end) : '—'}</p>
        ${nextShow && nextShow.genre ? `<span class="show-genre ${RadioSchedule.getGenreClass(nextShow.genre)}">${escHtml(nextShow.genre)}</span>` : ''}
        ${nextAudioTrack ? `<p class="show-audio-label">🎵 ${escHtml(nextAudioTrack.name)}</p>` : ''}
      </div>`;
  }

  function renderQuickTracks() {
    const container = document.getElementById('quick-tracks');
    if (!container) return;

    const lib = RadioLibrary.getLibrary();
    if (lib.length === 0) {
      container.innerHTML = '<p class="empty-state">Your library is empty. <a href="#/library">Add tracks</a> to get started.</p>';
      return;
    }

    // Show first 8 tracks
    const tracks = lib.slice(0, 8);
    container.innerHTML = tracks.map(track => `
      <div class="quick-track-card" data-track-id="${track.id}" onclick="window._appPlayTrack('${track.id}')">
        <div class="quick-track-art" style="${track.art ? '' : 'background:' + (track.gradient || 'var(--accent-dim)') + ''}">
          ${track.art ? `<img src="${track.art}" alt="">` : '🎵'}
        </div>
        <div class="quick-track-info">
          <p class="qt-title">${escHtml(track.name)}</p>
          <p class="qt-artist">${escHtml(track.artist || 'Unknown')}</p>
        </div>
      </div>
    `).join('');
  }

  // Global function for onclick handlers
  window._appPlayTrack = function (trackId) {
    const lib = RadioLibrary.getLibrary();
    const ids = lib.map(t => t.id);
    const idx = ids.indexOf(trackId);
    if (idx >= 0) {
      RadioPlayer.play(ids, idx);
    }
  };

  // ═══════════════════════════════════════════════════
  // LIBRARY PAGE
  // ═══════════════════════════════════════════════════

  function setupLibrary() {
    // Add files
    const btnAdd = document.getElementById('btn-add-files');
    const fileInput = document.getElementById('file-input');
    btnAdd.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async (e) => {
      if (e.target.files.length === 0) return;
      const added = await RadioLibrary.addFiles(e.target.files);
      showToast(`Added ${added.length} track${added.length > 1 ? 's' : ''}`, 'success');
      fileInput.value = '';
    });

    // Drag and drop
    const trackGrid = document.getElementById('track-grid');
    const pageLibrary = document.getElementById('page-library');
    pageLibrary.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      pageLibrary.style.outline = '2px dashed var(--accent)';
    });
    pageLibrary.addEventListener('dragleave', (e) => {
      e.preventDefault();
      pageLibrary.style.outline = '';
    });
    pageLibrary.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      pageLibrary.style.outline = '';
      const files = [...e.dataTransfer.files].filter(f => f.type.startsWith('audio/'));
      if (files.length > 0) {
        const added = await RadioLibrary.addFiles(files);
        showToast(`Added ${added.length} track${added.length > 1 ? 's' : ''}`, 'success');
      }
    });

    // Search
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('input', () => {
      renderTrackGrid(searchInput.value);
    });

    // View toggle
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const view = btn.getAttribute('data-view');
        if (trackGrid) trackGrid.classList.toggle('list-view', view === 'list');
      });
    });

    // Tabs
    document.querySelectorAll('.library-tabs .tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.library-tabs .tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const tabName = tab.getAttribute('data-tab');
        document.querySelectorAll('.library-tab-content').forEach(c => {
          c.style.display = c.getAttribute('data-tab-content') === tabName ? '' : 'none';
          c.classList.toggle('active', c.getAttribute('data-tab-content') === tabName);
        });
      });
    });

    // New playlist button
    document.getElementById('btn-new-playlist').addEventListener('click', () => {
      openPlaylistModal();
    });
  }

  function renderTrackGrid(searchQuery) {
    const grid = document.getElementById('track-grid');
    if (!grid) return;

    const tracks = searchQuery ? RadioLibrary.searchTracks(searchQuery) : RadioLibrary.getLibrary();
    const currentTrack = RadioPlayer.getCurrentTrack();

    if (tracks.length === 0) {
      grid.innerHTML = searchQuery
        ? '<p class="empty-state">No tracks match your search.</p>'
        : '<p class="empty-state">No tracks yet. Click <strong>+ Add Tracks</strong> to import audio files.</p>';
      return;
    }

    grid.innerHTML = tracks.map(track => {
      const isCurrent = currentTrack && currentTrack.id === track.id;
      return `
      <div class="track-card ${isCurrent ? 'playing' : ''}" data-track-id="${track.id}" 
           ondblclick="window._appPlayTrack('${track.id}')"
           oncontextmenu="window._appShowContext(event, '${track.id}')">
        <div class="track-card-art" style="${track.art ? '' : 'background:' + (track.gradient || '')}">
          ${track.art ? `<img src="${track.art}" alt="">` : '🎵'}
        </div>
        <div class="track-card-info">
          <p class="tc-title">${escHtml(track.name)}</p>
          <p class="tc-artist">${escHtml(track.artist || 'Unknown Artist')}</p>
          <p class="tc-duration">${track.duration ? RadioPlayer.formatTime(track.duration) : ''}</p>
        </div>
        <div class="track-card-actions">
          <button class="tc-action-btn" onclick="event.stopPropagation(); window._appPlayTrack('${track.id}')" title="Play">▶</button>
          <button class="tc-action-btn" onclick="event.stopPropagation(); window._appAddToQueue('${track.id}')" title="Add to Queue">+</button>
          <button class="tc-action-btn" onclick="event.stopPropagation(); window._appShowContext(event, '${track.id}')" title="More">⋯</button>
        </div>
      </div>`;
    }).join('');
  }

  window._appAddToQueue = function (trackId) {
    RadioPlayer.addToQueue(trackId);
    showToast('Added to queue', 'info');
  };

  function renderPlaylistList() {
    const container = document.getElementById('playlist-list');
    const detail = document.getElementById('playlist-detail');
    if (!container) return;

    // If we're viewing a playlist detail
    if (currentPlaylistId) {
      container.style.display = 'none';
      detail.style.display = '';
      renderPlaylistDetail(currentPlaylistId);
      return;
    }

    container.style.display = '';
    detail.style.display = 'none';

    const playlists = RadioLibrary.getPlaylists();
    if (playlists.length === 0) {
      container.innerHTML = '<p class="empty-state">No playlists created yet.</p>';
      return;
    }

    container.innerHTML = playlists.map(pl => `
      <div class="playlist-card" onclick="window._appOpenPlaylist('${pl.id}')">
        <div class="playlist-card-icon">🎶</div>
        <p class="playlist-card-name">${escHtml(pl.name)}</p>
        <p class="playlist-card-count">${pl.trackIds.length} track${pl.trackIds.length !== 1 ? 's' : ''}</p>
      </div>
    `).join('');
  }

  window._appOpenPlaylist = function (id) {
    currentPlaylistId = id;
    renderPlaylistList();
  };

  function renderPlaylistDetail(playlistId) {
    const pl = RadioLibrary.getPlaylist(playlistId);
    if (!pl) {
      currentPlaylistId = null;
      renderPlaylistList();
      return;
    }

    document.getElementById('playlist-detail-name').textContent = pl.name;

    const tracks = RadioLibrary.getPlaylistTracks(playlistId);
    const container = document.getElementById('playlist-tracks');
    const currentTrack = RadioPlayer.getCurrentTrack();

    if (tracks.length === 0) {
      container.innerHTML = '<p class="empty-state">This playlist is empty. Add tracks from the All Tracks tab.</p>';
      return;
    }

    container.innerHTML = tracks.map((track, i) => {
      const isCurrent = currentTrack && currentTrack.id === track.id;
      const isSilence = track.isSilence;
      return `
      <div class="track-list-item ${isCurrent ? 'playing' : ''} ${isSilence ? 'silence-item' : ''}" data-track-id="${track.id}" data-index="${i}"
           draggable="true"
           ondblclick="window._appPlayPlaylist('${playlistId}', ${i})"
           ondragstart="window._appDragStart(event, ${i})"
           ondragover="window._appDragOver(event)"
           ondrop="window._appDrop(event, '${playlistId}', ${i})"
           ondragend="window._appDragEnd(event)">
        <span class="tli-drag-handle" title="Drag to reorder">⠿</span>
        <span class="tli-num">${i + 1}</span>
        <div class="tli-art" style="background: ${isSilence ? '#333' : (track.art ? '' : (track.gradient || ''))}">
          ${track.art ? `<img src="${track.art}" alt="">` : (isSilence ? '🔇' : '🎵')}
        </div>
        <div class="tli-info">
          <p class="tli-title">${escHtml(track.name)}</p>
          <p class="tli-artist">${isSilence ? 'Silence' : escHtml(track.artist || 'Unknown Artist')}</p>
        </div>
        <span class="tli-duration">${track.duration ? RadioPlayer.formatTime(track.duration) : ''}</span>
        <button class="tc-action-btn" onclick="event.stopPropagation(); window._appRemoveFromPlaylist('${playlistId}', '${track.id}')" title="Remove">✕</button>
      </div>`;
    }).join('');
  }

  window._appPlayPlaylist = function (playlistId, startIndex) {
    const tracks = RadioLibrary.getPlaylistTracks(playlistId);
    if (tracks.length === 0) return;
    RadioPlayer.play(tracks.map(t => t.id), startIndex);
  };

  window._appRemoveFromPlaylist = function (playlistId, trackId) {
    RadioLibrary.removeFromPlaylist(playlistId, trackId);
    renderPlaylistDetail(playlistId);
  };

  // Back button in playlist detail
  document.addEventListener('click', (e) => {
    if (e.target.id === 'btn-back-playlists') {
      currentPlaylistId = null;
      renderPlaylistList();
    }
    if (e.target.id === 'btn-playlist-play') {
      if (currentPlaylistId) {
        window._appPlayPlaylist(currentPlaylistId, 0);
      }
    }
    if (e.target.id === 'btn-delete-playlist') {
      if (currentPlaylistId) {
        RadioLibrary.deletePlaylist(currentPlaylistId);
        currentPlaylistId = null;
        renderPlaylistList();
        showToast('Playlist deleted', 'info');
      }
    }
    // Add Silence button in playlist detail
    if (e.target.id === 'btn-add-silence-playlist') {
      if (currentPlaylistId) {
        // Reset dialog values
        document.getElementById('silence-duration').value = 5;
        document.getElementById('silence-count').value = 1;
        document.getElementById('silence-duration-val').textContent = '5s';
        document.getElementById('silence-count-val').textContent = '1';
        document.getElementById('silence-preview').textContent = 'Add 1 × 5s silence item';
        document.getElementById('modal-silence').style.display = 'flex';
      } else {
        showToast('Open a playlist first', 'info');
      }
    }
  });

  function updateCounts() {
    const trackCount = document.getElementById('track-count');
    const playlistCount = document.getElementById('playlist-count');
    if (trackCount) trackCount.textContent = RadioLibrary.getLibrary().length;
    if (playlistCount) playlistCount.textContent = RadioLibrary.getPlaylists().length;
  }

  // ═══════════════════════════════════════════════════
  // SCHEDULE PAGE
  // ═══════════════════════════════════════════════════

  function setupSchedule() {
    document.getElementById('btn-add-show').addEventListener('click', () => {
      openShowModal();
    });

    // Day selector click handler (delegated)
    document.getElementById('day-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('.day-btn');
      if (!btn) return;
      currentScheduleDay = btn.getAttribute('data-day');
      setupDaySelector();
      renderScheduleGrid();
    });
  }

  function setupDaySelector() {
    document.querySelectorAll('.day-btn').forEach(btn => {
      const day = btn.getAttribute('data-day');
      btn.classList.toggle('active', day === currentScheduleDay);
      btn.classList.toggle('today', RadioSchedule.isCurrentDay(day));
    });
  }

  function renderScheduleGrid() {
    const grid = document.getElementById('schedule-grid');
    if (!grid) return;

    if (!currentScheduleDay) {
      const today = new Date();
      const dayIndex = (today.getDay() + 6) % 7;
      currentScheduleDay = RadioSchedule.DAYS[dayIndex];
    }

    const shows = RadioSchedule.getShowsForDay(currentScheduleDay);
    const now = new Date();
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
                        now.getMinutes().toString().padStart(2, '0');

    if (shows.length === 0) {
      grid.innerHTML = `<p class="empty-state">No shows on ${RadioSchedule.getDayLabel(currentScheduleDay)}. Click <strong>+ Add Show</strong> to create one.</p>`;
      return;
    }

    grid.innerHTML = shows.map(show => {
      const isCurrentShow = RadioSchedule.isCurrentDay(currentScheduleDay) &&
                            currentTime >= show.start && currentTime < show.end;
      const hasAudio = !!show.audioTrackId;
      const hasPlaylist = !!show.playlistId;
      const audioTrack = hasAudio ? RadioLibrary.getTrack(show.audioTrackId) : null;
      const playlist = hasPlaylist ? RadioLibrary.getPlaylist(show.playlistId) : null;
      const badges = [];
      if (hasAudio) badges.push('<span class="show-audio-badge" title="Has attached audio">🎶</span>');
      if (hasPlaylist) badges.push('<span class="show-audio-badge" title="Has attached playlist">📋</span>');
      const labels = [];
      if (hasAudio && audioTrack) labels.push(`<p class="show-audio-label">🎵 ${escHtml(audioTrack.name)}</p>`);
      if (hasPlaylist && playlist) labels.push(`<p class="show-audio-label">📋 ${escHtml(playlist.name)} (${playlist.trackIds.length} tracks)</p>`);
      return `
      <div class="show-card ${isCurrentShow ? 'current-show' : ''}">
        <div class="show-time">
          <span class="st-start">${RadioSchedule.formatTime12(show.start)}</span>
          <span class="st-sep">–</span>
          <span class="st-end">${RadioSchedule.formatTime12(show.end)}</span>
        </div>
        <div class="show-info">
          <p class="show-name">${escHtml(show.name)} ${badges.join(' ')}</p>
          <p class="show-dj">🎤 ${escHtml(show.dj)}</p>
          ${labels.join('')}
        </div>
        ${show.genre ? `<span class="show-genre ${RadioSchedule.getGenreClass(show.genre)}">${escHtml(show.genre)}</span>` : ''}
        <div class="show-actions">
          ${isCurrentShow && (hasAudio || hasPlaylist) ? `<button class="show-action-btn show-action-play" onclick="window._appPlayShowAudio('${show.id}')" title="Play show content">▶</button>` : ''}
          <button class="show-action-btn" onclick="window._appEditShow('${show.id}')" title="Edit">✏️</button>
          <button class="show-action-btn" onclick="window._appDeleteShow('${show.id}')" title="Delete">🗑️</button>
        </div>
      </div>`;
    }).join('');
  }

  window._appEditShow = function (id) {
    const show = RadioSchedule.getShow(id);
    if (show) openShowModal(show);
  };

  window._appDeleteShow = function (id) {
    if (confirm('Delete this show?')) {
      RadioSchedule.deleteShow(id);
      showToast('Show deleted', 'info');
    }
  };

  window._appPlayShowAudio = function (showId) {
    const show = RadioSchedule.getShow(showId);
    if (show && show.audioTrackId) {
      RadioPlayer.play([show.audioTrackId], 0);
      showToast(`▶ Playing: ${show.name}`, 'success');
    }
  };

  // ═══════════════════════════════════════════════════
  // SETTINGS PAGE
  // ═══════════════════════════════════════════════════

  function setupSettings() {
    const volumeSlider = document.getElementById('setting-volume');
    const volumeVal = document.getElementById('setting-volume-val');
    volumeSlider.addEventListener('input', () => {
      volumeVal.textContent = volumeSlider.value + '%';
      RadioPlayer.setVolume(parseInt(volumeSlider.value) / 100);
      document.getElementById('volume-range').value = volumeSlider.value;
    });

    const crossfadeSlider = document.getElementById('setting-crossfade');
    const crossfadeVal = document.getElementById('setting-crossfade-val');
    crossfadeSlider.addEventListener('input', () => {
      crossfadeVal.textContent = crossfadeSlider.value + 's';
      saveSetting('crossfade', parseInt(crossfadeSlider.value));
    });

    const accentInput = document.getElementById('setting-accent');
    accentInput.addEventListener('input', () => {
      const color = accentInput.value;
      document.documentElement.style.setProperty('--accent', color);
      saveSetting('accent', color);
    });

    // Danger zone
    document.getElementById('btn-clear-library').addEventListener('click', () => {
      if (confirm('Delete all tracks and playlists? This cannot be undone.')) {
        RadioLibrary.clearLibrary();
        RadioPlayer.clearQueue();
        showToast('Library cleared', 'info');
      }
    });

    document.getElementById('btn-clear-schedule').addEventListener('click', () => {
      if (confirm('Delete all scheduled shows?')) {
        RadioSchedule.clearSchedule();
        showToast('Schedule cleared', 'info');
      }
    });

    document.getElementById('btn-reset-all').addEventListener('click', () => {
      if (confirm('Reset everything? This will clear all data including settings.')) {
        RadioLibrary.clearLibrary();
        RadioSchedule.clearSchedule();
        RadioPlayer.clearQueue();
        localStorage.removeItem('radiopro_settings');
        localStorage.removeItem('radiopro_queue');
        showToast('All data cleared', 'info');
        loadSettingsUI();
      }
    });
  }

  function loadSettingsUI() {
    const state = RadioPlayer.getState();
    const vol = Math.round(state.volume * 100);
    document.getElementById('setting-volume').value = vol;
    document.getElementById('setting-volume-val').textContent = vol + '%';

    const crossfade = loadSetting('crossfade', 3);
    document.getElementById('setting-crossfade').value = crossfade;
    document.getElementById('setting-crossfade-val').textContent = crossfade + 's';

    const accent = loadSetting('accent', '#00f0ff');
    document.getElementById('setting-accent').value = accent;
    document.documentElement.style.setProperty('--accent', accent);
  }

  function saveSetting(key, value) {
    try {
      const settings = JSON.parse(localStorage.getItem('radiopro_ui_settings') || '{}');
      settings[key] = value;
      localStorage.setItem('radiopro_ui_settings', JSON.stringify(settings));
    } catch (e) {}
  }

  function loadSetting(key, fallback) {
    try {
      const settings = JSON.parse(localStorage.getItem('radiopro_ui_settings') || '{}');
      return settings[key] ?? fallback;
    } catch (e) {
      return fallback;
    }
  }

  // ═══════════════════════════════════════════════════
  // MODALS
  // ═══════════════════════════════════════════════════

  function setupModals() {
    // Show modal
    document.getElementById('modal-show-close').addEventListener('click', closeShowModal);
    document.getElementById('btn-cancel-show').addEventListener('click', closeShowModal);
    document.getElementById('modal-show').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeShowModal();
    });

    // Silence modal
    document.getElementById('modal-silence-close').addEventListener('click', closeSilenceModal);
    document.getElementById('btn-cancel-silence').addEventListener('click', closeSilenceModal);
    document.getElementById('modal-silence').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeSilenceModal();
    });

    // Silence duration slider
    const silenceDur = document.getElementById('silence-duration');
    const silenceCount = document.getElementById('silence-count');
    const silenceDurVal = document.getElementById('silence-duration-val');
    const silenceCountVal = document.getElementById('silence-count-val');
    const silencePreview = document.getElementById('silence-preview');

    function updateSilencePreview() {
      const dur = parseInt(silenceDur.value, 10);
      const count = parseInt(silenceCount.value, 10);
      silenceDurVal.textContent = dur + 's';
      silenceCountVal.textContent = count;
      const label = dur >= 60 ? (dur / 60).toFixed(1) + 'm' : dur + 's';
      silencePreview.textContent = `Add ${count} × ${label} silence item${count > 1 ? 's' : ''}`;
    }

    silenceDur.addEventListener('input', updateSilencePreview);
    silenceCount.addEventListener('input', updateSilencePreview);

    // Silence form submit
    document.getElementById('form-silence').addEventListener('submit', (e) => {
      e.preventDefault();
      if (!currentPlaylistId) {
        showToast('No playlist selected', 'error');
        closeSilenceModal();
        return;
      }
      const durationMs = parseInt(silenceDur.value, 10) * 1000;
      const count = parseInt(silenceCount.value, 10);
      const ids = RadioLibrary.generateSilenceIds(durationMs, count);
      RadioLibrary.addToPlaylist(currentPlaylistId, ids);
      renderPlaylistDetail(currentPlaylistId);
      showToast(`Added ${count} silence item${count > 1 ? 's' : ''}`, 'success');
      closeSilenceModal();
    });

    document.getElementById('form-show').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('show-id').value;
      const audioVal = document.getElementById('show-audio').value;
      const playlistVal = document.getElementById('show-playlist').value;
      const data = {
        name: document.getElementById('show-name').value.trim(),
        dj: document.getElementById('show-dj').value.trim(),
        day: document.getElementById('show-day').value,
        start: document.getElementById('show-start').value,
        end: document.getElementById('show-end').value,
        genre: document.getElementById('show-genre').value.trim(),
        audioTrackId: audioVal || null,
        playlistId: playlistVal || null,
      };

      if (data.start >= data.end) {
        showToast('End time must be after start time', 'error');
        return;
      }

      if (id) {
        RadioSchedule.updateShow(id, data);
        showToast('Show updated', 'success');
      } else {
        RadioSchedule.addShow(data);
        showToast('Show added', 'success');
      }
      closeShowModal();
    });

    // Remove audio button in show form
    document.getElementById('btn-remove-audio').addEventListener('click', () => {
      document.getElementById('show-audio').value = '';
      document.getElementById('show-audio-hint').style.display = 'none';
    });

    // Update hint when audio selector changes
    document.getElementById('show-audio').addEventListener('change', (e) => {
      const hint = document.getElementById('show-audio-hint');
      const currentSpan = document.getElementById('show-audio-current');
      const val = e.target.value;
      if (val) {
        const track = RadioLibrary.getTrack(val);
        if (track) {
          currentSpan.textContent = track.name;
          hint.style.display = 'flex';
        }
      } else {
        hint.style.display = 'none';
      }
    });

    // Remove playlist button
    document.getElementById('btn-remove-playlist').addEventListener('click', () => {
      document.getElementById('show-playlist').value = '';
      document.getElementById('show-playlist-hint').style.display = 'none';
    });

    // Update hint when playlist selector changes
    document.getElementById('show-playlist').addEventListener('change', (e) => {
      const hint = document.getElementById('show-playlist-hint');
      const currentSpan = document.getElementById('show-playlist-current');
      const val = e.target.value;
      if (val) {
        const pl = RadioLibrary.getPlaylist(val);
        if (pl) {
          currentSpan.textContent = pl.name + ' (' + pl.trackIds.length + ' tracks)';
          hint.style.display = 'flex';
        }
      } else {
        hint.style.display = 'none';
      }
    });

    // Playlist modal
    document.getElementById('modal-playlist-close').addEventListener('click', closePlaylistModal);
    document.getElementById('btn-cancel-playlist').addEventListener('click', closePlaylistModal);
    document.getElementById('modal-playlist').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closePlaylistModal();
    });

    document.getElementById('form-playlist').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('playlist-name-input').value.trim();
      if (!name) return;

      const id = document.getElementById('playlist-id').value;
      if (id) {
        RadioLibrary.updatePlaylist(id, { name });
        showToast('Playlist renamed', 'success');
      } else {
        RadioLibrary.createPlaylist(name);
        showToast('Playlist created', 'success');
      }
      closePlaylistModal();
    });
  }

  function populateAudioTrackSelector(selectedTrackId) {
    const select = document.getElementById('show-audio');
    const hint = document.getElementById('show-audio-hint');
    const currentSpan = document.getElementById('show-audio-current');
    const lib = RadioLibrary.getLibrary();

    // Build options
    select.innerHTML = '<option value="">— None —</option>';
    lib.forEach(track => {
      const opt = document.createElement('option');
      opt.value = track.id;
      opt.textContent = track.name + (track.artist && track.artist !== 'Unknown Artist' ? ' — ' + track.artist : '');
      if (track.id === selectedTrackId) opt.selected = true;
      select.appendChild(opt);
    });

    // Show/hide the current track hint
    if (selectedTrackId && lib.find(t => t.id === selectedTrackId)) {
      const track = lib.find(t => t.id === selectedTrackId);
      currentSpan.textContent = track.name;
      hint.style.display = 'flex';
    } else {
      hint.style.display = 'none';
    }
  }

  function populatePlaylistSelector(selectedPlaylistId) {
    const select = document.getElementById('show-playlist');
    const hint = document.getElementById('show-playlist-hint');
    const currentSpan = document.getElementById('show-playlist-current');
    const playlists = RadioLibrary.getPlaylists();

    // Build options
    select.innerHTML = '<option value="">— None —</option>';
    playlists.forEach(pl => {
      const opt = document.createElement('option');
      opt.value = pl.id;
      opt.textContent = pl.name + ' (' + pl.trackIds.length + ' tracks)';
      if (pl.id === selectedPlaylistId) opt.selected = true;
      select.appendChild(opt);
    });

    // Show/hide the hint
    if (selectedPlaylistId) {
      const pl = playlists.find(p => p.id === selectedPlaylistId);
      if (pl) {
        currentSpan.textContent = pl.name + ' (' + pl.trackIds.length + ' tracks)';
        hint.style.display = 'flex';
      } else {
        hint.style.display = 'none';
      }
    } else {
      hint.style.display = 'none';
    }
  }

  function openShowModal(show) {
    const modal = document.getElementById('modal-show');
    const form = document.getElementById('form-show');
    document.getElementById('modal-show-title').textContent = show ? 'Edit Show' : 'Add Show';
    initTimePickers();

    // Populate playlist selector (do this before setting values)
    populatePlaylistSelector(show ? show.playlistId || null : null);

    if (show) {
      document.getElementById('show-id').value = show.id;
      document.getElementById('show-name').value = show.name;
      document.getElementById('show-dj').value = show.dj;
      document.getElementById('show-day').value = show.day;
      setTimePickerValue('show-start', show.start);
      setTimePickerValue('show-end', show.end);
      document.getElementById('show-genre').value = show.genre || '';
      populateAudioTrackSelector(show.audioTrackId || null);
    } else {
      form.reset();
      document.getElementById('show-id').value = '';
      document.getElementById('show-day').value = currentScheduleDay || 'monday';
      populateAudioTrackSelector(null);
      // Reset playlist hint
      document.getElementById('show-playlist').value = '';
      document.getElementById('show-playlist-hint').style.display = 'none';
      // Set sensible defaults (rounded to nearest half hour)
      const now = new Date();
      const minutes = now.getHours() * 60 + now.getMinutes();
      const rounded = Math.ceil(minutes / 30) * 30;
      const h = Math.floor(rounded / 60) % 24;
      const m = rounded % 60;
      const startStr = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
      const endStr = String((h + 1) % 24).padStart(2, '0') + ':' + String(m).padStart(2, '0');
      setTimePickerValue('show-start', startStr);
      setTimePickerValue('show-end', endStr);
    }

    modal.style.display = 'flex';
  }

  function closeShowModal() {
    document.getElementById('modal-show').style.display = 'none';
  }

  // ──── Custom Time Picker ────

  function initTimePickers() {
    // Only populate if not already initialized
    document.querySelectorAll('.time-picker').forEach(picker => {
      const hourSelect = picker.querySelector('.tp-hour');
      if (hourSelect.options.length === 0) {
        // Populate hours (1-12)
        for (let i = 1; i <= 12; i++) {
          const opt = document.createElement('option');
          opt.value = String(i);
          opt.textContent = String(i).padStart(2, '0');
          hourSelect.appendChild(opt);
        }
        // Populate minutes (00–59, step 1)
        const minuteSelect = picker.querySelector('.tp-minute');
        for (let m = 0; m <= 59; m++) {
          const opt = document.createElement('option');
          opt.value = String(m).padStart(2, '0');
          opt.textContent = String(m).padStart(2, '0');
          minuteSelect.appendChild(opt);
        }
      }
    });
  }

  function time24to12(time24) {
    const [h, m] = time24.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return { hour: String(h12), minute: String(m).padStart(2, '0'), ampm };
  }

  function time12to24(hour12, minute, ampm) {
    let h = parseInt(hour12, 10);
    if (ampm === 'PM' && h !== 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return String(h).padStart(2, '0') + ':' + minute;
  }

  function setTimePickerValue(inputId, time24) {
    const picker = document.querySelector(`.time-picker[data-for="${inputId}"]`);
    if (!picker || !time24) return;
    const { hour, minute, ampm } = time24to12(time24);
    picker.querySelector('.tp-hour').value = hour;
    picker.querySelector('.tp-minute').value = minute;
    picker.querySelector('.tp-ampm').value = ampm;
    // Update hidden input
    const hidden = document.getElementById(inputId);
    if (hidden) hidden.value = time24;
  }

  function setupTimePickerEvents() {
    document.querySelectorAll('.time-picker').forEach(picker => {
      const selects = picker.querySelectorAll('select');
      selects.forEach(sel => {
        sel.addEventListener('change', () => {
          const hiddenId = picker.getAttribute('data-for');
          const hidden = document.getElementById(hiddenId);
          if (!hidden) return;
          const hour = picker.querySelector('.tp-hour').value;
          const minute = picker.querySelector('.tp-minute').value;
          const ampm = picker.querySelector('.tp-ampm').value;
          if (hour && minute && ampm) {
            hidden.value = time12to24(hour, minute, ampm);
          }
        });
      });
    });
  }

  function openPlaylistModal(playlist) {
    const modal = document.getElementById('modal-playlist');
    document.getElementById('modal-playlist-title').textContent = playlist ? 'Rename Playlist' : 'New Playlist';

    if (playlist) {
      document.getElementById('playlist-id').value = playlist.id;
      document.getElementById('playlist-name-input').value = playlist.name;
    } else {
      document.getElementById('playlist-id').value = '';
      document.getElementById('playlist-name-input').value = '';
    }

    modal.style.display = 'flex';
  }

  function closePlaylistModal() {
    document.getElementById('modal-playlist').style.display = 'none';
  }

  function closeSilenceModal() {
    document.getElementById('modal-silence').style.display = 'none';
  }

  // ═══════════════════════════════════════════════════
  // CONTEXT MENU
  // ═══════════════════════════════════════════════════

  function setupContextMenu() {
    const menu = document.getElementById('context-menu');

    // Close context menu on click elsewhere
    document.addEventListener('click', () => {
      menu.style.display = 'none';
    });

    // Context menu actions
    menu.querySelectorAll('.ctx-item').forEach(item => {
      item.addEventListener('click', () => {
        const action = item.getAttribute('data-action');
        if (!contextMenuTrackId) return;

        switch (action) {
          case 'play':
            window._appPlayTrack(contextMenuTrackId);
            break;
          case 'queue':
            window._appAddToQueue(contextMenuTrackId);
            break;
          case 'playlist':
            // Show playlist submenu (simplified: add to first playlist)
            const playlists = RadioLibrary.getPlaylists();
            if (playlists.length === 0) {
              showToast('Create a playlist first', 'info');
            } else {
              // Prompt user to pick a playlist (simplified)
              const names = playlists.map((p, i) => `${i + 1}. ${p.name}`).join('\n');
              const choice = prompt(`Add to playlist:\n${names}\n\nEnter number:`);
              if (choice) {
                const idx = parseInt(choice) - 1;
                if (idx >= 0 && idx < playlists.length) {
                  RadioLibrary.addToPlaylist(playlists[idx].id, contextMenuTrackId);
                  showToast(`Added to "${playlists[idx].name}"`, 'success');
                }
              }
            }
            break;
          case 'delete':
            if (confirm('Remove this track from your library?')) {
              RadioLibrary.removeTrack(contextMenuTrackId);
              showToast('Track removed', 'info');
            }
            break;
        }

        menu.style.display = 'none';
      });
    });
  }

  window._appShowContext = function (event, trackId) {
    event.preventDefault();
    event.stopPropagation();
    contextMenuTrackId = trackId;

    const menu = document.getElementById('context-menu');
    menu.style.display = 'block';

    // Position menu
    let x = event.clientX;
    let y = event.clientY;

    // Ensure within viewport
    const rect = menu.getBoundingClientRect();
    if (x + 180 > window.innerWidth) x = window.innerWidth - 190;
    if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 10;

    menu.style.left = x + 'px';
    menu.style.top = y + 'px';
  };

  // ──── Playlist Drag & Drop Reorder ────
  let _dragFromIndex = -1;

  window._appDragStart = function (event, index) {
    _dragFromIndex = index;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
    event.target.classList.add('dragging');
  };

  window._appDragOver = function (event) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    // Highlight drop target
    const items = document.querySelectorAll('#playlist-tracks .track-list-item');
    items.forEach(el => el.classList.remove('drag-over'));
    event.currentTarget.classList.add('drag-over');
  };

  window._appDrop = function (event, playlistId, toIndex) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.classList.remove('drag-over');
    const fromIndex = _dragFromIndex;
    if (fromIndex >= 0 && fromIndex !== toIndex && currentPlaylistId) {
      RadioLibrary.reorderPlaylist(currentPlaylistId, fromIndex, toIndex);
      renderPlaylistDetail(currentPlaylistId);
    }
    _dragFromIndex = -1;
  };

  window._appDragEnd = function (event) {
    event.target.classList.remove('dragging');
    document.querySelectorAll('#playlist-tracks .track-list-item').forEach(el => {
      el.classList.remove('drag-over');
    });
    _dragFromIndex = -1;
  };

  // ═══════════════════════════════════════════════════
  // MOBILE NAV
  // ═══════════════════════════════════════════════════

  function setupMobileNav() {
    const toggle = document.getElementById('nav-toggle');
    const links = document.querySelector('.nav-links');
    toggle.addEventListener('click', () => {
      links.classList.toggle('open');
    });
  }

  // ═══════════════════════════════════════════════════
  // UTILITIES
  // ═══════════════════════════════════════════════════

  function escHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

})();
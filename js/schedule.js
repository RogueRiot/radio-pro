/* ══════════════════════════════════════════════════════
   RADIO PRO — Schedule & Shows Management
   Handles program guide CRUD and current-show detection
   ══════════════════════════════════════════════════════ */

window.RadioSchedule = (function () {
  const STORAGE_KEY = 'radiopro_schedule';
  let shows = [];

  const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const DAY_LABELS = {
    monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday',
    thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday'
  };

  // ──── Callbacks ────
  const listeners = { scheduleChange: [], showAutoPlay: [], showAutoStop: [] };

  function on(event, fn) {
    if (listeners[event]) listeners[event].push(fn);
  }
  function emit(event, data) {
    (listeners[event] || []).forEach(fn => fn(data));
  }

  // ──── Persistence ────
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(shows));
    } catch (e) {
      console.error('Failed to save schedule:', e);
    }
  }

  function load() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      shows = data ? JSON.parse(data) : [];
    } catch (e) {
      shows = [];
    }
  }

  // ──── CRUD ────
  function getShows() {
    return shows;
  }

  function getShowsForDay(day) {
    return shows
      .filter(s => s.day === day)
      .sort((a, b) => a.start.localeCompare(b.start));
  }

  function getShow(id) {
    return shows.find(s => s.id === id);
  }

  function addShow(data) {
    const show = {
      id: 'show_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 6),
      name: data.name,
      dj: data.dj,
      day: data.day,
      start: data.start,
      end: data.end,
      genre: data.genre || 'Other',
      audioTrackId: data.audioTrackId || null,
      playlistId: data.playlistId || null,
      createdAt: new Date().toISOString(),
    };
    shows.push(show);
    save();
    emit('scheduleChange', shows);
    return show;
  }

  function updateShow(id, data) {
    const idx = shows.findIndex(s => s.id === id);
    if (idx === -1) return null;
    Object.assign(shows[idx], data);
    save();
    emit('scheduleChange', shows);
    return shows[idx];
  }

  function deleteShow(id) {
    shows = shows.filter(s => s.id !== id);
    save();
    emit('scheduleChange', shows);
  }

  function clearSchedule() {
    shows = [];
    save();
    emit('scheduleChange', shows);
  }

  // ──── Current Show Detection ────
  function getCurrentShow() {
    const now = new Date();
    const dayIndex = (now.getDay() + 6) % 7; // JS Sunday=0 → Monday=0
    const today = DAYS[dayIndex];
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
                        now.getMinutes().toString().padStart(2, '0');

    const todayShows = getShowsForDay(today);

    for (const show of todayShows) {
      if (currentTime >= show.start && currentTime < show.end) {
        return { show, isLive: true };
      }
    }

    // Find next show today
    for (const show of todayShows) {
      if (currentTime < show.start) {
        return { show, isLive: false };
      }
    }

    // Next show is tomorrow
    const tomorrowIndex = (dayIndex + 1) % 7;
    const tomorrow = DAYS[tomorrowIndex];
    const tomorrowShows = getShowsForDay(tomorrow);
    if (tomorrowShows.length > 0) {
      return { show: tomorrowShows[0], isLive: false };
    }

    return null;
  }

  function getUpcomingShows(count = 3) {
    const now = new Date();
    const dayIndex = (now.getDay() + 6) % 7;
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
                        now.getMinutes().toString().padStart(2, '0');

    const result = [];
    let checkDay = dayIndex;
    let daysChecked = 0;

    while (result.length < count && daysChecked < 7) {
      const day = DAYS[checkDay];
      const dayShows = getShowsForDay(day);

      for (const show of dayShows) {
        if (daysChecked === 0 && show.end <= currentTime) continue; // Skip past shows today
        result.push({ show, day });
        if (result.length >= count) break;
      }

      checkDay = (checkDay + 1) % 7;
      daysChecked++;
    }

    return result;
  }

  // ──── Audio Attachment ────
  function setShowAudio(showId, trackId) {
    const show = getShow(showId);
    if (show) {
      show.audioTrackId = trackId || null;
      save();
      emit('scheduleChange', shows);
    }
  }

  function removeShowAudio(showId) {
    setShowAudio(showId, null);
  }

  function getShowAudioTrackId(showId) {
    const show = getShow(showId);
    return show ? show.audioTrackId : null;
  }

  // ──── Auto-Play Scheduler ────
  let schedulerInterval = null;
  let currentlyAutoPlayingShowId = null;

  function startScheduler() {
    if (schedulerInterval) return;
    // Check every 15 seconds for show start/end
    schedulerInterval = setInterval(checkScheduleForAutoPlay, 15000);
    // Also do an immediate check
    checkScheduleForAutoPlay();
  }

  function stopScheduler() {
    if (schedulerInterval) {
      clearInterval(schedulerInterval);
      schedulerInterval = null;
    }
  }

  function checkScheduleForAutoPlay() {
    const now = new Date();
    const dayIndex = (now.getDay() + 6) % 7;
    const today = DAYS[dayIndex];
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const currentTime = now.getHours().toString().padStart(2, '0') + ':' +
                        now.getMinutes().toString().padStart(2, '0');

    const todayShows = getShowsForDay(today);

    for (const show of todayShows) {
      const hasContent = show.audioTrackId || show.playlistId;
      if (!hasContent) continue;

      const [startH, startM] = show.start.split(':').map(Number);
      const [endH, endM] = show.end.split(':').map(Number);
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      // Show is starting now (within the last 60 seconds window)
      if (currentMinutes === startMinutes && currentlyAutoPlayingShowId !== show.id) {
        currentlyAutoPlayingShowId = show.id;
        emit('showAutoPlay', { show });
        return;
      }

      // Show has ended
      if (currentMinutes === endMinutes && currentlyAutoPlayingShowId === show.id) {
        currentlyAutoPlayingShowId = null;
        emit('showAutoStop', { show });
        return;
      }
    }

    // If no show with content is currently live, clear the auto-play state
    if (currentlyAutoPlayingShowId) {
      const liveShow = todayShows.find(s =>
        s.id === currentlyAutoPlayingShowId &&
        (s.audioTrackId || s.playlistId) &&
        currentTime >= s.start && currentTime < s.end
      );
      if (!liveShow) {
        currentlyAutoPlayingShowId = null;
      }
    }
  }

  // ──── Genre Helper ────
  function getGenreClass(genre) {
    if (!genre) return 'genre-other';
    const g = genre.toLowerCase();
    if (g.includes('house') || g.includes('dance')) return 'genre-house';
    if (g.includes('jazz') || g.includes('blues')) return 'genre-jazz';
    if (g.includes('hip') || g.includes('rap') || g.includes('hop')) return 'genre-hip-hop';
    if (g.includes('electronic') || g.includes('edm') || g.includes('techno') || g.includes('trance')) return 'genre-electronic';
    if (g.includes('rock') || g.includes('metal') || g.includes('punk')) return 'genre-rock';
    return 'genre-other';
  }

  function getDayLabel(day) {
    return DAY_LABELS[day] || day;
  }

  function formatTime12(time24) {
    const [h, m] = time24.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + ampm;
  }

  function isCurrentDay(day) {
    const now = new Date();
    const dayIndex = (now.getDay() + 6) % 7;
    return DAYS[dayIndex] === day;
  }

  // ──── Init ────
  function init() {
    load();
  }

  return {
    init,
    on,
    getShows,
    getShowsForDay,
    getShow,
    addShow,
    updateShow,
    deleteShow,
    clearSchedule,
    getCurrentShow,
    getUpcomingShows,
    getGenreClass,
    getDayLabel,
    formatTime12,
    isCurrentDay,
    DAYS,
    setShowAudio,
    removeShowAudio,
    getShowAudioTrackId,
    startScheduler,
    stopScheduler,
  };
})();
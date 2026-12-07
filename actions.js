'use strict';

/**
 * Bolívar Study & Focus Hub - Lógica modular V4
 * Temporizador Pomodoro configurable, Web Audio API, tareas persistentes, métricas diarias y tema Claro/Oscuro.
 */
document.addEventListener('DOMContentLoaded', () => {
  const TASKS_STORAGE_KEY = 'bolivar_focus_hub_tasks_v1';
  const STATS_STORAGE_KEY = 'bolivar_focus_hub_stats_v1';
  const THEME_STORAGE_KEY = 'bolivar_focus_hub_theme_v1';
  const SUBJECTS = ['Math', 'Science', 'English', 'History', 'AI'];

  const MODE_CONFIG = {
    focus: { label: 'Enfoque Profundo', defaultMinutes: 25, maxMinutes: 120, isFixedSeconds: false },
    'short-break': { label: 'Descanso Corto', defaultMinutes: 5, maxMinutes: 60, isFixedSeconds: false },
    'long-break': { label: 'Descanso Largo', defaultMinutes: 15, maxMinutes: 90, isFixedSeconds: false },
    demo: { label: 'Demo Rápida (10s)', fixedSeconds: 10, isFixedSeconds: true },
  };

  const state = {
    mode: 'focus',
    durationsMinutes: {
      focus: MODE_CONFIG.focus.defaultMinutes,
      'short-break': MODE_CONFIG['short-break'].defaultMinutes,
      'long-break': MODE_CONFIG['long-break'].defaultMinutes,
    },
    totalDurationSeconds: MODE_CONFIG.focus.defaultMinutes * 60,
    secondsRemaining: MODE_CONFIG.focus.defaultMinutes * 60,
    isRunning: false,
    isCompleted: false,
    intervalId: null,
    completedSessions: 0,
    studiedMinutesToday: 0,
    theme: 'light',
    tasks: [],
    nextTaskId: 1,
  };

  const elements = {
    themeToggle: document.getElementById('theme-toggle'),
    statusPill: document.getElementById('session-status'),
    timerDisplay: document.getElementById('timer-display'),
    progressTrack: document.getElementById('timer-progress-track'),
    progressFill: document.getElementById('timer-progress-fill'),
    progressLabel: document.getElementById('timer-progress-label'),
    startBtn: document.getElementById('btn-start'),
    pauseBtn: document.getElementById('btn-pause'),
    resetBtn: document.getElementById('btn-reset'),
    modeButtons: document.querySelectorAll('.mode-btn'),
    configInputs: document.querySelectorAll('[data-config-mode]'),
    taskForm: document.getElementById('task-form'),
    taskInput: document.getElementById('task-input'),
    taskSubject: document.getElementById('task-subject'),
    taskList: document.getElementById('task-list'),
    tasksEmpty: document.getElementById('tasks-empty'),
    statSessions: document.getElementById('stat-sessions'),
    statMinutes: document.getElementById('stat-minutes'),
    statTasksDone: document.getElementById('stat-tasks-done'),
    statTasksTotal: document.getElementById('stat-tasks-total'),
  };

  let audioCtx = null;

  /** Inicializa o reanuda el contexto de Web Audio API tras interacción del usuario. */
  function unlockAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    if (!audioCtx) {
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  /** Genera una alerta sonora armónica mediante Web Audio API al finalizar un bloque. */
  function playCompletionAlert() {
    try {
      const ctx = unlockAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];

      notes.forEach((frequency, index) => {
        const startTime = now + index * 0.16;
        const duration = index === notes.length - 1 ? 0.45 : 0.22;

        const oscillator = ctx.createOscillator();
        const gainNode = ctx.createGain();

        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(frequency, startTime);

        gainNode.gain.setValueAtTime(0.0001, startTime);
        gainNode.gain.exponentialRampToValueAtTime(0.22, startTime + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        oscillator.connect(gainNode);
        gainNode.connect(ctx.destination);

        oscillator.start(startTime);
        oscillator.stop(startTime + duration + 0.02);
      });
    } catch (_error) {
      // Silencia fallos si el navegador restringe Web Audio API en el entorno actual.
    }
  }

  /** Devuelve la duración total en segundos configurada para un modo. */
  function getModeDurationSeconds(modeKey) {
    const config = MODE_CONFIG[modeKey];
    if (!config) return 25 * 60;
    if (config.isFixedSeconds) return config.fixedSeconds;
    return state.durationsMinutes[modeKey] * 60;
  }

  /** Formatea segundos totales como MM:SS. */
  function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  /** Actualiza el ancho, porcentaje y atributos ARIA de la barra de progreso. */
  function updateProgressUI() {
    const total = Math.max(1, state.totalDurationSeconds);
    const elapsed = Math.max(0, total - state.secondsRemaining);
    const percent = Math.min(100, Math.round((elapsed / total) * 100));

    elements.progressFill.style.width = `${percent}%`;
    elements.progressFill.classList.toggle('is-complete', state.isCompleted);
    elements.progressTrack.setAttribute('aria-valuenow', String(percent));
    elements.progressLabel.textContent = `${percent}% completado`;
  }

  /** Sincroniza el reloj, barra de progreso, estado de botones y título de la pestaña. */
  function updateTimerUI() {
    const formatted = formatTime(state.secondsRemaining);
    elements.timerDisplay.textContent = formatted;
    elements.startBtn.disabled = state.isRunning;
    elements.pauseBtn.disabled = !state.isRunning;

    if (state.isRunning) {
      elements.statusPill.textContent = `${MODE_CONFIG[state.mode].label} activo`;
      document.title = `${formatted} · Bolívar Study & Focus Hub`;
    } else if (state.isCompleted) {
      elements.statusPill.textContent = 'Bloque finalizado';
      document.title = '¡Tiempo finalizado! · Bolívar Study & Focus Hub';
    } else if (state.secondsRemaining < state.totalDurationSeconds) {
      elements.statusPill.textContent = 'En pausa';
      document.title = 'Bolívar Study & Focus Hub';
    } else {
      elements.statusPill.textContent = 'Listo para enfocar';
      document.title = 'Bolívar Study & Focus Hub';
    }

    updateProgressUI();
  }

  /** Devuelve la clave de fecha local actual en formato YYYY-MM-DD. */
  function getTodayKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /** Aplica el tema claro u oscuro en el documento y sincroniza el botón. */
  function applyTheme(nextTheme) {
    const theme = nextTheme === 'dark' ? 'dark' : 'light';
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    elements.themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
    elements.themeToggle.textContent = theme === 'dark' ? 'Modo claro' : 'Modo oscuro';
  }

  /** Carga la preferencia de tema guardada en localStorage. */
  function loadTheme() {
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
    } catch (_error) {
      applyTheme('light');
    }
  }

  /** Alterna entre Modo Claro y Modo Oscuro y guarda la elección. */
  function toggleTheme() {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch (_error) {
      // Ignora errores de acceso restringido a localStorage.
    }
  }

  /** Guarda las estadísticas del día actual en localStorage. */
  function saveDailyStats() {
    try {
      const payload = {
        date: getTodayKey(),
        sessions: state.completedSessions,
        minutes: state.studiedMinutesToday,
      };
      window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(payload));
    } catch (_error) {
      // Ignora errores de cuota o acceso restringido a localStorage.
    }
  }

  /** Carga las estadísticas de estudio si corresponden a la fecha de hoy. */
  function loadDailyStats() {
    try {
      const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (!parsed || parsed.date !== getTodayKey()) return;

      state.completedSessions = Number.isFinite(parsed.sessions) ? Math.max(0, parsed.sessions) : 0;
      state.studiedMinutesToday = Number.isFinite(parsed.minutes) ? Math.max(0, parsed.minutes) : 0;
    } catch (_error) {
      state.completedSessions = 0;
      state.studiedMinutesToday = 0;
    }
  }

  /** Actualiza los contadores del resumen diario de estudio. */
  function updateStatsUI() {
    const completedTasks = state.tasks.filter((task) => task.completed).length;
    elements.statSessions.textContent = String(state.completedSessions);
    elements.statMinutes.textContent = String(state.studiedMinutesToday);
    elements.statTasksDone.textContent = String(completedTasks);
    elements.statTasksTotal.textContent = String(state.tasks.length);
  }

  /** Guarda la lista de tareas actual en localStorage de forma segura. */
  function saveTasks() {
    try {
      window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(state.tasks));
    } catch (_error) {
      // Ignora errores de cuota o acceso restringido a localStorage.
    }
  }

  /** Carga las tareas persistidas desde localStorage y sincroniza nextTaskId. */
  function loadTasks() {
    try {
      const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;

      let maxId = 0;
      state.tasks = parsed
        .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
        .map((item, index) => {
          const id = Number.isInteger(item.id) && item.id > 0 ? item.id : index + 1;
          if (id > maxId) maxId = id;
          const subject = SUBJECTS.includes(item.subject) ? item.subject : SUBJECTS[0];
          return {
            id,
            text: item.text.trim(),
            subject,
            completed: Boolean(item.completed),
          };
        });

      state.nextTaskId = maxId + 1;
    } catch (_error) {
      state.tasks = [];
      state.nextTaskId = 1;
    }
  }

  /** Renderiza la lista de tareas académicas usando nodos seguros. */
  function renderTasks() {
    elements.taskList.replaceChildren();
    elements.tasksEmpty.classList.toggle('is-hidden', state.tasks.length > 0);

    state.tasks.forEach((task) => {
      const li = document.createElement('li');
      li.className = task.completed ? 'task-item is-completed' : 'task-item';

      const label = document.createElement('label');
      label.className = 'task-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = task.completed;
      checkbox.addEventListener('change', () => toggleTask(task.id));

      const subject = SUBJECTS.includes(task.subject) ? task.subject : SUBJECTS[0];
      const badge = document.createElement('span');
      badge.className = `subject-badge subject-${subject.toLowerCase()}`;
      badge.textContent = subject;

      const span = document.createElement('span');
      span.className = 'task-text';
      span.textContent = task.text;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'task-delete';
      deleteBtn.textContent = 'Eliminar';
      deleteBtn.setAttribute('aria-label', `Eliminar tarea ${task.text}`);
      deleteBtn.addEventListener('click', () => deleteTask(task.id));

      label.append(checkbox, badge, span);
      li.append(label, deleteBtn);
      elements.taskList.appendChild(li);
    });

    updateStatsUI();
  }

  /** Detiene el intervalo activo si existe. */
  function clearActiveInterval() {
    if (state.intervalId !== null) {
      window.clearInterval(state.intervalId);
      state.intervalId = null;
    }
    state.isRunning = false;
  }

  /** Finaliza el conteo al llegar a 00:00, reproduce la alerta y actualiza estadísticas diarias. */
  function handleTimerComplete() {
    clearActiveInterval();
    state.isCompleted = true;

    if (state.mode === 'focus' || state.mode === 'demo') {
      state.completedSessions += 1;
      if (state.mode === 'focus') {
        state.studiedMinutesToday += Math.round(state.totalDurationSeconds / 60);
      }
      saveDailyStats();
      updateStatsUI();
    }

    updateTimerUI();
    playCompletionAlert();
  }

  /** Inicia la cuenta regresiva del temporizador. */
  function startTimer() {
    if (state.isRunning) return;

    unlockAudioContext();

    if (state.secondsRemaining <= 0) {
      state.totalDurationSeconds = getModeDurationSeconds(state.mode);
      state.secondsRemaining = state.totalDurationSeconds;
    }

    state.isCompleted = false;
    state.isRunning = true;

    state.intervalId = window.setInterval(() => {
      if (state.secondsRemaining > 1) {
        state.secondsRemaining -= 1;
        updateTimerUI();
        return;
      }

      state.secondsRemaining = 0;
      handleTimerComplete();
    }, 1000);

    updateTimerUI();
  }

  /** Pausa el temporizador conservando el tiempo restante. */
  function pauseTimer() {
    if (!state.isRunning) return;
    clearActiveInterval();
    updateTimerUI();
  }

  /** Reinicia el temporizador al tiempo configurado del modo actual. */
  function resetTimer() {
    clearActiveInterval();
    state.isCompleted = false;
    state.totalDurationSeconds = getModeDurationSeconds(state.mode);
    state.secondsRemaining = state.totalDurationSeconds;
    updateTimerUI();
  }

  /** Cambia el modo activo del temporizador. */
  function switchMode(nextMode) {
    if (!MODE_CONFIG[nextMode] || nextMode === state.mode) return;
    clearActiveInterval();
    state.mode = nextMode;
    state.isCompleted = false;
    state.totalDurationSeconds = getModeDurationSeconds(nextMode);
    state.secondsRemaining = state.totalDurationSeconds;

    elements.modeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === nextMode);
    });

    updateTimerUI();
  }

  /** Aplica cambios de duración en minutos desde los controles de configuración. */
  function handleConfigChange(inputEl, normalizeValue) {
    const modeKey = inputEl.dataset.configMode;
    const config = MODE_CONFIG[modeKey];
    if (!config || config.isFixedSeconds) return;

    const parsed = Number.parseInt(inputEl.value, 10);
    if (Number.isNaN(parsed)) {
      if (normalizeValue) {
        inputEl.value = String(state.durationsMinutes[modeKey]);
      }
      return;
    }

    const clamped = Math.min(config.maxMinutes, Math.max(1, parsed));
    if (normalizeValue) {
      inputEl.value = String(clamped);
    }
    state.durationsMinutes[modeKey] = clamped;

    if (!state.isRunning && state.mode === modeKey) {
      state.isCompleted = false;
      state.totalDurationSeconds = clamped * 60;
      state.secondsRemaining = state.totalDurationSeconds;
      updateTimerUI();
    }
  }

  /** Agrega una nueva tarea académica con su materia y la guarda en localStorage. */
  function addTask(rawText, rawSubject) {
    const text = rawText.trim();
    if (!text) return;

    const subject = SUBJECTS.includes(rawSubject) ? rawSubject : SUBJECTS[0];
    state.tasks.push({
      id: state.nextTaskId++,
      text,
      subject,
      completed: false,
    });

    saveTasks();
    renderTasks();
  }

  /** Alterna el estado completado de una tarea por id y persiste el cambio. */
  function toggleTask(taskId) {
    const target = state.tasks.find((task) => task.id === taskId);
    if (!target) return;
    target.completed = !target.completed;
    saveTasks();
    renderTasks();
  }

  /** Elimina una tarea por id y persiste el cambio. */
  function deleteTask(taskId) {
    state.tasks = state.tasks.filter((task) => task.id !== taskId);
    saveTasks();
    renderTasks();
  }

  elements.themeToggle.addEventListener('click', toggleTheme);
  elements.startBtn.addEventListener('click', startTimer);
  elements.pauseBtn.addEventListener('click', pauseTimer);
  elements.resetBtn.addEventListener('click', resetTimer);

  elements.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode));
  });

  elements.configInputs.forEach((inputEl) => {
    inputEl.addEventListener('input', () => handleConfigChange(inputEl, false));
    inputEl.addEventListener('change', () => handleConfigChange(inputEl, true));
  });

  elements.taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addTask(elements.taskInput.value, elements.taskSubject.value);
    elements.taskInput.value = '';
    elements.taskInput.focus();
  });

  loadTheme();
  loadDailyStats();
  loadTasks();
  updateTimerUI();
  renderTasks();
});

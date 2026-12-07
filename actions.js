'use strict';

/**
 * Bolívar Study & Focus Hub - Lógica modular V1
 */
document.addEventListener('DOMContentLoaded', () => {
  const MODES = {
    focus: { label: 'Enfoque activo', durationSeconds: 25 * 60 },
    break: { label: 'Descanso activo', durationSeconds: 5 * 60 },
  };

  const state = {
    mode: 'focus',
    secondsRemaining: MODES.focus.durationSeconds,
    isRunning: false,
    intervalId: null,
    completedSessions: 0,
    tasks: [],
    nextTaskId: 1,
  };

  const elements = {
    statusPill: document.getElementById('session-status'),
    timerDisplay: document.getElementById('timer-display'),
    startBtn: document.getElementById('btn-start'),
    pauseBtn: document.getElementById('btn-pause'),
    resetBtn: document.getElementById('btn-reset'),
    modeButtons: document.querySelectorAll('.mode-btn'),
    taskForm: document.getElementById('task-form'),
    taskInput: document.getElementById('task-input'),
    taskList: document.getElementById('task-list'),
    tasksEmpty: document.getElementById('tasks-empty'),
    statSessions: document.getElementById('stat-sessions'),
    statTasksDone: document.getElementById('stat-tasks-done'),
    statTasksTotal: document.getElementById('stat-tasks-total'),
  };

  /** Formatea segundos totales como MM:SS. */
  function formatTime(totalSeconds) {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  /** Sincroniza el reloj, estado de botones y título de la pestaña. */
  function updateTimerUI() {
    const formatted = formatTime(state.secondsRemaining);
    elements.timerDisplay.textContent = formatted;
    elements.startBtn.disabled = state.isRunning;
    elements.pauseBtn.disabled = !state.isRunning;

    if (state.isRunning) {
      elements.statusPill.textContent = MODES[state.mode].label;
      document.title = `${formatted} · Bolívar Study & Focus Hub`;
    } else {
      elements.statusPill.textContent =
        state.secondsRemaining === MODES[state.mode].durationSeconds
          ? 'Listo para enfocar'
          : 'En pausa';
      document.title = 'Bolívar Study & Focus Hub';
    }
  }

  /** Actualiza los contadores del resumen de sesión. */
  function updateStatsUI() {
    const completedTasks = state.tasks.filter((task) => task.completed).length;
    elements.statSessions.textContent = String(state.completedSessions);
    elements.statTasksDone.textContent = String(completedTasks);
    elements.statTasksTotal.textContent = String(state.tasks.length);
  }

  /** Renderiza la lista de tareas de estudio usando nodos seguros. */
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

      const span = document.createElement('span');
      span.className = 'task-text';
      span.textContent = task.text;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'task-delete';
      deleteBtn.textContent = 'Eliminar';
      deleteBtn.setAttribute('aria-label', `Eliminar tarea ${task.text}`);
      deleteBtn.addEventListener('click', () => deleteTask(task.id));

      label.append(checkbox, span);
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

  /** Inicia la cuenta regresiva del temporizador. */
  function startTimer() {
    if (state.isRunning) return;
    state.isRunning = true;

    state.intervalId = window.setInterval(() => {
      if (state.secondsRemaining > 0) {
        state.secondsRemaining -= 1;
        updateTimerUI();
        return;
      }

      clearActiveInterval();
      if (state.mode === 'focus') {
        state.completedSessions += 1;
        updateStatsUI();
      }
      state.secondsRemaining = MODES[state.mode].durationSeconds;
      updateTimerUI();
      elements.statusPill.textContent = 'Bloque finalizado';
    }, 1000);

    updateTimerUI();
  }

  /** Pausa el temporizador conservando el tiempo restante. */
  function pauseTimer() {
    if (!state.isRunning) return;
    clearActiveInterval();
    updateTimerUI();
  }

  /** Reinicia el temporizador al tiempo base del modo actual. */
  function resetTimer() {
    clearActiveInterval();
    state.secondsRemaining = MODES[state.mode].durationSeconds;
    updateTimerUI();
  }

  /** Cambia entre modo Enfoque y modo Descanso. */
  function switchMode(nextMode) {
    if (!MODES[nextMode] || nextMode === state.mode) return;
    clearActiveInterval();
    state.mode = nextMode;
    state.secondsRemaining = MODES[nextMode].durationSeconds;

    elements.modeButtons.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.mode === nextMode);
    });

    updateTimerUI();
  }

  /** Agrega una nueva tarea de estudio. */
  function addTask(rawText) {
    const text = rawText.trim();
    if (!text) return;

    state.tasks.push({
      id: state.nextTaskId++,
      text,
      completed: false,
    });

    renderTasks();
  }

  /** Alterna el estado completado de una tarea por id. */
  function toggleTask(taskId) {
    const target = state.tasks.find((task) => task.id === taskId);
    if (!target) return;
    target.completed = !target.completed;
    renderTasks();
  }

  /** Elimina una tarea por id. */
  function deleteTask(taskId) {
    state.tasks = state.tasks.filter((task) => task.id !== taskId);
    renderTasks();
  }

  elements.startBtn.addEventListener('click', startTimer);
  elements.pauseBtn.addEventListener('click', pauseTimer);
  elements.resetBtn.addEventListener('click', resetTimer);

  elements.modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode));
  });

  elements.taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addTask(elements.taskInput.value);
    elements.taskInput.value = '';
    elements.taskInput.focus();
  });

  updateTimerUI();
  renderTasks();
});

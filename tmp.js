
    const app = document.getElementById('app');
    const MAX_SETS = 10;
    const states = new Map();
    let nextSetId = 1;
    let nextLabelNumber = 1;
    let dragState = null;
    let isPageBackgroundDark = true;
    let confirmResolver = null;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    const confirmOverlay = document.getElementById('confirmOverlay');
    const confirmNo = document.getElementById('confirmNo');
    const confirmYes = document.getElementById('confirmYes');

    function applyPageBackground() {
      const nextBackground = isPageBackgroundDark ? '#0f1115' : '#ffffff';
      document.documentElement.style.setProperty('--bg', nextBackground);
      if (themeColorMeta) themeColorMeta.setAttribute('content', nextBackground);
    }

    function togglePageBackground() {
      isPageBackgroundDark = !isPageBackgroundDark;
      applyPageBackground();
    }

    function closeDeleteConfirm(result) {
      if (!confirmResolver) return;
      const resolve = confirmResolver;
      confirmResolver = null;
      confirmOverlay.classList.remove('open');
      confirmOverlay.setAttribute('aria-hidden', 'true');
      resolve(result);
    }

    function openDeleteConfirm() {
      if (confirmResolver) return Promise.resolve(false);
      confirmOverlay.classList.add('open');
      confirmOverlay.setAttribute('aria-hidden', 'false');
      requestAnimationFrame(() => confirmNo.focus());
      return new Promise((resolve) => {
        confirmResolver = resolve;
      });
    }

    function pad2(num) {
      return String(num).padStart(2, '0');
    }

    function formatTimeParts(msTotal) {
      const total = Math.max(0, Math.floor(msTotal));
      const hours = Math.floor(total / 3600000);
      const minutes = Math.floor((total % 3600000) / 60000);
      const seconds = Math.floor((total % 60000) / 1000);
      const centiseconds = Math.floor((total % 1000) / 10);
      return {
        hours: pad2(hours),
        minutes: pad2(minutes),
        seconds: pad2(seconds),
        centiseconds: pad2(centiseconds)
      };
    }

    function getElapsed(state) {
      return state.running
        ? state.elapsedBeforeStart + (performance.now() - state.startTime)
        : state.elapsedBeforeStart;
    }

    function renderDisplay(state, ms) {
      const parts = formatTimeParts(ms);
      state.leftDigit.textContent = parts.hours.charAt(0);
      state.hourTail.textContent = parts.hours.charAt(1);
      state.minutesEl.textContent = parts.minutes;
      state.secondsEl.textContent = parts.seconds;
      state.centisecondsTensEl.textContent = parts.centiseconds.charAt(0);
      state.rightmostDigitEl.textContent = parts.centiseconds.charAt(1);
    }

    function syncUI(state) {
      state.toggleBtn.classList.toggle('running', state.running);
      state.toggleBtn.classList.toggle('paused', !state.running);
    }

    function frame(state) {
      renderDisplay(state, getElapsed(state));
      if (state.running) {
        state.rafId = requestAnimationFrame(() => frame(state));
      } else {
        state.rafId = null;
      }
    }

    function start(state) {
      if (state.running) return;
      state.running = true;
      state.startTime = performance.now();
      syncUI(state);
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
      frame(state);
    }

    function pause(state) {
      if (!state.running) return;
      state.elapsedBeforeStart += performance.now() - state.startTime;
      state.running = false;
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
      state.rafId = null;
      renderDisplay(state, state.elapsedBeforeStart);
      syncUI(state);
    }

    function toggle(state) {
      if (state.running) pause(state);
      else start(state);
    }

    function reset(state) {
      state.elapsedBeforeStart = 0;
      if (state.running) {
        state.startTime = performance.now();
        if (state.rafId !== null) cancelAnimationFrame(state.rafId);
        frame(state);
      } else {
        renderDisplay(state, 0);
        syncUI(state);
      }
    }

    function isZeroStopped(state) {
      return !state.running && state.elapsedBeforeStart === 0;
    }

    function removeSet(id) {
      if (states.size <= 1) return;
      const state = states.get(id);
      if (!state) return;
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
      state.el.remove();
      states.delete(id);
    }

    async function kill(state) {
      if (isZeroStopped(state)) {
        if (states.size <= 1) return;
        if (await openDeleteConfirm()) {
          removeSet(state.id);
        }
        return;
      }
      state.running = false;
      state.elapsedBeforeStart = 0;
      if (state.rafId !== null) cancelAnimationFrame(state.rafId);
      state.rafId = null;
      renderDisplay(state, 0);
      syncUI(state);
    }

    function normalizeLabel(state) {
      const clean = (state.labelEl.textContent || '').replace(/\s+/g, ' ').trim();
      state.labelEl.textContent = clean || state.defaultLabel;
    }

    function insertPlainText(event) {
      event.preventDefault();
      const text = (event.clipboardData || window.clipboardData).getData('text');
      if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
        document.execCommand('insertText', false, text);
        return;
      }
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      selection.deleteFromDocument();
      selection.getRangeAt(0).insertNode(document.createTextNode(text));
      selection.collapseToEnd();
    }

    function bindLabelEvents(state) {
      state.labelEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          state.labelEl.blur();
        }
      });
      state.labelEl.addEventListener('blur', () => normalizeLabel(state));
      state.labelEl.addEventListener('paste', insertPlainText);
    }

    function addBelow(id) {
      if (states.size >= MAX_SETS) return;
      const current = states.get(id);
      if (!current) return;
      createSet(current.el);
    }

    function getReorderSiblings(excludeEl, placeholderEl) {
      return [...app.querySelectorAll('.set')].filter((el) => el !== excludeEl && el !== placeholderEl);
    }

    function movePlaceholder(clientY) {
      if (!dragState) return;
      const siblings = getReorderSiblings(dragState.state.el, dragState.placeholder);
      const nextSibling = siblings.find((el) => {
        const rect = el.getBoundingClientRect();
        return clientY < rect.top + (rect.height / 2);
      });

      if (nextSibling) {
        app.insertBefore(dragState.placeholder, nextSibling);
      } else {
        app.appendChild(dragState.placeholder);
      }
    }

    function onDragMove(event) {
      if (!dragState) return;
      event.preventDefault();
      dragState.state.el.style.top = `${event.clientY - dragState.offsetY}px`;
      movePlaceholder(event.clientY);
    }

    function endReorder() {
      if (!dragState) return;

      const { state, placeholder, cleanup } = dragState;
      cleanup();

      app.insertBefore(state.el, placeholder);
      placeholder.remove();

      state.el.classList.remove('dragging');
      state.el.style.position = '';
      state.el.style.left = '';
      state.el.style.top = '';
      state.el.style.width = '';
      state.el.style.zIndex = '';

      dragState = null;
    }

    function beginReorder(event, state) {
      if (dragState) return;
      if (event.button !== undefined && event.button !== 0) return;

      event.preventDefault();

      const rect = state.el.getBoundingClientRect();
      const placeholder = document.createElement('section');
      placeholder.className = 'set set-placeholder';
      placeholder.style.height = `${rect.height}px`;

      app.insertBefore(placeholder, state.el);

      state.el.classList.add('dragging');
      state.el.style.position = 'fixed';
      state.el.style.left = `${rect.left}px`;
      state.el.style.top = `${rect.top}px`;
      state.el.style.width = `${rect.width}px`;
      state.el.style.zIndex = '1000';

      const onPointerMove = (moveEvent) => onDragMove(moveEvent);
      const onPointerUp = () => endReorder();
      const onPointerCancel = () => endReorder();

      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp, { once: true });
      window.addEventListener('pointercancel', onPointerCancel, { once: true });

      dragState = {
        state,
        placeholder,
        offsetY: event.clientY - rect.top,
        cleanup() {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('pointercancel', onPointerCancel);
        }
      };
    }

    function createSet(insertAfterEl = null) {
      if (states.size >= MAX_SETS) return null;

      const id = nextSetId++;
      const defaultLabel = `stopwatch${nextLabelNumber++}`;

      const setEl = document.createElement('section');
      setEl.className = 'set';
      setEl.dataset.id = String(id);

      const labelEl = document.createElement('div');
      labelEl.className = 'label-box';
      labelEl.contentEditable = 'true';
      labelEl.spellcheck = false;
      labelEl.setAttribute('aria-label', 'Stopwatch name');
      labelEl.textContent = defaultLabel;

      const clockBox = document.createElement('div');
      clockBox.className = 'clock-box';
      const timeEl = document.createElement('div');
      timeEl.className = 'time';
      timeEl.setAttribute('aria-label', 'Stopwatch display');

      const leftDigit = document.createElement('span');
      leftDigit.className = 'time-char left-digit';
      leftDigit.setAttribute('role', 'button');
      leftDigit.tabIndex = 0;
      leftDigit.title = 'Add stopwatch below';
      leftDigit.setAttribute('aria-label', 'Add stopwatch below');

      const hourTail = document.createElement('span');
      hourTail.className = 'time-char';

      const colon1 = document.createElement('span');
      colon1.className = 'time-char';
      colon1.textContent = ':';

      const minutesEl = document.createElement('span');
      minutesEl.className = 'time-char';

      const middleColon = document.createElement('span');
      middleColon.className = 'time-char drag-handle';
      middleColon.textContent = ':';
      middleColon.title = 'Drag to reorder';
      middleColon.setAttribute('role', 'button');
      middleColon.tabIndex = 0;
      middleColon.setAttribute('aria-label', 'Drag to reorder stopwatch');

      const secondsEl = document.createElement('span');
      secondsEl.className = 'time-char';

      const colon3 = document.createElement('span');
      colon3.className = 'time-char';
      colon3.textContent = ':';

      const centisecondsTensEl = document.createElement('span');
      centisecondsTensEl.className = 'time-char';

      const rightmostDigitEl = document.createElement('span');
      rightmostDigitEl.className = 'time-char rightmost-digit';
      rightmostDigitEl.setAttribute('role', 'button');
      rightmostDigitEl.tabIndex = 0;
      rightmostDigitEl.title = 'Toggle page background';
      rightmostDigitEl.setAttribute('aria-label', 'Toggle page background');

      timeEl.append(
        leftDigit,
        hourTail,
        colon1,
        minutesEl,
        middleColon,
        secondsEl,
        colon3,
        centisecondsTensEl,
        rightmostDigitEl
      );
      clockBox.appendChild(timeEl);

      const buttons = document.createElement('div');
      buttons.className = 'buttons';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'btn toggle paused';
      toggleBtn.setAttribute('aria-label', 'Toggle');
      toggleBtn.innerHTML = '<span class="btn-label">T</span>';

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn reset';
      resetBtn.setAttribute('aria-label', 'Reset');
      resetBtn.innerHTML = '<span class="btn-label">R</span>';

      const killBtn = document.createElement('button');
      killBtn.type = 'button';
      killBtn.className = 'btn kill';
      killBtn.setAttribute('aria-label', 'Kill');
      killBtn.innerHTML = '<span class="btn-label">K</span>';

      buttons.append(toggleBtn, resetBtn, killBtn);
      setEl.append(labelEl, clockBox, buttons);

      if (insertAfterEl && insertAfterEl.parentNode === app) {
        insertAfterEl.insertAdjacentElement('afterend', setEl);
      } else {
        app.appendChild(setEl);
      }

      const state = {
        id,
        el: setEl,
        labelEl,
        leftDigit,
        hourTail,
        minutesEl,
        secondsEl,
        centisecondsTensEl,
        rightmostDigitEl,
        middleColon,
        toggleBtn,
        resetBtn,
        killBtn,
        running: false,
        startTime: 0,
        elapsedBeforeStart: 0,
        rafId: null,
        defaultLabel
      };

      states.set(id, state);
      renderDisplay(state, 0);
      syncUI(state);
      bindLabelEvents(state);

      toggleBtn.addEventListener('click', () => toggle(state));
      resetBtn.addEventListener('click', () => reset(state));
      killBtn.addEventListener('click', () => kill(state));
      leftDigit.addEventListener('click', () => addBelow(id));
      leftDigit.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          addBelow(id);
        }
      });
      middleColon.addEventListener('pointerdown', (event) => beginReorder(event, state));
      rightmostDigitEl.addEventListener('click', () => togglePageBackground());
      rightmostDigitEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          togglePageBackground();
        }
      });

      return state;
    }

    confirmNo.addEventListener('click', () => closeDeleteConfirm(false));
    confirmYes.addEventListener('click', () => closeDeleteConfirm(true));
    confirmOverlay.addEventListener('click', (event) => {
      if (event.target === confirmOverlay) closeDeleteConfirm(false);
    });
    window.addEventListener('keydown', (event) => {
      if (!confirmResolver) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDeleteConfirm(false);
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        closeDeleteConfirm(true);
      }
    });

    applyPageBackground();
    createSet();

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch((error) => {
          console.error('Service worker registration failed:', error);
        });
      });
    }
  
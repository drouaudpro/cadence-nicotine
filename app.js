(() => {
  'use strict';

  const STORAGE_KEY = 'cadence-nicotine-v1';
  const { RULES, isQuietHours, nextOpening } = window.CadenceRuleEngine;
  const LABELS = {
    work: { title: 'Taff travail', detail: 'Avant une session de travail', icon: 'i-briefcase' },
    lunch: { title: 'Taff déjeuner', detail: 'Après le repas du midi', icon: 'i-sun' },
    dinner: { title: 'Taff dîner', detail: 'Après le repas du soir', icon: 'i-moon' }
  };
  const MOTIVATIONS = [
    'Une envie est un passage, pas une consigne.',
    'Chaque intervalle respecté est une preuve que tu reprends la main.',
    'Victor, tu n’as pas besoin d’être parfait : seulement présent à ta prochaine décision.',
    'Retarder une envie, c’est déjà affaiblir l’automatisme.',
    'Moins souvent. Plus consciemment. À ton rythme.',
    'L’addiction parle vite ; toi, tu peux prendre dix secondes avant de répondre.',
    'Ce n’est pas la taff évitée qui compte, c’est le choix que tu viens de faire.',
    'Une petite limite tenue aujourd’hui devient une liberté demain.',
    'Victor, garde le cap : l’envie monte, puis elle redescend.',
    'Tu construis le contrôle dans l’espace entre l’envie et le geste.',
    'Observer ton rythme, c’est déjà ne plus le subir.',
    'Chaque pause volontaire apprend à ton cerveau qu’il peut attendre.',
    'Le progrès n’est pas spectaculaire : il se cache dans les intervalles respectés.',
    'Aujourd’hui, vise la conscience plutôt que la perfection.'
  ];

  let state = loadState();
  let pendingKind = null;
  let deferredInstallPrompt = null;
  let toastTimer = null;
  let chartRange = 'daily';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const els = {
    fullDate: $('#full-date'), dayCount: $('#day-count'), nowTime: $('#now-time'), motivationText: $('#motivation-text'),
    statusCard: $('#status-card'), statusKicker: $('#status-kicker'), statusTitle: $('#status-title'),
    statusCopy: $('#status-copy'), countdown: $('#countdown'), countdownValue: $('#countdown-value'),
    workAction: $('#work-action'), workNote: $('#work-action-note'),
    lunchAction: $('#lunch-action'), dinnerAction: $('#dinner-action'),
    lunchNote: $('#lunch-note'), dinnerNote: $('#dinner-note'), timeline: $('#timeline'), undoButton: $('#undo-button'),
    periodTotalLabel: $('#period-total-label'), periodTotal: $('#period-total'), periodAverage: $('#period-average'),
    periodAverageCopy: $('#period-average-copy'), chartPeriodLabel: $('#chart-period-label'), chartTitle: $('#chart-title'),
    historyChart: $('#history-chart'), historyList: $('#history-list'),
    dialog: $('#confirm-dialog'), dialogTitle: $('#dialog-title'), dialogCopy: $('#dialog-copy'),
    installDialog: $('#install-dialog'), toast: $('#toast')
  };

  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (parsed && Array.isArray(parsed.events)) return { events: parsed.events };
    } catch (_) { /* local storage unavailable or invalid */ }
    return { events: [] };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function dateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function startOfDay(date = new Date()) {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
  }

  function startOfWeek(date = new Date()) {
    const copy = startOfDay(date);
    const daysSinceMonday = (copy.getDay() + 6) % 7;
    copy.setDate(copy.getDate() - daysSinceMonday);
    return copy;
  }

  function motivationFor(date = new Date()) {
    const dayNumber = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
    return MOTIVATIONS[dayNumber % MOTIVATIONS.length];
  }

  function eventsForDay(date = new Date()) {
    const key = dateKey(date);
    return state.events.filter(event => dateKey(new Date(event.at)) === key).sort((a, b) => a.at - b.at);
  }

  function latestEvent(kind = null) {
    return state.events
      .filter(event => !kind || (kind === 'meal' ? event.kind !== 'work' : event.kind === kind))
      .sort((a, b) => b.at - a.at)[0] || null;
  }

  function minutesSince(event, now = new Date()) {
    return event ? (now.getTime() - event.at) / 60000 : Infinity;
  }

  function timeLabel(timestamp) {
    return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' }).format(new Date(timestamp));
  }

  function shortDuration(totalMinutes) {
    const safe = Math.max(1, Math.ceil(totalMinutes));
    if (safe < 60) return `${safe} min`;
    const hours = Math.floor(safe / 60);
    const mins = safe % 60;
    return mins ? `${hours} h ${String(mins).padStart(2, '0')}` : `${hours} h`;
  }

  function countdownLabel(target, now) {
    const seconds = Math.max(0, Math.ceil((target - now.getTime()) / 1000));
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return hours
      ? `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function workEligibility(now = new Date()) {
    if (isQuietHours(now)) {
      return { allowed: false, reason: 'quiet-hours', title: 'C’est la plage de repos', copy: 'Les taffs travail sont bloquées entre 22:00 et 06:00.', target: nextOpening(now) };
    }

    const lastWork = latestEvent('work');
    const lastMeal = latestEvent('meal');
    const workReady = lastWork ? lastWork.at + RULES.workToWork * 60000 : 0;
    const mealReady = lastMeal ? lastMeal.at + RULES.mealToWork * 60000 : 0;
    const target = Math.max(workReady, mealReady);
    if (target > now.getTime()) {
      const source = mealReady >= workReady ? 'taff repas' : 'dernière taff travail';
      return { allowed: false, reason: 'interval', title: 'L’intervalle n’est pas terminé', copy: `Le délai de 90 min après ta ${source} est encore en cours.`, target };
    }
    return { allowed: true, reason: 'ready', title: 'Tu respectes tes intervalles', copy: 'Créneau conforme à tes règles personnelles — ce n’est pas un avis médical.', target: null };
  }

  function mealEligibility(kind, now = new Date()) {
    const today = eventsForDay(now);
    if (today.some(event => event.kind === kind)) {
      return { allowed: false, complete: true, reason: 'complete', title: 'Déjà enregistrée', copy: `La taff ${kind === 'lunch' ? 'déjeuner' : 'dîner'} est déjà dans ton journal.` };
    }
    if (kind === 'dinner' && isQuietHours(now)) {
      return { allowed: false, complete: false, reason: 'quiet-hours', title: 'Créneau dîner fermé', copy: 'La taff après dîner est bloquée entre 22:00 et 06:00.', target: nextOpening(now) };
    }
    const lastWork = latestEvent('work');
    const target = lastWork ? lastWork.at + RULES.workToMeal * 60000 : 0;
    if (target > now.getTime()) {
      return { allowed: false, complete: false, reason: 'interval', title: 'Taff repas bloquée', copy: 'Une taff travail a été prise dans les 60 minutes précédentes. Selon ta règle, cette taff repas doit être sautée.', target };
    }
    return { allowed: true, complete: false, reason: 'ready', title: 'Disponible', copy: 'Aucune taff travail dans les 60 minutes précédentes.' };
  }

  function addEvent(kind, override = false) {
    const now = Date.now();
    state.events.push({ id: crypto.randomUUID ? crypto.randomUUID() : `${now}-${Math.random()}`, kind, at: now, override });
    saveState();
    renderAll();
    showToast(`${LABELS[kind].title} enregistrée${override ? ' comme écart' : ''}.`);
  }

  function deleteEvent(id) {
    state.events = state.events.filter(event => event.id !== id);
    saveState();
    renderAll();
    showToast('Entrée supprimée.');
  }

  function handleAction(kind) {
    const eligibility = kind === 'work' ? workEligibility() : mealEligibility(kind);
    if (eligibility.allowed) {
      addEvent(kind);
      return;
    }
    if (eligibility.complete) {
      showToast('Cette prise repas est déjà enregistrée aujourd’hui.');
      return;
    }
    pendingKind = kind;
    els.dialogTitle.textContent = eligibility.title;
    els.dialogCopy.textContent = `${eligibility.copy} Si tu l’as tout de même prise, enregistre-la comme écart pour garder les prochains calculs justes.`;
    els.dialog.showModal();
  }

  function renderToday() {
    const now = new Date();
    const todayEvents = eventsForDay(now);
    const work = workEligibility(now);
    const lunch = mealEligibility('lunch', now);
    const dinner = mealEligibility('dinner', now);

    els.fullDate.textContent = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    els.dayCount.textContent = todayEvents.length;
    els.nowTime.textContent = timeLabel(now.getTime());
    els.motivationText.textContent = motivationFor(now);

    els.statusCard.className = `status-card ${work.allowed ? 'status-ready' : work.reason === 'quiet-hours' ? 'status-closed' : 'status-wait'}`;
    els.statusKicker.textContent = work.allowed ? 'Créneau travail ouvert' : work.reason === 'quiet-hours' ? 'Repos · 22:00–06:00' : 'Pause en cours';
    els.statusTitle.textContent = work.title;
    els.statusCopy.textContent = work.copy;
    els.countdown.hidden = work.allowed;
    if (!work.allowed && work.target) els.countdownValue.textContent = countdownLabel(work.target, now);

    els.workAction.classList.toggle('is-blocked', !work.allowed);
    els.workAction.setAttribute('aria-disabled', String(!work.allowed));
    els.workNote.textContent = work.allowed ? 'Créneau conforme à tes règles' : work.reason === 'quiet-hours' ? 'Fermé jusqu’à 06:00' : `Encore ${shortDuration((work.target - now.getTime()) / 60000)}`;
    els.workAction.querySelector('.action-leading use').setAttribute('href', work.allowed ? '#i-plus' : '#i-lock');

    updateMealButton('lunch', lunch, now);
    updateMealButton('dinner', dinner, now);
    renderTimeline(todayEvents);
  }

  function updateMealButton(kind, eligibility, now) {
    const button = kind === 'lunch' ? els.lunchAction : els.dinnerAction;
    const note = kind === 'lunch' ? els.lunchNote : els.dinnerNote;
    button.classList.toggle('is-blocked', !eligibility.allowed && !eligibility.complete);
    button.classList.toggle('is-complete', Boolean(eligibility.complete));
    button.setAttribute('aria-disabled', String(!eligibility.allowed));
    note.textContent = eligibility.complete
      ? 'Déjà enregistrée'
      : eligibility.allowed
        ? 'Disponible'
        : eligibility.reason === 'quiet-hours'
          ? 'Fermée jusqu’à 06:00'
          : `Bloquée · ${shortDuration((eligibility.target - now.getTime()) / 60000)}`;
  }

  function renderTimeline(events) {
    els.undoButton.hidden = events.length === 0;
    if (!events.length) {
      els.timeline.innerHTML = `<div class="empty-state"><svg><use href="#i-clock"></use></svg><strong>Une journée encore vierge</strong><p>Chaque prise enregistrée apparaîtra ici, avec son heure et son contexte.</p></div>`;
      return;
    }
    els.timeline.innerHTML = [...events].reverse().map(event => {
      const meal = event.kind !== 'work';
      return `<article class="timeline-item">
        <span class="timeline-kind ${meal ? 'meal' : ''}"><svg><use href="#${LABELS[event.kind].icon}"></use></svg></span>
        <div class="timeline-copy"><strong>${LABELS[event.kind].title}${event.override ? '<em class="exception-label">écart</em>' : ''}</strong><span>${LABELS[event.kind].detail}</span></div>
        <time class="timeline-time" datetime="${new Date(event.at).toISOString()}">${timeLabel(event.at)}</time>
        <button class="delete-event" data-delete="${event.id}" aria-label="Supprimer cette entrée"><svg><use href="#i-trash"></use></svg></button>
      </article>`;
    }).join('');
  }

  function recentDays(count = 7) {
    const result = [];
    const today = startOfDay();
    for (let i = count - 1; i >= 0; i -= 1) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      result.push({ date, events: eventsForDay(date) });
    }
    return result;
  }

  function countEventsBetween(start, end) {
    return state.events.filter(event => event.at >= start.getTime() && event.at < end.getTime()).length;
  }

  function isoWeek(date) {
    const copy = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    copy.setUTCDate(copy.getUTCDate() + 4 - (copy.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(copy.getUTCFullYear(), 0, 1));
    return Math.ceil((((copy - yearStart) / 86400000) + 1) / 7);
  }

  function chartSeries(range) {
    const now = new Date();
    if (range === 'weekly') {
      const currentWeek = startOfWeek(now);
      const items = [];
      for (let offset = 7; offset >= 0; offset -= 1) {
        const start = new Date(currentWeek);
        start.setDate(start.getDate() - offset * 7);
        const end = new Date(start);
        end.setDate(end.getDate() + 7);
        items.push({ label: `S${isoWeek(start)}`, count: countEventsBetween(start, end), current: offset === 0 });
      }
      return { items, totalLabel: '8 dernières semaines', periodLabel: '8 semaines', title: 'Par semaine', averageCopy: 'par semaine', aria: 'Nombre de taffs par semaine' };
    }

    if (range === 'monthly') {
      const currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const items = [];
      for (let offset = 5; offset >= 0; offset -= 1) {
        const start = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - offset, 1);
        const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
        const label = new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(start).replace('.', '');
        items.push({ label, count: countEventsBetween(start, end), current: offset === 0 });
      }
      return { items, totalLabel: '6 derniers mois', periodLabel: '6 mois', title: 'Par mois', averageCopy: 'par mois', aria: 'Nombre de taffs par mois' };
    }

    const items = recentDays(7).map(day => ({
      label: new Intl.DateTimeFormat('fr-FR', { weekday: 'short' }).format(day.date).replace('.', ''),
      count: day.events.length,
      current: dateKey(day.date) === dateKey(now)
    }));
    return { items, totalLabel: '7 derniers jours', periodLabel: '7 jours', title: 'Par jour', averageCopy: 'par jour', aria: 'Nombre de taffs par jour' };
  }

  function renderHistory() {
    const series = chartSeries(chartRange);
    const total = series.items.reduce((sum, item) => sum + item.count, 0);
    const average = total / series.items.length;
    const max = Math.max(1, ...series.items.map(item => item.count));
    els.periodTotalLabel.textContent = series.totalLabel;
    els.periodTotal.textContent = total;
    els.periodAverage.textContent = Number.isInteger(average) ? average : average.toFixed(1).replace('.', ',');
    els.periodAverageCopy.textContent = series.averageCopy;
    els.chartPeriodLabel.textContent = series.periodLabel;
    els.chartTitle.textContent = series.title;
    els.historyChart.setAttribute('aria-label', series.aria);
    els.historyChart.style.gridTemplateColumns = `repeat(${series.items.length}, minmax(0, 1fr))`;
    els.historyChart.innerHTML = series.items.map(item => {
      const count = item.count;
      const height = count ? Math.max(8, Math.round(count / max * 100)) : 4;
      return `<div class="bar-column ${item.current ? 'today' : ''}" title="${item.label} : ${count} taff${count > 1 ? 's' : ''}"><div class="bar-track"><span class="bar" style="height:${height}%">${count ? `<b>${count}</b>` : ''}</span></div><small>${item.label}</small></div>`;
    }).join('');

    const grouped = new Map();
    [...state.events].sort((a, b) => b.at - a.at).forEach(event => {
      const key = dateKey(new Date(event.at));
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(event);
    });
    if (!grouped.size) {
      els.historyList.innerHTML = '<div class="history-empty">Ton historique apparaîtra après ta première entrée.</div>';
      return;
    }
    els.historyList.innerHTML = [...grouped.entries()].slice(0, 14).map(([, events]) => {
      const date = new Date(events[0].at);
      const workCount = events.filter(event => event.kind === 'work').length;
      const mealCount = events.length - workCount;
      return `<article class="history-day"><div class="history-date"><strong>${new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }).format(date)}</strong><span>${events.length} ${events.length > 1 ? 'taffs enregistrées' : 'taff enregistrée'}</span></div><div class="history-pills">${workCount ? `<span>${workCount} travail</span>` : ''}${mealCount ? `<span class="meal">${mealCount} repas</span>` : ''}</div></article>`;
    }).join('');
  }

  function renderAll() {
    renderToday();
    renderHistory();
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add('show');
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2600);
  }

  function switchView(target) {
    $$('.view').forEach(view => {
      const active = view.dataset.view === target;
      view.hidden = !active;
      view.classList.toggle('active', active);
    });
    $$('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.target === target));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function exportData() {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), rules: RULES, events: state.events }, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `cadence-nicotine-${dateKey()}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast('Export préparé.');
  }

  $$('.nav-item').forEach(button => button.addEventListener('click', () => switchView(button.dataset.target)));
  $$('[data-chart-range]').forEach(button => button.addEventListener('click', () => {
    chartRange = button.dataset.chartRange;
    $$('[data-chart-range]').forEach(option => {
      const active = option === button;
      option.classList.toggle('active', active);
      option.setAttribute('aria-pressed', String(active));
    });
    renderHistory();
  }));
  $$('#work-action, #lunch-action, #dinner-action').forEach(button => button.addEventListener('click', () => handleAction(button.dataset.kind)));
  els.timeline.addEventListener('click', event => {
    const button = event.target.closest('[data-delete]');
    if (button) deleteEvent(button.dataset.delete);
  });
  els.undoButton.addEventListener('click', () => {
    const today = eventsForDay();
    const last = today[today.length - 1];
    if (last) deleteEvent(last.id);
  });
  $('#override-button').addEventListener('click', () => {
    if (pendingKind) addEvent(pendingKind, true);
    pendingKind = null;
  });
  els.dialog.addEventListener('close', () => { if (els.dialog.returnValue !== 'override') pendingKind = null; });
  $('#export-button').addEventListener('click', exportData);
  $('#reset-button').addEventListener('click', () => {
    if (confirm('Effacer définitivement tout l’historique Cadence sur cet appareil ?')) {
      state = { events: [] };
      saveState();
      renderAll();
      showToast('Historique effacé.');
    }
  });

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
  });
  $('#install-button').addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
    } else {
      els.installDialog.showModal();
    }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  renderAll();
  setInterval(renderToday, 1000);
})();

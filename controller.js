const QUESTION_TIME = 20;
const QUESTIONS_PER_DUEL = 3;
const STORAGE_KEY = 'maradj_talpon_state_v2';

const state = {
  isIdle: true,
  teams: [
    { id: 1, name: '1. Csapat', score: 0 },
    { id: 2, name: '2. Csapat', score: 0 },
    { id: 3, name: '3. Csapat', score: 0 },
    { id: 4, name: '4. Csapat', score: 0 }
  ],
  questions: typeof DEFAULT_QUESTIONS !== 'undefined' ? [...DEFAULT_QUESTIONS] : [],
  usedQuestionIds: new Set(),

  // Aktív párbaj állapota
  duelActive: false,
  isBonusMode: false,
  category: 'kiscserkesz', // 'kiscserkesz' | 'cserkesz' | 'kosza'
  activeSide: 1,
  p1: { teamId: 1, name: '1. Csapat', score: 0, asked: 0, history: [] },
  p2: { teamId: 2, name: '2. Csapat', score: 0, asked: 0, history: [] },

  // Aktuális kérdés állapota
  currentQuestion: { text: 'Készen álltok?', answer: '', hints: '', bonus: false },
  hintIndices: [],
  isTimeUp: false,
  isEvaluated: false,
  timeLeft: QUESTION_TIME,
  timerInterval: null
};

let projectorWin = null;

document.addEventListener('DOMContentLoaded', () => {
  loadState();
  bindEvents();
  renderTeamsUI();
  updateTeamSelectors();
  updateBankStats();
  syncAll();
});

// --- CSAPATOK KEZELÉSE ---
function renderTeamsUI() {
  const container = document.getElementById('teamsContainer');
  if (!container) return;
  container.innerHTML = '';

  state.teams.forEach((team, idx) => {
    const row = document.createElement('div');
    row.className = 'team-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.value = team.name;
    input.addEventListener('input', (e) => {
      team.name = e.target.value || `${idx + 1}. Csapat`;
      if (state.p1.teamId === team.id) state.p1.name = team.name;
      if (state.p2.teamId === team.id) state.p2.name = team.name;
      updateTeamSelectors();
      syncAll();
    });

    const minusBtn = document.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'team-adj-btn';
    minusBtn.textContent = '-';
    minusBtn.addEventListener('click', () => {
      team.score = Math.max(0, team.score - 1);
      renderTeamsUI();
      syncAll();
    });

    const scoreBox = document.createElement('div');
    scoreBox.className = 'team-score-badge';
    scoreBox.textContent = team.score;

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'team-adj-btn';
    plusBtn.textContent = '+';
    plusBtn.addEventListener('click', () => {
      team.score++;
      renderTeamsUI();
      syncAll();
    });

    row.append(input, minusBtn, scoreBox, plusBtn);
    container.appendChild(row);
  });
}

function updateTeamSelectors() {
  const s1 = document.getElementById('selectTeam1');
  const s2 = document.getElementById('selectTeam2');
  if (!s1 || !s2) return;

  const prev1 = s1.value;
  const prev2 = s2.value;

  s1.innerHTML = '';
  s2.innerHTML = '';

  state.teams.forEach((t) => {
    s1.add(new Option(t.name, t.id));
    s2.add(new Option(t.name, t.id));
  });

  if (prev1 && state.teams.some(t => t.id == prev1)) s1.value = prev1;
  else if (state.teams[0]) s1.value = state.teams[0].id;

  if (prev2 && state.teams.some(t => t.id == prev2)) s2.value = prev2;
  else if (state.teams[1]) s2.value = state.teams[1].id;
}

// --- PÁRBAJ INDÍTÁSA ÉS LÉPTETÉSE ---
function startDuel() {
  const t1Id = parseInt(document.getElementById('selectTeam1').value, 10);
  const t2Id = parseInt(document.getElementById('selectTeam2').value, 10);

  if (t1Id === t2Id) {
    alert('Két különböző csapatot válassz ki a párbajhoz!');
    return;
  }

  const team1 = state.teams.find(t => t.id === t1Id);
  const team2 = state.teams.find(t => t.id === t2Id);

  state.category = document.getElementById('selectCategory').value;
  state.duelActive = true;
  state.isBonusMode = false;
  state.isIdle = false;
  state.activeSide = 1;
  state.p1 = { teamId: team1.id, name: team1.name, score: 0, asked: 0, history: [] };
  state.p2 = { teamId: team2.id, name: team2.name, score: 0, asked: 0, history: [] };

  document.getElementById('duelEndBanner').style.display = 'none';
  nextTurn(true);
}

function nextTurn(isFirstQuestion = false) {
  if (!isFirstQuestion && state.isTimeUp && !state.isEvaluated) {
    state.isEvaluated = true;
    checkDuelCompletion();
    syncAll();
    return;
  }

  stopTimer();

  if (!isFirstQuestion) {
    state.activeSide = state.activeSide === 1 ? 2 : 1;
  }

  const question = pickNextQuestion(state.category, false);
  if (!question) {
    alert('Nincs több normál kérdés ebben a kategóriában!');
    return;
  }

  state.isBonusMode = false;
  state.currentQuestion = question;
  state.hintIndices = computeHintIndices(question.answer, question.hints);
  state.isTimeUp = false;
  state.isEvaluated = false;
  state.timeLeft = QUESTION_TIME;

  document.getElementById('duelEndBanner').style.display = 'none';
  startTimer();
  syncAll();
}

function startBonusQuestion() {
  stopTimer();
  const question = pickNextQuestion(state.category, true);
  if (!question) {
    alert('Nincs több bónuszkérdés ebben a kategóriában!');
    return;
  }

  state.isBonusMode = true;
  state.currentQuestion = question;
  state.hintIndices = computeHintIndices(question.answer, question.hints);
  state.isTimeUp = false;
  state.isEvaluated = false;
  state.timeLeft = 0;

  const endBanner = document.getElementById('duelEndBanner');
  endBanner.style.display = 'flex';
  document.getElementById('duelEndText').textContent = 'Bónuszkérdés! Ki kiabálta be gyorsabban a helyes választ?';
  document.getElementById('btnStartBonus').style.display = 'none';
  document.getElementById('btnAwardWinner').style.display = 'none';

  const winP1 = document.getElementById('btnBonusWinP1');
  const winP2 = document.getElementById('btnBonusWinP2');
  winP1.style.display = 'inline-block';
  winP2.style.display = 'inline-block';
  winP1.textContent = `${state.p1.name} nyerte`;
  winP2.textContent = `${state.p2.name} nyerte`;

  syncAll();
}

function resolveBonusWinner(winningSide) {
  state.isEvaluated = true;
  if (typeof SoundFX !== 'undefined') SoundFX.correct();

  const teamId = winningSide === 1 ? state.p1.teamId : state.p2.teamId;
  const team = state.teams.find(t => t.id === teamId);
  if (team) team.score++;

  state.duelActive = false;
  state.isBonusMode = false;
  state.isIdle = false;
  document.getElementById('duelEndBanner').style.display = 'none';
  renderTeamsUI();
  syncAll();
}

function pickNextQuestion(category, isBonus) {
  const available = state.questions
    .map((q, idx) => ({ q, idx }))
    .filter(item => {
      const matchCat = item.q.category === category;
      const matchBonus = Boolean(item.q.bonus) === isBonus;
      return matchCat && matchBonus && !state.usedQuestionIds.has(item.idx);
    });

  if (available.length === 0) return null;

  const chosen = available[Math.floor(Math.random() * available.length)];
  state.usedQuestionIds.add(chosen.idx);
  updateBankStats();
  return chosen.q;
}

function computeHintIndices(answer, hintPattern) {
  const indices = [];
  const cleanHint = (hintPattern || '').trim();

  if (cleanHint.length > 0) {
    for (let i = 0; i < answer.length; i++) {
      if (answer[i] !== ' ' && cleanHint[i] && cleanHint[i] !== '_') {
        indices.push(i);
      }
    }
    return indices;
  }

  const valid = [];
  for (let i = 0; i < answer.length; i++) {
    if (answer[i] !== ' ' && !/[-–.,!?]/.test(answer[i])) {
      valid.push(i);
    }
  }

  const visibleCount = Math.max(1, Math.round(valid.length * 0.25));
  const shuffled = [...valid].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, visibleCount).sort((a, b) => a - b);
}

// --- IDŐZÍTŐ ---
function startTimer() {
  stopTimer();
  if (typeof SoundFX !== 'undefined') SoundFX.tick(false);

  state.timerInterval = setInterval(() => {
    state.timeLeft--;
    if (state.timeLeft > 0) {
      if (typeof SoundFX !== 'undefined') SoundFX.tick(state.timeLeft <= 5);
      syncAll();
    } else {
      handleTimeout();
    }
  }, 1000);
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function handleTimeout() {
  if (!state.duelActive || state.isTimeUp || state.isEvaluated || state.isBonusMode) return;

  stopTimer();
  state.timeLeft = 0;
  state.isTimeUp = true;

  const activeObj = state.activeSide === 1 ? state.p1 : state.p2;
  activeObj.asked++;
  activeObj.history.push(false);

  if (typeof SoundFX !== 'undefined') SoundFX.wrong();
  syncAll();
}

// --- VÁLASZ KIÉRTÉKELÉSE ---
function evaluateAnswer(isCorrect) {
  if (!state.duelActive || state.isEvaluated || state.isTimeUp || state.isBonusMode) return;

  stopTimer();
  state.isEvaluated = true;

  const activeObj = state.activeSide === 1 ? state.p1 : state.p2;
  activeObj.asked++;
  activeObj.history.push(isCorrect);

  if (isCorrect) {
    activeObj.score++;
    if (typeof SoundFX !== 'undefined') SoundFX.correct();
  } else {
    if (typeof SoundFX !== 'undefined') SoundFX.wrong();
  }

  checkDuelCompletion();
  syncAll();
}

function checkDuelCompletion() {
  const bothFinishedBase = state.p1.asked >= QUESTIONS_PER_DUEL && state.p2.asked >= QUESTIONS_PER_DUEL;

  if (bothFinishedBase) {
    const endBanner = document.getElementById('duelEndBanner');
    const endText = document.getElementById('duelEndText');
    const bonusBtn = document.getElementById('btnStartBonus');
    const awardBtn = document.getElementById('btnAwardWinner');
    const winP1 = document.getElementById('btnBonusWinP1');
    const winP2 = document.getElementById('btnBonusWinP2');

    endBanner.style.display = 'flex';
    winP1.style.display = 'none';
    winP2.style.display = 'none';

    if (state.p1.score > state.p2.score) {
      endText.textContent = `Párbaj vége! Győztes: ${state.p1.name} (${state.p1.score}–${state.p2.score})`;
      awardBtn.style.display = 'inline-block';
      awardBtn.textContent = `+1 pont: ${state.p1.name}`;
      bonusBtn.style.display = 'none';
    } else if (state.p2.score > state.p1.score) {
      endText.textContent = `Párbaj vége! Győztes: ${state.p2.name} (${state.p1.score}–${state.p2.score})`;
      awardBtn.style.display = 'inline-block';
      awardBtn.textContent = `+1 pont: ${state.p2.name}`;
      bonusBtn.style.display = 'none';
    } else {
      endText.textContent = `Döntetlen (${state.p1.score}–${state.p2.score})! Következik a bónuszkérdés.`;
      awardBtn.style.display = 'inline-block';
      awardBtn.textContent = 'Mindkettőnek +1 pont (bónusz nélkül)';
      bonusBtn.style.display = 'inline-block';
    }
  }
}

function finishDuelAndAward() {
  if (state.p1.score > state.p2.score) {
    const t = state.teams.find(x => x.id === state.p1.teamId);
    if (t) t.score++;
  } else if (state.p2.score > state.p1.score) {
    const t = state.teams.find(x => x.id === state.p2.teamId);
    if (t) t.score++;
  } else {
    const t1 = state.teams.find(x => x.id === state.p1.teamId);
    const t2 = state.teams.find(x => x.id === state.p2.teamId);
    if (t1) t1.score++;
    if (t2) t2.score++;
  }

  state.duelActive = false;
  state.isBonusMode = false;
  state.isIdle = true;
  document.getElementById('duelEndBanner').style.display = 'none';
  renderTeamsUI();
  syncAll();
}

// --- FELÜLET ÉS KIVETÍTŐ SZINKRON ---
function syncAll() {
  const canEvaluate = state.duelActive && !state.isBonusMode && !state.isEvaluated && !state.isTimeUp;
  const isEndBannerVisible = document.getElementById('duelEndBanner').style.display === 'flex';
  const canNext = state.duelActive && !state.isBonusMode && (state.isEvaluated || state.isTimeUp) && !isEndBannerVisible;

  document.getElementById('btnCorrect').disabled = !canEvaluate;
  document.getElementById('btnWrong').disabled = !canEvaluate;

  const nextBtn = document.getElementById('btnNextTurn');
  nextBtn.disabled = !canNext;
  nextBtn.textContent = (state.isTimeUp && !state.isEvaluated)
    ? 'Tovább (megoldás felfedése)'
    : 'Tovább (következő kérdés)';

  const badge = document.getElementById('duelPhaseBadge');
  const tagInfo = {
    kiscserkesz: { cls: 'tag-kiscserkesz', text: 'Kiscserkész (Kék)' },
    cserkesz: { cls: 'tag-cserkesz', text: 'Cserkész (Zöld)' },
    kosza: { cls: 'tag-kosza', text: 'Kósza (Világoskék)' }
  }[state.category] || { cls: 'tag-kiscserkesz', text: 'Kiscserkész (Kék)' };

  badge.className = 'tag ' + tagInfo.cls;
  badge.textContent = state.isBonusMode ? `${tagInfo.text} – BÓNUSZ` : tagInfo.text;

  document.getElementById('duelP1Label').textContent = state.p1.name;
  document.getElementById('duelP1Label').classList.toggle('active', state.duelActive && (state.isBonusMode || state.activeSide === 1));
  document.getElementById('duelP1Sub').textContent = `${state.p1.asked} / ${QUESTIONS_PER_DUEL} kérdés • ${state.p1.score} pont`;

  document.getElementById('duelP2Label').textContent = state.p2.name;
  document.getElementById('duelP2Label').classList.toggle('active', state.duelActive && (state.isBonusMode || state.activeSide === 2));
  document.getElementById('duelP2Sub').textContent = `${state.p2.asked} / ${QUESTIONS_PER_DUEL} kérdés • ${state.p2.score} pont`;

  document.getElementById('hostTimer').textContent = state.isBonusMode
    ? 'BÓNUSZ'
    : (state.isTimeUp && !state.isEvaluated ? 'LEJÁRT' : state.timeLeft);
  document.getElementById('hostQuestionText').textContent = state.currentQuestion.text;
  document.getElementById('hostSecretAnswer').textContent = state.currentQuestion.answer || '---';

  renderHostBoard(state.currentQuestion.answer);

  if (projectorWin && !projectorWin.closed) {
    document.getElementById('projStatus').textContent = 'Csatlakoztatva';
    document.getElementById('projStatus').style.color = '#2b9348';

    projectorWin.postMessage({
      type: 'SYNC_STATE',
      isIdle: state.isIdle,
      isBonusMode: state.isBonusMode,
      questionsPerDuel: QUESTIONS_PER_DUEL,
      teams: state.teams,
      category: state.category,
      activeSide: state.activeSide,
      p1: state.p1,
      p2: state.p2,
      timeLeft: state.timeLeft,
      question: state.currentQuestion,
      hintIndices: state.hintIndices,
      isEvaluated: state.isEvaluated || state.isTimeUp,
      isFullyRevealed: state.isEvaluated
    }, '*');
  } else {
    document.getElementById('projStatus').textContent = 'Nincs csatlakoztatva';
    document.getElementById('projStatus').style.color = 'var(--text-secondary)';
  }

  saveState();
}

function renderHostBoard(answer) {
  const container = document.getElementById('hostBoard');
  container.innerHTML = '';
  if (!answer) return;

  const words = answer.split(' ');
  let idx = 0;

  words.forEach(word => {
    const group = document.createElement('div');
    group.className = 'word-group';
    for (let i = 0; i < word.length; i++) {
      const box = document.createElement('div');
      box.className = 'char-box';
      const isHint = state.hintIndices.includes(idx);

      if (state.isEvaluated || isHint) {
        box.textContent = word[i];
        if (isHint) box.classList.add('hint');
        if (state.isEvaluated) box.classList.add('revealed');
      }
      group.appendChild(box);
      idx++;
    }
    container.appendChild(group);
    idx++;
  });
}

function updateBankStats() {
  const el = document.getElementById('bankStats');
  if (!el) return;

  if (state.questions.length === 0) {
    el.textContent = '0 kérdés betöltve. Tölts be egy JSON/CSV fájlt!';
    el.style.color = '#d62828';
    return;
  }

  el.style.color = 'var(--text-secondary)';
  const count = (cat, isBonus) => state.questions.filter(q => q.category === cat && Boolean(q.bonus) === isBonus).length;
  el.textContent = `Kiscserkész: ${count('kiscserkesz', false)} (+${count('kiscserkesz', true)}) • Cserkész: ${count('cserkesz', false)} (+${count('cserkesz', true)}) • Kósza: ${count('kosza', false)} (+${count('kosza', true)})`;
}

// --- ESEMÉNYKEZELŐK ---
function bindEvents() {
  document.getElementById('btnOpenProjector').addEventListener('click', () => {
    projectorWin = window.open('projector.html', 'MaradjTalponProjector', 'width=1280,height=720');
    if (!projectorWin) {
      alert('A böngésző blokkolta a felugró ablakot!');
      return;
    }
    setTimeout(syncAll, 300);
  });

  document.getElementById('btnToggleIdle').addEventListener('click', () => {
    state.isIdle = !state.isIdle;
    syncAll();
  });

  document.getElementById('btnAddTeam').addEventListener('click', () => {
    if (state.teams.length >= 8) return;
    const nextId = state.teams.length > 0 ? Math.max(...state.teams.map(t => t.id)) + 1 : 1;
    state.teams.push({ id: nextId, name: `${nextId}. Csapat`, score: 0 });
    renderTeamsUI();
    updateTeamSelectors();
    syncAll();
  });

  document.getElementById('btnRemoveTeam').addEventListener('click', () => {
    if (state.teams.length <= 2) return;
    state.teams.pop();
    renderTeamsUI();
    updateTeamSelectors();
    syncAll();
  });

  document.getElementById('btnStartDuel').addEventListener('click', startDuel);
  document.getElementById('btnCorrect').addEventListener('click', () => evaluateAnswer(true));
  document.getElementById('btnWrong').addEventListener('click', () => evaluateAnswer(false));
  document.getElementById('btnNextTurn').addEventListener('click', () => nextTurn(false));

  document.getElementById('btnSkipQuestion').addEventListener('click', () => {
    if (!state.duelActive) return;
    const q = pickNextQuestion(state.category, state.isBonusMode);
    if (q) {
      state.currentQuestion = q;
      state.hintIndices = computeHintIndices(q.answer, q.hints);
      state.isTimeUp = false;
      state.isEvaluated = false;
      if (!state.isBonusMode) {
        state.timeLeft = QUESTION_TIME;
        startTimer();
      }
      syncAll();
    }
  });

  document.getElementById('btnStartBonus').addEventListener('click', startBonusQuestion);
  document.getElementById('btnBonusWinP1').addEventListener('click', () => resolveBonusWinner(1));
  document.getElementById('btnBonusWinP2').addEventListener('click', () => resolveBonusWinner(2));
  document.getElementById('btnAwardWinner').addEventListener('click', finishDuelAndAward);

  document.getElementById('btnResetUsed').addEventListener('click', () => {
    state.usedQuestionIds.clear();
    updateBankStats();
    saveState();
  });

  document.getElementById('btnResetAll').addEventListener('click', () => {
    if (!confirm('Biztosan törlöd az összes csapatpontot, a felhasznált kérdéseket és a mentett állást?')) return;
    stopTimer();
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });

  document.getElementById('fileInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.questions = parsed;
          state.usedQuestionIds.clear();
          updateBankStats();
          saveState();
          alert(`Sikeresen betöltve: ${parsed.length} kérdés.`);
        }
      } catch (err) {
        alert('Hibás JSON formátum.');
      }
      e.target.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.duelActive) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  document.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT') return;

    if (e.code === 'Enter' && !document.getElementById('btnCorrect').disabled) {
      e.preventDefault();
      evaluateAnswer(true);
    } else if (e.code === 'Backspace' && !document.getElementById('btnWrong').disabled) {
      e.preventDefault();
      evaluateAnswer(false);
    } else if (e.code === 'Space') {
      const bonusBtn = document.getElementById('btnStartBonus');
      const nextBtn = document.getElementById('btnNextTurn');
      if (bonusBtn && bonusBtn.style.display !== 'none' && document.getElementById('duelEndBanner').style.display === 'flex') {
        e.preventDefault();
        startBonusQuestion();
      } else if (nextBtn && !nextBtn.disabled) {
        e.preventDefault();
        nextTurn(false);
      }
    }
  });
}

// --- MENTÉS ÉS BETÖLTÉS ---
function saveState() {
  try {
    const dataToSave = {
      isIdle: state.isIdle,
      teams: state.teams,
      questions: state.questions,
      usedQuestionIds: Array.from(state.usedQuestionIds),
      duelActive: state.duelActive,
      isBonusMode: state.isBonusMode,
      category: state.category,
      activeSide: state.activeSide,
      p1: state.p1,
      p2: state.p2,
      currentQuestion: state.currentQuestion,
      hintIndices: state.hintIndices,
      isTimeUp: state.isTimeUp,
      isEvaluated: state.isEvaluated,
      timeLeft: state.timeLeft
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToSave));
  } catch (err) {
    console.warn('Nem sikerült menteni a játékállást:', err);
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;

    const saved = JSON.parse(raw);
    if (Array.isArray(saved.teams)) state.teams = saved.teams;
    if (Array.isArray(saved.questions) && saved.questions.length > 0) state.questions = saved.questions;
    if (Array.isArray(saved.usedQuestionIds)) state.usedQuestionIds = new Set(saved.usedQuestionIds);

    state.isIdle = saved.isIdle ?? true;
    state.duelActive = saved.duelActive ?? false;
    state.isBonusMode = saved.isBonusMode ?? false;
    state.category = saved.category || 'kiscserkesz';
    state.activeSide = saved.activeSide || 1;
    if (saved.p1) state.p1 = saved.p1;
    if (saved.p2) state.p2 = saved.p2;
    if (saved.currentQuestion) state.currentQuestion = saved.currentQuestion;
    if (Array.isArray(saved.hintIndices)) state.hintIndices = saved.hintIndices;
    state.isTimeUp = saved.isTimeUp ?? false;
    state.isEvaluated = saved.isEvaluated ?? false;
    state.timeLeft = typeof saved.timeLeft === 'number' ? saved.timeLeft : QUESTION_TIME;

    const catSelect = document.getElementById('selectCategory');
    if (catSelect) catSelect.value = state.category;
  } catch (err) {
    console.warn('Nem sikerült betölteni a mentett állást:', err);
  }
}
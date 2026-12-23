const QUESTION_TIME = 20;
const STORAGE_KEY = 'maradj_talpon_state_v1';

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
  category: 'kiscserkesz',
  activeSide: 1,
  p1: { teamId: 1, name: '1. Csapat', score: 0, asked: 0, history: [] },
  p2: { teamId: 2, name: '2. Csapat', score: 0, asked: 0, history: [] },

  // Aktuális kérdés állapota
  currentQuestion: { text: 'Készen álltok?', answer: '', hints: '' },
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

  const question = pickNextQuestion(state.category);
  if (!question) {
    alert('Nincs több kérdés ebben a kategóriában!');
    return;
  }

  state.currentQuestion = question;
  state.hintIndices = computeHintIndices(question.answer, question.hints);
  state.isTimeUp = false;
  state.isEvaluated = false;
  state.timeLeft = QUESTION_TIME;

  document.getElementById('duelEndBanner').style.display = 'none';
  startTimer();
  syncAll();
}

function pickNextQuestion(category) {
  const available = state.questions
    .map((q, idx) => ({ q, idx }))
    .filter(item => item.q.category === category && !state.usedQuestionIds.has(item.idx));

  if (available.length === 0) return null;

  const chosen = available[Math.floor(Math.random() * available.length)];
  state.usedQuestionIds.add(chosen.idx);
  updateBankStats();
  return chosen.q;
}

// Ha van maszk (pl. "_ra_y"), aszerint fedi fel; ha nincs, akkor a betűk 75%-át takarja ki (25%-át mutatja)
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

  // Automatikus 75%-os kitakarás (25% látható karakter véletlenszerűen)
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

// --- CSV ÉRTELMEZŐ (EXCEL EXPORT KOMPATIBILIS) ---
function parseCSV(text) {
  const cleanText = text.replace(/^\uFEFF/, '').trim();
  const lines = cleanText.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Elválasztó automatikus felismerése (; vagy ,)
  const delimiter = lines[0].includes(';') ? ';' : ',';
  const parsedQuestions = [];

  lines.forEach((line, rowIdx) => {
    const cols = splitCSVLine(line, delimiter);
    if (cols.length < 3) return;

    const rawCat = cols[0].trim().toLowerCase();
    // Fejléc sor átugrása
    if (rowIdx === 0 && (rawCat.includes('kateg') || rawCat === 'category')) return;

    const category = (rawCat.includes('kiscs') || rawCat === 'kék' || rawCat === 'kek')
      ? 'kiscserkesz'
      : 'cserkesz';

    const questionText = cols[1].trim();
    const answerText = cols[2].trim();
    const hintPattern = cols[3] ? cols[3].trim() : '';

    if (questionText && answerText) {
      parsedQuestions.push({
        category,
        text: questionText,
        answer: answerText,
        hints: hintPattern
      });
    }
  });

  return parsedQuestions;
}

function splitCSVLine(line, delimiter) {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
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
  if (!state.duelActive || state.isTimeUp || state.isEvaluated) return;

  stopTimer();
  state.timeLeft = 0;
  state.isTimeUp = true;

  const activeObj = state.activeSide === 1 ? state.p1 : state.p2;
  activeObj.asked++;
  //todo: activeObj.history.push(false); // Idő lejárt, nem értékelt válasz

  if (typeof SoundFX !== 'undefined') SoundFX.wrong();
  syncAll();
}

// --- VÁLASZ KIÉRTÉKELÉSE ---
function evaluateAnswer(isCorrect) {
  if (!state.duelActive || state.isEvaluated || state.isTimeUp) return;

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
  const bothFinishedBase = state.p1.asked >= 5 && state.p2.asked >= 5;
  const equalRounds = state.p1.asked === state.p2.asked;

  if (bothFinishedBase && equalRounds) {
    const endBanner = document.getElementById('duelEndBanner');
    const endText = document.getElementById('duelEndText');
    const suddenDeathBtn = document.getElementById('btnStartSuddenDeath');
    const awardBtn = document.getElementById('btnAwardWinner');

    endBanner.style.display = 'flex';

    if (state.p1.score > state.p2.score) {
      endText.textContent = `Párbaj vége! Győztes: ${state.p1.name} (${state.p1.score}–${state.p2.score})`;
      awardBtn.textContent = `+1 pont: ${state.p1.name}`;
      suddenDeathBtn.style.display = 'none';
    } else if (state.p2.score > state.p1.score) {
      endText.textContent = `Párbaj vége! Győztes: ${state.p2.name} (${state.p1.score}–${state.p2.score})`;
      awardBtn.textContent = `+1 pont: ${state.p2.name}`;
      suddenDeathBtn.style.display = 'none';
    } else {
      endText.textContent = `Döntetlen állás (${state.p1.score}–${state.p2.score})!`;
      awardBtn.textContent = 'Mindkét csapat kap +1 pontot';
      suddenDeathBtn.style.display = 'inline-block';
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
  state.isIdle = true;
  document.getElementById('duelEndBanner').style.display = 'none';
  renderTeamsUI();
  syncAll();
}

// --- FELÜLET ÉS KIVETÍTŐ SZINKRON ---
function syncAll() {
  const canEvaluate = state.duelActive && !state.isEvaluated && !state.isTimeUp;
  const isEndBannerVisible = document.getElementById('duelEndBanner').style.display === 'flex';
  const canNext = state.duelActive && (state.isEvaluated || state.isTimeUp) && !isEndBannerVisible;

  document.getElementById('btnCorrect').disabled = !canEvaluate;
  document.getElementById('btnWrong').disabled = !canEvaluate;

  const nextBtn = document.getElementById('btnNextTurn');
  nextBtn.disabled = !canNext;
  nextBtn.textContent = (state.isTimeUp && !state.isEvaluated)
    ? 'Tovább (megoldás felfedése)'
    : 'Tovább (következő kérdés)';

  const badge = document.getElementById('duelPhaseBadge');
  badge.className = 'tag ' + (state.category === 'cserkesz' ? 'tag-cserkesz' : 'tag-kiscserkesz');
  badge.textContent = state.category === 'cserkesz' ? 'Cserkész (Zöld)' : 'Kiscserkész (Kék)';

  document.getElementById('duelP1Label').textContent = state.p1.name;
  document.getElementById('duelP1Label').classList.toggle('active', state.duelActive && state.activeSide === 1);
  document.getElementById('duelP1Sub').textContent = `${state.p1.asked} / 5 kérdés • ${state.p1.score} pont`;

  document.getElementById('duelP2Label').textContent = state.p2.name;
  document.getElementById('duelP2Label').classList.toggle('active', state.duelActive && state.activeSide === 2);
  document.getElementById('duelP2Sub').textContent = `${state.p2.asked} / 5 kérdés • ${state.p2.score} pont`;

  document.getElementById('hostTimer').textContent = state.isTimeUp && !state.isEvaluated ? 'LEJÁRT' : state.timeLeft;
  document.getElementById('hostQuestionText').textContent = state.currentQuestion.text;
  document.getElementById('hostSecretAnswer').textContent = state.currentQuestion.answer || '---';

  renderHostBoard(state.currentQuestion.answer);

  if (projectorWin && !projectorWin.closed) {
    document.getElementById('projStatus').textContent = 'Csatlakoztatva';
    document.getElementById('projStatus').style.color = '#2b9348';

    projectorWin.postMessage({
      type: 'SYNC_STATE',
      isIdle: state.isIdle,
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
    el.textContent = '0 kérdés betöltve. Tölts be egy CSV fájlt!';
    el.style.color = '#d62828';
    return;
  }

  el.style.color = 'var(--text-secondary)';
  const kiscsTotal = state.questions.filter(q => q.category === 'kiscserkesz').length;
  const csTotal = state.questions.filter(q => q.category === 'cserkesz').length;
  el.textContent = `Kiscserkész: ${kiscsTotal} db • Cserkész: ${csTotal} db (Felhasználva: ${state.usedQuestionIds.size})`;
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
    const q = pickNextQuestion(state.category);
    if (q) {
      state.currentQuestion = q;
      state.hintIndices = computeHintIndices(q.answer, q.hints);
      state.isTimeUp = false;
      state.isEvaluated = false;
      state.timeLeft = QUESTION_TIME;
      startTimer();
      syncAll();
    }
  });

  document.getElementById('btnAwardWinner').addEventListener('click', finishDuelAndAward);
  document.getElementById('btnStartSuddenDeath').addEventListener('click', () => nextTurn(false));

  document.getElementById('btnResetUsed').addEventListener('click', () => {
    state.usedQuestionIds.clear();
    updateBankStats();
  });

  document.getElementById('fileInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target.result;
      if (file.name.toLowerCase().endsWith('.csv')) {
        const parsed = parseCSV(content);
        if (parsed.length > 0) {
          state.questions = parsed;
          state.usedQuestionIds.clear();
          updateBankStats();
          alert(`Sikeresen betöltve: ${parsed.length} kérdés a CSV fájlból.`);
        } else {
          alert('Nem található érvényes kérdés a CSV fájlban.');
        }
      } else {
        try {
          const parsed = JSON.parse(content);
          if (Array.isArray(parsed) && parsed.length > 0) {
            state.questions = parsed;
            state.usedQuestionIds.clear();
            updateBankStats();
            alert(`Sikeresen betöltve: ${parsed.length} kérdés.`);
          }
        } catch (err) {
          alert('Hibás JSON formátum.');
        }
      }
      e.target.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  });

  document.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'SELECT') return;

    if (e.code === 'Enter' && !document.getElementById('btnCorrect').disabled) {
      e.preventDefault();
      evaluateAnswer(true);
    } else if (e.code === 'Backspace' && !document.getElementById('btnWrong').disabled) {
      e.preventDefault();
      evaluateAnswer(false);
    } else if (e.code === 'Space' && !document.getElementById('btnNextTurn').disabled) {
      e.preventDefault();
      nextTurn(false);
    }
  });

  // Teljes játék törlése (mentés alaphelyzetbe állítása)
  document.getElementById('btnResetAll').addEventListener('click', () => {
    if (!confirm('Biztosan törlöd az összes csapatpontot, a felhasznált kérdéseket és a mentett állást?')) return;
    stopTimer();
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });

  // Véletlen bezárás elleni figyelmeztetés aktív párbaj közben
  window.addEventListener('beforeunload', (e) => {
    if (state.duelActive) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}


// --- AUTOMATIKUS MENTÉS ÉS BETÖLTÉS (localStorage) ---
function saveState() {
  try {
    const dataToSave = {
      isIdle: state.isIdle,
      teams: state.teams,
      questions: state.questions,
      usedQuestionIds: Array.from(state.usedQuestionIds), // A Set-et tömbbé alakítjuk
      duelActive: state.duelActive,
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
    state.category = saved.category || 'kiscserkesz';
    state.activeSide = saved.activeSide || 1;
    if (saved.p1) state.p1 = saved.p1;
    if (saved.p2) state.p2 = saved.p2;
    if (saved.currentQuestion) state.currentQuestion = saved.currentQuestion;
    if (Array.isArray(saved.hintIndices)) state.hintIndices = saved.hintIndices;
    state.isTimeUp = saved.isTimeUp ?? false;
    state.isEvaluated = saved.isEvaluated ?? false;
    state.timeLeft = typeof saved.timeLeft === 'number' ? saved.timeLeft : QUESTION_TIME;

    // A kategória lenyílót is állítsuk vissza
    const catSelect = document.getElementById('selectCategory');
    if (catSelect) catSelect.value = state.category;
  } catch (err) {
    console.warn('Nem sikerült betölteni a mentett állást:', err);
  }
}
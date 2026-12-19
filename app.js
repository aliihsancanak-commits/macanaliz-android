const STORAGE_KEYS = {
  favLeagues: "macanaliz_fav_leagues",
  favTeams: "macanaliz_fav_teams",
  watchlist: "macanaliz_watchlist",
  sound: "macanaliz_sound",
  theme: "macanaliz_theme",
  notes: "macanaliz_notes",
  desktopNotify: "macanaliz_desktop_notify",
  weights: "macanaliz_weights",
  compact: "macanaliz_compact",
  basket: "macanaliz_basket",
  accent: "macanaliz_accent",
};

function loadSet(key) {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) || "[]"));
  } catch (_) {
    return new Set();
  }
}
function saveSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch (_) {}
}



function loadBasket() {
  try {
    const arr = JSON.parse(localStorage.getItem(STORAGE_KEYS.basket) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}
function saveBasket(arr) {
  try { localStorage.setItem(STORAGE_KEYS.basket, JSON.stringify(arr)); } catch (_) {}
}

const ACCENTS = [
  { id: "lime", label: "Lime Yeşil" },
  { id: "blue", label: "Okyanus Mavisi" },
  { id: "amber", label: "Altın Amber" },
  { id: "purple", label: "Elektrik Moru" },
];

const VIEW_LABELS = {
  matches: "Maç Listesi",
  analysis: "Maç Analizi",
  highlights: "Günün 10 Maçı",
  surprises: "Sürpriz Lab",
  groups: "Tahmin Filtresi",
  live: "Canlı Merkez",
  standings: "Puan Durumu",
  vs: "VS Stüdyo",
  basket: "Senaryo Sepeti",
  compare: "Maç Kıyaslama",
  week: "7 Gün Takvim",
  history: "Tahmin Karnesi",
  notes: "Notlar & Yedek",
  team: "Takım Profili",
};

const DEFAULT_WEIGHTS = { form: 1.0, table: 1.0, home: 1.0, injury: 1.0, weather: 1.0 };
function loadWeights() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.weights) || "null");
    if (raw && typeof raw === "object") return { ...DEFAULT_WEIGHTS, ...raw };
  } catch (_) {}
  return { ...DEFAULT_WEIGHTS };
}
function saveWeights(w) {
  try { localStorage.setItem(STORAGE_KEYS.weights, JSON.stringify(w)); } catch (_) {}
}

const state = {
  date: istanbulToday(),
  sport: "soccer",
  league: "popular",
  view: "matches", // matches | analysis | highlights | history
  allLeagues: [],
  matches: [],
  query: "",
  leagueQuery: "",
  filter: "all",
  groupByLeague: false,
  activeMatch: null,
  lastAnalysis: null,
  lastHighlights: null,
  lastGroups: null,
  groupCat: "over25",
  groupMin: 55,
  top10Filter: "all",
  surpFilter: "all",
  surpSort: "desc",
  lastHistory: null,
  lastScores: {},
  favLeagues: loadSet(STORAGE_KEYS.favLeagues),
  favTeams: loadSet(STORAGE_KEYS.favTeams),
  watchlist: loadSet(STORAGE_KEYS.watchlist),
  soundOn: localStorage.getItem(STORAGE_KEYS.sound) !== "0",
  theme: localStorage.getItem(STORAGE_KEYS.theme) || "dark",
  desktopNotify: localStorage.getItem(STORAGE_KEYS.desktopNotify) === "1",
  weights: loadWeights(),
  compact: localStorage.getItem(STORAGE_KEYS.compact) === "1",
  basket: loadBasket(),
  accent: localStorage.getItem(STORAGE_KEYS.accent) || "lime",
  compareSlots: [],
  navHistory: [],
  navIndex: -1,
  navLock: false,
  timer: null,
};

const dayInput = document.querySelector("#day");
const main = document.querySelector("#main");
const leagueBox = document.querySelector("#leagues");
const accuracyBox = document.querySelector("#accuracy-box");
const soundBtn = document.querySelector("#sound-toggle");
const hlBtn = document.querySelector("#btn-highlights");
const sportSoccerBtn = document.querySelector("#sport-soccer");
const sportBasketBtn = document.querySelector("#sport-basketball");
const weekBtn = document.querySelector("#btn-week");
const groupsBtn = document.querySelector("#btn-groups");
const stBtn = document.querySelector("#btn-standings");
const liveBtn = document.querySelector("#btn-live");
const vsBtn = document.querySelector("#btn-vs");
const notesBtn = document.querySelector("#btn-notes");
const basketBtn = document.querySelector("#btn-basket");
const basketCount = document.querySelector("#basket-count");
const cmdOpenBtn = document.querySelector("#cmd-open");
const cmdModal = document.querySelector("#cmd-modal");
const cmdInput = document.querySelector("#cmd-input");
const cmdResults = document.querySelector("#cmd-results");
const compactBtn = document.querySelector("#compact-toggle");
const themeBtn = document.querySelector("#theme-toggle");
const accentBtn = document.querySelector("#accent-toggle");
const compareBtn = document.querySelector("#btn-compare");
const cmpCount = document.querySelector("#cmp-count");
const notifyBtn = document.querySelector("#notify-toggle");
const leagueFind = document.querySelector("#league-find");
const dockBack = document.querySelector("#dock-back");
const dockForward = document.querySelector("#dock-forward");
const dockHome = document.querySelector("#dock-home");
const dockTop10 = document.querySelector("#dock-top10");
const dockSurprise = document.querySelector("#dock-surprise");
const dockGroups = document.querySelector("#dock-groups");
const dockLive = document.querySelector("#dock-live");
const dockBasket = document.querySelector("#dock-basket");
const dockBasketCount = document.querySelector("#dock-basket-count");
const dockKarne = document.querySelector("#dock-karne");
const dockStatus = document.querySelector("#dock-status");
const dockPrevDay = document.querySelector("#dock-prev-day");
const dockToday = document.querySelector("#dock-today");
const dockNextDay = document.querySelector("#dock-next-day");
const dockRefresh = document.querySelector("#dock-refresh");
const dockTop = document.querySelector("#dock-top");

dayInput.value = state.date;
updateSoundButton();
applyTheme();
applyAccent();
updateNotifyButton();
applyCompact();
updateBasketBadge();

document.querySelector("#prev").onclick = () => shift(-1);
document.querySelector("#next").onclick = () => shift(1);
document.querySelector("#today").onclick = () => {
  state.date = istanbulToday();
  dayInput.value = state.date;
  state.activeMatch = null;
  if (state.view === "highlights") loadHighlights();
  else if (state.view === "surprises") loadSurpriseLab();
  else if (state.view === "groups") loadPrematchGroups();
  else if (state.view === "week") loadWeekCalendar();
  else {
    state.view = "matches";
    loadMatches();
  }
};
document.querySelector("#refresh").onclick = async () => {
  try { await getJson("/api/refresh"); } catch (_) {}
  if (state.view === "analysis" && state.activeMatch) {
    openMatch(state.activeMatch.league, state.activeMatch.id, true);
  } else if (state.view === "highlights") {
    loadHighlights(true);
  } else if (state.view === "surprises") {
    loadSurpriseLab(true);
  } else if (state.view === "groups") {
    loadPrematchGroups(true);
  } else if (state.view === "week") {
    loadWeekCalendar(true);
  } else if (state.view === "history") {
    openHistory();
  } else {
    loadMatches(true);
  }
  loadAccuracy();
  toast("Veriler yenilendi.");
};
soundBtn.onclick = () => {
  state.soundOn = !state.soundOn;
  localStorage.setItem(STORAGE_KEYS.sound, state.soundOn ? "1" : "0");
  updateSoundButton();
  if (state.soundOn) playGoalChime(true);
};

function applyTheme() {
  document.documentElement.setAttribute("data-theme", state.theme);
  themeBtn.textContent = state.theme === "light" ? "🌙" : "☀️";
  themeBtn.title = state.theme === "light" ? "Koyu Temaya Geç" : "Açık Temaya Geç";
}

function updateNotifyButton() {
  const supported = "Notification" in window;
  if (!supported) {
    notifyBtn.classList.add("hidden");
    return;
  }
  const active = state.desktopNotify && Notification.permission === "granted";
  notifyBtn.textContent = active ? "🖥️✓" : "🖥️";
  notifyBtn.title = active ? "Masaüstü Bildirimleri Açık" : "Masaüstü Bildirimlerini Aç";
  notifyBtn.style.borderColor = active ? "var(--accent)" : "";
}

notifyBtn.onclick = async () => {
  if (!("Notification" in window)) {
    toast("Bu tarayıcı masaüstü bildirimlerini desteklemiyor.");
    return;
  }
  if (state.desktopNotify && Notification.permission === "granted") {
    state.desktopNotify = false;
    localStorage.setItem(STORAGE_KEYS.desktopNotify, "0");
    updateNotifyButton();
    toast("Masaüstü gol bildirimleri kapatıldı.");
    return;
  }
  let perm = Notification.permission;
  if (perm === "default") {
    perm = await Notification.requestPermission();
  }
  if (perm === "granted") {
    state.desktopNotify = true;
    localStorage.setItem(STORAGE_KEYS.desktopNotify, "1");
    updateNotifyButton();
    toast("Windows masaüstü gol bildirimleri açıldı!");
    try {
      new Notification("MacAnaliz", { body: "Canlı takip ettiğin maçlarda gol olunca buradan bildirim alacaksın." });
    } catch (_) {}
  } else {
    toast("Tarayıcı bildirim izni verilmedi. Adres çubuğundaki kilit simgesinden izin verebilirsin.");
  }
};


function applyAccent() {
  document.documentElement.setAttribute("data-accent", state.accent);
  const cur = ACCENTS.find((a) => a.id === state.accent) || ACCENTS[0];
  if (accentBtn) accentBtn.title = `Vurgu Rengi: ${cur.label} (değiştirmek için tıkla)`;
}
if (accentBtn) {
  accentBtn.onclick = () => {
    const idx = ACCENTS.findIndex((a) => a.id === state.accent);
    const next = ACCENTS[(idx + 1) % ACCENTS.length];
    state.accent = next.id;
    localStorage.setItem(STORAGE_KEYS.accent, next.id);
    applyAccent();
    toast(`Tema rengi: ${next.label}`);
  };
}
function updateCompareBadge() {
  if (cmpCount) cmpCount.textContent = String(state.compareSlots.length);
}
if (compareBtn) {
  compareBtn.onclick = () => {
    state.view = "compare";
    state.activeMatch = null;
    pushNav({ view: "compare", sport: state.sport, league: state.league, date: state.date });
    syncSidebarActive();
    renderComparator();
  };
}

themeBtn.onclick = () => {
  state.theme = state.theme === "light" ? "dark" : "light";
  localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  applyTheme();
};

function applyCompact() {
  document.body.classList.toggle("compact", state.compact);
  compactBtn.textContent = state.compact ? "☰" : "▤";
  compactBtn.title = state.compact ? "Geniş Görünüme Geç" : "Kompakt Görünüme Geç";
}
compactBtn.onclick = () => {
  state.compact = !state.compact;
  localStorage.setItem(STORAGE_KEYS.compact, state.compact ? "1" : "0");
  applyCompact();
};

function updateBasketBadge() {
  if (basketCount) basketCount.textContent = String(state.basket.length);
  if (dockBasketCount) dockBasketCount.textContent = String(state.basket.length);
}

function addToBasket(item) {
  const idx = state.basket.findIndex((x) => x.eventId === item.eventId);
  if (idx >= 0) {
    state.basket[idx] = item;
    toast(`Senaryo sepeti güncellendi: ${item.match} (${item.label})`);
  } else {
    state.basket.push(item);
    toast(`Senaryo sepetine eklendi: ${item.match} (${item.label})`);
  }
  saveBasket(state.basket);
  updateBasketBadge();
}

basketBtn.onclick = () => {
  state.view = "basket";
  state.activeMatch = null;
  pushNav({ view: "basket", sport: state.sport, league: state.league, date: state.date });
  syncSidebarActive();
  renderBasket();
};

function openCmdPalette() {
  cmdModal.classList.remove("hidden");
  cmdInput.value = "";
  renderCmdResults("");
  setTimeout(() => cmdInput.focus(), 20);
}
function closeCmdPalette() {
  cmdModal.classList.add("hidden");
}
cmdOpenBtn.onclick = openCmdPalette;
cmdModal.onclick = (e) => {
  if (e.target === cmdModal) closeCmdPalette();
};
cmdInput.oninput = () => renderCmdResults(cmdInput.value.trim().toLowerCase());

function renderCmdResults(q) {
  const actions = [
    { kind: "Ekran", label: "⭐ Günün En İyi 10 Maçı", run: () => hlBtn.click() },
    { kind: "Ekran", label: "⚡ Günün Sürpriz Laboratuvarı", run: () => openSurpriseLab() },
    { kind: "Ekran", label: "🎯 Tahmin Filtresi (Başlamamış Maçlar)", run: () => groupsBtn.click() },
    { kind: "Ekran", label: "🔴 Canlı Maç Merkezi", run: () => liveBtn.click() },
    { kind: "Ekran", label: "🏆 Lig Puan Durumu & Lig DNA'sı", run: () => stBtn.click() },
    { kind: "Ekran", label: "⚔️ VS Simülasyon Stüdyosu", run: () => vsBtn.click() },
    { kind: "Ekran", label: "📊 Senaryo Sepeti (Adil Oran & Kelly EV)", run: () => basketBtn.click() },
    { kind: "Ekran", label: "⚖️ İki Maçı Yan Yana Kıyasla", run: () => compareBtn.click() },
    { kind: "Ekran", label: "📈 Detaylı Tahmin Karnesi", run: () => openHistory() },
    { kind: "Ekran", label: "📝 Notlarım & Veri Yedekleme", run: () => notesBtn.click() },
  ];

  const matchHits = state.matches
    .filter((m) => !q || `${m.home.name} ${m.away.name} ${m.leagueName}`.toLowerCase().includes(q))
    .slice(0, 8)
    .map((m) => ({
      kind: `Maç · ${m.clock || ""}`,
      label: `${m.home.name} – ${m.away.name} (${m.leagueName})`,
      run: () => openMatch(m.league, m.id),
    }));

  const leagueHits = state.allLeagues
    .filter((l) => !q || `${l.name} ${l.slug}`.toLowerCase().includes(q))
    .slice(0, 8)
    .map((l) => ({
      kind: "Lig",
      label: l.name,
      run: () => selectLeague(l.slug),
    }));

  const actionHits = actions.filter((a) => !q || a.label.toLowerCase().includes(q));
  const combined = [...actionHits, ...matchHits, ...leagueHits].slice(0, 14);

  if (!combined.length) {
    cmdResults.innerHTML = `<p class="muted" style="padding:8px">Sonuç bulunamadı.</p>`;
    return;
  }

  cmdResults.innerHTML = combined.map((it, idx) => `
    <button type="button" class="cmd-item" data-cmd-idx="${idx}">
      <span>${esc(it.label)}</span>
      <span class="cmd-kind">${esc(it.kind)}</span>
    </button>
  `).join("");

  cmdResults.querySelectorAll("[data-cmd-idx]").forEach((btn) => {
    btn.onclick = () => {
      const target = combined[Number(btn.dataset.cmdIdx)];
      closeCmdPalette();
      if (target) target.run();
    };
  });
}

liveBtn.onclick = () => {
  state.view = "live";
  state.activeMatch = null;
  syncSidebarActive();
  loadLiveCenter();
};
vsBtn.onclick = () => {
  state.view = "vs";
  state.activeMatch = null;
  pushNav({ view: "vs", sport: state.sport, league: state.league, date: state.date });
  syncSidebarActive();
  renderVsStudio();
};
notesBtn.onclick = () => {
  state.view = "notes";
  state.activeMatch = null;
  pushNav({ view: "notes", sport: state.sport, league: state.league, date: state.date });
  syncSidebarActive();
  renderNotesAndBackup();
};

stBtn.onclick = () => {
  state.view = "standings";
  state.activeMatch = null;
  syncSidebarActive();
  loadStandings();
};
leagueFind.oninput = (e) => {
  state.leagueQuery = e.target.value.trim().toLowerCase();
  renderLeagues();
};

// Klavye kısayolları: ESC -> Maçlara dön, Sol/Sağ ok -> Gün değiştir
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (cmdModal.classList.contains("hidden")) openCmdPalette();
    else closeCmdPalette();
    return;
  }
  if (e.key === "Escape" && !cmdModal.classList.contains("hidden")) {
    closeCmdPalette();
    return;
  }
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  if (e.key === "Escape" && state.view !== "matches") {
    state.activeMatch = null;
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  } else if (e.altKey && e.key === "ArrowLeft") {
    e.preventDefault();
    navBack();
  } else if (e.altKey && e.key === "ArrowRight") {
    e.preventDefault();
    navForward();
  } else if (e.key === "ArrowLeft") {
    shift(-1);
  } else if (e.key === "ArrowRight") {
    shift(1);
  }
});

function loadNotes() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.notes) || "{}"); } catch (_) { return {}; }
}
function saveNote(eventId, text) {
  const all = loadNotes();
  if (text.trim()) all[eventId] = text.trim();
  else delete all[eventId];
  try { localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(all)); } catch (_) {}
}

groupsBtn.onclick = () => {
  state.view = "groups";
  state.activeMatch = null;
  syncSidebarActive();
  loadPrematchGroups();
};
hlBtn.onclick = () => {
  state.view = "highlights";
  state.activeMatch = null;
  syncSidebarActive();
  loadHighlights();
};
dayInput.onchange = () => {
  state.date = dayInput.value || istanbulToday();
  state.activeMatch = null;
  if (state.view === "highlights") loadHighlights();
  else if (state.view === "surprises") loadSurpriseLab();
  else if (state.view === "groups") loadPrematchGroups();
  else if (state.view === "week") loadWeekCalendar();
  else {
    state.view = "matches";
    loadMatches();
  }
};
document.querySelector("#find").oninput = (event) => {
  state.query = event.target.value.trim().toLowerCase();
  if (state.view === "matches") renderMatches();
};

function switchSport(sport) {
  state.sport = sport;
  state.league = sport === "basketball" ? "popular_basketball" : "popular";
  state.view = "matches";
  state.activeMatch = null;
  state.groupCat = sport === "soccer" ? "over25" : "homeWin";
  state.groupMin = 55;
  sportSoccerBtn.classList.toggle("active", sport === "soccer");
  sportBasketBtn.classList.toggle("active", sport === "basketball");
  const popBtn = document.querySelector("#popular");
  if (popBtn) {
    popBtn.textContent = sport === "basketball" ? "Bugün, popüler basketbol" : "Bugün, popüler ligler";
  }
  loadLeagues();
  syncSidebarActive();
  loadMatches();
}
sportSoccerBtn.onclick = () => switchSport("soccer");
sportBasketBtn.onclick = () => switchSport("basketball");
weekBtn.onclick = () => {
  state.view = "week";
  state.activeMatch = null;
  syncSidebarActive();
  loadWeekCalendar();
};

document.querySelector("#popular").onclick = () => selectLeague(state.sport === "basketball" ? "popular_basketball" : "popular");

loadLeagues();
loadAccuracy();
loadMatches();
startAutoRefresh();

function updateSoundButton() {
  soundBtn.textContent = state.soundOn ? "🔔" : "🔕";
  soundBtn.title = state.soundOn ? "Ses Açık (kapatmak için tıkla)" : "Ses Kapalı (açmak için tıkla)";
}

function playGoalChime(soft = false) {
  if (!state.soundOn) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = soft ? [660] : [587.33, 880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(soft ? 0.06 : 0.14, ctx.currentTime + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.12);
      osc.stop(ctx.currentTime + i * 0.12 + 0.36);
    });
  } catch (_) {}
}

function toast(message, kind = "info") {
  const box = document.querySelector("#toasts");
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === "goal" ? 7000 : 3200);
}

function startAutoRefresh() {
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(() => {
    if (document.hidden) return;
    if (state.view === "analysis" && state.activeMatch && state.activeMatch.status === "in") {
      openMatch(state.activeMatch.league, state.activeMatch.id, false, true);
    } else if (state.view === "matches" && state.matches.some((m) => m.status === "in")) {
      loadMatches(false, true);
    }
  }, 45000);
}

function istanbulToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shift(days) {
  const date = new Date(state.date + "T12:00:00");
  date.setDate(date.getDate() + days);
  state.date = date.toISOString().slice(0, 10);
  dayInput.value = state.date;
  state.activeMatch = null;
  if (state.view === "highlights") loadHighlights();
  else if (state.view === "surprises") loadSurpriseLab();
  else if (state.view === "groups") loadPrematchGroups();
  else if (state.view === "week") loadWeekCalendar();
  else {
    state.view = "matches";
    loadMatches();
  }
}

function syncSidebarActive() {
  hlBtn.classList.toggle("active", state.view === "highlights");
  groupsBtn.classList.toggle("active", state.view === "groups");
  stBtn.classList.toggle("active", state.view === "standings");
  liveBtn.classList.toggle("active", state.view === "live");
  vsBtn.classList.toggle("active", state.view === "vs");
  notesBtn.classList.toggle("active", state.view === "notes");
  basketBtn.classList.toggle("active", state.view === "basket");
  weekBtn.classList.toggle("active", state.view === "week");
  if (compareBtn) compareBtn.classList.toggle("active", state.view === "compare");
  updateDock();
  document.querySelectorAll(".league").forEach((button) => {
    const isThis = state.view === "matches" && (button.dataset.slug === state.league || ((state.league === "popular" || state.league === "popular_basketball") && button.id === "popular"));
    button.classList.toggle("active", isThis);
  });
}

async function loadAccuracy() {
  try {
    const acc = await getJson("/api/accuracy");
    accuracyBox.innerHTML = `
      <strong>Tahmin Karnesi</strong>
      <div class="accuracy-row"><span>Kayıtlı / Puanlanan</span><b>${acc.saved} / ${acc.total}</b></div>
      ${acc.total ? `
        <div class="accuracy-row"><span>1/X/2 İsabet</span><b>%${acc.pickRate}</b></div>
        <div class="accuracy-row"><span>2.5 Üst / KG Var</span><b>%${acc.over25Rate} / %${acc.bttsRate}</b></div>
        <div class="accuracy-row"><span>Tam Skor</span><b>${acc.scoreHits}</b></div>
      ` : `<div class="accuracy-row"><span>Maçlar bittikçe puanlanır</span></div>`}
      <button type="button" class="karne-btn" id="open-karne">📊 Detaylı Karne →</button>
    `;
    document.querySelector("#open-karne").onclick = openHistory;
  } catch (_) {}
}

async function loadLeagues() {
  try {
    const data = await getJson(`/api/leagues?sport=${state.sport}`);
    state.allLeagues = data.leagues || [];
    renderLeagues();
  } catch (_) {}
}

function renderLeagues() {
  const q = state.leagueQuery;
  const filtered = state.allLeagues.filter((l) => !q || l.name.toLowerCase().includes(q) || l.slug.toLowerCase().includes(q));
  const favs = filtered.filter((l) => state.favLeagues.has(l.slug));
  const rest = filtered.filter((l) => !state.favLeagues.has(l.slug));

  const rowHtml = (league) => {
    const isFav = state.favLeagues.has(league.slug);
    return `
      <div class="league-row">
        <button class="league ${state.view === "matches" && state.league === league.slug ? "active" : ""}" type="button" data-slug="${esc(league.slug)}">${esc(league.name)}</button>
        <button class="star-btn ${isFav ? "on" : ""}" type="button" data-star-league="${esc(league.slug)}" title="Favori lig">${isFav ? "★" : "☆"}</button>
      </div>
    `;
  };

  leagueBox.innerHTML =
    (favs.length ? `<div class="aside-sep">Favori Ligler</div>` + favs.map(rowHtml).join("") : "") +
    `<div class="aside-sep">Tüm Ligler</div>` +
    rest.map(rowHtml).join("");

  leagueBox.querySelectorAll(".league").forEach((button) => {
    button.onclick = () => selectLeague(button.dataset.slug);
  });
  leagueBox.querySelectorAll("[data-star-league]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const slug = btn.dataset.starLeague;
      if (state.favLeagues.has(slug)) state.favLeagues.delete(slug);
      else state.favLeagues.add(slug);
      saveSet(STORAGE_KEYS.favLeagues, state.favLeagues);
      renderLeagues();
    };
  });
}

function selectLeague(slug) {
  state.league = slug;
  state.view = "matches";
  state.activeMatch = null;
  syncSidebarActive();
  loadMatches();
}

function checkGoalNotifications(matches) {
  const hasWatchlist = state.watchlist.size > 0;
  for (const m of matches) {
    if (m.status !== "in") continue;
    const h = m.home.score;
    const a = m.away.score;
    if (h === null || h === undefined || a === null || a === undefined) continue;
    const sig = `${h}-${a}`;
    const prev = state.lastScores[m.id];
    state.lastScores[m.id] = sig;
    if (prev && prev !== sig) {
      if (!hasWatchlist || state.watchlist.has(m.id)) {
        playGoalChime(false);
        const goalMsg = `⚽ GOL! ${m.home.name} ${h} - ${a} ${m.away.name} (${m.statusText || "Canlı"})`;
        toast(goalMsg, "goal");
        if (state.desktopNotify && "Notification" in window && Notification.permission === "granted") {
          try {
            new Notification(`⚽ GOL! ${m.home.name} ${h}-${a} ${m.away.name}`, {
              body: `${m.leagueName} · ${m.statusText || "Canlı"}`,
            });
          } catch (_) {}
        }
      }
    }
  }
}

async function loadMatches(forceRefresh = false, silent = false) {
  if (!silent && state.view === "matches") pushNav({ view: "matches", sport: state.sport, league: state.league, date: state.date });
  if (!silent) main.innerHTML = `<p class="muted">Maçlar yükleniyor…</p>`;
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const data = await getJson(`/api/matches?league=${encodeURIComponent(state.league)}&date=${state.date}${ref}`);
    const list = data.matches || [];
    checkGoalNotifications(list);
    state.matches = list;
    if (state.view === "matches") renderMatches();
  } catch (error) {
    if (!silent) main.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}

function isMatchFav(match) {
  return state.favTeams.has(match.home.name) || state.favTeams.has(match.away.name);
}

function renderMatches() {
  const needle = state.query;
  const activeMatches = state.matches.filter((m) => m.status !== "post");
  const liveCount = activeMatches.filter((m) => m.status === "in").length;
  const preCount = activeMatches.filter((m) => m.status === "pre").length;
  const postCount = state.matches.filter((m) => m.status === "post").length;
  const favCount = activeMatches.filter((m) => isMatchFav(m)).length;
  const watchCount = activeMatches.filter((m) => state.watchlist.has(m.id)).length;

  let rows = state.matches.filter((match) => {
    if (state.filter === "all" && match.status === "post") return false;
    if (state.filter === "in" && match.status !== "in") return false;
    if (state.filter === "pre" && match.status !== "pre") return false;
    if (state.filter === "post" && match.status !== "post") return false;
    if (state.filter === "fav" && (match.status === "post" || !isMatchFav(match))) return false;
    if (state.filter === "watch" && (match.status === "post" || !state.watchlist.has(match.id))) return false;
    const blob = `${match.home.name} ${match.away.name} ${match.leagueName}`.toLowerCase();
    return !needle || blob.includes(needle);
  });

  // Canlı maçlar, favori takım maçları ve takip edilenler en üstte görünsün
  rows = [...rows].sort((a, b) => {
    const aLive = a.status === "in" ? 4 : 0;
    const bLive = b.status === "in" ? 4 : 0;
    const aPrio = aLive + (isMatchFav(a) ? 2 : 0) + (state.watchlist.has(a.id) ? 1 : 0);
    const bPrio = bLive + (isMatchFav(b) ? 2 : 0) + (state.watchlist.has(b.id) ? 1 : 0);
    if (bPrio !== aPrio) return bPrio - aPrio;
    return (a.kickoff || "").localeCompare(b.kickoff || "");
  });

  const dashStrip = `
    <section class="dash-strip">
      <div class="dash-stat"><span>Aktif Maç</span><b>${activeMatches.length}</b></div>
      <div class="dash-stat live-stat"><span>Canlı</span><b>${liveCount}</b></div>
      <div class="dash-stat"><span>Oynanacak</span><b>${preCount}</b></div>
      <div class="dash-stat"><span>Favori</span><b>${favCount}</b></div>
      <button type="button" class="dash-cta" id="dash-open-top10">
        <div>
          <strong>⭐ Günün En İyi 10 Maçı</strong>
          <small>Otomatik taranmış en net 10 öneriyi gör</small>
        </div>
        <span style="font-size:20px;color:var(--accent)">→</span>
      </button>
    </section>
  `;

  const filterBar = dashStrip + `
    <div class="filters">
      <button class="chip ${state.filter === "all" ? "active" : ""}" data-filter="all" type="button">Canlı & Oynanacak <span class="badge">${activeMatches.length}</span></button>
      <button class="chip ${state.filter === "in" ? "active" : ""}" data-filter="in" type="button">Canlı <span class="badge">${liveCount}</span></button>
      <button class="chip ${state.filter === "pre" ? "active" : ""}" data-filter="pre" type="button">Oynanacak <span class="badge">${preCount}</span></button>
      <button class="chip ${state.filter === "fav" ? "active" : ""}" data-filter="fav" type="button">★ Favoriler <span class="badge">${favCount}</span></button>
      <button class="chip ${state.filter === "watch" ? "active" : ""}" data-filter="watch" type="button">👁 Takip <span class="badge">${watchCount}</span></button>
      <button class="chip ${state.filter === "post" ? "active" : ""}" data-filter="post" type="button">Bitti <span class="badge">${postCount}</span></button>
      <div class="filters-right">
        ${liveCount ? `<span class="auto-note">45 sn oto-yenileme</span>` : ""}
        <button class="small-btn" type="button" id="toggle-group-league">${state.groupByLeague ? "🕒 Saate Göre" : "📂 Lige Göre"}</button>
        ${rows.length ? `<button class="small-btn" type="button" id="csv-matches">⬇ CSV</button>` : ""}
      </div>
    </div>
  `;

  if (!rows.length) {
    main.innerHTML = filterBar + `<p class="muted">Bu filtrede maç bulunamadı.</p>`;
    bindMatchControls(rows);
    return;
  }

  const renderRow = (match) => {
    const isLive = match.status === "in";
    const isPost = match.status === "post";
    const fav = isMatchFav(match);
    const watched = state.watchlist.has(match.id);
    const hasScore = match.home.score !== null && match.home.score !== undefined && match.away.score !== null && match.away.score !== undefined;
    const scoreBadge = (isLive || isPost) && hasScore
      ? `<span class="score-pill ${isLive ? "live-pill" : ""}">${esc(match.home.score)} - ${esc(match.away.score)}</span>`
      : "";
    const rawDay = match.day || state.date || "";
    const parts = rawDay.split("-");
    const dateLabel = parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : rawDay;
    const statusLine = isLive
      ? `<div class="live"><span class="live-dot"></span>${esc(trStatus(match.statusText) || "Canlı")}</div>`
      : isPost
        ? `<div class="meta">Bitti · ${esc(dateLabel)}</div>`
        : `<div class="meta">${esc(dateLabel)}</div>`;

    return `
      <div class="match-row">
        <button class="match ${isLive ? "is-live" : ""} ${fav ? "is-fav" : ""}" type="button" data-league="${esc(match.league)}" data-id="${esc(match.id)}">
          <div>
            <div class="clock">${esc(match.clock || "—")}</div>
            ${statusLine}
          </div>
          <div>
            <div class="names">
              <span>${fav ? "★ " : ""}${esc(match.home.name)} – ${esc(match.away.name)}</span>
              ${scoreBadge}
            </div>
            <div class="meta">${esc(match.leagueName)}${match.venue || match.city ? ` · ${esc(match.venue || match.city)}` : ""}</div>
          </div>
          <div class="form" title="G: Galibiyet · B: Beraberlik · M: Mağlubiyet">${esc(trForm(match.home.form || ""))}<br>${esc(trForm(match.away.form || ""))}</div>
        </button>
        <div class="match-actions">
          <button class="icon-act ${watched ? "watch-on" : ""}" type="button" data-watch="${esc(match.id)}" title="Takip listesine ekle (gol bildirimi)">${watched ? "👁" : "＋"}</button>
        </div>
      </div>
    `;
  };

  let bodyHtml = "";
  if (state.groupByLeague) {
    const groups = new Map();
    rows.forEach((m) => {
      const k = m.leagueName || m.league || "Diğer";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    });
    for (const [lg, list] of groups.entries()) {
      bodyHtml += `<div class="league-group-head"><span>${esc(lg)}</span><span>${list.length} maç</span></div>` + list.map(renderRow).join("");
    }
  } else {
    bodyHtml = rows.map(renderRow).join("");
  }

  main.innerHTML = filterBar + bodyHtml;

  bindMatchControls(rows);
}

function bindMatchControls(rows) {
  const dashTop10 = main.querySelector("#dash-open-top10");
  if (dashTop10) dashTop10.onclick = () => hlBtn.click();
  main.querySelectorAll(".chip").forEach((btn) => {
    btn.onclick = () => {
      state.filter = btn.dataset.filter;
      renderMatches();
    };
  });
  const grpToggle = main.querySelector("#toggle-group-league");
  if (grpToggle) {
    grpToggle.onclick = () => {
      state.groupByLeague = !state.groupByLeague;
      renderMatches();
    };
  }
  const csvBtn = main.querySelector("#csv-matches");
  if (csvBtn) {
    csvBtn.onclick = () => {
      const header = ["Saat", "Lig", "Ev Sahibi", "Deplasman", "Durum", "Skor"];
      const body = rows.map((m) => [
        m.clock || "",
        m.leagueName || "",
        m.home.name || "",
        m.away.name || "",
        m.statusText || m.status || "",
        (m.home.score !== null && m.home.score !== undefined) ? `${m.home.score}-${m.away.score}` : "",
      ]);
      downloadCsv(`macanaliz-fikstur-${state.date}.csv`, [header, ...body]);
    };
  }
  main.querySelectorAll(".match").forEach((button) => {
    button.onclick = () => openMatch(button.dataset.league, button.dataset.id);
  });
  main.querySelectorAll("[data-watch]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const id = btn.dataset.watch;
      if (state.watchlist.has(id)) {
        state.watchlist.delete(id);
        toast("Maç takip listesinden çıkarıldı.");
      } else {
        state.watchlist.add(id);
        toast("Maç takip listesine eklendi (gol bildirimi aktif).");
      }
      saveSet(STORAGE_KEYS.watchlist, state.watchlist);
      renderMatches();
    };
  });
}

// ==========================================
// GÜNÜN ÖNE ÇIKANLARI (TOPLU TARAMA)
// ==========================================
async function loadHighlights(forceRefresh = false) {
  pushNav({ view: "highlights", sport: state.sport, league: state.league, date: state.date });
  main.innerHTML = `<p class="muted">⚡ Seçili günün maçları taranıyor (güven, sürpriz riski ve gol beklentisi hesaplanıyor)…</p>`;
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const data = await getJson(`/api/highlights?league=${encodeURIComponent(state.league)}&date=${state.date}${ref}`);
    state.lastHighlights = data;
    renderHighlights(data);
  } catch (error) {
    main.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}

function renderHighlights(data) {
  const rawTop10 = data.top10 || data.top3 || [];
  const filteredTop10 = rawTop10.filter((m) => {
    if (state.top10Filter === "pre") return m.status === "pre";
    if (state.top10Filter === "high") return m.confidence === "Yüksek" || m.lead >= 58;
    return true;
  });

  const section = (title, items, tagFn, tagCls) => `
    <article class="card">
      <h2>${esc(title)}</h2>
      ${items.length ? items.map((m) => `
        <button class="hl-item" type="button" data-hl-league="${esc(m.league)}" data-hl-id="${esc(m.id)}">
          <div class="hl-top">
            <span>${esc(m.leagueName)}</span>
            <span>${esc(m.clock || m.when)}</span>
          </div>
          <div class="hl-teams">${esc(m.home)} – ${esc(m.away)}</div>
          <div class="hl-foot">
            <span class="hl-tag ${tagCls}">${esc(tagFn(m))}</span>
            <span class="muted">Skor: ${esc(m.score)}</span>
          </div>
        </button>
      `).join("") : `<p class="muted">Uygun maç bulunamadı.</p>`}
    </article>
  `;

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="hl-back">← Maç Listesi</button>
      <button type="button" id="hl-ref">↻ Yeniden Tara</button>
      <button type="button" id="hl-copy">📋 10 Maçı Kopyala</button>
      <button type="button" id="hl-csv">⬇ CSV İndir</button>
      <span class="muted" style="margin-left:auto">${data.date} · ${data.scanned} / ${data.totalMatches} maç tarandı</span>
    </div>

    <section class="top10-hero">
      <div class="top10-header">
        <div>
          <h1>⭐ Günün En İyi ${rawTop10.length} Maçı</h1>
          <p class="muted" style="margin:4px 0 0;font-size:13px">Yüksek model güveni ve düşük sürpriz riski dengesine göre otomatik seçildi.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${filteredTop10.length ? `<button type="button" class="small-btn" id="t10-add5" style="border-color:var(--accent);color:var(--accent)">＋ İlk 5'i Sepete Ekle</button>` : ""}
          ${filteredTop10.length > 5 ? `<button type="button" class="small-btn" id="t10-add10">＋ Tümünü (${filteredTop10.length}) Sepete Ekle</button>` : ""}
        </div>
      </div>

      <div class="top10-controls">
        <button type="button" class="chip ${state.top10Filter === "all" ? "active" : ""}" data-t10f="all">Tümü (${rawTop10.length})</button>
        <button type="button" class="chip ${state.top10Filter === "pre" ? "active" : ""}" data-t10f="pre">Sadece Başlamamış</button>
        <button type="button" class="chip ${state.top10Filter === "high" ? "active" : ""}" data-t10f="high">Yüksek Güvenli</button>
      </div>

      ${filteredTop10.length ? `
        <div class="top10-grid">
          ${filteredTop10.map((m, idx) => `
            <div class="t10-card ${idx < 3 ? "rank-top" : ""}">
              <div class="t10-top">
                <div style="display:flex;align-items:center;gap:6px">
                  <span class="t10-rank">#${idx + 1}</span>
                  <span class="t10-tag">${esc(m.tag || m.confidence)}</span>
                </div>
                <span class="t10-meta">${esc(m.clock || m.when)} · ${esc(m.leagueName)}</span>
              </div>

              <button type="button" class="t10-match-btn" data-hl-league="${esc(m.league)}" data-hl-id="${esc(m.id)}">
                <div class="t10-logos">
                  ${m.homeLogo ? `<img src="${esc(m.homeLogo)}" alt="">` : ""}
                  ${m.awayLogo ? `<img src="${esc(m.awayLogo)}" alt="">` : ""}
                </div>
                <div>
                  <div class="t10-teams">${esc(m.home)} – ${esc(m.away)}</div>
                  <div class="t10-meta">Tahmini Skor: <strong>${esc(m.score)}</strong> · Netlik Puanı: <strong>${m.clarity}</strong></div>
                </div>
              </button>

              <div class="t10-picks">
                <div class="t10-pick-box">
                  <span>Ana Tahmin</span>
                  <b>${esc(m.pick)} (%${m.lead})</b>
                </div>
                <div class="t10-pick-box alt">
                  <span>Alternatif Öneri</span>
                  <b>${esc(m.altLabel || "—")} (%${m.altProb || 0})</b>
                </div>
                <button type="button" class="add-mini" data-t10-add="${idx}">＋ Sepet</button>
              </div>

              <div class="t10-bar"><i style="width:${Math.min(100, Math.max(10, m.lead))}%"></i></div>

              <div class="t10-foot">
                <span>Güven: <strong>${esc(m.confidence)}</strong> · Sürpriz Riski: ${m.surpriseRisk}/100</span>
                <span>${m.sport === "basketball" ? `Toplam ~${m.totalPoints || "—"} sayı` : `2.5 Üst %${m.over25} · KG %${m.btts}`}</span>
              </div>
            </div>
          `).join("")}
        </div>
      ` : `<p class="muted">Bu filtrede önerilecek maç bulunamadı.</p>`}
    </section>

    <section class="hl-grid">
      ${section("Yüksek Güvenli Maçlar", data.confident || [], (m) => `Tercih ${m.pick} (%${m.lead}) · ${m.confidence}`, "")}
      ${section("Sürpriz Riski Yüksek", data.surprises || [], (m) => `Risk ${m.surpriseRisk}/100 · ${m.surpriseLabel}`, "warn")}
      ${section(state.sport === "basketball" ? "Yüksek Tempolu Maçlar" : "Bol Gollü Beklenenler", data.goals || [], (m) => m.sport === "basketball" ? `Toplam ~${m.totalPoints || "—"} sayı` : `2.5 Üst %${m.over25} · KG %${m.btts} (xG ${m.totalXg})`, "good")}
    </section>
  `;

  document.querySelector("#hl-back").onclick = () => {
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  };
  document.querySelector("#hl-ref").onclick = () => loadHighlights(true);

  main.querySelectorAll("[data-t10f]").forEach((btn) => {
    btn.onclick = () => {
      state.top10Filter = btn.dataset.t10f;
      renderHighlights(data);
    };
  });

  const addBatch = (subset, label) => {
    subset.forEach((m) => {
      addToBasket({
        eventId: m.id,
        league: m.league,
        leagueName: m.leagueName,
        match: `${m.home} – ${m.away}`,
        label: `Ana Tahmin: ${m.pick}`,
        prob: Number(m.lead || 50),
      });
    });
    toast(`${label} Senaryo Sepetine eklendi!`);
  };

  const b5 = document.querySelector("#t10-add5");
  if (b5) b5.onclick = () => addBatch(filteredTop10.slice(0, 5), "İlk 5 maç");
  const b10 = document.querySelector("#t10-add10");
  if (b10) b10.onclick = () => addBatch(filteredTop10, `${filteredTop10.length} maç`);

  main.querySelectorAll("[data-t10-add]").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const m = filteredTop10[Number(btn.dataset.t10Add)];
      if (m) addBatch([m], m.home + " – " + m.away);
    };
  });

  document.querySelector("#hl-copy").onclick = () => {
    const lines = [`⭐ MacAnaliz — Günün En İyi ${filteredTop10.length} Maçı (${data.date})`, ""];
    filteredTop10.forEach((m, i) => {
      lines.push(`${i + 1}. ${m.clock} | ${m.home} - ${m.away} (${m.leagueName}) → ${m.pick} (%${m.lead}) | Alt: ${m.altLabel} (%${m.altProb}) | Skor: ${m.score}`);
    });
    copyText(lines.join("\n"));
  };

  document.querySelector("#hl-csv").onclick = () => {
    const header = ["Sıra", "Saat", "Lig", "Ev", "Deplasman", "Ana Tahmin", "Yüzde", "Alternatif", "Alt %", "Skor", "Güven", "Sürpriz Riski"];
    const body = filteredTop10.map((m, i) => [i + 1, m.clock, m.leagueName, m.home, m.away, m.pick, m.lead, m.altLabel, m.altProb, m.score, m.confidence, m.surpriseRisk]);
    downloadCsv(`macanaliz-gunun-10-maci-${data.date}.csv`, [header, ...body]);
  };

  main.querySelectorAll(".hl-item, .t10-match-btn").forEach((btn) => {
    btn.onclick = () => openMatch(btn.dataset.hlLeague, btn.dataset.hlId);
  });
}

// ==========================================
// LİG PUAN DURUMU
// ==========================================
async function loadStandings(forceRefresh = false) {
  pushNav({ view: "standings", sport: state.sport, league: state.league, date: state.date });
  const slug = state.league === "popular" ? "tur.1" : state.league === "popular_basketball" ? "nba" : state.league;
  main.innerHTML = `<p class="muted">Puan durumu yükleniyor…</p>`;
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const data = await getJson(`/api/standings?league=${encodeURIComponent(slug)}${ref}`);
    renderStandings(data);
  } catch (error) {
    main.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}

function renderStandings(data) {
  const groups = data.groups || [];
  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="st-back">← Maç Listesi</button>
      <strong style="font-size:20px">${esc(data.name || data.league)} — Puan Durumu</strong>
    </div>
    ${groups.length ? groups.map((g) => `
      ${g.dna ? `
        <section class="dna-grid">
          <div class="kpi"><span>Maç Başı Gol Ort.</span><b>${g.dna.avgGoals}</b></div>
          <div class="kpi"><span>Lider</span><b style="font-size:16px">${esc(g.dna.leader)}</b></div>
          <div class="kpi"><span>En Golcü Takım</span><b style="font-size:16px;color:var(--good)">${esc(g.dna.topAttack)}</b></div>
          <div class="kpi"><span>En İyi Savunma</span><b style="font-size:16px;color:var(--warn)">${esc(g.dna.bestDefense)}</b></div>
        </section>
      ` : ""}
      <div class="card" style="margin-bottom:14px">
        ${groups.length > 1 ? `<h2>${esc(g.name)}</h2>` : ""}
        <div style="overflow-x:auto">
          <table class="hist-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Takım</th>
                <th>O</th>
                <th>G</th>
                <th>B</th>
                <th>M</th>
                <th>AG</th>
                <th>YG</th>
                <th>AV</th>
                <th>P</th>
              </tr>
            </thead>
            <tbody>
              ${g.rows.map((r) => `
                <tr>
                  <td><strong>${esc(r.rank)}</strong></td>
                  <td>${r.logo ? `<img class="st-logo" src="${esc(r.logo)}" alt="">` : ""}${esc(r.team)}</td>
                  <td>${esc(r.played)}</td>
                  <td>${esc(r.won)}</td>
                  <td>${esc(r.drawn)}</td>
                  <td>${esc(r.lost)}</td>
                  <td>${esc(r.gf)}</td>
                  <td>${esc(r.ga)}</td>
                  <td>${esc(r.gd)}</td>
                  <td><strong style="color:var(--accent)">${esc(r.points)}</strong></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `).join("") : `<p class="muted">Bu lig için puan durumu bulunamadı. Sol menüden farklı bir lig seçip tekrar deneyin.</p>`}
  `;
  document.querySelector("#st-back").onclick = () => {
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  };
}

// ==========================================
// DETAYLI KARNE EKRANI
// ==========================================
async function openHistory() {
  state.view = "history";
  pushNav({ view: "history", sport: state.sport, league: state.league, date: state.date });
  state.activeMatch = null;
  syncSidebarActive();
  main.innerHTML = `<p class="muted">Tahmin karnesi yükleniyor…</p>`;
  try {
    const data = await getJson("/api/history");
    state.lastHistory = data;
    renderHistory(data);
  } catch (error) {
    main.innerHTML = `<p class="error">${esc(error.message)}</p>`;
  }
}

function renderHistory(data) {
  const st = data.stats || {};
  const items = data.items || [];

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="hist-back">← Maç Listesi</button>
      ${items.length ? `<button type="button" id="hist-grade-all" style="border-color:var(--accent);color:var(--accent)">⚡ Biten Maçları Puanla</button>` : ""}
      <button type="button" id="hist-calibrate" style="border-color:var(--good);color:var(--good)">🧠 En İyi Ayarları Kalibre Et</button>
      ${items.length ? `<button type="button" id="hist-csv">⬇ Karneyi CSV İndir</button>` : ""}
      ${items.length ? `<button type="button" id="hist-clear" style="margin-left:auto;color:var(--bad)">🗑 Geçmişi Temizle</button>` : ""}
    </div>
    <section class="kpi-grid">
      <div class="kpi"><span>Kayıtlı / Puanlanan</span><b>${st.saved || 0} / ${st.total || 0}</b></div>
      <div class="kpi"><span>1 / X / 2 İsabet</span><b>%${st.pickRate || 0}</b></div>
      <div class="kpi"><span>2.5 Üst İsabet</span><b>%${st.over25Rate || 0}</b></div>
      <div class="kpi"><span>KG Var İsabet</span><b>%${st.bttsRate || 0}</b></div>
      <div class="kpi"><span>Sen vs Model</span><b>%${st.userRate || 0} / %${st.pickRate || 0}</b></div>
    </section>
    ${historyTrendChart(data.trend || [])}
    ${(data.leagueStats && data.leagueStats.length) ? `
      <section class="card" style="margin-bottom:14px">
        <h2>Lig Bazlı Model Başarısı</h2>
        <div style="overflow-x:auto">
          <table class="hist-table">
            <thead><tr><th>Lig</th><th>Puanlanan</th><th>1/X/2 İsabet</th><th>2.5 Üst İsabet</th><th>KG Var İsabet</th></tr></thead>
            <tbody>
              ${data.leagueStats.map((ls) => `
                <tr>
                  <td><strong>${esc(ls.league)}</strong></td>
                  <td>${ls.total}</td>
                  <td><strong style="color:var(--accent)">%${ls.pickRate}</strong></td>
                  <td>%${ls.over25Rate}</td>
                  <td>%${ls.bttsRate}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    ` : ""}
    ${items.length ? `
      <div style="overflow-x:auto">
        <table class="hist-table">
          <thead>
            <tr>
              <th>Tarih / Lig</th>
              <th>Maç</th>
              <th>Model</th><th>Senin Tahminin</th>
              <th>Gerçek Skor</th>
              <th>1/X/2</th>
              <th>2.5 Üst</th>
              <th>KG Var</th>
            </tr>
          </thead>
          <tbody>
            ${items.map((it) => `
              <tr>
                <td><div>${esc(it.when || "—")}</div><small class="muted">${esc(it.leagueName || it.league)}</small></td>
                <td><strong>${esc(it.home)} – ${esc(it.away)}</strong></td>
                <td>${esc(it.pick || "—")} (${esc(it.score || "—")})</td><td>${it.userPick ? `${esc(it.userPick)}${it.userScore ? " (" + esc(it.userScore) + ")" : ""} ${it.graded ? badgeHit(true, it.userPickHit) : ""}` : `<span class="muted">—</span>`}</td>
                <td>${it.graded ? `<strong>${esc(it.actualScore)}</strong>` : `<span class="muted">Bekliyor</span>`}</td>
                <td>${badgeHit(it.graded, it.pickHit)}</td>
                <td>${badgeHit(it.graded, it.over25Hit)}</td>
                <td>${badgeHit(it.graded, it.bttsHit)}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    ` : `<p class="muted">Henüz kaydedilmiş tahmin yok. Oynanmamış bir maçın analizini açtığında otomatik olarak buraya kaydedilir; maç bittiğinde tekrar açtığında puanlanır.</p>`}
  `;

  document.querySelector("#hist-back").onclick = () => {
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  };

  const gradeBtn = document.querySelector("#hist-grade-all");
  if (gradeBtn) {
    gradeBtn.onclick = async () => {
      gradeBtn.disabled = true;
      gradeBtn.textContent = "⏳ Kontrol ediliyor…";
      try {
        const res = await getJson("/api/history/grade-all");
        toast(`${res.checked} bekleyen maç kontrol edildi, ${res.gradedNow} maç puanlandı.`);
        loadAccuracy();
        renderHistory(res);
      } catch (err) {
        toast(err.message);
        gradeBtn.disabled = false;
        gradeBtn.textContent = "⚡ Biten Maçları Puanla";
      }
    };
  }

  const calBtn = document.querySelector("#hist-calibrate");
  if (calBtn) {
    calBtn.onclick = async () => {
      try {
        const res = await getJson("/api/calibrate");
        if (res.weights) {
          state.weights = { ...DEFAULT_WEIGHTS, ...res.weights };
          saveWeights(state.weights);
        }
        toast((res.notes && res.notes[0]) || "Model ağırlıkları kalibre edildi!");
      } catch (err) {
        toast(err.message);
      }
    };
  }
  const csvBtn = document.querySelector("#hist-csv");
  if (csvBtn) {
    csvBtn.onclick = () => {
      const header = ["Tarih", "Lig", "Ev", "Deplasman", "Tahmin", "Tahmin Skor", "Gerçek Skor", "1X2 Tuttu", "2.5 Üst Tuttu", "KG Var Tuttu"];
      const body = items.map((it) => [
        it.when || "", it.leagueName || it.league || "", it.home, it.away, it.pick, it.score,
        it.actualScore || "", it.graded ? (it.pickHit ? "Evet" : "Hayır") : "Bekliyor",
        it.graded ? (it.over25Hit ? "Evet" : "Hayır") : "Bekliyor",
        it.graded ? (it.bttsHit ? "Evet" : "Hayır") : "Bekliyor",
      ]);
      downloadCsv("macanaliz-karne.csv", [header, ...body]);
    };
  }
  const clearBtn = document.querySelector("#hist-clear");
  if (clearBtn) {
    clearBtn.onclick = async () => {
      if (!confirm("Tüm tahmin geçmişi silinsin mi?")) return;
      await getJson("/api/history/clear");
      toast("Tahmin geçmişi temizlendi.");
      loadAccuracy();
      openHistory();
    };
  }
}

function badgeHit(graded, hit) {
  if (!graded) return `<span class="status-tag wait">Bekliyor</span>`;
  return hit ? `<span class="status-tag hit">TUTTU</span>` : `<span class="status-tag miss">TUTMADI</span>`;
}

// ==========================================
// MAÇ ANALİZ EKRANI
// ==========================================
async function openMatch(league, id, forceRefresh = false, silent = false) {
  state.view = "analysis";
  if (!silent) pushNav({ view: "analysis", sport: state.sport, league, date: state.date, matchId: id });
  syncSidebarActive();
  if (!silent) {
    main.innerHTML = `<p class="muted">Analiz hazırlanıyor: kadro, puan durumu, hava ve sürpriz modeli hesaplanıyor…</p>`;
  }
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const wq = new URLSearchParams({
      w_form: state.weights.form,
      w_table: state.weights.table,
      w_home: state.weights.home,
      w_injury: state.weights.injury,
      w_weather: state.weights.weather,
    }).toString();
    const data = await getJson(`/api/analyze?league=${encodeURIComponent(league)}&event=${encodeURIComponent(id)}${ref}&${wq}`);
    state.activeMatch = { league, id, status: data.status };
    state.lastAnalysis = data;
    renderAnalysis(data);
    loadAccuracy();
  } catch (error) {
    if (!silent) {
      main.innerHTML = `<button class="back" type="button" id="back">← Maçlar</button><p class="error">${esc(error.message)}</p>`;
      document.querySelector("#back").onclick = () => {
        state.activeMatch = null;
        state.view = "matches";
        renderMatches();
      };
    }
  }
}

function renderAnalysis(data) {
  const pick = data.prediction;
  const surprise = data.surprise || pick.surprise;
  const weather = data.weather && data.weather.ok ? data.weather : null;
  const isLive = data.status === "in";
  const isPost = data.status === "post";
  const watched = state.watchlist.has(data.eventId);
  const hasScore = data.home.score !== null && data.home.score !== undefined && data.away.score !== null && data.away.score !== undefined;

  const scoreHeader = isLive && hasScore
    ? `<span class="live-score-big">${esc(data.home.score)} - ${esc(data.away.score)}</span>`
    : isPost && hasScore
      ? `<span class="final-score-big">${esc(data.home.score)} - ${esc(data.away.score)}</span>`
      : "";

  main.innerHTML = `
    <div class="topbar-actions">
      <button class="back" type="button" id="back">← Maçlar</button>
      <button type="button" id="refresh-match">↻ Maçı Yenile</button>
      <button type="button" id="watch-match" class="${watched ? "watch-on" : ""}">${watched ? "👁 Takipte" : "👁 Takip Et"}</button>
      <button type="button" id="copy-match">📋 Özeti Kopyala</button>
      <button type="button" id="print-match">🖨️ Yazdır / PDF</button>
      <button type="button" id="add-main-basket" style="border-color:var(--accent);color:var(--accent)">＋ Sepete Ekle (${esc(pick.pick)})</button>
      <button type="button" id="add-compare-btn">⚖️ Kıyaslamaya Al</button>
    </div>

    <section class="head">
      <div>
        <div class="head-teams">
          ${data.home.logo ? `<img class="team-logo" src="${esc(data.home.logo)}" alt="">` : ""}
          <h1>${esc(data.home.name)} – ${esc(data.away.name)}</h1>
          ${data.away.logo ? `<img class="team-logo" src="${esc(data.away.logo)}" alt="">` : ""}
          ${scoreHeader}
        </div>
        <p>${esc(data.leagueName)} · ${esc(data.when)}${data.venue || data.city ? ` · ${esc(data.venue || data.city)}` : ""}</p>
      </div>
      <div class="head-right">
        <div class="${isLive ? "live" : "meta"}">${isLive ? `<span class="live-dot"></span>` : ""}${esc(trStatus(data.statusText) || "")}</div>
        <span class="conf-badge">Güven: <strong>${esc(pick.confidence)}</strong></span>
        ${data.dataQuality ? `<span class="dq-badge ${data.dataQuality.score >= 70 ? "high" : data.dataQuality.score < 50 ? "low" : ""}" title="${data.dataQuality.missing && data.dataQuality.missing.length ? "Eksik: " + esc(data.dataQuality.missing.join(", ")) : "Tüm veriler eksiksiz"}">Veri: %${data.dataQuality.score} (${esc(data.dataQuality.label)})</span>` : ""}
      </div>
    </section>

    <nav class="analysis-tabs">
      <button type="button" class="atab active" data-jump="#sec-overview">📊 Genel Bakış</button>
      <button type="button" class="atab" data-jump="#sec-surprise">⚡ Sürpriz Laboratuvarı</button>
      <button type="button" class="atab" data-jump="#sec-sim">🎲 Simülasyon & Matris</button>
      <button type="button" class="atab" data-jump="#sec-teams">📋 Kadro & İstatistik</button>
    </nav>

    <div id="sec-overview"></div>
    ${data.narrative ? `<section class="narrative-box"><strong>🧠 Taktik Özet:</strong> ${esc(data.narrative)}</section>` : ""}

    <section class="decision-strip">
      <div class="dec-box main-dec">
        <div>
          <small>İstatistiksel Ana Tercih (${esc(pick.confidence)} Güven)</small>
          <strong>${esc(pick.pick)} · ${pick.pick === "1" ? esc(data.home.name) : pick.pick === "2" ? esc(data.away.name) : "Beraberlik"} (%${Math.max(pick.home, pick.draw, pick.away)})</strong>
        </div>
        <span class="dec-score">${esc(pick.score)}</span>
      </div>
      ${surprise ? `
        <div class="dec-box surp-dec">
          <div>
            <small>Öne Çıkan Sürpriz (Risk: ${surprise.risk}/100 · ${esc(surprise.level)})</small>
            <strong>${esc(surprise.label)} (%${Number(surprise.probability).toFixed(1)})</strong>
          </div>
          <span class="dec-score">${esc(surprise.score)}</span>
        </div>
      ` : ""}
    </section>
    <section class="probs ${data.sport === "basketball" ? "two-col" : ""}">
      ${prob("1", data.home.short || "Ev", pick.home, pick.pick === "1")}
      ${data.sport === "basketball" ? "" : prob("X", "Beraberlik", pick.draw, pick.pick === "X")}
      ${prob("2", data.away.short || "Deplasman", pick.away, pick.pick === "2")}
    </section>

    <section style="margin-bottom:14px">
      <article class="card">
        ${data.sport === "basketball" ? `
          <h2>🏀 Basketbol Sayı Baremleri (Beklenen: ${pick.homeXg} – ${pick.awayXg} | Toplam: ${pick.totalPoints})</h2>
          <div class="half-btts-grid">
            ${(pick.lines || []).map((ln) => marketBox(ln.label, ln.prob, true)).join("")}
          </div>
          <div class="first-goal-bar">
            <div class="fg-box"><span>Tahmini Fark</span><b>${pick.spread > 0 ? "+" : ""}${pick.spread}</b></div>
            <div class="fg-box"><span>1. Yarı Toplam</span><b>~${pick.htTotal}</b></div>
            <div class="fg-box"><span>Maç Toplamı</span><b>~${pick.totalPoints}</b></div>
          </div>
        ` : `
          <h2>Gol Olasılıkları (Beklenen Gol: ${pick.homeXg} – ${pick.awayXg})</h2>
          <div class="markets-grid">
            ${marketBox("1.5 Üst", pick.over15)}
            ${marketBox("2.5 Üst", pick.over25)}
            ${marketBox("3.5 Üst", pick.over35)}
            ${marketBox("KG Var", pick.btts)}
            ${marketBox("İY 0.5 Üst", pick.htOver05)}
          </div>
          <div class="half-btts-grid">
            ${marketBox("İY KG Var", pick.htBtts, true)}
            ${marketBox("2Y KG Var", pick.shBtts, true)}
            ${marketBox("Her İki Yarı KG", pick.bothHalvesBtts, true)}
          </div>
          ${data.firstGoal ? `
            <div class="first-goal-bar">
              <div class="fg-box"><span>İlk Gol: ${esc(data.home.short || "Ev")}</span><b>%${data.firstGoal.home}</b></div>
              <div class="fg-box"><span>İlk Gol: ${esc(data.away.short || "Dep")}</span><b>%${data.firstGoal.away}</b></div>
              <div class="fg-box"><span>Gol Olmaz (0-0)</span><b>%${data.firstGoal.none}</b></div>
            </div>
          ` : ""}
        `}
      </article>
    </section>

    <div id="sec-surprise"></div>
    ${surpriseLabCard(surprise)}

    <section class="ext-grid">
      ${extendedMarketsCard(data.extendedMarkets, data.home.short || "Ev", data.away.short || "Dep")}
      ${marketValueCard(data.marketAnalysis, pick)}
    </section>

    <div id="sec-sim"></div>
    ${weightsPanel(data.weights || state.weights)}

    ${(data.scoreMatrix || data.simulation) ? `
      <section class="sim-grid">
        ${scoreMatrixCard(data.scoreMatrix, data.home.short || data.home.name, data.away.short || data.away.name)}
        ${monteCarloCard(data.simulation, data.home.short || "Ev", data.away.short || "Dep")}
      </section>
    ` : ""}

    ${data.sport === "soccer" && ((data.simulation && data.simulation.htft) || data.goalTiming) ? `
      <section class="htft-timing-grid">
        ${htftCard(data.simulation && data.simulation.htft, data.simulation && data.simulation.htftTop3)}
        ${goalTimingCard(data.goalTiming)}
      </section>
    ` : ""}

    ${data.sport === "soccer" ? whatIfCard(data) : ""}

    <section class="${data.stats ? "comp-grid" : ""}" style="margin-bottom:14px">
      ${comparisonCard(data.comparison, data.home.name, data.away.name)}
      ${data.stats ? statsCard(data.stats, data.home.name, data.away.name) : ""}
    </section>


    <section class="interactive-row">
      <article class="card">
        <h2>Sen vs. Model Yarışması</h2>
        <p class="muted" style="margin:0;font-size:13px">Kendi tahminini kaydet, maç bitince modelle kıyasla.</p>
        <div class="pick-controls">
          <button type="button" class="pick-btn ${data.userEntry && data.userEntry.userPick === "1" ? "selected" : ""}" data-upick="1">1</button>
          <button type="button" class="pick-btn ${data.userEntry && data.userEntry.userPick === "X" ? "selected" : ""}" data-upick="X">X</button>
          <button type="button" class="pick-btn ${data.userEntry && data.userEntry.userPick === "2" ? "selected" : ""}" data-upick="2">2</button>
          <input type="text" id="user-score-in" class="score-in" placeholder="2-1" value="${esc((data.userEntry && data.userEntry.userScore) || "")}">
          <button type="button" id="save-upick">Kaydet</button>
        </div>
      </article>
      <article class="card">
        <h2>Maça Özel Notum</h2>
        <textarea id="match-note" class="note-area" placeholder="Bu maçla ilgili kendi notunu yaz…">${esc(loadNotes()[data.eventId] || "")}</textarea>
        <div style="margin-top:6px;text-align:right">
          <button type="button" class="small-btn" id="save-note-btn">💾 Notu Kaydet</button>
        </div>
      </article>
    </section>

    ${data.momentum ? momentumCard(data.momentum, data.home.name, data.away.name) : ""}
    ${data.leaders ? leadersCard(data.leaders, data.home.name, data.away.name) : ""}
    ${data.h2h && data.h2h.length ? h2hCard(data.h2h) : ""}
    ${data.timeline && data.timeline.length ? timelineCard(data.timeline) : ""}

    <div id="sec-teams"></div>
    <section class="grid">
      ${teamCard(data.home, "Ev sahibi", data.lineups && data.lineups.home)}
      <article class="card scorebox">
        <h2>Skor tahmini</h2>
        <div class="score">${esc(pick.score)}</div>
        <p>Ana İşaret: <strong>${esc(pick.pick)}</strong></p>
        ${data.cards ? `<h2>Sertlik ve Kart Eğilimi</h2><p><span class="card-badge">${esc(data.cards.level)} (${data.cards.score}/100)</span></p><p class="muted" style="font-size:13px">${esc((data.cards.reasons || [])[0] || "")}</p>` : ""}
        <h2>Hava</h2>
        ${weather ? `<p class="weather">${esc(weather.label)}</p><p>${weather.temperature.toFixed(0)}°C · rüzgar ${weather.wind.toFixed(0)} km/s · yağış ${weather.precipitation.toFixed(1)} mm</p>` : `<p class="muted">${esc((data.weather && data.weather.reason) || "Hava yok")}</p>`}
        <h2>Maçı etkileyenler</h2>
        ${list(data.matchFactors)}
        ${data.news.length ? `<h2>Gündem</h2>${list(data.news.map((item) => ({ tone: item.tone, text: item.title })))}` : ""}
      </article>
      ${teamCard(data.away, "Deplasman", data.lineups && data.lineups.away)}
    </section>
  `;

  main.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.onclick = () => {
      main.querySelectorAll("[data-jump]").forEach((b) => b.classList.toggle("active", b === btn));
      const el = main.querySelector(btn.dataset.jump);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    };
  });

  document.querySelector("#back").onclick = () => {
    state.activeMatch = null;
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  };

  let chosenPick = (data.userEntry && data.userEntry.userPick) || "";
  main.querySelectorAll("[data-upick]").forEach((btn) => {
    btn.onclick = () => {
      chosenPick = btn.dataset.upick;
      main.querySelectorAll("[data-upick]").forEach((b) => b.classList.toggle("selected", b.dataset.upick === chosenPick));
    };
  });
  const savePickBtn = document.querySelector("#save-upick");
  if (savePickBtn) {
    savePickBtn.onclick = async () => {
      if (!chosenPick) {
        toast("Önce 1, X veya 2 seçmelisin.");
        return;
      }
      const sc = (document.querySelector("#user-score-in").value || "").trim();
      const qs = new URLSearchParams({
        event: data.eventId,
        pick: chosenPick,
        score: sc,
        league: data.league,
        home: data.home.name,
        away: data.away.name,
        when: data.when || "",
        leagueName: data.leagueName || "",
      });
      try {
        await getJson("/api/user-pick?" + qs.toString());
        toast(`Tahminin kaydedildi: ${chosenPick}${sc ? " (" + sc + ")" : ""}`);
        loadAccuracy();
      } catch (err) {
        toast(err.message);
      }
    };
  }

  // Model ağırlık kaydırıcıları
  main.querySelectorAll("[data-w-slider]").forEach((slider) => {
    slider.oninput = () => {
      const k = slider.dataset.wSlider;
      const lbl = main.querySelector(`[data-w-val="${k}"]`);
      if (lbl) lbl.textContent = Number(slider.value).toFixed(1) + "x";
    };
  });
  const applyWBtn = main.querySelector("#apply-weights");
  if (applyWBtn) {
    applyWBtn.onclick = () => {
      const next = { ...state.weights };
      main.querySelectorAll("[data-w-slider]").forEach((s) => {
        next[s.dataset.wSlider] = parseFloat(s.value);
      });
      state.weights = next;
      saveWeights(next);
      toast("Model ağırlıkları uygulandı, yeniden hesaplanıyor…");
      openMatch(data.league, data.eventId, false);
    };
  }
  const resetWBtn = main.querySelector("#reset-weights");
  if (resetWBtn) {
    resetWBtn.onclick = () => {
      state.weights = { ...DEFAULT_WEIGHTS };
      saveWeights(state.weights);
      toast("Varsayılan ağırlıklara dönüldü.");
      openMatch(data.league, data.eventId, false);
    };
  }
  // Takım profiline tıklama
  main.querySelectorAll("[data-team-profile]").forEach((btn) => {
    btn.onclick = () => {
      const tid = btn.dataset.teamProfile;
      if (tid) openTeamProfile(data.league, tid);
    };
  });

  const saveNoteBtn = document.querySelector("#save-note-btn");
  if (saveNoteBtn) {
    saveNoteBtn.onclick = () => {
      const txt = document.querySelector("#match-note").value || "";
      saveNote(data.eventId, txt);
      toast(txt.trim() ? "Notun kaydedildi." : "Not temizlendi.");
    };
  }

  document.querySelector("#refresh-match").onclick = () => openMatch(data.league, data.eventId, true);
  const printBtn = document.querySelector("#print-match");
  if (printBtn) printBtn.onclick = () => window.print();


  const cmpAddBtn = document.querySelector("#add-compare-btn");
  if (cmpAddBtn) {
    cmpAddBtn.onclick = () => {
      const exists = state.compareSlots.findIndex((x) => x.eventId === data.eventId);
      if (exists >= 0) {
        toast("Bu maç zaten kıyaslama listesinde.");
      } else {
        if (state.compareSlots.length >= 2) state.compareSlots.shift();
        state.compareSlots.push(data);
        updateCompareBadge();
        toast(state.compareSlots.length === 2
          ? "2. maç eklendi! Sol menüden '⚖️ Kıyasla' ekranını açabilirsin."
          : "1. maç kıyaslamaya alındı. Şimdi kıyaslamak istediğin 2. maçı aç.");
      }
    };
  }
  if (data.sport === "soccer") {
    bindWhatIf(data);
  }

  const addMainBtn = document.querySelector("#add-main-basket");
  if (addMainBtn) {
    addMainBtn.onclick = () => {
      const pMap = { "1": pick.home, "X": pick.draw, "2": pick.away };
      addToBasket({
        eventId: data.eventId,
        league: data.league,
        leagueName: data.leagueName,
        match: `${data.home.name} – ${data.away.name}`,
        label: `Ana Tahmin: ${pick.pick}`,
        prob: Number(pMap[pick.pick] || 50),
      });
    };
  }
  main.querySelectorAll("[data-basket-pick]").forEach((btn) => {
    btn.onclick = () => {
      addToBasket({
        eventId: data.eventId,
        league: data.league,
        leagueName: data.leagueName,
        match: `${data.home.name} – ${data.away.name}`,
        label: btn.dataset.basketPick,
        prob: Number(btn.dataset.basketProb || 50),
      });
    };
  });

  document.querySelector("#watch-match").onclick = () => {
    if (state.watchlist.has(data.eventId)) {
      state.watchlist.delete(data.eventId);
      toast("Maç takip listesinden çıkarıldı.");
    } else {
      state.watchlist.add(data.eventId);
      toast("Maç takip listesine eklendi.");
    }
    saveSet(STORAGE_KEYS.watchlist, state.watchlist);
    renderAnalysis(data);
  };
  document.querySelector("#copy-match").onclick = () => {
    const s = data.surprise || pick.surprise || {};
    const w = weather ? `${weather.label}, ${weather.temperature.toFixed(0)}°C` : "Bilinmiyor";
    const text = [
      `⚽ ${data.home.name} – ${data.away.name} (${data.leagueName} | ${data.when})`,
      `Ana Tahmin: ${pick.pick} (Güven: ${pick.confidence}) | Skor: ${pick.score}`,
      `1/X/2: %${pick.home} / %${pick.draw} / %${pick.away}`,
      `Gol Marketleri: 1.5 Üst %${pick.over15} | 2.5 Üst %${pick.over25} | KG Var %${pick.btts} | İY 0.5 Üst %${pick.htOver05} | İY KG %${pick.htBtts} | 2Y KG %${pick.shBtts} | Her İki Yarı KG %${pick.bothHalvesBtts}`,
      s.label ? `Sürpriz (${s.level} Risk ${s.risk}/100): ${s.label} | Sürpriz Skor: ${s.score}` : "",
      `Hava: ${w}`,
    ].filter(Boolean).join("\n");
    copyText(text);
  };
  main.querySelectorAll("[data-fav-team]").forEach((btn) => {
    btn.onclick = () => {
      const name = btn.dataset.favTeam;
      if (state.favTeams.has(name)) {
        state.favTeams.delete(name);
        toast(`${name} favorilerden çıkarıldı.`);
      } else {
        state.favTeams.add(name);
        toast(`${name} favori takımlara eklendi.`);
      }
      saveSet(STORAGE_KEYS.favTeams, state.favTeams);
      renderAnalysis(data);
    };
  });
}

function comparisonCard(items, homeName, awayName) {
  if (!items || !items.length) return "";
  return `
    <article class="card">
      <h2>Kafa Kafaya Güç Kıyaslaması (${esc(homeName)} vs ${esc(awayName)})</h2>
      ${items.map((row) => {
        const tot = (row.home + row.away) || 1;
        const hp = (row.home / tot) * 100;
        const ap = (row.away / tot) * 100;
        return `
          <div class="stat-row">
            <div class="stat-labels"><strong>${row.home}</strong><span class="muted">${esc(row.label)}</span><strong>${row.away}</strong></div>
            <div class="stat-track">
              <div class="stat-home" style="width:${hp}%"></div>
              <div class="stat-away" style="width:${ap}%"></div>
            </div>
          </div>
        `;
      }).join("")}
    </article>
  `;
}

function marketBox(label, value, withBasket = false) {
  const v = Number(value || 0);
  const hot = v >= 60 ? "hot" : "";
  return `
    <div class="m-box ${hot}">
      <span>${esc(label)}</span>
      <b>%${v.toFixed(1)}</b>
      <div class="m-bar"><i style="width:${Math.min(100, Math.max(4, v))}%"></i></div>
      ${withBasket ? `<button type="button" class="add-mini" data-basket-pick="${esc(label)}" data-basket-prob="${v.toFixed(1)}">＋ Sepet</button>` : ""}
    </div>
  `;
}

function surpriseCard(s) {
  if (!s) return "";
  const levelCls = s.level === "Yüksek" ? "high" : s.level === "Düşük" ? "low" : "";
  return `
    <article class="card surprise-card ${levelCls}">
      <div class="surprise-head">
        <h2 style="margin:0">Sürpriz Tahmini</h2>
        <span class="risk-pill ${levelCls}">${esc(s.level)} Risk · ${s.risk}/100</span>
      </div>
      <div class="surprise-main">
        <span class="surprise-label">${esc(s.label)} (%${Number(s.probability).toFixed(1)})</span>
        <span class="surprise-score">${esc(s.score)}</span>
      </div>
      <ul class="surprise-reasons">
        ${(s.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}
      </ul>
    </article>
  `;
}

function statsCard(stats, homeName, awayName) {
  const h = stats.home || {};
  const a = stats.away || {};
  const rows = [
    ["Topla Oynama (%)", h.possessionpct, a.possessionpct],
    ["Toplam Şut", h.totalshots, a.totalshots],
    ["İsabetli Şut", h.shotsontarget, a.shotsontarget],
    ["Korner", h.woncorners, a.woncorners],
  ].filter((r) => r[1] !== undefined && r[2] !== undefined);

  if (!rows.length) return "";
  return `
    <article class="card">
      <h2>Maç İçi İstatistikler (${esc(homeName)} vs ${esc(awayName)})</h2>
      ${rows.map(([label, hv, av]) => {
        const hn = parseFloat(hv) || 0;
        const an = parseFloat(av) || 0;
        const tot = hn + an || 1;
        const hp = (hn / tot) * 100;
        const ap = (an / tot) * 100;
        return `
          <div class="stat-row">
            <div class="stat-labels"><strong>${esc(hv)}</strong><span class="muted">${esc(label)}</span><strong>${esc(av)}</strong></div>
            <div class="stat-track">
              <div class="stat-home" style="width:${hp}%"></div>
              <div class="stat-away" style="width:${ap}%"></div>
            </div>
          </div>
        `;
      }).join("")}
    </article>
  `;
}

function teamCard(team, title, lineup) {
  const isFav = state.favTeams.has(team.name);
  const table = team.table;
  const tableText = table
    ? `${table.rank}. sıra · ${table.points} puan · averaj ${table.gd > 0 ? "+" : ""}${table.gd}`
    : "Puan satırı yok";
  const form = team.form.map((game) => `<span class="pill ${esc(game.result)}" title="${esc(game.opponent)} ${esc(game.score)} (${esc(trResultFull(game.result))})">${esc(trResult(game.result))}</span>`).join("");
  const missing = team.injuries.length
    ? team.injuries.map((player) => `${esc(player.name)}${player.detail ? " — " + esc(player.detail) : ""} (${esc(player.status)})`).join("<br>")
    : "Kayıtlı sakat veya cezalı yok.";
  const lineupHtml = lineup && (lineup.formation || (lineup.starters && lineup.starters.length))
    ? `<h2>İlk 11 ${lineup.formation ? `(${esc(lineup.formation)})` : ""}</h2><p class="muted" style="font-size:13px">${(lineup.starters || []).map(esc).join(", ")}</p>`
    : "";

  return `
    <article class="card">
      <div class="team-head-row">
        <h2 style="margin:0">${esc(title)}</h2>
        <button class="star-btn ${isFav ? "on" : ""}" type="button" data-fav-team="${esc(team.name)}" title="Favori takım">${isFav ? "★ Favori" : "☆ Favori"}</button>
      </div>
      <button type="button" class="team-link-btn" data-team-profile="${esc(team.id)}" title="Takım profilini ve sezon grafiğini aç">${esc(team.name)} ↗</button>
      <p class="muted">${esc(tableText)}</p>
      <div class="games">${form || "<span class='muted'>Form yok</span>"}</div>
      ${lineupHtml}
      <h2>Sakatlık ve ceza</h2>
      <p>${missing}</p>
      <h2>Olumlu ve olumsuz</h2>
      ${list(team.factors)}
    </article>
  `;
}

function prob(code, label, value, picked) {
  return `
    <article class="prob ${picked ? "pick" : ""}">
      <span>${esc(label)}</span>
      <b>${value.toFixed(1)}%</b>
      <div class="bar"><span style="width:${Math.max(4, value)}%"></span></div>
      <small>${picked ? "İşaretle: " + esc(code) : esc(code)}</small>
    </article>
  `;
}

function list(items) {
  if (!items || !items.length) return `<p class="muted">Ek not yok.</p>`;
  return `<ul>${items.map((item) => `<li class="${esc(item.tone)}">${esc(item.text)}</li>`).join("")}</ul>`;
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast("Özet panoya kopyalandı!")).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); toast("Özet panoya kopyalandı!"); } catch (_) {}
  ta.remove();
}

function downloadCsv(filename, rows) {
  const csv = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  toast(`${filename} indirildi.`);
}

async function getJson(url) {
  const response = await fetch(url);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "İstek başarısız");
  return data;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}


function timelineCard(events) {
  return `
    <section class="card" style="margin-bottom:14px">
      <h2>Maç Zaman Çizelgesi (Goller, Kartlar, Değişiklikler)</h2>
      <div class="timeline">
        ${events.map((ev) => `
          <div class="tl-item ${esc(ev.kind)}">
            <span class="tl-clock">${esc(ev.clock || "—")}</span>
            <span class="tl-icon">${ev.icon}</span>
            <span><strong>${esc(ev.team)}</strong>${ev.player ? ` · ${esc(ev.player)}` : ""} — ${esc(ev.text)}</span>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}


// ==========================================
// ÖZEL MODEL AĞIRLIKLARI, SKOR MATRİSİ, MONTE CARLO
// ==========================================
function weightsPanel(w) {
  const isCustom = Object.keys(DEFAULT_WEIGHTS).some((k) => Math.abs((w[k] ?? 1) - 1) > 0.01);
  const slider = (key, label) => {
    const val = Number(w[key] ?? 1.0);
    return `
      <div class="w-ctrl">
        <label><span>${esc(label)}</span><b data-w-val="${key}">${val.toFixed(1)}x</b></label>
        <input type="range" min="0" max="2" step="0.1" value="${val}" data-w-slider="${key}">
      </div>
    `;
  };
  return `
    <details class="card weights-box" ${isCustom ? "open" : ""}>
      <summary>
        <span>⚙️ Özel Model Ağırlıkları ${isCustom ? "(Özelleştirilmiş)" : "(Varsayılan 1.0x)"}</span>
        <span class="muted" style="font-size:12px">Aç / Kapat ▾</span>
      </summary>
      <div class="weights-grid">
        ${slider("form", "Son Form")}
        ${slider("table", "Puan / Averaj")}
        ${slider("home", "Ev Avantajı")}
        ${slider("injury", "Sakatlık Etkisi")}
        ${slider("weather", "Hava Durumu")}
      </div>
      <div class="weights-actions">
        <button type="button" class="small-btn" id="reset-weights">Varsayılana Sıfırla</button>
        <button type="button" class="small-btn" id="apply-weights" style="background:var(--accent);color:var(--ink);border-color:var(--accent);font-weight:700">Uygula ve Yeniden Hesapla</button>
      </div>
    </details>
  `;
}

function scoreMatrixCard(matrix, homeShort, awayShort) {
  if (!matrix || !matrix.grid) return "";
  const maxP = Math.max(1, ...(matrix.top5 || []).map((x) => x.prob));
  const maxG = matrix.maxGoals || 4;
  return `
    <article class="card">
      <h2>Skor Olasılık Matrisi (0–4 Gol)</h2>
      <div class="top-scores">
        ${(matrix.top5 || []).map((item, idx) => `
          <span class="top-score-pill"><strong>${esc(item.score)}</strong>%${item.prob}${idx === 0 ? " ★" : ""}</span>
        `).join("")}
      </div>
      <table class="matrix-table">
        <thead>
          <tr>
            <th>${esc(homeShort)} \ ${esc(awayShort)}</th>
            ${Array.from({ length: maxG + 1 }, (_, a) => `<th>${a}</th>`).join("")}
          </tr>
        </thead>
        <tbody>
          ${matrix.grid.map((row, h) => `
            <tr>
              <th>${h}</th>
              ${row.map((val, a) => {
                const alpha = Math.min(0.85, Math.max(0.06, (val / maxP) * 0.78));
                const bg = `rgba(223, 242, 90, ${alpha.toFixed(2)})`;
                const txt = alpha > 0.48 ? "#18210f" : "var(--text)";
                return `<td class="matrix-cell" style="background:${bg};color:${txt}" title="${h}-${a}: %${val}">%${val}</td>`;
              }).join("")}
            </tr>
          `).join("")}
        </tbody>
      </table>
    </article>
  `;
}

function monteCarloCard(sim, homeShort, awayShort) {
  if (!sim) return "";
  const items = [
    [`${homeShort} 2+ Farkla Kazanır`, sim.homeBy2Plus],
    [`${awayShort} 2+ Farkla Kazanır`, sim.awayBy2Plus],
    [`${homeShort} Gol Yemez`, sim.homeCleanSheet],
    [`${awayShort} Gol Yemez`, sim.awayCleanSheet],
    ["Her İki Yarıda Gol Olur", sim.bothHalvesGoal],
    ["4+ Gol Olur", sim.fourPlusGoals],
    ["Maç 0-0 Biter", sim.zeroZero],
    ["Simülasyon 1 / X / 2", `${sim.homeWin}% / ${sim.draw}% / ${sim.awayWin}%`, true],
  ];
  return `
    <article class="card">
      <h2>🎲 Monte Carlo Simülasyonu (${Number(sim.runs || 10000).toLocaleString("tr-TR")} Tekrar)</h2>
      <div class="mc-list">
        ${items.map(([label, val, raw]) => `
          <div class="mc-item">
            <span>${esc(label)}</span>
            <b>${raw ? esc(val) : `%${val}`}</b>
            ${raw ? "" : `<div class="m-bar"><i style="width:${Math.min(100, Math.max(3, Number(val)))}%"></i></div>`}
          </div>
        `).join("")}
      </div>
    </article>
  `;
}

// ==========================================
// KARNE BAŞARI GRAFİĞİ (SVG)
// ==========================================
function historyTrendChart(points) {
  if (!points || points.length < 2) return "";
  const W = 720, H = 170, padL = 38, padR = 16, padT = 16, padB = 26;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const xAt = (i) => padL + (i / (points.length - 1)) * innerW;
  const yAt = (v) => padT + innerH - (Math.max(0, Math.min(100, v)) / 100) * innerH;

  const modelPath = points.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(p.modelRate).toFixed(1)}`).join(" ");
  const userPts = points.map((p, i) => (p.userRate !== null && p.userRate !== undefined ? { x: xAt(i), y: yAt(p.userRate), v: p.userRate } : null)).filter(Boolean);
  const userPath = userPts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");

  return `
    <section class="chart-wrap">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap">
        <h2 style="margin:0 0 8px">Tahmin Başarı Grafiği (Kümülatif %)</h2>
        <div class="chart-legend">
          <span><i class="legend-dot" style="background:var(--accent)"></i>Model İsabet (%)</span>
          ${userPts.length >= 2 ? `<span><i class="legend-dot" style="background:var(--good)"></i>Senin İsabetin (%)</span>` : ""}
        </div>
      </div>
      <svg viewBox="0 0 ${W} ${H}">
        ${[0, 50, 100].map((v) => {
          const y = yAt(v);
          return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--line)" stroke-dasharray="3 3" />
                  <text x="6" y="${y + 4}" fill="var(--muted)" font-size="11">%${v}</text>`;
        }).join("")}
        <path d="${modelPath}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" />
        ${userPts.length >= 2 ? `<path d="${userPath}" fill="none" stroke="var(--good)" stroke-width="2.5" stroke-linejoin="round" />` : ""}
        ${points.map((p, i) => `<circle cx="${xAt(i).toFixed(1)}" cy="${yAt(p.modelRate).toFixed(1)}" r="3.5" fill="var(--accent)"><title>${esc(p.match)}: %${p.modelRate}</title></circle>`).join("")}
      </svg>
    </section>
  `;
}

// ==========================================
// TAKIM PROFİL EKRANI
// ==========================================
async function openTeamProfile(league, teamId) {
  state.view = "team";
  pushNav({ view: "team", sport: state.sport, league, date: state.date, teamId });
  syncSidebarActive();
  main.innerHTML = `<p class="muted">Takım profili ve sezon istatistikleri yükleniyor…</p>`;
  try {
    const data = await getJson(`/api/team?league=${encodeURIComponent(league)}&team=${encodeURIComponent(teamId)}`);
    renderTeamProfile(data);
  } catch (err) {
    main.innerHTML = `<button type="button" id="tp-back">← Geri</button><p class="error">${esc(err.message)}</p>`;
    document.querySelector("#tp-back").onclick = returnFromProfile;
  }
}

function returnFromProfile() {
  if (state.lastAnalysis) {
    state.view = "analysis";
    renderAnalysis(state.lastAnalysis);
  } else {
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  }
}

function renderTeamProfile(t) {
  const splitBox = (title, s) => `
    <article class="card">
      <h2>${esc(title)}</h2>
      <div class="accuracy-row"><span>Maç / G-B-M</span><b>${s.played} (${s.won}-${s.drawn}-${s.lost})</b></div>
      <div class="accuracy-row"><span>Maç Başı Puan</span><b>${s.ppg}</b></div>
      <div class="accuracy-row"><span>Atılan / Yenilen Gol</span><b>${s.gf} / ${s.ga}</b></div>
      <div class="accuracy-row"><span>Gol Ort. (Atılan / Yenilen)</span><b>${s.avgGf} / ${s.avgGa}</b></div>
      <div class="accuracy-row"><span>Gol Yemediği Maç</span><b>${s.cleanSheets}</b></div>
    </article>
  `;

  const recent = t.recent || [];
  const maxGoal = Math.max(3, ...recent.map((g) => Math.max(g.scored, g.conceded)));
  const W = 720, H = 160, padL = 28, padR = 12, padT = 16, padB = 34;
  const step = recent.length ? (W - padL - padR) / recent.length : 50;

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="tp-back">← Maça Dön</button>
      <button type="button" id="tp-matches">← Maç Listesi</button>
    </div>
    <section class="head">
      <div class="head-teams">
        ${t.logo ? `<img class="team-logo" src="${esc(t.logo)}" alt="" style="width:48px;height:48px">` : ""}
        <div>
          <h1>${esc(t.name)}</h1>
          <p>${esc(t.leagueName)}${t.standingSummary ? ` · ${esc(t.standingSummary)}` : ""}${t.recordSummary ? ` · Derece: ${esc(t.recordSummary)}` : ""}</p>
        </div>
      </div>
    </section>

    <section class="profile-split">
      ${splitBox("Genel Sezon Özeti", t.overall)}
      ${splitBox("Ev Sahibi Performansı", t.home)}
      ${splitBox("Deplasman Performansı", t.away)}
    </section>

    ${recent.length ? `
      <section class="chart-wrap">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap">
          <h2 style="margin:0 0 8px">Son ${recent.length} Maç Gol Grafiği</h2>
          <div class="chart-legend">
            <span><i class="legend-dot" style="background:var(--good)"></i>Atılan Gol</span>
            <span><i class="legend-dot" style="background:var(--bad)"></i>Yenilen Gol</span>
          </div>
        </div>
        <svg viewBox="0 0 ${W} ${H}">
          ${recent.map((g, i) => {
            const x = padL + i * step + step * 0.15;
            const bw = Math.max(8, step * 0.28);
            const h1 = (g.scored / maxGoal) * (H - padT - padB);
            const h2 = (g.conceded / maxGoal) * (H - padT - padB);
            const base = H - padB;
            return `
              <rect x="${x.toFixed(1)}" y="${(base - h1).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h1).toFixed(1)}" fill="var(--good)" rx="3"><title>${esc(g.opponent)} (${g.score}) - Atılan: ${g.scored}</title></rect>
              <rect x="${(x + bw + 3).toFixed(1)}" y="${(base - h2).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2, h2).toFixed(1)}" fill="var(--bad)" rx="3"><title>${esc(g.opponent)} (${g.score}) - Yenilen: ${g.conceded}</title></rect>
              <text x="${(x + bw).toFixed(1)}" y="${H - 14}" fill="var(--muted)" font-size="10" text-anchor="middle">${esc(g.day || trResult(g.result))}</text>
              <text x="${(x + bw).toFixed(1)}" y="${H - 2}" fill="var(--text)" font-size="10" text-anchor="middle">${esc(g.score)}</text>
            `;
          }).join("")}
        </svg>
      </section>

      <section class="card">
        <h2>Son Maçlar</h2>
        <div style="overflow-x:auto">
          <table class="hist-table">
            <thead>
              <tr><th>Tarih</th><th>Saha</th><th>Rakip</th><th>Skor</th><th>Sonuç</th></tr>
            </thead>
            <tbody>
              ${[...recent].reverse().map((g) => `
                <tr>
                  <td>${esc(g.day || "—")}</td>
                  <td>${esc(g.where)}</td>
                  <td><strong>${esc(g.opponent)}</strong></td>
                  <td>${esc(g.score)}</td>
                  <td><span class="pill ${esc(g.result)}" title="${esc(trResultFull(g.result))}">${esc(trResultFull(g.result))}</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </section>
    ` : `<p class="muted">Bu takım için tamamlanmış maç geçmişi bulunamadı.</p>`}
  `;

  document.querySelector("#tp-back").onclick = returnFromProfile;
  document.querySelector("#tp-matches").onclick = () => {
    state.activeMatch = null;
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  };
}


// ==========================================
// CANLI MAÇ MERKEZİ
// ==========================================
async function loadLiveCenter() {
  pushNav({ view: "live", sport: state.sport, league: state.league, date: state.date });
  main.innerHTML = `<p class="muted">🔴 Canlı oynanan maçlar taranıyor…</p>`;
  try {
    const data = await getJson(`/api/matches?league=popular&date=${istanbulToday()}`);
    const live = (data.matches || []).filter((m) => m.status === "in");
    checkGoalNotifications(live);
    main.innerHTML = `
      <div class="topbar-actions">
        <button type="button" id="lc-back">← Maç Listesi</button>
        <button type="button" id="lc-ref">↻ Canlıları Yenile</button>
        <strong style="font-size:18px;color:var(--bad)">🔴 Canlı Maç Merkezi (${live.length} maç)</strong>
      </div>
      ${live.length ? live.map((m) => `
        <div class="match-row">
          <button class="match is-live" type="button" data-lc-league="${esc(m.league)}" data-lc-id="${esc(m.id)}">
            <div>
              <div class="live"><span class="live-dot"></span>${esc(trStatus(m.statusText) || "Canlı")}</div>
              <div class="meta">${esc(m.leagueName)}</div>
            </div>
            <div>
              <div class="names">
                <span>${esc(m.home.name)} – ${esc(m.away.name)}</span>
                <span class="score-pill live-pill">${esc(m.home.score ?? 0)} - ${esc(m.away.score ?? 0)}</span>
              </div>
              <div class="meta">${esc(m.venue || m.city || "")}</div>
            </div>
            <div class="form" title="G: Galibiyet · B: Beraberlik · M: Mağlubiyet">${esc(trForm(m.home.form || ""))}<br>${esc(trForm(m.away.form || ""))}</div>
          </button>
        </div>
      `).join("") : `<div class="card"><p class="muted">Şu anda popüler liglerde canlı oynanan maç bulunmuyor.</p></div>`}
    `;
    document.querySelector("#lc-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
    document.querySelector("#lc-ref").onclick = loadLiveCenter;
    main.querySelectorAll("[data-lc-id]").forEach((btn) => {
      btn.onclick = () => openMatch(btn.dataset.lcLeague, btn.dataset.lcId);
    });
  } catch (err) {
    main.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  }
}

// ==========================================
// VS SİMÜLASYON STÜDYOSU
// ==========================================
function renderVsStudio(result = null) {
  const hName = (result && result.homeName) || "Galatasaray";
  const aName = (result && result.awayName) || "Real Madrid";
  const hXg = (result && result.homeXg) || 1.65;
  const aXg = (result && result.awayXg) || 1.35;

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="vs-back">← Maç Listesi</button>
      <strong style="font-size:20px">⚔️ VS Simülasyon Stüdyosu (10.000 Monte Carlo)</strong>
    </div>
    <section class="card" style="margin-bottom:14px">
      <p class="muted" style="margin:0 0 12px">İstediğin iki takımı ve beklenen gol (xG) güçlerini gir, 10.000 kez sanal maç oynat.</p>
      <div class="vs-form">
        <div class="vs-col">
          <strong>Ev Sahibi</strong>
          <label>Takım Adı</label>
          <input type="text" id="vs-hname" value="${esc(hName)}">
          <label>Gol Beklentisi (xG: 0.2 – 4.5)</label>
          <input type="number" id="vs-hxg" min="0.2" max="4.5" step="0.05" value="${hXg}">
        </div>
        <div class="vs-col">
          <strong>Deplasman</strong>
          <label>Takım Adı</label>
          <input type="text" id="vs-aname" value="${esc(aName)}">
          <label>Gol Beklentisi (xG: 0.2 – 4.5)</label>
          <input type="number" id="vs-axg" min="0.2" max="4.5" step="0.05" value="${aXg}">
        </div>
        <button type="button" id="vs-run" style="background:var(--accent);color:var(--ink);border-color:var(--accent);font-weight:700;padding:14px 20px">🎲 Simüle Et</button>
      </div>
    </section>
    ${result ? `
      <section class="probs">
        ${prob("1", result.homeName, result.simulation.homeWin, result.simulation.homeWin >= result.simulation.draw && result.simulation.homeWin >= result.simulation.awayWin)}
        ${prob("X", "Beraberlik", result.simulation.draw, result.simulation.draw > result.simulation.homeWin && result.simulation.draw >= result.simulation.awayWin)}
        ${prob("2", result.awayName, result.simulation.awayWin, result.simulation.awayWin > result.simulation.homeWin && result.simulation.awayWin > result.simulation.draw)}
      </section>
      <section class="sim-grid">
        ${scoreMatrixCard(result.scoreMatrix, result.homeName.slice(0, 6), result.awayName.slice(0, 6))}
        ${monteCarloCard(result.simulation, result.homeName.slice(0, 6), result.awayName.slice(0, 6))}
      </section>
    ` : ""}
  `;

  document.querySelector("#vs-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
  document.querySelector("#vs-run").onclick = async () => {
    const qs = new URLSearchParams({
      home: document.querySelector("#vs-hname").value || "Ev Sahibi",
      away: document.querySelector("#vs-aname").value || "Deplasman",
      hxg: document.querySelector("#vs-hxg").value || "1.5",
      axg: document.querySelector("#vs-axg").value || "1.2",
    });
    try {
      const res = await getJson("/api/simulate?" + qs.toString());
      renderVsStudio(res);
    } catch (err) {
      toast(err.message);
    }
  };
}

// ==========================================
// NOTLARIM & VERİ YEDEKLEME
// ==========================================
function renderNotesAndBackup() {
  const notes = loadNotes();
  const entries = Object.entries(notes);
  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="nb-back">← Maç Listesi</button>
      <strong style="font-size:20px">📝 Notlarım & Veri Yedekleme</strong>
    </div>
    <section class="card" style="margin-bottom:14px">
      <h2>Ayarlar ve Favoriler Yedeği (JSON)</h2>
      <p class="muted" style="font-size:14px">Favori liglerin, favori takımların, takip listen, özel model ağırlıkların ve tüm maç notların tek dosyada yedeklenir.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button type="button" id="export-backup" style="border-color:var(--accent);color:var(--accent)">⬇ Yedeği İndir (.json)</button>
        <button type="button" id="import-backup-btn">⬆ Yedekten Geri Yükle</button>
        <input type="file" id="import-backup-file" accept=".json" class="hidden">
      </div>
    </section>
    <section class="card">
      <h2>Kayıtlı Maç Notlarım (${entries.length})</h2>
      ${entries.length ? entries.map(([eid, txt]) => `
        <div style="padding:10px 0;border-top:1px solid var(--line);display:flex;justify-content:space-between;gap:12px;align-items:center">
          <div><small class="muted">Maç #${esc(eid)}</small><div>${esc(txt)}</div></div>
          <button type="button" class="small-btn" data-del-note="${esc(eid)}" style="color:var(--bad)">Sil</button>
        </div>
      `).join("") : `<p class="muted">Henüz kayıtlı maç notun yok. Herhangi bir maçın analiz ekranından not ekleyebilirsin.</p>`}
    </section>
  `;

  document.querySelector("#nb-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
  document.querySelector("#export-backup").onclick = () => {
    const payload = {
      favLeagues: [...state.favLeagues],
      favTeams: [...state.favTeams],
      watchlist: [...state.watchlist],
      weights: state.weights,
      notes: loadNotes(),
      theme: state.theme,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `macanaliz-yedek-${istanbulToday()}.json`;
    a.click();
    toast("Yedek dosyası indirildi.");
  };
  const fileIn = document.querySelector("#import-backup-file");
  document.querySelector("#import-backup-btn").onclick = () => fileIn.click();
  fileIn.onchange = (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(reader.result);
        if (Array.isArray(d.favLeagues)) { state.favLeagues = new Set(d.favLeagues); saveSet(STORAGE_KEYS.favLeagues, state.favLeagues); }
        if (Array.isArray(d.favTeams)) { state.favTeams = new Set(d.favTeams); saveSet(STORAGE_KEYS.favTeams, state.favTeams); }
        if (Array.isArray(d.watchlist)) { state.watchlist = new Set(d.watchlist); saveSet(STORAGE_KEYS.watchlist, state.watchlist); }
        if (d.weights) { state.weights = { ...DEFAULT_WEIGHTS, ...d.weights }; saveWeights(state.weights); }
        if (d.notes && typeof d.notes === "object") { localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(d.notes)); }
        if (d.theme) { state.theme = d.theme; localStorage.setItem(STORAGE_KEYS.theme, state.theme); applyTheme(); }
        renderLeagues();
        renderNotesAndBackup();
        toast("Yedek başarıyla geri yüklendi!");
      } catch (_) {
        toast("Geçersiz yedek dosyası.");
      }
    };
    reader.readAsText(file);
  };
  main.querySelectorAll("[data-del-note]").forEach((btn) => {
    btn.onclick = () => {
      saveNote(btn.dataset.delNote, "");
      renderNotesAndBackup();
      toast("Not silindi.");
    };
  });
}


// ==========================================
// ÇİFTE ŞANS / DNB, PİYASA DEĞER ANALİZİ & SENARYO SEPETİ
// ==========================================
function extendedMarketsCard(ext, homeShort, awayShort) {
  if (!ext) return "";
  const items = [
    ["1X (Ev Yenilmez)", ext.dc1X],
    ["X2 (Dep Yenilmez)", ext.dcX2],
    ["12 (Beraberlik Yok)", ext.dc12],
    [`${homeShort} DNB`, ext.dnbHome],
    [`${awayShort} DNB`, ext.dnbAway],
  ];
  return `
    <article class="card">
      <h2>Çifte Şans & Beraberlikte İade (DNB)</h2>
      <div class="dc-grid">
        ${items.map(([label, val]) => `
          <div class="dc-box">
            <span>${esc(label)}</span>
            <b>%${Number(val).toFixed(1)}</b>
            <button type="button" class="add-mini" data-basket-pick="${esc(label)}" data-basket-prob="${val}">＋ Sepet</button>
          </div>
        `).join("")}
      </div>
    </article>
  `;
}

function marketValueCard(ma, pick) {
  if (!ma || !ma.hasOdds) {
    return `
      <article class="card">
        <h2>Piyasa Beklentisi vs. Model</h2>
        <p class="muted" style="margin:6px 0 0;font-size:14px">Bu maç için ESPN piyasa oran verisi paylaşılmamış. Model yalnızca form, puan durumu, sakatlık ve hava verisiyle hesaplandı.</p>
      </article>
    `;
  }
  const cols = [
    ["1 (Ev)", pick.home, ma.home, ma.edges["1"]],
    ["X (Ber.)", pick.draw, ma.draw, ma.edges["X"]],
    ["2 (Dep)", pick.away, ma.away, ma.edges["2"]],
  ];
  return `
    <article class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2 style="margin:0">Piyasa Beklentisi vs. Model</h2>
        ${ma.bestSide ? `<span class="edge-pill pos">⭐ En Yüksek Fark: ${esc(ma.bestSide)} (+%${ma.bestEdge})</span>` : `<span class="muted" style="font-size:12px">Model ve piyasa uyumlu</span>`}
      </div>
      <div class="val-grid">
        ${cols.map(([label, mod, mkt, edge]) => {
          const isPos = edge >= 4;
          const sign = edge > 0 ? "+" : "";
          return `
            <div class="val-box ${isPos ? "edge-pos" : ""}">
              <span>${esc(label)}</span>
              <b>Model %${mod}</b>
              <span class="muted">Piyasa %${mkt}</span>
              <div style="margin-top:4px"><span class="edge-pill ${edge >= 3 ? "pos" : edge <= -3 ? "neg" : ""}">${sign}%${edge}</span></div>
            </div>
          `;
        }).join("")}
      </div>
    </article>
  `;
}

function renderBasket() {
  const items = state.basket || [];
  let combined = items.length ? 1 : 0;
  items.forEach((it) => { combined *= Math.max(0.01, Math.min(0.99, (Number(it.prob) || 50) / 100)); });
  const combinedPct = Number((combined * 100).toFixed(1));
  const riskLabel = !items.length ? "—" : combinedPct >= 45 ? "Düşük" : combinedPct >= 25 ? "Orta" : combinedPct >= 12 ? "Yüksek" : "Çok Yüksek";
  const weakest = items.length ? [...items].sort((a, b) => a.prob - b.prob)[0] : null;

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="bk-back">← Maç Listesi</button>
      <strong style="font-size:20px">📊 Senaryo Sepeti (Birleşik Olasılık Hesaplayıcı)</strong>
      ${items.length ? `<button type="button" id="bk-copy" style="margin-left:auto">📋 Özeti Kopyala</button>` : ""}
      ${items.length ? `<button type="button" id="bk-clear" style="color:var(--bad)">🗑 Sepeti Boşalt</button>` : ""}
    </div>

    <section class="basket-summary">
      <div class="kpi"><span>Seçili Maç</span><b>${items.length}</b></div>
      <div class="kpi"><span>Birleşik Olasılık</span><b style="color:var(--accent)">%${combinedPct}</b></div>
      <div class="kpi"><span>Adil Oran (Fair)</span><b style="color:var(--good)">${combinedPct > 0 ? (100 / combinedPct).toFixed(2) : "—"}</b></div>
      <div class="kpi"><span>Tahmini Risk</span><b style="font-size:20px">${riskLabel}</b></div>
    </section>

    ${items.length ? `
      <section class="ev-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <h2 style="margin:0;color:var(--good)">💰 Matematiksel Değer (EV) & Kelly Kasa Simülatörü</h2>
          <span class="muted" style="font-size:12px">Adil oranın üzerindeki oranlar pozitif değer (+EV) üretir</span>
        </div>
        <div class="ev-grid">
          <div class="ev-field">
            <label>Toplam Oran (Örn: ${(100 / Math.max(1, combinedPct) * 1.05).toFixed(2)})</label>
            <input type="number" id="ev-odds" min="1.01" step="0.05" value="${(100 / Math.max(1, combinedPct)).toFixed(2)}">
          </div>
          <div class="ev-field">
            <label>Toplam Kasa (Birim)</label>
            <input type="number" id="ev-bankroll" min="10" step="50" value="1000">
          </div>
          <div class="ev-out">
            <span>Beklenen Değer (EV)</span>
            <b id="ev-val">—</b>
          </div>
          <div class="ev-out">
            <span>Çeyrek Kelly Önerisi</span>
            <b id="ev-kelly" style="color:var(--accent)">—</b>
          </div>
        </div>
      </section>
    ` : ""}

    ${weakest && items.length >= 2 && weakest.prob < 55 ? `
      <div class="weak-alert">
        ⚠️ <strong>Zayıf Halka Uyarısı:</strong> <em>${esc(weakest.match)} (${esc(weakest.label)})</em> yalnızca <strong>%${weakest.prob}</strong> olasılıkla toplam senaryoyu en çok riske atan seçim.
      </div>
    ` : ""}

    <section class="card">
      <h2>Sepetteki Senaryolar</h2>
      ${items.length ? `
        <div style="overflow-x:auto">
          <table class="hist-table">
            <thead>
              <tr><th>Maç</th><th>Lig</th><th>Seçilen Senaryo</th><th>Olasılık</th><th>İşlem</th></tr>
            </thead>
            <tbody>
              ${items.map((it, idx) => `
                <tr>
                  <td><button type="button" class="team-link-btn" style="font-size:14px" data-bk-open="${idx}">${esc(it.match)}</button></td>
                  <td class="muted">${esc(it.leagueName || it.league)}</td>
                  <td><strong>${esc(it.label)}</strong></td>
                  <td><strong style="color:var(--accent)">%${Number(it.prob).toFixed(1)}</strong></td>
                  <td><button type="button" class="small-btn" data-bk-del="${idx}" style="color:var(--bad)">Çıkar</button></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : `<p class="muted">Sepet şu an boş. Herhangi bir maçın analiz ekranındaki <strong>＋ Sepete Ekle</strong> veya Çifte Şans / DNB altındaki <strong>＋ Sepet</strong> butonlarıyla maç ekleyip birleşik olasılığı hesaplayabilirsin.</p>`}
    </section>
  `;

  document.querySelector("#bk-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
  const calcEv = () => {
    const oddsEl = document.querySelector("#ev-odds");
    const bankEl = document.querySelector("#ev-bankroll");
    const evOut = document.querySelector("#ev-val");
    const kOut = document.querySelector("#ev-kelly");
    if (!oddsEl || !bankEl || !evOut || !kOut) return;
    const p = combinedPct / 100;
    const odds = Math.max(1.01, parseFloat(oddsEl.value) || 1.01);
    const bank = Math.max(0, parseFloat(bankEl.value) || 0);
    const evPct = ((p * odds) - 1) * 100;
    evOut.textContent = `${evPct >= 0 ? "+" : ""}%${evPct.toFixed(1)}`;
    evOut.style.color = evPct > 0 ? "var(--good)" : evPct < 0 ? "var(--bad)" : "var(--text)";
    const b = odds - 1;
    const fullKelly = b > 0 ? ((p * odds - 1) / b) : 0;
    const qKelly = Math.max(0, Math.min(0.15, fullKelly * 0.25));
    const units = Math.round(bank * qKelly);
    kOut.textContent = qKelly > 0 ? `%${(qKelly * 100).toFixed(1)} (${units} br)` : "Pas (%0)";
  };
  const evOddsIn = document.querySelector("#ev-odds");
  const evBankIn = document.querySelector("#ev-bankroll");
  if (evOddsIn && evBankIn) {
    evOddsIn.oninput = calcEv;
    evBankIn.oninput = calcEv;
    calcEv();
  }
  const copyBtn = document.querySelector("#bk-copy");
  if (copyBtn) {
    copyBtn.onclick = () => {
      const lines = [`MacAnaliz Senaryo Sepeti (Birleşik Olasılık: %${combinedPct} | Risk: ${riskLabel})`, ""];
      items.forEach((it, i) => lines.push(`${i + 1}. ${it.match} — ${it.label} (%${it.prob})`));
      copyText(lines.join("\n"));
    };
  }
  const clrBtn = document.querySelector("#bk-clear");
  if (clrBtn) {
    clrBtn.onclick = () => {
      state.basket = [];
      saveBasket([]);
      updateBasketBadge();
      renderBasket();
      toast("Senaryo sepeti boşaltıldı.");
    };
  }
  main.querySelectorAll("[data-bk-del]").forEach((btn) => {
    btn.onclick = () => {
      state.basket.splice(Number(btn.dataset.bkDel), 1);
      saveBasket(state.basket);
      updateBasketBadge();
      renderBasket();
    };
  });
  main.querySelectorAll("[data-bk-open]").forEach((btn) => {
    btn.onclick = () => {
      const it = state.basket[Number(btn.dataset.bkOpen)];
      if (it) openMatch(it.league, it.eventId);
    };
  });
}


// ==========================================
// TAHMİN FİLTRESİ (BAŞLAMAMIŞ MAÇLARI GRUPLANDIR)
// ==========================================
const GROUP_CATEGORIES = [
  { key: "over25", label: "2.5 Üst", defaultMin: 55, val: (m) => m.over25, unit: "%" },
  { key: "over15", label: "1.5 Üst", defaultMin: 75, val: (m) => m.over15, unit: "%" },
  { key: "over35", label: "3.5 Üst", defaultMin: 35, val: (m) => m.over35, unit: "%" },
  { key: "btts", label: "KG Var", defaultMin: 55, val: (m) => m.btts, unit: "%" },
  { key: "htOver05", label: "İY 0.5 Üst", defaultMin: 68, val: (m) => m.htOver05, unit: "%" },
  { key: "htBtts", label: "İY KG Var", defaultMin: 20, val: (m) => m.htBtts, unit: "%" },
  { key: "shBtts", label: "2Y KG Var", defaultMin: 28, val: (m) => m.shBtts, unit: "%" },
  { key: "bothHalvesBtts", label: "Her İki Yarı KG", defaultMin: 6, val: (m) => m.bothHalvesBtts, unit: "%" },
  { key: "homeWin", label: "Ev Kazanır (1)", defaultMin: 55, val: (m) => m.homePct, unit: "%" },
  { key: "awayWin", label: "Deplasman (2)", defaultMin: 50, val: (m) => m.awayPct, unit: "%" },
  { key: "draw", label: "Beraberlik (X)", defaultMin: 28, val: (m) => m.drawPct, unit: "%" },
  { key: "dc1X", label: "1X (Ev Yenilmez)", defaultMin: 78, val: (m) => m.dc1X, unit: "%" },
  { key: "dcX2", label: "X2 (Dep Yenilmez)", defaultMin: 68, val: (m) => m.dcX2, unit: "%" },
  { key: "surprise", label: "Sürpriz Riski", defaultMin: 55, val: (m) => m.surpriseRisk, unit: "/100" },
];

const BASKETBALL_GROUP_CATEGORIES = [
  { key: "homeWin", label: "Ev Kazanır (1)", defaultMin: 55, min: 40, max: 90, val: (m) => m.homePct, unit: "%" },
  { key: "awayWin", label: "Deplasman (2)", defaultMin: 50, min: 40, max: 90, val: (m) => m.awayPct, unit: "%" },
  { key: "lead", label: "Net Favori (1 veya 2)", defaultMin: 62, min: 50, max: 90, val: (m) => m.lead, unit: "%" },
  { key: "overLow", label: "Alt Barem Üst", defaultMin: 58, min: 45, max: 85, val: (m) => m.over15, unit: "%" },
  { key: "spread", label: "Farklı Galibiyet (Sayı Farkı)", defaultMin: 4, min: 1, max: 20, val: (m) => Math.abs(Number(m.spread || 0)), unit: " sayı" },
  { key: "surprise", label: "Sürpriz Riski", defaultMin: 50, min: 20, max: 85, val: (m) => m.surpriseRisk, unit: "/100" },
];

async function loadPrematchGroups(forceRefresh = false) {
  pushNav({ view: "groups", sport: state.sport, league: state.league, date: state.date });
  main.innerHTML = `<p class="muted">🎯 Başlamamış maçlar tahmin kategorilerine göre taranıyor…</p>`;
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const data = await getJson(`/api/prematch-groups?league=${encodeURIComponent(state.league)}&date=${state.date}${ref}`);
    state.lastGroups = data;
    renderPrematchGroups();
  } catch (err) {
    main.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  }
}

function renderPrematchGroups() {
  const data = state.lastGroups;
  if (!data) return;
  const items = data.items || [];
  const isBball = state.sport === "basketball" || (items.length > 0 && items[0].sport === "basketball");
  const cats = isBball ? BASKETBALL_GROUP_CATEGORIES : GROUP_CATEGORIES;
  let activeCat = cats.find((c) => c.key === state.groupCat);
  if (!activeCat) {
    activeCat = cats[0];
    state.groupCat = activeCat.key;
    state.groupMin = activeCat.defaultMin;
  }
  const sliderMin = activeCat.min ?? 5;
  const sliderMax = activeCat.max ?? 90;

  const matched = items
    .filter((m) => Number(activeCat.val(m) || 0) >= state.groupMin)
    .sort((a, b) => Number(activeCat.val(b) || 0) - Number(activeCat.val(a) || 0));

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="grp-back">← Maç Listesi</button>
      <strong style="font-size:19px">🎯 Başlamamış Maçlar — Tahmin Filtresi</strong>
      <span class="muted" style="margin-left:auto">${data.date} · ${data.scanned} / ${data.totalUpcoming} başlamamış maç tarandı</span>
    </div>

    ${items.length >= 2 ? `
      <div class="combo-bar">
        <span style="font-size:13px;color:var(--muted)">⚡ Hazır İstatistiksel Kombinasyonlar:</span>
        <button type="button" class="small-btn" id="combo-safe" style="border-color:var(--accent);color:var(--accent)">🛡️ En Net 3'lü</button>
        ${isBball
          ? `<button type="button" class="small-btn" id="combo-goals" style="border-color:var(--good);color:var(--good)">🏀 En Yüksek Tempolu 3'lü</button>`
          : `<button type="button" class="small-btn" id="combo-goals" style="border-color:var(--good);color:var(--good)">⚽ Bol Gollü 3'lü (2.5 Üst)</button>
             <button type="button" class="small-btn" id="combo-btts" style="border-color:var(--good);color:var(--good)">🔥 KG Var 3'lü</button>`
        }
        <button type="button" class="small-btn" id="combo-surp" style="border-color:var(--warn);color:var(--warn)">🎲 Sürpriz 2'li</button>
      </div>
    ` : ""}

    <div class="group-chips">
      ${cats.map((c) => {
        const cnt = items.filter((m) => Number(c.val(m) || 0) >= c.defaultMin).length;
        return `<button type="button" class="chip ${c.key === activeCat.key ? "active" : ""}" data-gcat="${c.key}">${esc(c.label)} <span class="badge">${cnt}</span></button>`;
      }).join("")}
    </div>

    <div class="group-toolbar">
      <span>Seçili Kategori: <strong style="color:var(--accent)">${esc(activeCat.label)}</strong></span>
      <label style="display:flex;align-items:center;gap:8px">
        <span>Min. Eşik: <strong id="grp-min-lbl">${state.groupMin}${activeCat.unit}</strong></span>
        <input type="range" id="grp-min-slider" min="${sliderMin}" max="${sliderMax}" step="1" value="${state.groupMin}">
      </label>
      <div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">
        ${matched.length ? `<button type="button" class="small-btn" id="grp-add-top" style="border-color:var(--accent);color:var(--accent)">＋ İlk ${Math.min(5, matched.length)} Maçı Sepete Ekle</button>` : ""}
        ${matched.length ? `<button type="button" class="small-btn" id="grp-copy">📋 Listeyi Kopyala</button>` : ""}
      </div>
    </div>

    ${matched.length ? `
      <div class="group-list">
        ${matched.map((m, idx) => {
          const val = Number(activeCat.val(m) || 0);
          const pctText = activeCat.unit === "%" ? `%${val.toFixed(1)}` : `${val.toFixed(activeCat.key === "spread" ? 1 : 0)}${activeCat.unit}`;
          const subLine = isBball
            ? `Ana Tahmin: <strong>${esc(m.pick)}</strong> · Skor: <strong>${esc(m.score)}</strong> · Toplam: ~${m.totalPoints || "—"} sayı`
            : `Ana Tahmin: <strong>${esc(m.pick)}</strong> · Skor: <strong>${esc(m.score)}</strong> · 2.5 Üst %${m.over25} · KG %${m.btts}`;
          return `
            <div class="g-card">
              <button type="button" class="g-card-main" data-gopen="${idx}">
                <div class="meta">${esc(m.clock || m.when)} · ${esc(m.leagueName)}</div>
                <div style="font-size:16px;font-weight:600;margin:3px 0">${esc(m.home)} – ${esc(m.away)}</div>
                <div class="meta">${subLine}</div>
              </button>
              <div style="text-align:right">
                <div class="g-pct">${pctText}</div>
                <button type="button" class="add-mini" data-gadd="${idx}">＋ Sepet</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    ` : `<div class="card"><p class="muted">Bu eşikte (${state.groupMin}${activeCat.unit}) başlamamış maç bulunamadı. Eşik kaydırıcısını biraz düşürebilir veya başka bir kategori seçebilirsin.</p></div>`}
  `;

  document.querySelector("#grp-back").onclick = () => {
    state.view = "matches";
    syncSidebarActive();
    renderMatches();
  };
  const applyCombo = (list, labelFn, probFn, title) => {
    state.basket = [];
    list.forEach((m) => {
      state.basket.push({
        eventId: m.id,
        league: m.league,
        leagueName: m.leagueName,
        match: `${m.home} – ${m.away}`,
        label: labelFn(m),
        prob: Number(probFn(m) || 50),
      });
    });
    saveBasket(state.basket);
    updateBasketBadge();
    toast(`${title} Senaryo Sepetine yüklendi!`);
    state.view = "basket";
    syncSidebarActive();
    renderBasket();
  };

  const cSafe = document.querySelector("#combo-safe");
  if (cSafe) cSafe.onclick = () => applyCombo(
    [...items].sort((a, b) => (b.lead - b.surpriseRisk * 0.3) - (a.lead - a.surpriseRisk * 0.3)).slice(0, 3),
    (m) => `Ana Tahmin: ${m.pick}`,
    (m) => m.lead,
    "En Net 3'lü"
  );
  const cGoals = document.querySelector("#combo-goals");
  if (cGoals) cGoals.onclick = () => isBball
    ? applyCombo(
        [...items].sort((a, b) => Number(b.totalPoints || 0) - Number(a.totalPoints || 0)).slice(0, 3),
        (m) => (m.lines && m.lines[0] ? m.lines[0].label : "Üst"),
        (m) => m.over15,
        "En Yüksek Tempolu 3'lü"
      )
    : applyCombo(
        [...items].sort((a, b) => b.over25 - a.over25).slice(0, 3),
        () => "2.5 Üst",
        (m) => m.over25,
        "Bol Gollü 3'lü"
      );
  const cBtts = document.querySelector("#combo-btts");
  if (cBtts) cBtts.onclick = () => applyCombo(
    [...items].sort((a, b) => b.btts - a.btts).slice(0, 3),
    () => "KG Var",
    (m) => m.btts,
    "KG Var 3'lü"
  );
  const cSurp = document.querySelector("#combo-surp");
  if (cSurp) cSurp.onclick = () => applyCombo(
    [...items].sort((a, b) => b.surpriseRisk - a.surpriseRisk).slice(0, 2),
    (m) => m.surpriseLabel,
    (m) => Math.max(20, 100 - m.lead),
    "Sürpriz 2'li"
  );

  main.querySelectorAll("[data-gcat]").forEach((btn) => {
    btn.onclick = () => {
      const cat = cats.find((c) => c.key === btn.dataset.gcat);
      if (!cat) return;
      state.groupCat = cat.key;
      state.groupMin = cat.defaultMin;
      renderPrematchGroups();
    };
  });

  const slider = document.querySelector("#grp-min-slider");
  if (slider) {
    slider.oninput = () => {
      state.groupMin = Number(slider.value);
      const lbl = document.querySelector("#grp-min-lbl");
      if (lbl) lbl.textContent = `${state.groupMin}${activeCat.unit}`;
    };
    slider.onchange = () => renderPrematchGroups();
  }

  main.querySelectorAll("[data-gopen]").forEach((btn) => {
    btn.onclick = () => {
      const m = matched[Number(btn.dataset.gopen)];
      if (m) openMatch(m.league, m.id);
    };
  });

  main.querySelectorAll("[data-gadd]").forEach((btn) => {
    btn.onclick = () => {
      const m = matched[Number(btn.dataset.gadd)];
      if (!m) return;
      const probVal = activeCat.unit === "%" ? Number(activeCat.val(m) || 50) : Number(m.lead || 50);
      addToBasket({
        eventId: m.id,
        league: m.league,
        leagueName: m.leagueName,
        match: `${m.home} – ${m.away}`,
        label: activeCat.key === "surprise" ? m.surpriseLabel : activeCat.label,
        prob: probVal,
      });
    };
  });

  const addTopBtn = document.querySelector("#grp-add-top");
  if (addTopBtn) {
    addTopBtn.onclick = () => {
      matched.slice(0, 5).forEach((m) => {
        const probVal = activeCat.unit === "%" ? Number(activeCat.val(m) || 50) : Number(m.lead || 50);
        addToBasket({
          eventId: m.id,
          league: m.league,
          leagueName: m.leagueName,
          match: `${m.home} – ${m.away}`,
          label: activeCat.key === "surprise" ? m.surpriseLabel : activeCat.label,
          prob: probVal,
        });
      });
      toast(`İlk ${Math.min(5, matched.length)} maç Senaryo Sepetine eklendi!`);
    };
  }

  const copyBtn = document.querySelector("#grp-copy");
  if (copyBtn) {
    copyBtn.onclick = () => {
      const lines = [`MacAnaliz — ${activeCat.label} (>= ${state.groupMin}${activeCat.unit}) | ${data.date}`, ""];
      matched.forEach((m, i) => {
        const val = Number(activeCat.val(m) || 0);
        lines.push(`${i + 1}. ${m.clock} | ${m.home} - ${m.away} (${m.leagueName}) → ${activeCat.label}: ${val}${activeCat.unit} | Skor: ${m.score}`);
      });
      copyText(lines.join("\n"));
    };
  }
}


// ==========================================
// v15: MOMENTUM, OYUNCU LİDERLERİ, H2H & 7 GÜNLÜK TAKVİM
// ==========================================
function momentumCard(mom, homeName, awayName) {
  return `
    <section class="card" style="margin-bottom:14px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h2 style="margin:0">⚡ Canlı Maç Momentum / Baskı Akışı</h2>
        <span class="t10-tag">${esc(mom.label)}</span>
      </div>
      <div class="stat-labels" style="margin-top:8px">
        <strong>${esc(homeName)} (%${mom.home})</strong>
        <strong>(%${mom.away}) ${esc(awayName)}</strong>
      </div>
      <div class="momentum-bar">
        <div class="mom-home" style="width:${mom.home}%"></div>
        <div class="mom-away" style="width:${mom.away}%"></div>
      </div>
    </section>
  `;
}

function leadersCard(leaders, homeName, awayName) {
  const col = (title, list) => `
    <div style="background:var(--panel-2);border:1px solid var(--line);border-radius:10px;padding:10px 12px">
      <strong style="font-size:14px;color:var(--accent)">${esc(title)}</strong>
      ${list && list.length ? list.map((p) => `
        <div class="leader-row">
          <span>${esc(p.name)} <small class="muted">(${esc(p.category)})</small></span>
          <strong>${esc(p.value)}</strong>
        </div>
      `).join("") : `<p class="muted" style="font-size:13px;margin:6px 0 0">Lider verisi yok.</p>`}
    </div>
  `;
  return `
    <section class="card" style="margin-bottom:14px">
      <h2>🌟 Öne Çıkan Oyuncular (Skor & Form Liderleri)</h2>
      <div class="leaders-grid">
        ${col(homeName, leaders.home)}
        ${col(awayName, leaders.away)}
      </div>
    </section>
  `;
}

function h2hCard(rows) {
  return `
    <section class="card" style="margin-bottom:14px">
      <h2>🤝 Kafa Kafaya (H2H) Geçmiş Maçlar</h2>
      <div style="overflow-x:auto">
        <table class="hist-table">
          <thead><tr><th>Tarih</th><th>Ev Sahibi</th><th>Skor</th><th>Deplasman</th><th>Organizasyon</th></tr></thead>
          <tbody>
            ${rows.map((r) => `
              <tr>
                <td class="muted">${esc(r.date || "—")}</td>
                <td><strong>${esc(r.home)}</strong></td>
                <td><strong style="color:var(--accent)">${esc(r.score)}</strong></td>
                <td><strong>${esc(r.away)}</strong></td>
                <td class="muted">${esc(r.league || "—")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

async function loadWeekCalendar(forceRefresh = false) {
  pushNav({ view: "week", sport: state.sport, league: state.league, date: state.date });
  main.innerHTML = `<p class="muted">📅 Önümüzdeki 7 günün fikstürü yükleniyor…</p>`;
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const data = await getJson(`/api/week?league=${encodeURIComponent(state.league)}&date=${state.date}${ref}`);
    const days = data.days || [];
    main.innerHTML = `
      <div class="topbar-actions">
        <button type="button" id="wk-back">← Maç Listesi</button>
        <button type="button" id="wk-ref">↻ Yenile</button>
        <strong style="font-size:20px">📅 7 Günlük Fikstür Takvimi</strong>
      </div>
      ${days.map((d) => `
        <section class="week-day-card">
          <div class="week-day-head">
            <strong style="color:var(--accent)">${esc(d.label)}</strong>
            <span class="muted">${d.count} maç</span>
          </div>
          ${d.matches && d.matches.length ? d.matches.map((m) => `
            <button type="button" class="hl-item" data-wk-league="${esc(m.league)}" data-wk-id="${esc(m.id)}" style="margin-bottom:6px">
              <div class="hl-top">
                <span>${esc(m.leagueName)}</span>
                <span>${esc(m.clock || "—")} ${m.status === "in" ? "· 🔴 Canlı" : m.status === "post" ? "· MS" : ""}</span>
              </div>
              <div class="hl-teams" style="margin:0">${esc(m.home.name)} – ${esc(m.away.name)}</div>
            </button>
          `).join("") : `<p class="muted" style="margin:0;font-size:13px">Bu gün maç görünmüyor.</p>`}
        </section>
      `).join("")}
    `;
    document.querySelector("#wk-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
    document.querySelector("#wk-ref").onclick = () => loadWeekCalendar(true);
    main.querySelectorAll("[data-wk-id]").forEach((btn) => {
      btn.onclick = () => openMatch(btn.dataset.wkLeague, btn.dataset.wkId);
    });
  } catch (err) {
    main.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  }
}


// ==========================================
// v16: İY/MS MATRİSİ, DAKİKA GOL DAĞILIMI, WHAT-IF & KIYASLAYICI
// ==========================================
function htftCard(htft, top3) {
  if (!htft) return "";
  const order = ["1/1", "X/1", "2/1", "1/X", "X/X", "2/X", "1/2", "X/2", "2/2"];
  const topCode = top3 && top3[0] ? top3[0].code : "";
  return `
    <article class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <h2 style="margin:0">🎯 İlk Yarı / Maç Sonucu (İY/MS)</h2>
        ${topCode ? `<span class="t10-tag">En Olası: ${esc(topCode)} (%${htft[topCode]})</span>` : ""}
      </div>
      <div class="htft-grid">
        ${order.map((code) => {
          const val = Number(htft[code] || 0);
          return `
            <div class="htft-cell ${code === topCode ? "top-pick" : ""}">
              <span>İY/MS ${code}</span>
              <b>%${val.toFixed(1)}</b>
              <button type="button" class="add-mini" data-basket-pick="İY/MS ${code}" data-basket-prob="${val.toFixed(1)}">＋ Sepet</button>
            </div>
          `;
        }).join("")}
      </div>
    </article>
  `;
}

function goalTimingCard(gt) {
  if (!gt || !gt.windows) return "";
  const maxP = Math.max(10, ...gt.windows.map((w) => w.prob));
  return `
    <article class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <h2 style="margin:0">⏱️ Dakika Aralığı Gol Olasılığı</h2>
        <span class="t10-tag">En Sıcak: ${esc(gt.peak)} (%${gt.peakProb})</span>
      </div>
      <div class="timing-bars">
        ${gt.windows.map((w) => {
          const hPct = Math.max(12, Math.round((w.prob / maxP) * 100));
          const isPeak = w.window === gt.peak;
          return `
            <div class="t-col ${isPeak ? "peak" : ""}">
              <span class="t-val">%${w.prob}</span>
              <div class="t-bar-wrap" title="${esc(w.window)}: %${w.prob} (xG ${w.xg})">
                <div class="t-bar-fill" style="height:${hPct}%"></div>
              </div>
              <span class="t-lbl">${esc(w.window)}</span>
            </div>
          `;
        }).join("")}
      </div>
    </article>
  `;
}

function poissonProb(lam, k) {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return (Math.exp(-lam) * Math.pow(lam, k)) / f;
}

function calcQuickScenario(hx, ax, startH = 0, startA = 0) {
  let hw = 0, dr = 0, aw = 0, o25 = 0, btts = 0;
  let bestScore = `${startH}-${startA}`, bestP = -1;
  for (let h = 0; h <= 6; h++) {
    const ph = poissonProb(hx, h);
    for (let a = 0; a <= 6; a++) {
      const p = ph * poissonProb(ax, a);
      const fh = startH + h;
      const fa = startA + a;
      if (fh > fa) hw += p;
      else if (fa > fh) aw += p;
      else dr += p;
      if (fh + fa >= 3) o25 += p;
      if (fh >= 1 && fa >= 1) btts += p;
      if (p > bestP) { bestP = p; bestScore = `${fh}-${fa}`; }
    }
  }
  const tot = hw + dr + aw || 1;
  return {
    home: +(hw * 100 / tot).toFixed(1),
    draw: +(dr * 100 / tot).toFixed(1),
    away: +(aw * 100 / tot).toFixed(1),
    over25: +(o25 * 100).toFixed(1),
    btts: +(btts * 100).toFixed(1),
    score: bestScore,
  };
}

function whatIfCard(data) {
  const hs = data.home.short || "Ev";
  const as = data.away.short || "Dep";
  return `
    <section class="card whatif-card">
      <h2>🧪 "Ne Olursa?" İnteraktif Senaryo Testi</h2>
      <p class="muted" style="margin:0;font-size:13px">Maç içinde kritik bir olay yaşanırsa olasılıklar nasıl değişir? Bir senaryo seç:</p>
      <div class="whatif-btns">
        <button type="button" class="chip active" data-wi="normal">Normal Akış</button>
        <button type="button" class="chip" data-wi="red_h">🟥 ${esc(hs)} Kırmızı Kart</button>
        <button type="button" class="chip" data-wi="red_a">🟥 ${esc(as)} Kırmızı Kart</button>
        <button type="button" class="chip" data-wi="early_h">⚽ ${esc(hs)} Erken Gol (1-0)</button>
        <button type="button" class="chip" data-wi="early_a">⚽ ${esc(as)} Erken Gol (0-1)</button>
        <button type="button" class="chip" data-wi="storm">⛈️ Şiddetli Fırtına</button>
      </div>
      <div id="whatif-out" class="whatif-result"></div>
    </section>
  `;
}

function bindWhatIf(data) {
  const out = document.querySelector("#whatif-out");
  if (!out) return;
  const baseHx = Number(data.prediction.homeXg || 1.3);
  const baseAx = Number(data.prediction.awayXg || 1.1);
  const base = calcQuickScenario(baseHx, baseAx);

  const renderScenario = (mode) => {
    let cur = base;
    if (mode === "red_h") cur = calcQuickScenario(baseHx * 0.66, baseAx * 1.30);
    else if (mode === "red_a") cur = calcQuickScenario(baseHx * 1.30, baseAx * 0.66);
    else if (mode === "early_h") cur = calcQuickScenario(baseHx * 0.80, baseAx * 0.88, 1, 0);
    else if (mode === "early_a") cur = calcQuickScenario(baseHx * 0.88, baseAx * 0.80, 0, 1);
    else if (mode === "storm") cur = calcQuickScenario(baseHx * 0.78, baseAx * 0.78);

    const delta = (v, b) => {
      const d = +(v - b).toFixed(1);
      if (Math.abs(d) < 0.2) return `<span class="wi-delta muted">değişim yok</span>`;
      return `<span class="wi-delta ${d > 0 ? "up" : "down"}">${d > 0 ? "▲ +" : "▼ "}${d}%</span>`;
    };

    out.innerHTML = `
      <div class="wi-box"><span>Ev Kazanır (1)</span><b>%${cur.home}</b>${delta(cur.home, base.home)}</div>
      <div class="wi-box"><span>Beraberlik (X)</span><b>%${cur.draw}</b>${delta(cur.draw, base.draw)}</div>
      <div class="wi-box"><span>Deplasman (2)</span><b>%${cur.away}</b>${delta(cur.away, base.away)}</div>
      <div class="wi-box"><span>2.5 Üst</span><b>%${cur.over25}</b>${delta(cur.over25, base.over25)}</div>
      <div class="wi-box"><span>En Olası Skor</span><b>${esc(cur.score)}</b><span class="wi-delta muted">KG %${cur.btts}</span></div>
    `;
  };

  renderScenario("normal");
  main.querySelectorAll("[data-wi]").forEach((btn) => {
    btn.onclick = () => {
      main.querySelectorAll("[data-wi]").forEach((b) => b.classList.toggle("active", b === btn));
      renderScenario(btn.dataset.wi);
    };
  });
}

function renderComparator() {
  const slots = state.compareSlots || [];
  let verdict = "";
  if (slots.length === 2) {
    const scoreOf = (d) => {
      const p = d.prediction;
      const lead = Math.max(p.home, p.draw, p.away);
      const risk = (d.surprise && d.surprise.risk) || 50;
      const dq = (d.dataQuality && d.dataQuality.score) || 70;
      return +(lead * 0.55 + (100 - risk) * 0.30 + dq * 0.15).toFixed(1);
    };
    const s0 = scoreOf(slots[0]);
    const s1 = scoreOf(slots[1]);
    const win = s0 >= s1 ? slots[0] : slots[1];
    verdict = `
      <div class="cmp-winner">
        🏆 <strong>İstatistiksel Netlik Kararı:</strong> <strong>${esc(win.home.name)} – ${esc(win.away.name)}</strong>
        (Tercih: <strong>${esc(win.prediction.pick)}</strong>, Skor: <strong>${esc(win.prediction.score)}</strong>)
        daha yüksek güven ve daha düşük sürpriz riski dengesiyle öne çıkıyor (${s0} vs ${s1} puan).
      </div>
    `;
  }

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="cmp-back">← Maç Listesi</button>
      <strong style="font-size:20px">⚖️ İki Maçı Yan Yana Kıyasla</strong>
      ${slots.length ? `<button type="button" id="cmp-clear" style="margin-left:auto;color:var(--bad)">🗑 Temizle</button>` : ""}
    </div>
    ${verdict}
    ${slots.length ? `
      <section class="cmp-grid">
        ${slots.map((d, i) => {
          const p = d.prediction;
          const lead = Math.max(p.home, p.draw, p.away);
          const s = d.surprise || {};
          return `
            <article class="card">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span class="t10-rank">Maç #${i + 1}</span>
                <span class="muted" style="font-size:12px">${esc(d.leagueName)} · ${esc(d.when)}</span>
              </div>
              <h2 style="margin:10px 0 6px;color:var(--text);font-size:18px;text-transform:none;letter-spacing:0">${esc(d.home.name)} – ${esc(d.away.name)}</h2>
              <div class="accuracy-row"><span>Ana Tahmin / Olasılık</span><b style="color:var(--accent)">${esc(p.pick)} (%${lead})</b></div>
              <div class="accuracy-row"><span>Güven Seviyesi</span><b>${esc(p.confidence)}</b></div>
              <div class="accuracy-row"><span>Tahmini Skor</span><b>${esc(p.score)}</b></div>
              <div class="accuracy-row"><span>Beklenen Gol / Sayı</span><b>${p.homeXg} – ${p.awayXg}</b></div>
              <div class="accuracy-row"><span>2.5 Üst / KG Var</span><b>%${p.over25} / %${p.btts}</b></div>
              <div class="accuracy-row"><span>Sürpriz Riski</span><b style="color:var(--warn)">${s.risk ?? "—"}/100 (${esc(s.level || "—")})</b></div>
              <div class="accuracy-row"><span>Veri Kalitesi</span><b>%${(d.dataQuality && d.dataQuality.score) || "—"}</b></div>
              <div style="margin-top:10px">
                <button type="button" class="small-btn" data-cmp-open="${i}">Tam Analizi Aç →</button>
              </div>
            </article>
          `;
        }).join("")}
      </section>
    ` : `<div class="card"><p class="muted">Kıyaslama listesi boş. Kararsız kaldığın 2 maçın analiz ekranına girip üstteki <strong>⚖️ Kıyaslamaya Al</strong> butonuna tıkla, burada yan yana karşılaştıralım.</p></div>`}
  `;

  document.querySelector("#cmp-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
  const clr = document.querySelector("#cmp-clear");
  if (clr) clr.onclick = () => { state.compareSlots = []; updateCompareBadge(); renderComparator(); };
  main.querySelectorAll("[data-cmp-open]").forEach((btn) => {
    btn.onclick = () => {
      const d = slots[Number(btn.dataset.cmpOpen)];
      if (d) openMatch(d.league, d.eventId);
    };
  });
}


// ==========================================
// v17: GELİŞMİŞ SÜRPRİZ LABORATUVARI
// ==========================================
function surpriseLabCard(s) {
  if (!s) return "";
  const levelCls = s.level === "Yüksek" ? "high" : s.level === "Düşük" ? "low" : "";
  const scenarios = s.scenarios || [];
  const triggers = s.triggers || [];
  return `
    <section class="surprise-lab ${levelCls}">
      <div class="surprise-head">
        <div>
          <h2 style="margin:0;color:var(--warn)">⚡ Sürpriz Laboratuvarı & Risk Analizi</h2>
          <span class="muted" style="font-size:13px">Favori dışındaki kontrollü, cesur ve bomba sürpriz senaryoları</span>
        </div>
        <span class="risk-pill ${levelCls}">${esc(s.level)} Risk · ${s.risk}/100</span>
      </div>

      ${s.trapAlert && s.trapAlert.active ? `<div class="trap-banner">⚠️ ${esc(s.trapAlert.text)}</div>` : ""}

      <div class="risk-gauge-wrap">
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted)">
          <span>Düşük Risk (0)</span>
          <span>Orta (50)</span>
          <span>Yüksek Sürpriz Potansiyeli (100)</span>
        </div>
        <div class="risk-gauge">
          <div class="risk-needle" style="left:${Math.max(2, Math.min(98, Number(s.risk || 20)))}%"></div>
        </div>
      </div>

      ${triggers.length ? `
        <div class="trigger-pills">
          ${triggers.map((t) => `<span class="trig-pill">${esc(t.label)} <b>+${t.impact}</b></span>`).join("")}
        </div>
      ` : ""}

      ${scenarios.length ? `
        <div class="scenarios-grid">
          ${scenarios.map((sc, idx) => `
            <div class="sc-card tier-${idx}">
              <span class="sc-tier">${esc(sc.tier)}</span>
              <span class="sc-label">${esc(sc.label)}</span>
              <div class="sc-meta">
                <span class="sc-prob">%${Number(sc.prob).toFixed(1)}</span>
                <span>Skor: <strong>${esc(sc.score)}</strong></span>
              </div>
              <button type="button" class="add-mini" data-basket-pick="${esc(sc.tier + ': ' + sc.pick)}" data-basket-prob="${Number(sc.prob).toFixed(1)}">＋ Senaryo Sepetine Ekle</button>
            </div>
          `).join("")}
        </div>
      ` : ""}

      <ul class="surprise-reasons">
        ${(s.reasons || []).map((r) => `<li>• ${esc(r)}</li>`).join("")}
      </ul>
    </section>
  `;
}


// ==========================================
// v18: ALT KONTROL ÇUBUĞU (GERİ / İLERİ & HIZLI TUŞLAR)
// ==========================================
function pushNav(entry) {
  if (state.navLock) return;
  const sig = JSON.stringify(entry);
  const current = state.navHistory[state.navIndex];
  if (current && JSON.stringify(current) === sig) {
    updateDock();
    return;
  }
  state.navHistory = state.navHistory.slice(0, state.navIndex + 1);
  state.navHistory.push(entry);
  if (state.navHistory.length > 40) {
    state.navHistory.shift();
  }
  state.navIndex = state.navHistory.length - 1;
  updateDock();
}

function updateDock() {
  if (dockBack) dockBack.disabled = state.navIndex <= 0;
  if (dockForward) dockForward.disabled = state.navIndex >= state.navHistory.length - 1;
  if (dockHome) dockHome.classList.toggle("active", state.view === "matches");
  if (dockTop10) dockTop10.classList.toggle("active", state.view === "highlights");
  if (dockSurprise) dockSurprise.classList.toggle("active", state.view === "surprises");
  if (dockGroups) dockGroups.classList.toggle("active", state.view === "groups");
  if (dockLive) dockLive.classList.toggle("active", state.view === "live");
  if (dockBasket) dockBasket.classList.toggle("active", state.view === "basket");
  if (dockKarne) dockKarne.classList.toggle("active", state.view === "history");
  if (dockStatus) {
    const lbl = VIEW_LABELS[state.view] || "MacAnaliz";
    dockStatus.textContent = `${lbl} · ${state.date}`;
  }
}

function restoreNav(entry) {
  if (!entry) return;
  state.navLock = true;
  try {
    if (entry.sport && entry.sport !== state.sport) {
      state.sport = entry.sport;
      sportSoccerBtn.classList.toggle("active", state.sport === "soccer");
      sportBasketBtn.classList.toggle("active", state.sport === "basketball");
      loadLeagues();
    }
    if (entry.league) state.league = entry.league;
    if (entry.date) {
      state.date = entry.date;
      dayInput.value = state.date;
    }
    state.view = entry.view || "matches";
    state.activeMatch = null;
    syncSidebarActive();

    if (entry.view === "analysis" && entry.matchId) {
      openMatch(entry.league, entry.matchId);
    } else if (entry.view === "team" && entry.teamId) {
      openTeamProfile(entry.league, entry.teamId);
    } else if (entry.view === "highlights") {
      loadHighlights();
    } else if (entry.view === "surprises") {
      loadSurpriseLab();
    } else if (entry.view === "groups") {
      loadPrematchGroups();
    } else if (entry.view === "live") {
      loadLiveCenter();
    } else if (entry.view === "standings") {
      loadStandings();
    } else if (entry.view === "vs") {
      renderVsStudio();
    } else if (entry.view === "basket") {
      renderBasket();
    } else if (entry.view === "compare") {
      renderComparator();
    } else if (entry.view === "week") {
      loadWeekCalendar();
    } else if (entry.view === "history") {
      openHistory();
    } else if (entry.view === "notes") {
      renderNotesAndBackup();
    } else {
      loadMatches();
    }
  } finally {
    state.navLock = false;
    updateDock();
  }
}

function navBack() {
  if (state.navIndex <= 0) return;
  state.navIndex -= 1;
  restoreNav(state.navHistory[state.navIndex]);
}

function navForward() {
  if (state.navIndex >= state.navHistory.length - 1) return;
  state.navIndex += 1;
  restoreNav(state.navHistory[state.navIndex]);
}

if (dockBack) dockBack.onclick = navBack;
if (dockForward) dockForward.onclick = navForward;
if (dockHome) dockHome.onclick = () => {
  state.activeMatch = null;
  state.view = "matches";
  pushNav({ view: "matches", sport: state.sport, league: state.league, date: state.date });
  syncSidebarActive();
  renderMatches();
  window.scrollTo({ top: 0, behavior: "smooth" });
};
if (dockTop10) dockTop10.onclick = () => hlBtn.click();
if (dockGroups) dockGroups.onclick = () => groupsBtn.click();
if (dockLive) dockLive.onclick = () => liveBtn.click();
if (dockBasket) dockBasket.onclick = () => basketBtn.click();
if (dockKarne) dockKarne.onclick = () => openHistory();
if (dockPrevDay) dockPrevDay.onclick = () => shift(-1);
if (dockToday) dockToday.onclick = () => document.querySelector("#today").click();
if (dockNextDay) dockNextDay.onclick = () => shift(1);
if (dockRefresh) dockRefresh.onclick = () => document.querySelector("#refresh").click();
if (dockTop) dockTop.onclick = () => window.scrollTo({ top: 0, behavior: "smooth" });
updateDock();


// ==========================================
// v19: ALT ÇUBUKTAN AÇILAN GÜNÜN SÜRPRİZ LABORATUVARI
// ==========================================
function openSurpriseLab() {
  state.view = "surprises";
  state.activeMatch = null;
  syncSidebarActive();
  loadSurpriseLab();
}

async function loadSurpriseLab(forceRefresh = false) {
  pushNav({ view: "surprises", sport: state.sport, league: state.league, date: state.date });
  main.innerHTML = `<p class="muted">⚡ Günün sürpriz potansiyeli yüksek maçları ve tuzak uyarıları taranıyor…</p>`;
  try {
    const ref = forceRefresh ? "&refresh=1" : "";
    const data = await getJson(`/api/highlights?league=${encodeURIComponent(state.league)}&date=${state.date}${ref}`);
    state.lastHighlights = data;
    renderSurpriseLab(data);
  } catch (err) {
    main.innerHTML = `<p class="error">${esc(err.message)}</p>`;
  }
}

function renderSurpriseLab(data) {
  const all = data.allSurprises || data.surprises || [];
  const highCount = all.filter((m) => Number(m.surpriseRisk || 0) >= 62).length;
  const trapCount = all.filter((m) => m.surprise && m.surprise.trapAlert && m.surprise.trapAlert.active).length;
  const maxRisk = all.length ? Math.max(...all.map((m) => Number(m.surpriseRisk || 0))) : 0;

  const list = all.filter((m) => {
    if (state.surpFilter === "trap") return Boolean(m.surprise && m.surprise.trapAlert && m.surprise.trapAlert.active);
    if (state.surpFilter === "high") return Number(m.surpriseRisk || 0) >= 62;
    if (state.surpFilter === "pre") return m.status === "pre";
    return true;
  }).sort((a, b) => state.surpSort === "asc"
    ? Number(a.surpriseRisk || 0) - Number(b.surpriseRisk || 0)
    : Number(b.surpriseRisk || 0) - Number(a.surpriseRisk || 0));

  main.innerHTML = `
    <div class="topbar-actions">
      <button type="button" id="sl-back">← Maç Listesi</button>
      <button type="button" id="sl-ref">↻ Yeniden Tara</button>
      <button type="button" id="sl-copy">📋 Sürprizleri Kopyala</button>
      <strong style="font-size:19px;color:var(--warn)">⚡ Günün Sürpriz Laboratuvarı</strong>
      <span class="muted" style="margin-left:auto">${data.date} · ${data.scanned} maç tarandı</span>
    </div>

    <section class="basket-summary">
      <div class="kpi"><span>Taranan Aday</span><b>${all.length}</b></div>
      <div class="kpi"><span>Yüksek Riskli (62+)</span><b style="color:var(--warn)">${highCount}</b></div>
      <div class="kpi"><span>⚠️ Tuzak Maç</span><b style="color:var(--bad)">${trapCount}</b></div>
      <div class="kpi"><span>En Yüksek Risk</span><b style="color:var(--accent)">${maxRisk}/100</b></div>
    </section>

    <div class="top10-controls">
      <button type="button" class="chip ${state.surpFilter === "all" ? "active" : ""}" data-slf="all">Tümü (${all.length})</button>
      <button type="button" class="chip ${state.surpFilter === "trap" ? "active" : ""}" data-slf="trap">⚠️ Tuzak Maçlar (${trapCount})</button>
      <button type="button" class="chip ${state.surpFilter === "high" ? "active" : ""}" data-slf="high">🔥 Yüksek Risk (${highCount})</button>
      <button type="button" class="chip ${state.surpFilter === "pre" ? "active" : ""}" data-slf="pre">Sadece Başlamamış</button>
      <button type="button" class="chip active" id="sl-sort-toggle" style="margin-left:auto">${state.surpSort === "desc" ? "⬇️ Yüksek Risk Üstte" : "⬆️ Düşük Risk Üstte"}</button>
    </div>

    ${list.length ? list.map((m, idx) => {
      const s = m.surprise || {
        level: m.surpriseLevel,
        risk: m.surpriseRisk,
        label: m.surpriseLabel,
        score: m.surpriseScore,
        triggers: [],
        scenarios: [],
        reasons: [],
      };
      const levelCls = s.level === "Yüksek" ? "high" : s.level === "Düşük" ? "low" : "";
      const triggers = s.triggers || [];
      const scenarios = s.scenarios || [];
      return `
        <section class="surprise-lab ${levelCls}">
          <div class="sl-match-head">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span class="t10-rank">#${idx + 1}</span>
                <button type="button" class="sl-open-btn" data-sl-league="${esc(m.league)}" data-sl-id="${esc(m.id)}">${esc(m.home)} – ${esc(m.away)} ↗</button>
              </div>
              <div class="t10-meta" style="margin-top:3px">${esc(m.clock || m.when)} · ${esc(m.leagueName)} · Favori: <strong>${esc(m.pick)} (%${m.lead})</strong> · Normal Skor: ${esc(m.score)}</div>
            </div>
            <span class="risk-pill ${levelCls}">${esc(s.level)} Risk · ${s.risk}/100</span>
          </div>

          ${s.trapAlert && s.trapAlert.active ? `<div class="trap-banner">⚠️ ${esc(s.trapAlert.text)}</div>` : ""}

          <div class="risk-gauge">
            <div class="risk-needle" style="left:${Math.max(2, Math.min(98, Number(s.risk || 20)))}%"></div>
          </div>

          ${triggers.length ? `
            <div class="trigger-pills">
              ${triggers.map((t) => `<span class="trig-pill">${esc(t.label)} <b>+${t.impact}</b></span>`).join("")}
            </div>
          ` : ""}

          ${scenarios.length ? `
            <div class="scenarios-grid">
              ${scenarios.map((sc, sIdx) => `
                <div class="sc-card tier-${sIdx}">
                  <span class="sc-tier">${esc(sc.tier)}</span>
                  <span class="sc-label">${esc(sc.label)}</span>
                  <div class="sc-meta">
                    <span class="sc-prob">%${Number(sc.prob).toFixed(1)}</span>
                    <span>Skor: <strong>${esc(sc.score)}</strong></span>
                  </div>
                  <button type="button" class="add-mini" data-sl-add="${idx}" data-sl-sc="${sIdx}">＋ Sepete Ekle</button>
                </div>
              `).join("")}
            </div>
          ` : ""}
        </section>
      `;
    }).join("") : `<div class="card"><p class="muted">Bu filtrede sürpriz adayı maç bulunamadı.</p></div>`}
  `;

  document.querySelector("#sl-back").onclick = () => { state.view = "matches"; syncSidebarActive(); renderMatches(); };
  document.querySelector("#sl-ref").onclick = () => loadSurpriseLab(true);
  document.querySelector("#sl-copy").onclick = () => {
    const lines = [`⚡ MacAnaliz — Günün Sürpriz Laboratuvarı (${data.date})`, ""];
    list.slice(0, 10).forEach((m, i) => {
      lines.push(`${i + 1}. ${m.clock} | ${m.home} - ${m.away} (${m.leagueName}) → Risk: ${m.surpriseRisk}/100 | ${m.surpriseLabel} | Sürpriz Skor: ${m.surpriseScore}`);
    });
    copyText(lines.join("\n"));
  };
  main.querySelectorAll("[data-slf]").forEach((btn) => {
    btn.onclick = () => {
      state.surpFilter = btn.dataset.slf;
      renderSurpriseLab(data);
    };
  });
  const sortToggle = document.querySelector("#sl-sort-toggle");
  if (sortToggle) {
    sortToggle.onclick = () => {
      state.surpSort = state.surpSort === "desc" ? "asc" : "desc";
      renderSurpriseLab(data);
    };
  }
  main.querySelectorAll("[data-sl-id]").forEach((btn) => {
    btn.onclick = () => openMatch(btn.dataset.slLeague, btn.dataset.slId);
  });
  main.querySelectorAll("[data-sl-add]").forEach((btn) => {
    btn.onclick = () => {
      const m = list[Number(btn.dataset.slAdd)];
      const sc = m && m.surprise && m.surprise.scenarios ? m.surprise.scenarios[Number(btn.dataset.slSc)] : null;
      if (!m || !sc) return;
      addToBasket({
        eventId: m.id,
        league: m.league,
        leagueName: m.leagueName,
        match: `${m.home} – ${m.away}`,
        label: `${sc.tier}: ${sc.pick}`,
        prob: Number(sc.prob || 25),
      });
    };
  });
}

if (dockSurprise) dockSurprise.onclick = openSurpriseLab;


// ==========================================
// v24: TÜRKÇE SONUÇ & FORM ÇEVİRİCİLERİ (W/D/L -> G/B/M)
// ==========================================
function trForm(str) {
  if (!str) return "";
  // Sadece W/D/L harflerinden oluşan form dizilerini (örn: WLDWW) G/B/M yap
  if (/^[WDL\-\s]+$/i.test(str.trim())) {
    return str.toUpperCase().replace(/W/g, "G").replace(/D/g, "B").replace(/L/g, "M");
  }
  return str;
}

function trResult(code) {
  const c = String(code || "").toUpperCase().trim();
  if (c === "W" || c === "G") return "G";
  if (c === "D" || c === "B") return "B";
  if (c === "L" || c === "M") return "M";
  return code || "";
}

function trResultFull(code) {
  const c = String(code || "").toUpperCase().trim();
  if (c === "W" || c === "G") return "Galibiyet";
  if (c === "D" || c === "B") return "Beraberlik";
  if (c === "L" || c === "M") return "Mağlubiyet";
  return code || "";
}

function trStatus(text) {
  if (!text) return "";
  const t = String(text).trim();
  const map = {
    "FT": "MS (Bitti)",
    "Final": "MS (Bitti)",
    "Full Time": "MS (Bitti)",
    "AET": "Uzatma Sonucu",
    "FT-Pens": "Penaltı Sonucu",
    "HT": "Devre Arası",
    "Halftime": "Devre Arası",
    "Half Time": "Devre Arası",
    "Scheduled": "Başlamadı",
    "Postponed": "Ertelendi",
    "Canceled": "İptal",
    "Suspended": "Askıya Alındı",
    "Delayed": "Gecikmeli",
  };
  return map[t] || t;
}


// ==========================================
// v28: ANDROID PWA & TELEFON BAĞLANTI MODALI
// ==========================================
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

const dockMobileBtn = document.querySelector("#dock-mobile");
if (dockMobileBtn) {
  dockMobileBtn.onclick = async () => {
    let url = window.location.origin;
    try {
      const info = await getJson("/api/network");
      if (info && info.url) url = info.url;
    } catch (_) {}

    const wrap = document.createElement("div");
    wrap.className = "mobile-modal-backdrop";
    wrap.innerHTML = `
      <div class="mobile-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <strong style="font-size:18px;color:var(--accent)">📱 Android Telefonda Tek Tıkla Aç</strong>
          <button type="button" id="mm-close" style="padding:4px 10px">✕</button>
        </div>
        <p class="muted" style="margin:0 0 8px;font-size:13px">
          Telefonun bilgisayarınla <strong>aynı Wi-Fi</strong> ağına bağlıyken Chrome'da aşağıdaki adresi aç:
        </p>
        <div class="mobile-url-box">
          <span>${esc(url)}</span>
          <button type="button" id="mm-copy" style="flex-shrink:0">Kopyala</button>
        </div>
        <ol style="margin:10px 0 0;padding-left:18px;font-size:13px;line-height:1.65;color:var(--muted)">
          <li>Adresi telefonundaki <strong>Chrome</strong> tarayıcısında aç.</li>
          <li>Sağ üstteki <strong>⋮ (üç nokta)</strong> menüsüne dokun.</li>
          <li><strong>"Ana ekrana ekle"</strong> / <strong>"Uygulamayı yükle"</strong> seçeneğine bas.</li>
        </ol>
        <p class="muted" style="margin:12px 0 0;font-size:12px">
          Artık telefonunun ana ekranında <strong>MacAnaliz</strong> ikonu olacak ve tek tıkla tam ekran uygulama gibi açılacak.
        </p>
      </div>
    `;
    document.body.appendChild(wrap);
    wrap.querySelector("#mm-close").onclick = () => wrap.remove();
    wrap.onclick = (e) => { if (e.target === wrap) wrap.remove(); };
    wrap.querySelector("#mm-copy").onclick = () => copyText(url);
  };
}

// Bristol Isaac — l'app de révision. Lit les dossiers de dossiers/, garde la progression dans ce navigateur.
import { parseFiche, parseDossier } from "./parser.js";

const themeOf = k => ({ label: (DOSSIERS.find(d => d.id === k) || {}).matiere || k, c: "var(--accent)" });
const PASS = 0.8;      // part de bonnes réponses pour réussir le test final
const EXAM_MAX = 20;   // nombre de questions du test final

const TYPE_LABEL = { qcm:"Choix multiple", vf:"Vrai ou faux", estim:"Estimation", ordre:"Remets dans l’ordre", saisie:"Écris la réponse", paires:"Associe les paires" };
const INTERVALS = [0, 1, 3, 7, 16, 35];
const BOX_LABEL = ["", "Demain", "Dans 3 jours", "Dans 1 semaine", "Dans 2 semaines", "Dans 5 semaines"];

let DOSSIERS = [], ARTICLES = [];
const byId = {}, qById = {};

/* ------------------------------------------------------------------ */
/* Chargement des dossiers                                              */
async function loadContent(){
  const idx = await (await fetch(`dossiers/index.json?t=${Date.now()}`)).json();
  const v = encodeURIComponent(idx.version);
  const get = async f => { const res = await fetch(`dossiers/${f}?v=${v}`); if (!res.ok) throw new Error(`${f} : ${res.status}`); return res.text(); };
  DOSSIERS = [];
  for (const d of idx.dossiers){
    try {
      const dos = parseDossier(await get(`${d.id}/dossier.md`), d.id);
      const results = await Promise.allSettled(d.fiches.map(async f => parseFiche(await get(`${d.id}/${f}`), f)));
      results.filter(r => r.status === "rejected").forEach(r => console.warn(r.reason));
      dos.steps = results.filter(r => r.status === "fulfilled").map(r => r.value).sort((a,b) => a.num - b.num);
      if (dos.steps.length) DOSSIERS.push(dos);
    } catch(e){ console.warn(e); }
  }
  ARTICLES = DOSSIERS.flatMap(d => d.steps);
  for (const d of DOSSIERS) for (const a of d.steps){
    a.dossier = d; a.theme = d.id;
    a.id = d.id + "/" + a.id;          // l'id d'une étape n'est unique que dans son dossier
    byId[a.id] = a;
    a.cote = "Étape " + a.num;
    a.quiz.forEach((q,i) => { q.qid = a.id + "#" + i; qById[q.qid] = { q, a }; });
    const words = a.cards.map(c => c.h + " " + c.t).join(" ").split(/\s+/).length;
    a.mins = Math.max(1, Math.round(words/180));
  }
}

/* ------------------------------------------------------------------ */
/* Progression (ce navigateur uniquement)                               */
const KEY = "bristol-isaac.v1";
function fresh(){ return { v:1, done:{}, srs:{}, days:{}, exams:{}, listen:true }; }
function load(){
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.v === 1){ s.exams = s.exams || {}; if (s.listen === undefined) s.listen = true; return s; }
  } catch(e){}
  return fresh();
}
function save(){ try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} }
let S = load();

const pad = n => String(n).padStart(2,"0");
const keyOf = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => keyOf(new Date());
const addDays = (k,n) => { const [y,m,d] = k.split("-").map(Number); return keyOf(new Date(y, m-1, d+n)); };
const shortDate = k => { const [y,m,d] = k.split("-").map(Number); return new Date(y,m-1,d).toLocaleDateString("fr-BE",{day:"numeric",month:"long"}); };

function rng(seed){
  let h = 1779033703 ^ seed.length;
  for (let i=0;i<seed.length;i++){ h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h<<13 | h>>>19; }
  let a = h>>>0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a>>>15, 1|a); t = t + Math.imul(t ^ t>>>7, 61|t) ^ t; return ((t ^ t>>>14)>>>0)/4294967296; };
}
function shuffle(arr, r=Math.random){ const a = arr.slice(); for (let i=a.length-1;i>0;i--){ const j = Math.floor(r()*(i+1)); [a[i],a[j]] = [a[j],a[i]]; } return a; }

const doneToday = id => S.done[id] && S.done[id].date === today();

// Où en est un dossier : étapes faites, test final, jours avant l'interro.
function dossierState(d){
  const done = d.steps.filter(a => S.done[a.id]).length, n = d.steps.length;
  const exam = S.exams[d.id] || null;
  const passed = !!exam && exam.best / exam.total >= PASS;
  return { done, n, all: done === n, exam, passed, finished: done === n && passed };
}
function daysLeft(d){
  if (!d.interro) return null;
  const [y,m,j] = d.interro.split("-").map(Number), now = new Date();
  return Math.round((new Date(y, m-1, j) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}
// Test final : EXAM_MAX questions de tout le dossier, en majorité des questions « fluo ».
function examItems(d){
  const all = d.steps.flatMap(a => a.quiz.map(q => ({ q, a })));
  const fluo = shuffle(all.filter(x => x.q.fluo)), rest = shuffle(all.filter(x => !x.q.fluo));
  // Environ deux tiers de fluo, le reste pris ailleurs dans le dossier.
  const nFluo = Math.min(fluo.length, Math.max(Math.round(EXAM_MAX * 0.7), EXAM_MAX - rest.length));
  return shuffle(fluo.slice(0, nFluo).concat(rest).slice(0, EXAM_MAX));
}

function dueList(){ const t = today(); return Object.keys(S.srs).filter(q => qById[q] && S.srs[q].due <= t); }
function day(){ const t = today(); return S.days[t] || (S.days[t] = { articles:0, answered:0, correct:0 }); }
const active = k => S.days[k] && (S.days[k].articles > 0 || S.days[k].answered > 0);
function streak(){ let k = today(); if (!active(k)) k = addDays(k,-1); let n = 0; while (active(k)){ n++; k = addDays(k,-1); } return n; }
function schedule(qid, ok){
  const r = S.srs[qid];
  const box = !r ? (ok ? 2 : 1) : (ok ? Math.min(r.box + 1, 5) : 1);
  S.srs[qid] = { box, due: addDays(today(), INTERVALS[box]) };
}

/* ------------------------------------------------------------------ */
/* Vues                                                                 */
const view = document.getElementById("view");
const ov = document.getElementById("overlay");
let tab = "today", openDossier = null, confirmReset = false, loaded = false, loadError = "";
// Dans une étape de parcours, `texte` est dans la langue apprise : on peut le toucher pour l'entendre.
const T = (s, a) => a && a.lang ? s.replace(/`([^`]+)`/g, (_, x) => `<button class="tl" data-action="say" data-lang="${a.lang}" lang="${a.lang}">${x}</button>`) : s;
// Même chose à l'intérieur d'un bouton, où l'on ne peut pas mettre un autre bouton.
const Tp = (s, a) => a && a.lang ? s.replace(/`([^`]+)`/g, `<span class="tlp" lang="${a.lang}">$1</span>`) : s;
const md = (s, a) => s.split(/\n\n+/).map(p => "<p>" + T(p.replace(/\*\*(.+?)\*\*/g, "<mark>$1</mark>").replace(/\*(.+?)\*/g, "<em>$1</em>"), a) + "</p>").join("");
const chip = th => `<span class="chip" style="--c:${themeOf(th).c}"><i></i>${themeOf(th).label}</span>`;

function fiche(a, isNext){
  const d = S.done[a.id];
  const status = d ? `<span class="status ok">Fait · quiz ${d.score}/${d.total}</span>`
                   : `<span class="status">${isNext ? "À faire maintenant · " : ""}≈ ${a.mins} min + quiz</span>`;
  return `<button class="fiche ${d ? "is-done" : ""} ${isNext ? "is-next" : ""}" data-action="open" data-id="${a.id}">
    <span class="meta"><span>${a.cote}</span><span>${a.cards.length} cartes · ${a.quiz.length} questions</span></span>
    <h3>${a.title}</h3>
    <p>${a.kicker}</p>
    ${status}
  </button>`;
}

function renderChrome(){
  const s = streak();
  document.getElementById("streak").textContent = s ? `${s} jour${s>1?"s":""} d’affilée` : "Série : 0 jour";
  const due = dueList().length, b = document.getElementById("badge");
  b.hidden = !due; b.textContent = due;
  document.querySelectorAll(".tab").forEach(t => { if (t.dataset.tab === tab) t.setAttribute("aria-current","page"); else t.removeAttribute("aria-current"); });
}

function interroDate(d){
  const [y,m,j] = d.interro.split("-").map(Number);
  return new Date(y, m-1, j).toLocaleDateString("fr-BE", { weekday:"long", day:"numeric", month:"long" });
}
// La liste des dossiers : un dossier par interro.
function dossierCard(d){
  const st = dossierState(d), n = daysLeft(d);
  const when = n == null ? "" : n > 1 ? `dans ${n} jours` : n === 1 ? "demain" : n === 0 ? "aujourd’hui" : "passée";
  const status = st.finished ? "Dossier terminé"
    : `${st.done} étape${st.done>1?"s":""} sur ${st.n} · test final ${st.passed ? "réussi" : st.exam ? "à refaire" : "à faire"}`;
  return `<button class="fiche ${st.finished ? "is-done" : ""}" data-action="dossier" data-d="${d.id}">
    <span class="meta"><span>${d.matiere}</span><span>${when}</span></span>
    <h3>${d.interro ? `Interro du ${interroDate(d)}` : d.title}</h3>
    <p>${d.interro ? d.title + ". " : ""}${d.intro}</p>
    <span class="dosebar">${d.steps.map(a => `<span class="${S.done[a.id]?"on":""}"></span>`).join("")}<span class="${st.passed?"on":""}"></span></span>
    <span class="status ${st.finished ? "ok" : ""}">${status}</span>
  </button>`;
}
// Matière à voir : chaque partie du cours, cochée quand ses étapes sont faites.
function programmeHtml(d){
  if (!d.programme.length) return "";
  return `<h2 class="section-h">Matière à voir</h2>
    <ul class="soon prog">${d.programme.map(p => {
      const steps = d.steps.filter(a => a.num >= p.from && a.num <= p.to);
      const ok = steps.length > 0 && steps.every(a => S.done[a.id]);
      const etapes = p.from ? (p.to > p.from ? `étapes ${p.from} à ${p.to}` : `étape ${p.from}`) : "";
      return `<li class="${ok ? "ok" : ""}"><span>${ok ? "✓ " : ""}${p.t}</span><span>${[p.pages, etapes].filter(Boolean).join(" · ")}</span></li>`;
    }).join("")}</ul>`;
}

function dossierHtml(d){
  const st = dossierState(d), left = st.n - st.done, dl = daysLeft(d);
  const doneT = d.steps.filter(a => doneToday(a.id)).length;
  let lede;
  if (st.finished) lede = "Dossier terminé. Reviens faire les révisions pour que ça tienne jusqu’à l’interro.";
  else if (st.all) lede = st.exam ? `Toutes les étapes sont faites. Il reste à réussir le test final (${Math.round(PASS*100)} % de bonnes réponses).` : "Toutes les étapes sont faites. Il reste le test final.";
  else {
    lede = `${left} étape${left>1?"s":""} à faire, puis le test final.`;
    if (dl != null && dl >= 1){
      const goal = Math.ceil((left + doneT) / dl);
      lede += doneT >= goal ? " Objectif du jour atteint." : ` Objectif du jour : ${goal} étape${goal>1?"s":""}${doneT ? ` (${doneT} faite${doneT>1?"s":""})` : ""}.`;
    } else if (dl === 0) lede += " L’interro est aujourd’hui : va à l’essentiel.";
  }
  const next = d.steps.find(a => !S.done[a.id]);
  const total = Math.min(EXAM_MAX, d.steps.reduce((n,a) => n + a.quiz.length, 0));
  const exam = st.exam
    ? `<span class="status ${st.passed ? "ok" : ""}">Meilleur score : ${st.exam.best}/${st.exam.total}${st.passed ? " · réussi" : " · à refaire"}</span>`
    : `<span class="status">${st.all ? "À faire maintenant" : "S’ouvre quand toutes les étapes sont faites"}</span>`;
  return `<p class="back"><button class="link" data-action="dossiers">← Tous les dossiers</button></p>
    <p class="eyebrow">${d.matiere}${d.interro ? ` · interro du ${interroDate(d)}` : ""}</p>
    <h1 class="h1">${d.title}</h1>
    <p class="lede">${lede}</p>
    <div class="dosebar" aria-label="${st.done} étapes faites sur ${st.n}">${d.steps.map(a => `<span class="${S.done[a.id]?"on":""}"></span>`).join("")}<span class="${st.passed?"on":""}"></span></div>
    ${programmeHtml(d)}
    <h2 class="section-h">Étapes</h2>
    <div class="list" style="margin-top:0">${d.steps.map(a => fiche(a, a === next)).join("")}
      <button class="fiche exam ${st.passed ? "is-done" : ""} ${st.all && !st.passed ? "is-next" : ""}" data-action="exam" data-d="${d.id}" ${st.all ? "" : "disabled"}>
        <span class="meta"><span>Test final</span><span>${total} questions</span></span>
        <h3>Prêt pour l’interro ?</h3>
        <p>Des questions de tout le dossier, surtout ce qui est au fluo dans ton cours.</p>
        ${exam}
      </button></div>`;
}

function renderToday(){
  const due = dueList().length;
  let html = "";
  if (due){
    html += `<div class="banner"><p><b>${due} question${due>1?"s":""} à réviser</b><br><span class="muted">Environ ${Math.max(1, Math.round(due*0.4))} min, pour que ça reste.</span></p>
      <button class="btn small primary" data-action="review">Réviser</button></div>`;
  }
  const d = DOSSIERS.find(x => x.id === openDossier);
  if (d) html += dossierHtml(d);
  else {
    // Les interros à venir d'abord (la plus proche en tête), puis les dossiers sans date, puis les interros passées.
    const t = today(), rank = d => !d.interro ? "1" : d.interro >= t ? "0" + d.interro : "2" + d.interro;
    const list = DOSSIERS.slice().sort((a,b) => rank(a).localeCompare(rank(b)));
    html += `<p class="eyebrow">À réviser</p><h1 class="h1">Tes dossiers</h1>
      <p class="lede">Un dossier par interro. Fais toutes les étapes, puis réussis le test final.</p>
      <div class="list">${list.map(dossierCard).join("")}</div>`;
  }
  view.innerHTML = html;
}

function boxesHtml(){
  const counts = [0,0,0,0,0,0];
  for (const q in S.srs) if (qById[q]) counts[S.srs[q].box]++;
  const max = Math.max(1, ...counts);
  return `<div class="boxes">${[1,2,3,4,5].map(b => `<div class="boxrow"><span>Boîte ${b}<br><span class="muted" style="font-size:.78rem">${BOX_LABEL[b]}</span></span><span class="bar"><i style="width:${counts[b]/max*100}%"></i></span><span class="n">${counts[b]}</span></div>`).join("")}</div>`;
}

function renderReview(){
  const due = dueList(), known = Object.keys(S.srs).filter(q => qById[q]);
  const next = known.map(q => S.srs[q].due).filter(d => d > today()).sort()[0];
  let html = `<p class="eyebrow">Boîtes de Leitner</p><h1 class="h1">Révisions</h1>`;
  if (due.length){
    html += `<p class="lede">${due.length} question${due.length>1?"s":""} arrive${due.length>1?"nt":""} à échéance. Une réponse juste envoie la question plus loin dans le temps, une erreur la ramène à demain.</p>
      <div class="row" style="margin-top:20px;justify-content:flex-start"><button class="btn primary" data-action="review">Commencer · ${due.length} question${due.length>1?"s":""}</button><button class="btn" data-action="practice">Entraînement libre</button></div>`;
  } else if (known.length){
    html += `<p class="lede">Rien à réviser aujourd’hui. Prochaine échéance : ${next ? shortDate(next) : "bientôt"}.</p>
      <div style="margin-top:20px"><button class="btn" data-action="practice">Entraînement libre · 10 questions</button></div>`;
  } else {
    html += `<p class="lede">Tes réponses aux quiz arrivent ici. Les ratées reviennent dès demain, les réussies dans trois jours, puis de plus en plus tard.</p>`;
  }
  html += `<h2 class="section-h">Ce que tu retiens</h2>${boxesHtml()}`;
  view.innerHTML = html;
}

function renderStats(){
  let answered = 0, correct = 0;
  for (const k in S.days){ answered += S.days[k].answered; correct += S.days[k].correct; }
  const read = ARTICLES.filter(a => S.done[a.id]).length;
  const s = streak();
  view.innerHTML = `<p class="eyebrow">Sur ce téléphone</p><h1 class="h1">Progrès</h1>
    <div class="tiles">
      <div class="tile"><b>${s}</b><span>jour${s>1?"s":""} d’affilée</span></div>
      <div class="tile"><b>${read}<span style="font-size:1rem;color:var(--ink-2)"> / ${ARTICLES.length}</span></b><span>étapes faites</span></div>
      <div class="tile"><b>${answered ? Math.round(correct/answered*100) : 0}%</b><span>de bonnes réponses</span></div>
      <div class="tile"><b>${dueList().length}</b><span>à réviser</span></div>
    </div>
    <h2 class="section-h">Tests finaux</h2>
    <ul class="soon">${DOSSIERS.map(d => { const st = dossierState(d); return `<li><span>${d.title}</span><span>${st.exam ? `${st.exam.best}/${st.exam.total}${st.passed ? " · réussi" : ""}` : "pas encore fait"}</span></li>`; }).join("")}</ul>
    <h2 class="section-h">Boîtes de révision</h2>${boxesHtml()}
    <h2 class="section-h">Remise à zéro</h2>
    ${confirmReset
      ? `<div class="row"><p style="margin:0;flex:1;min-width:0">Tout effacer : série, étapes et révisions ?</p><div class="row"><button class="btn small" data-action="reset-cancel">Annuler</button><button class="btn small danger" data-action="reset-yes">Tout effacer</button></div></div>`
      : `<button class="btn small" data-action="reset">Effacer ma progression</button>`}`;
}

function render(){
  if (!loaded){
    view.innerHTML = `<p class="loading">${loadError || "Chargement des dossiers…"}</p>`;
    return;
  }
  renderChrome();
  ({ today:renderToday, review:renderReview, stats:renderStats })[tab]();
}

/* ------------------------------------------------------------------ */
/* Lecture à voix haute (voix du téléphone)                             */
const canSpeak = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
// Voix préférée par langue ; la seconde sert de repli si le téléphone n'a pas la première.
const VOICE_PREF = { fr:["fr-BE","fr-FR"], nl:["nl-BE","nl-NL"], en:["en-GB","en-US"] };
const VOICES = {};
const tag = v => (v.lang || "").replace("_", "-");
function pickVoices(){
  if (!canSpeak) return;
  const all = speechSynthesis.getVoices();
  for (const k in VOICE_PREF){
    const vs = all.filter(v => tag(v).toLowerCase().startsWith(k));
    VOICES[k] = VOICE_PREF[k].map(p => vs.find(v => tag(v).toLowerCase() === p.toLowerCase())).find(Boolean) || vs[0] || null;
  }
}
if (canSpeak){ pickVoices(); speechSynthesis.addEventListener?.("voiceschanged", pickVoices); }
const plain = s => s.replace(/<[^>]+>/g, "").replace(/\*+/g, "").replace(/ · /g, ", ");
// Découpe un texte en morceaux [texte, langue] : ce qui est entre `…` est dans la langue apprise.
function partsOf(s, lang){
  if (!lang) return [[plain(s), "fr"]];
  return s.split("`").map((t,i) => [plain(t).trim(), i % 2 ? lang : "fr"]).filter(p => /[\p{L}\p{N}]/u.test(p[0]));
}
// Termine un morceau par un point s'il n'a pas déjà sa ponctuation, pour que la voix marque la pause.
const sent = s => /[.?!…:]$/.test(s.trim()) ? s.trim() : s.trim() + ".";
let speakTok = 0;
function hush(){ speakTok++; if (canSpeak) speechSynthesis.cancel(); }
function stopSpeaking(){ hush(); if (R) R.listening = false; }
// Lit les morceaux l'un après l'autre, chacun avec la voix de sa langue.
function speakParts(parts, done){
  if (!canSpeak) return;
  hush();
  const tok = speakTok; let i = 0;
  const next = () => {
    if (tok !== speakTok) return;
    if (i >= parts.length){ if (done) done(); return; }
    const [text, k] = parts[i++], v = VOICES[k];
    const u = new SpeechSynthesisUtterance(text);
    u.lang = v ? tag(v) : VOICE_PREF[k][1];
    if (v) u.voice = v;
    u.rate = k === "fr" ? 1 : .9;
    u.onend = next;
    speechSynthesis.speak(u);
  };
  next();
}
function speakCard(){
  if (!canSpeak || !R || R.i < 0) return;
  const c = R.a.cards[R.i], at = R.i, art = R.a;
  speakParts(partsOf(sent(c.h) + " " + c.t, art.lang), () => {
    if (!R || !R.listening || R.a !== art || R.i !== at) return;
    if (R.i < R.a.cards.length - 1){ R.i++; renderReader(); speakCard(); }
    // Dernière carte lue : la voix reste activée pour le quiz.
  });
}

/* ------------------------------------------------------------------ */
/* Lecteur                                                              */
let R = null, Q = null, lastFocus = null;
const closeIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
const speakerIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>`;

function showOverlay(){ if (ov.hidden){ lastFocus = document.activeElement; ov.hidden = false; document.body.style.overflow = "hidden"; } }
function hideOverlay(){ stopSpeaking(); ov.hidden = true; ov.innerHTML = ""; document.body.style.overflow = ""; R = null; Q = null; render(); if (lastFocus && lastFocus.focus) try{ lastFocus.focus(); }catch(e){} }

const hasHook = a => a.hook != null;
function openReader(id){
  const a = byId[id]; if (!a) return;
  stopSpeaking();
  R = { a, i: hasHook(a) ? -1 : 0, guess:null, listening: canSpeak && a.audio && !!S.listen };
  // Les réponses de la question à deviner sont mélangées, sinon la bonne serait toujours à la même place.
  if (hasHook(a) && a.quiz[a.hook].type === "qcm") R.order = shuffle(a.quiz[a.hook].choices.map((_,k) => k));
  Q = null; showOverlay(); renderReader();
  if (R.listening) speakReader();
}
// Lit ce qui est à l'écran dans le lecteur : la question à deviner, ou la carte.
function speakReader(){
  if (!R) return;
  if (R.i >= 0) return speakCard();
  const q = R.a.quiz[R.a.hook];
  speakParts(partsOf(sent(q.q) + " " + (q.type === "vf" ? "Vrai ou faux ?" : R.order.map(k => sent(q.choices[k])).join(" ")), R.a.lang));
}
function renderReader(){
  const { a, i } = R, n = a.cards.length, off = hasHook(a) ? 1 : 0;
  const head = `<div class="meta">${chip(a.theme)}<span>${a.cote} · ≈ ${a.mins} min</span></div><h2 class="title">${a.title}</h2>`;
  let body, nextLabel;
  if (i === -1){
    const q = a.quiz[a.hook];
    const opts = q.type === "vf" ? [["1","Vrai"],["0","Faux"]] : R.order.map(k => [String(k), Tp(q.choices[k], a)]);
    body = `${head}<p class="qtype">Devine d’abord · sans note</p><h3 class="question">${T(q.q, a)}</h3>
      <div class="choices ${q.type==="vf"?"vf":""}">${opts.map(([v,l]) => `<button class="choice ${R.guess && R.guess.v===v ? "picked" : ""}" data-action="guess" data-v="${v}">${l}</button>`).join("")}</div>
      <p class="hint">${R.guess ? "Noté. La réponse est dans la fiche." : "Deviner avant de lire aide à retenir, même si tu te trompes."}</p>`;
    nextLabel = R.guess ? "Lire la fiche" : "Passer";
  } else {
    const c = a.cards[i];
    body = `${i === 0 && !off ? head : `<p class="crumb">${a.title}</p>`}
      ${c.fig ? `<div class="fig">${c.fig}</div>` : ""}
      <h3 class="beat">${T(c.h, a)}</h3><div class="reading">${md(c.t, a)}</div>
      <p class="cardnum">${i+1} / ${n}</p>`;
    nextLabel = i === n-1 ? "Passer au quiz" : "Suivant";
  }
  const listenBtn = canSpeak && a.audio
    ? `<button class="listen" data-action="listen" aria-pressed="${R.listening}">${speakerIcon}${R.listening ? "Stop" : "Écouter"}</button>` : "";
  ov.innerHTML = `<div class="sheet">
    <div class="sheet-top"><div class="segs">${Array.from({length:n+off}, (_,k) => `<span class="${k<=i+off?"on":""}"></span>`).join("")}</div>
      ${listenBtn}
      <button class="icon-btn" data-action="close" aria-label="Fermer">${closeIcon}</button></div>
    <div class="sheet-body" id="sb"><div class="fade">${body}</div></div>
    <div class="sheet-foot">
      <button class="btn" data-action="prev" ${i === -off ? "disabled" : ""}>Précédent</button>
      <button class="btn primary" data-action="next">${nextLabel}</button>
    </div></div>`;
}

/* Quiz */
function startQuiz(items, mode, articleId, guess, dossierId){
  stopSpeaking();
  R = null;
  Q = { items, mode, articleId, guess, dossierId, i:0, ok:0, results:[], answered:false };
  showOverlay(); renderQ();
}
// Ce que la voix lit pour une question : l'énoncé, puis les réponses dans l'ordre affiché.
function quizSpeech(q){
  const list = arr => arr.map(sent).join(" ");
  let rest = "";
  if (q.type === "qcm") rest = list(Q.order.map(k => q.choices[k]));
  else if (q.type === "vf") rest = "Vrai ou faux ?";
  else if (q.type === "ordre") rest = list(Q.pool.map(k => q.items[k]));
  else if (q.type === "paires") rest = "À gauche : " + list(q.pairs.map(p => p[0])) + " À droite : " + list(Q.pm.order.map(k => q.pairs[k][1]));
  return sent(q.q) + " " + rest;
}
function speakQ(){ if (Q && canSpeak){ const it = Q.items[Q.i]; speakParts(partsOf(quizSpeech(it.q), it.a.lang)); } }
const qListenBtn = () => canSpeak ? `<button class="listen" data-action="qlisten" aria-pressed="${!!S.listen}">${speakerIcon}${S.listen ? "Stop" : "Écouter"}</button>` : "";

function renderQ(){
  const it = Q.items[Q.i], q = it.q, n = Q.items.length;
  Q.answered = false;
  ov.innerHTML = `<div class="sheet">
    <div class="sheet-top"><div class="segs">${Q.items.map((_,k) => `<span class="${k<Q.results.length ? (Q.results[k]?"ok":"ko") : ""}"></span>`).join("")}</div>
      ${qListenBtn()}
      <button class="icon-btn" data-action="close" aria-label="Fermer">${closeIcon}</button></div>
    <div class="sheet-body"><div class="fade">
      <p class="qtype">${TYPE_LABEL[q.type]} · ${Q.i+1}/${n}${q.fluo ? ` · <span class="fluo">fluo</span>` : ""}</p>
      ${Q.mode !== "article" ? `<p class="from">D’après « ${it.a.title} »</p>` : ""}
      <h2 class="question">${T(q.q, it.a)}</h2>
      <div id="qa">${answerUI(q, it.a)}</div>
      <div id="fb" aria-live="polite"></div>
    </div></div>
    <div class="sheet-foot"><button class="btn primary" data-action="qnext" hidden>${Q.i === n-1 ? "Voir le résultat" : "Question suivante"}</button></div>
  </div>`;
  if (q.type === "estim"){
    const r = document.getElementById("er"), o = document.getElementById("ev");
    r.addEventListener("input", () => { o.firstChild.nodeValue = fmt(+r.value); });
  }
  if (S.listen) speakQ();
  if (q.type === "saisie"){
    document.getElementById("si").addEventListener("keydown", e => { if (e.key === "Enter"){ e.preventDefault(); ov.querySelector('[data-action="typed"]').click(); } });
  }
}
const fmt = v => Math.abs(v) >= 10000 ? v.toLocaleString("fr-BE") : String(v);

// Compare une réponse écrite sans tenir compte des majuscules, des accents ni de la ponctuation.
const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'").replace(/[.,!?;:«»"()]/g, " ").replace(/\s+/g, " ").trim();

function answerUI(q, a){
  if (q.type === "qcm"){
    Q.order = shuffle(q.choices.map((_,k) => k));
    return `<div class="choices">${Q.order.map(k => `<button class="choice" data-action="pick" data-k="${k}">${Tp(q.choices[k], a)}</button>`).join("")}</div>`;
  }
  if (q.type === "vf"){
    return `<div class="choices vf"><button class="choice" data-action="vf" data-v="1">Vrai</button><button class="choice" data-action="vf" data-v="0">Faux</button></div>`;
  }
  if (q.type === "estim"){
    const span = q.max - q.min;
    const snap = f => q.min + Math.round(span*f/q.step)*q.step;
    let start = snap(0.5);
    if (Math.abs(start - q.answer) <= Math.max(q.tol, span*0.15)) start = q.answer > q.min + span/2 ? snap(0.2) : snap(0.8);
    return `<div class="estim"><output id="ev" for="er">${fmt(start)}<small>${q.unit}</small></output>
      <input type="range" id="er" min="${q.min}" max="${q.max}" step="${q.step}" value="${start}" aria-label="Ton estimation">
      <div class="scale"><span>${fmt(q.min)}</span><span>${fmt(q.max)}</span></div>
      <div><button class="btn primary" data-action="estim">Valider</button></div></div>`;
  }
  if (q.type === "ordre"){
    Q.pool = shuffle(q.items.map((_,k) => k));
    if (Q.pool.every((v,k) => v === k)) Q.pool.reverse();
    Q.placed = [];
    return orderUI(q, a);
  }
  if (q.type === "saisie"){
    return `<div class="typed"><input id="si" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" aria-label="Ta réponse">
      <div><button class="btn primary" data-action="typed">Valider</button></div></div>`;
  }
  if (q.type === "paires"){
    let order = shuffle(q.pairs.map((_,k) => k));
    if (order.every((v,k) => v === k)) order.reverse();
    Q.pm = { order, sel:null, done:[], err:0, bad:null };
    return pairsUI(q, a);
  }
}
function pairsUI(q, a){
  const P = Q.pm;
  const btn = (k, side) => {
    const done = P.done.includes(k);
    const cls = done ? "right" : side === "l" && P.sel === k ? "picked" : P.bad && P.bad[side] === k ? "wrong" : "";
    return `<button class="choice ${cls}" data-action="pair" data-side="${side}" data-k="${k}" ${done ? "disabled" : ""}>${Tp(q.pairs[k][side === "l" ? 0 : 1], a)}</button>`;
  };
  return `<div class="pairs"><div class="col">${q.pairs.map((_,k) => btn(k, "l")).join("")}</div><div class="col">${P.order.map(k => btn(k, "r")).join("")}</div></div>
    <p class="hint">Touche un élément à gauche, puis sa paire à droite.</p>`;
}
function orderUI(q, a){
  const rest = Q.pool.filter(k => !Q.placed.includes(k));
  return `<p class="order-label">Ton ordre (touche un élément pour le retirer)</p>
    <ol class="placed">${Q.placed.map(k => `<li><button class="choice" data-action="unplace" data-k="${k}">${Tp(q.items[k], a)}</button></li>`).join("") || `<li class="empty-slot">Touche les éléments ci-dessous, du premier au dernier.</li>`}</ol>
    ${rest.length ? `<p class="order-label">À placer</p><div class="pool">${rest.map(k => `<button class="choice" data-action="place" data-k="${k}">${Tp(q.items[k], a)}</button>`).join("")}</div>`
                  : `<div style="margin-top:14px"><button class="btn primary" data-action="ordre">Valider cet ordre</button></div>`}`;
}

function answer(ok, detail){
  if (Q.answered) return;
  Q.answered = true;
  const q = Q.items[Q.i].q, art = Q.items[Q.i].a;
  Q.results.push(ok); if (ok) Q.ok++;
  schedule(q.qid, ok);
  const d = day(); d.answered++; if (ok) d.correct++;
  save();
  document.querySelectorAll("#qa button, #qa input").forEach(b => b.disabled = true);
  const segs = ov.querySelectorAll(".segs span"); if (segs[Q.i]) segs[Q.i].className = ok ? "ok" : "ko";
  const before = Q.guess && Q.guess.qid === q.qid ? `<br><span class="hint">Avant la lecture, tu avais répondu « ${Q.guess.label} ».</span>` : "";
  document.getElementById("fb").innerHTML = `<div class="feedback ${ok?"ok":"ko"}"><strong>${ok ? "Juste." : "Pas tout à fait."}</strong>${detail ? Tp(detail, art) + " " : ""}${T(q.explain, art)}${before}</div>`;
  Q.said = (ok ? "Juste. " : "Pas tout à fait. ") + (detail ? detail.replace(/ → /g, ", puis ") + " " : "") + q.explain;
  if (S.listen) speakParts(partsOf(Q.said, art.lang));
  const nx = ov.querySelector('[data-action="qnext"]'); nx.hidden = false; nx.focus({ preventScroll:true });
  document.getElementById("fb").scrollIntoView({ block:"nearest", behavior:"smooth" });
}

function renderResult(){
  const n = Q.items.length, t = today();
  let title, body, actions, label;
  if (Q.mode === "article"){
    const a = byId[Q.articleId], d = a.dossier;
    if (!doneToday(a.id)) day().articles++;
    S.done[a.id] = { date:t, score:Q.ok, total:n }; save();
    const next = d.steps.find(x => !S.done[x.id]);
    const ratio = Q.ok / n;
    label = a.cote + " · " + a.title;
    title = ratio === 1 ? "Sans faute." : ratio >= .5 ? "Bien retenu." : "À revoir, et c’est normal.";
    body = ratio === 1
      ? "Ces questions reviendront dans trois jours pour vérifier que ça tient."
      : "Les questions ratées reviennent dès demain dans Révisions. Se tromper maintenant aide à retenir pour l’interro.";
    actions = next
      ? `<button class="btn" data-action="close">Plus tard</button><button class="btn primary" data-action="open" data-id="${next.id}">Étape suivante</button>`
      : `<button class="btn" data-action="close">Plus tard</button><button class="btn primary" data-action="exam" data-d="${d.id}">Passer le test final</button>`;
  } else if (Q.mode === "exam"){
    const d = DOSSIERS.find(x => x.id === Q.dossierId), prev = S.exams[d.id];
    const best = !prev || Q.ok / n >= prev.best / prev.total ? { best:Q.ok, total:n } : { best:prev.best, total:prev.total };
    S.exams[d.id] = { ...best, date:t, last:Q.ok, lastTotal:n }; save();
    const ok = Q.ok / n >= PASS;
    label = "Test final · " + d.title;
    title = ok ? "Dossier terminé." : "Pas encore.";
    body = ok
      ? (Q.ok === n ? "Sans faute. Tu es prêt pour l’interro." : `Réussi. Les ${n - Q.ok > 1 ? `${n - Q.ok} questions ratées reviennent` : "la question ratée revient"} demain dans Révisions : passe les revoir avant l’interro.`)
      : `Il faut ${Math.ceil(PASS*n)} bonnes réponses sur ${n}. Les questions ratées sont dans Révisions dès demain. Relis les étapes qui coincent, puis réessaie.`;
    actions = ok ? `<button class="btn primary" data-action="close">Terminer</button>`
                 : `<button class="btn" data-action="close">Plus tard</button><button class="btn primary" data-action="exam" data-d="${d.id}">Réessayer</button>`;
  } else {
    label = "Révisions";
    title = "Révision terminée.";
    body = Q.ok === n ? "Tout est juste. Ces questions repartent plus loin dans le temps." : `${n - Q.ok} question${n-Q.ok>1?"s":""} revien${n-Q.ok>1?"nent":"t"} demain. Les autres repartent plus loin dans le temps.`;
    actions = `<button class="btn primary" data-action="close">Terminer</button>`;
  }
  ov.innerHTML = `<div class="sheet">
    <div class="sheet-top"><div class="segs">${Q.results.map(r => `<span class="${r?"ok":"ko"}"></span>`).join("")}</div>
      <button class="icon-btn" data-action="close" aria-label="Fermer">${closeIcon}</button></div>
    <div class="sheet-body"><div class="result fade">
      <p class="qtype">${label}</p>
      <div class="score">${Q.ok}<small> / ${n}</small></div>
      <h2 class="title" style="margin:0">${title}</h2>
      <p>${body}</p>
    </div></div>
    <div class="sheet-foot">${actions}</div></div>`;
  Q = null;
  const p = ov.querySelector(".sheet-foot .primary"); if (p) p.focus({ preventScroll:true });
}

/* ------------------------------------------------------------------ */
document.addEventListener("click", e => {
  const el = e.target.closest("[data-action]"); if (!el || el.disabled) return;
  const act = el.dataset.action;
  switch (act){
    case "dossier": openDossier = el.dataset.d; render(); window.scrollTo(0,0); break;
    case "dossiers": openDossier = null; render(); window.scrollTo(0,0); break;
    case "tab": tab = el.dataset.tab; confirmReset = false; if (tab === "today") openDossier = null; if (!ov.hidden) hideOverlay(); else render(); window.scrollTo(0,0); break;
    case "open": openReader(el.dataset.id); break;
    case "close": hideOverlay(); break;
    case "prev": if (R && R.i > (hasHook(R.a) ? -1 : 0)){ hush(); R.i--; renderReader(); if (R.listening) speakReader(); } break;
    case "next":
      if (!R) break;
      if (R.i < R.a.cards.length - 1){ const keep = R.listening; hush(); R.i++; R.listening = keep; renderReader(); document.getElementById("sb").scrollTop = 0; if (keep) speakCard(); }
      else { const a = R.a, g = R.guess ? { qid: a.quiz[a.hook].qid, label: R.guess.label } : null; startQuiz(a.quiz.map(q => ({ q, a })), "article", a.id, g); }
      break;
    case "guess": if (R){ R.guess = { v: el.dataset.v, label: el.textContent }; renderReader(); } break;
    case "listen":
      if (!R) break;
      if (R.listening){ stopSpeaking(); renderReader(); }
      else { R.listening = true; renderReader(); speakReader(); }
      S.listen = R.listening; save();
      break;
    case "pick": {
      const q = Q.items[Q.i].q, k = +el.dataset.k, ok = k === q.answer;
      document.querySelectorAll('#qa [data-action="pick"]').forEach(b => { if (+b.dataset.k === q.answer) b.classList.add("right"); });
      if (!ok) el.classList.add("wrong");
      answer(ok, ok ? "" : `Réponse : ${q.choices[q.answer]}.`);
      break; }
    case "vf": {
      const q = Q.items[Q.i].q, v = el.dataset.v === "1", ok = v === q.answer;
      document.querySelectorAll('#qa [data-action="vf"]').forEach(b => { if ((b.dataset.v === "1") === q.answer) b.classList.add("right"); });
      if (!ok) el.classList.add("wrong");
      answer(ok, ok ? "" : `C’est ${q.answer ? "vrai" : "faux"}.`);
      break; }
    case "estim": {
      const q = Q.items[Q.i].q, v = +document.getElementById("er").value, ok = Math.abs(v - q.answer) <= q.tol;
      answer(ok, `Réponse : ${fmt(q.answer)}${q.unit ? " " + q.unit : ""}. Tu as dit ${fmt(v)}.`);
      break; }
    case "place": case "unplace": {
      const q = Q.items[Q.i].q, k = +el.dataset.k;
      if (act === "place") Q.placed.push(k); else Q.placed = Q.placed.filter(x => x !== k);
      document.getElementById("qa").innerHTML = orderUI(q, Q.items[Q.i].a);
      break; }
    case "say": {
      if (R && R.listening){ R.listening = false; const b = ov.querySelector(".listen"); if (b){ b.setAttribute("aria-pressed", "false"); b.lastChild.nodeValue = "Écouter"; } }
      speakParts([[el.textContent, el.dataset.lang]]);
      break; }
    case "typed": {
      const q = Q.items[Q.i].q, raw = document.getElementById("si").value;
      if (!raw.trim()) break;
      const ok = q.answers.some(a => norm(a) === norm(raw));
      answer(ok, ok ? "" : `Réponse : <span class="tlp">${q.answers[0]}</span>.`);
      break; }
    case "pair": {
      const it = Q.items[Q.i], q = it.q, P = Q.pm, k = +el.dataset.k;
      P.bad = null;
      if (el.dataset.side === "l") P.sel = P.sel === k ? null : k;
      else if (P.sel != null){
        if (P.sel === k) P.done.push(k); else { P.err++; P.bad = { l:P.sel, r:k }; }
        P.sel = null;
      }
      document.getElementById("qa").innerHTML = pairsUI(q, it.a);
      if (P.done.length === q.pairs.length) answer(P.err === 0, P.err ? `${P.err} essai${P.err>1?"s":""} raté${P.err>1?"s":""}.` : "");
      break; }
    case "ordre": {
      const q = Q.items[Q.i].q, ok = Q.placed.every((k,i) => k === i);
      document.querySelectorAll('#qa .placed .choice').forEach((b,i) => b.classList.add(+b.dataset.k === i ? "right" : "wrong"));
      answer(ok, ok ? "" : `Le bon ordre : ${q.items.join(" → ")}.`);
      break; }
    case "qnext": hush(); Q.i++; if (Q.i >= Q.items.length) renderResult(); else renderQ(); break;
    case "qlisten":
      if (!Q) break;
      S.listen = !S.listen; save();
      el.setAttribute("aria-pressed", String(S.listen)); el.lastChild.nodeValue = S.listen ? "Stop" : "Écouter";
      if (!S.listen) hush();
      else if (Q.answered) speakParts(partsOf(Q.said, Q.items[Q.i].a.lang));
      else speakQ();
      break;
    case "review": {
      const items = shuffle(dueList()).slice(0, 12).map(id => qById[id]);
      if (items.length) startQuiz(items, "review");
      break; }
    case "practice": {
      const items = shuffle(Object.keys(S.srs).filter(q => qById[q])).slice(0, 10).map(id => qById[id]);
      if (items.length) startQuiz(items, "practice");
      break; }
    case "exam": {
      const d = DOSSIERS.find(x => x.id === el.dataset.d);
      if (d && dossierState(d).all) startQuiz(examItems(d), "exam", null, null, d.id);
      break; }
    case "reset": confirmReset = true; render(); break;
    case "reset-cancel": confirmReset = false; render(); break;
    case "reset-yes": S = fresh(); save(); confirmReset = false; render(); break;
  }
});

document.addEventListener("keydown", e => {
  if (ov.hidden) return;
  if (e.key === "Escape") hideOverlay();
  else if (R && e.key === "ArrowRight") ov.querySelector('[data-action="next"]').click();
  else if (R && e.key === "ArrowLeft") ov.querySelector('[data-action="prev"]').click();
});

// Au retour dans l'app (le lendemain, par exemple), on recalcule la journée.
document.addEventListener("visibilitychange", () => { if (!document.hidden && loaded && ov.hidden) render(); });

render();
loadContent()
  .then(() => { loaded = true; if (!ARTICLES.length) { loaded = false; loadError = "Aucun dossier lisible pour l’instant."; } render(); })
  .catch(err => { console.error(err); loadError = "Impossible de charger les dossiers. Vérifie la connexion, puis rouvre l’app."; render(); });

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(e => console.warn("SW", e));

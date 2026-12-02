// Lecture d'une fiche Markdown (format décrit dans README.md).
// Utilisé par l'app (navigateur) et par scripts/build-index.mjs (vérification avant publication).

export const THEME_CODES = {
  musique: "MUS", cerveau: "CER", histoire: "HIS", tech: "TEC",
  nature: "NAT", psycho: "PSY", langue: "LAN", belgique: "BEL",
  maison: "MAI", enfants: "ENF", sciences: "SCI", culture: "CUL",
  neerlandais: "NED", anglais: "ENG",
};

// Langues des parcours : code écrit dans l’en-tête (« langue: nl ») → nom.
export const LANGS = { nl: "néerlandais", en: "anglais" };

export function parseFiche(text, file = "fiche") {
  const src = text.replace(/\r\n/g, "\n");
  const m = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file} : l’en-tête entre deux lignes --- est manquant`);

  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }

  const errors = [];
  for (const k of ["id", "titre"]) if (!meta[k]) errors.push(`champ « ${k} » manquant`);
  if (meta.langue && !LANGS[meta.langue]) errors.push(`langue « ${meta.langue} » inconnue (${Object.keys(LANGS).join(", ")})`);
  if (meta.langue && !(+meta.num > 0)) errors.push("une étape de parcours a besoin d’un « num » (son rang)");

  const [body, quizPart = ""] = m[2].split(/^# Quiz[ \t]*$/m);

  const cards = body.split(/^## /m).slice(1).map(sec => {
    const [h, ...rest] = sec.split("\n");
    const lines = rest.join("\n").trim().split("\n");
    const isFig = l => l.trim().startsWith("<svg");
    const fig = lines.filter(isFig).join("");
    return { h: h.trim(), t: lines.filter(l => !isFig(l)).join("\n").trim(), ...(fig ? { fig } : {}) };
  });
  if (!cards.length) errors.push("aucune carte (titres « ## »)");

  const quiz = [];
  let hook = null;
  quizPart.split(/^\? /m).slice(1).forEach((blk, n) => {
    const lines = blk.split("\n").map(l => l.trim()).filter(Boolean);
    let q = lines[0];
    // Étiquettes en fin de question : {devine} (posée avant la lecture) et {fluo} (à connaître par cœur).
    const isHook = /\{devine\}/.test(q), isFluo = /\{fluo\}/.test(q);
    q = q.replace(/\s*\{(devine|fluo)\}/g, "").trim();
    const explain = lines.filter(l => l.startsWith(">")).map(l => l.slice(1).trim()).join(" ");
    const choices = lines.filter(l => /^- \[[ xX]\] /.test(l));
    const vf = lines.find(l => l.startsWith("= "));
    const est = lines.find(l => l.startsWith("~ "));
    const ord = lines.filter(l => /^\d+\.\s/.test(l));
    const typed = lines.find(l => l.startsWith(": "));
    const pairs = lines.filter(l => l.startsWith("* "));
    const where = `question ${n + 1}`;
    let item = null;

    if (choices.length) {
      const answer = choices.findIndex(l => /^- \[[xX]\]/.test(l));
      if (answer < 0) errors.push(`${where} : aucune réponse cochée [x]`);
      item = { type: "qcm", q, choices: choices.map(l => l.slice(6).trim()), answer };
    } else if (vf) {
      if (!/^=\s*(vrai|faux)\s*$/i.test(vf)) errors.push(`${where} : écrire « = vrai » ou « = faux »`);
      item = { type: "vf", q, answer: /^=\s*vrai/i.test(vf) };
    } else if (est) {
      const [ans, ...kv] = est.slice(2).trim().split(/\s+/);
      const o = Object.fromEntries(kv.map(p => p.split("=")));
      item = { type: "estim", q, answer: +ans, min: +o.min, max: +o.max, step: +(o.pas || 1), tol: +(o.tol || 0), unit: o["unité"] || "" };
      if (![item.answer, item.min, item.max, item.step, item.tol].every(Number.isFinite)) errors.push(`${where} : nombres illisibles`);
      else if (item.answer < item.min || item.answer > item.max) errors.push(`${where} : la réponse sort de min..max`);
    } else if (typed) {
      const answers = typed.slice(2).split("|").map(a => a.trim()).filter(Boolean);
      if (!answers.length) errors.push(`${where} : aucune réponse après « : »`);
      item = { type: "saisie", q, answers };
    } else if (pairs.length) {
      const list = pairs.map(l => l.slice(2).split(" = ").map(x => x.trim()));
      if (list.length < 3) errors.push(`${where} : il faut au moins 3 paires`);
      if (list.some(p => p.length !== 2 || !p[0] || !p[1])) errors.push(`${where} : écrire chaque paire « * gauche = droite »`);
      item = { type: "paires", q, pairs: list };
    } else if (ord.length >= 2) {
      item = { type: "ordre", q, items: ord.map(l => l.replace(/^\d+\.\s*/, "")) };
    } else {
      errors.push(`${where} : réponses introuvables`);
    }

    if (item) {
      if (!explain) errors.push(`${where} : explication « > » manquante`);
      item.explain = explain;
      item.fluo = isFluo;
      if (isHook) {
        if (!["qcm", "vf"].includes(item.type)) errors.push(`${where} : {devine} ne marche qu’avec un choix multiple ou un vrai/faux`);
        hook = quiz.length;
      }
      quiz.push(item);
    }
  });
  if (!quiz.length) errors.push("aucune question (section « # Quiz »)");

  if (errors.length) throw new Error(`${file} : ${errors.join(" ; ")}`);
  return {
    id: meta.id, theme: meta.theme || "", num: +meta.num || 0,
    title: meta.titre, kicker: meta.accroche || "",
    audio: meta.audio !== "non",
    lang: meta.langue || null,
    hook, cards, quiz, file,
  };
}

// « - Titre | Thème » → [titre, thème]
export function parseAVenir(text) {
  return text.split("\n").map(l => l.trim()).filter(l => l.startsWith("- "))
    .map(l => { const [t, th = ""] = l.slice(2).split("|").map(s => s.trim()); return [t, th]; });
}

// dossier.md : en-tête (titre, matiere, interro: AAAA-MM-JJ facultatif), puis présentation et matière à voir.
export function parseDossier(text, id) {
  const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`${id}/dossier.md : l’en-tête entre deux lignes --- est manquant`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  if (!meta.titre) throw new Error(`${id}/dossier.md : champ « titre » manquant`);
  if (meta.interro && !/^\d{4}-\d{2}-\d{2}$/.test(meta.interro)) throw new Error(`${id}/dossier.md : « interro » s’écrit AAAA-MM-JJ`);
  // Corps : une ligne de présentation, puis la matière à voir, une ligne « - Titre | pages | étapes 1 à 4 ».
  const lines = m[2].split("\n").map(l => l.trim()).filter(Boolean);
  const programme = lines.filter(l => l.startsWith("- ")).map(l => {
    const [t, pages = "", steps = ""] = l.slice(2).split("|").map(x => x.trim());
    const n = (steps.match(/\d+/g) || []).map(Number);
    return { t, pages, from: n[0] || 0, to: n[1] || n[0] || 0 };
  });
  return { id, title: meta.titre, matiere: meta.matiere || "", interro: meta.interro || null,
    intro: lines.filter(l => !l.startsWith("- ")).join(" "), programme };
}

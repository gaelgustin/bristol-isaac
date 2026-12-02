// Vérifie tous les dossiers et écrit dossiers/index.json.
// Lancé par la publication (GitHub Actions) et en local : npm run build
import fs from "node:fs";
import { parseFiche, parseDossier } from "../parser.js";

const root = new URL("../dossiers/", import.meta.url);
const dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();

let failed = 0, count = 0;
const dossiers = [];
for (const id of dirs) {
  const dir = new URL(id + "/", root);
  try {
    parseDossier(fs.readFileSync(new URL("dossier.md", dir), "utf8"), id);
  } catch (e) { console.error("✗ " + e.message); failed++; continue; }
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".md") && f !== "dossier.md").sort();
  const ids = new Map(), nums = new Map();
  for (const f of files) {
    try {
      const a = parseFiche(fs.readFileSync(new URL(f, dir), "utf8"), `${id}/${f}`);
      if (ids.has(a.id)) throw new Error(`${id}/${f} : l’id « ${a.id} » est déjà utilisé par ${ids.get(a.id)}`);
      if (!(a.num > 0)) throw new Error(`${id}/${f} : champ « num » manquant (le rang de l’étape)`);
      if (nums.has(a.num)) throw new Error(`${id}/${f} : le num ${a.num} est déjà pris par ${nums.get(a.num)}`);
      ids.set(a.id, f); nums.set(a.num, f); count++;
    } catch (e) { console.error("✗ " + e.message); failed++; }
  }
  dossiers.push({ id, fiches: files });
}
if (failed) {
  console.error(`\n${failed} fichier(s) à corriger. Rien n’est publié.`);
  process.exit(1);
}

fs.writeFileSync(new URL("index.json", root), JSON.stringify({ version: new Date().toISOString(), dossiers }, null, 1) + "\n");
console.log(`✓ ${dossiers.length} dossier(s), ${count} étapes vérifiées, index écrit.`);

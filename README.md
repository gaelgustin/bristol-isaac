# Bristol Isaac

Réviser un dossier de cours sur le téléphone : des étapes courtes dans l’ordre, un quiz après chacune, puis un test final.
Le dossier est terminé quand toutes les étapes sont faites et que le test final est réussi (80 % de bonnes réponses).

Même socle que [Bristol](https://github.com/gaelgustin/bristol) : pas de serveur, GitHub Pages sert les fichiers, la progression reste dans le navigateur du téléphone.

## Installer sur Android

1. Ouvrir l’adresse GitHub Pages du dépôt dans Chrome.
2. Menu ⋮ → **Installer l’application**.

## Comment ça marche

- **Dossiers** : un dossier par interro, la plus proche en premier. Un dossier affiche la matière à voir, puis ses étapes dans l’ordre. La prochaine à faire est encadrée.
- **Étape** : une question à deviner, 4 ou 5 cartes à lire (ou à écouter), puis un quiz.
- **Surligné en jaune** : ce qui est au fluo dans le cours, à connaître par cœur.
- **Voix** : la voix du téléphone lit les cartes, les questions, les réponses proposées et la correction. Elle est activée au départ ; le bouton « Stop » en haut la coupe, « Écouter » la remet, et le choix est retenu.
- **Test final** : 20 questions tirées de tout le dossier, en majorité sur les passages au fluo. Il s’ouvre quand toutes les étapes sont faites.
- **Révisions** : une question ratée revient le lendemain, une réussie dans trois jours, puis de plus en plus tard.

## Ajouter un dossier

Créer un répertoire dans `dossiers/`, puis pousser sur `main`. La publication vérifie tout : si un fichier est mal formé, rien n’est publié et l’erreur s’affiche dans l’onglet Actions.

```
dossiers/agro-sol/
  dossier.md            titre, matière, date de l’interro
  01-le-sol.md          étape 1
  02-horizons-o-a.md    étape 2
  …
```

`dossier.md` :

```markdown
---
titre: Le sol, support des cultures
matiere: Agronomie · chapitre 2
interro: 2026-12-10
---
Une ligne de présentation.

- 1.1 Organisation d’un sol | pages 1 à 3 | étapes 1 à 4
- 1.2 Étapes de formation d’un sol | pages 3 à 5 | étapes 5 à 6
```

Les lignes `- Titre | pages | étapes` donnent la **matière à voir** : les parties du cours qui tombent à l’interro, avec leurs pages et les étapes de l’app qui les couvrent. Chaque ligne se coche quand ses étapes sont faites.

`interro` est facultatif. Avec une date, l’app affiche le compte à rebours et un objectif d’étapes par jour.

Une étape :

```markdown
---
id: horizons-o-a
num: 2
titre: Les horizons O et A, près de la surface
accroche: Une phrase qui donne envie.
---

## Phrase-titre de la carte, qui dit l’idée à elle seule.

<svg viewBox="0 0 360 120" role="img" aria-label="description">…</svg>

Le texte de la carte. **Ce qui est au fluo dans le cours.**

# Quiz

? Une question à choix multiple {devine} {fluo}
- [x] La bonne réponse
- [ ] Une mauvaise réponse
> L’explication affichée après la réponse.

? Une affirmation à juger. {fluo}
= faux
> Explication.

? Une réponse à écrire…
: réponse | autre réponse acceptée
> Explication.

? Des paires à associer.
* gauche = droite
* gauche = droite
* gauche = droite
> Explication.

? Une estimation.
~ 45 min=0 max=100 pas=5 tol=5 unité=%
> Explication.

? Remets dans l’ordre.
1. Premier
2. Deuxième
3. Troisième
> Explication.
```

- **`{fluo}`** : la question porte sur un passage au fluo. Le test final pioche d’abord dans ces questions.
- **`{devine}`** : la question est posée avant la lecture, sans note, puis de nouveau dans le quiz. Une seule par étape, choix multiple ou vrai/faux.
- **Dessin** : facultatif, une ligne `<svg …>` sous la phrase-titre. Couleurs uniquement par classes (`ink acc soft paper f1…f6`, `st sta ln s1…s6`, `lbl mono`), pour suivre le thème clair ou sombre.
- **Fidélité au cours** : les définitions reprennent les mots du cours, puisque c’est ce qui sera demandé à l’interro.

Vérifier en local, puis ouvrir http://localhost:8643 :

```bash
npm run serve
```

```bash
python3 -I scripts/check_fiches.py dossiers/*/[0-9]*.md
```

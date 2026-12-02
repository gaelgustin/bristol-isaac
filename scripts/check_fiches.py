#!/usr/bin/env python3
"""Vérifie les dessins et la longueur des cartes des étapes.
Usage : python3 -I scripts/check_fiches.py dossiers/*/[0-9]*.md
Affiche ERREUR (à corriger) ou ATTENTION (à regarder). Code de sortie 1 s'il y a des erreurs."""
import re, sys
import xml.etree.ElementTree as ET

ALLOWED_CLASSES = {"ink","acc","soft","paper","f1","f2","f3","f4","f5","f6",
                   "st","sta","ln","s1","s2","s3","s4","s5","s6","lbl","mono"}
FORBIDDEN_TAGS = {"script","image","foreignObject","defs","style","marker","filter",
                  "linearGradient","radialGradient","use","a","pattern","clipPath","mask"}
ALLOWED_TAGS = {"svg","g","rect","circle","ellipse","line","polyline","polygon","path","text","tspan","title"}

def local(tag): return tag.split("}")[-1]

def num(v, default=0.0):
    try: return float(v)
    except (TypeError, ValueError): return default

def text_width(el, txt):
    cls = (el.get("class") or "").split()
    size = 18.0 if "mono" in cls else 13.0
    m = re.search(r"font-size:\s*([\d.]+)px", el.get("style") or "")
    if m: size = float(m.group(1))
    return len(txt) * 0.62 * size  # police mono

def check_svg(svg, where, out):
    errs = 0
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as e:
        out.append(f"ERREUR {where} : SVG invalide ({e})"); return 1
    vb = (root.get("viewBox") or "").split()
    if len(vb) != 4 or vb[0] != "0" or vb[1] != "0" or vb[2] != "360":
        out.append(f"ERREUR {where} : viewBox doit être « 0 0 360 H »"); return 1
    H = num(vb[3])
    if not (80 <= H <= 160): out.append(f"ATTENTION {where} : hauteur {H} hors de 80..160")
    if not root.get("aria-label"): out.append(f"ERREUR {where} : aria-label manquant"); errs += 1
    def oob(x0, y0, x1, y1, what):
        nonlocal errs
        if x0 < -1 or y0 < -1 or x1 > 361 or y1 > H + 1:
            out.append(f"ERREUR {where} : {what} sort du cadre ({x0:.0f},{y0:.0f})–({x1:.0f},{y1:.0f}) pour 360×{H:.0f}"); errs += 1
    for el in root.iter():
        t = local(el.tag)
        if t in FORBIDDEN_TAGS or t not in ALLOWED_TAGS:
            out.append(f"ERREUR {where} : balise <{t}> interdite"); errs += 1; continue
        for attr in ("fill","stroke","color","stop-color"):
            v = el.get(attr)
            if v and v not in ("none","currentColor"):
                out.append(f"ERREUR {where} : {attr}=\"{v}\" interdit, utiliser une classe"); errs += 1
        st = el.get("style") or ""
        if re.search(r"(fill|stroke|color)\s*:", st):
            out.append(f"ERREUR {where} : couleur dans style=\"{st}\""); errs += 1
        for c in (el.get("class") or "").split():
            if c not in ALLOWED_CLASSES:
                out.append(f"ERREUR {where} : classe « {c} » inconnue"); errs += 1
        if el.get("transform"):
            out.append(f"ATTENTION {where} : transform sur <{t}>, limites non vérifiées"); continue
        if t == "rect":
            x, y, w, h = (num(el.get(k)) for k in ("x","y","width","height")); oob(x, y, x+w, y+h, "rect")
        elif t == "circle":
            cx, cy, r = (num(el.get(k)) for k in ("cx","cy","r")); oob(cx-r, cy-r, cx+r, cy+r, "cercle")
        elif t == "ellipse":
            cx, cy, rx, ry = (num(el.get(k)) for k in ("cx","cy","rx","ry")); oob(cx-rx, cy-ry, cx+rx, cy+ry, "ellipse")
        elif t == "line":
            xs = [num(el.get("x1")), num(el.get("x2"))]; ys = [num(el.get("y1")), num(el.get("y2"))]
            oob(min(xs), min(ys), max(xs), max(ys), "ligne")
        elif t in ("polyline","polygon"):
            n = [float(v) for v in re.findall(r"-?[\d.]+", el.get("points") or "")]
            if len(n) >= 2: oob(min(n[0::2]), min(n[1::2]), max(n[0::2]), max(n[1::2]), t)
        elif t == "path":
            d = el.get("d") or ""
            if not re.search(r"[a-df-z]", d):  # uniquement des commandes absolues
                pts = []
                for c in re.findall(r"[A-Z][^A-Z]*", d):
                    n = [float(v) for v in re.findall(r"-?[\d.]+", c[1:])]
                    if c[0] in "MLTQCS": pts += list(zip(n[0::2], n[1::2]))
                    elif c[0] == "H": pts += [(v, None) for v in n]
                    elif c[0] == "V": pts += [(None, v) for v in n]
                xs = [p[0] for p in pts if p[0] is not None]; ys = [p[1] for p in pts if p[1] is not None]
                if xs and ys: oob(min(xs), min(ys), max(xs), max(ys), "chemin")
        elif t == "text":
            txt = "".join(el.itertext()).strip()
            if not txt: continue
            x, y = num(el.get("x")), num(el.get("y"))
            w = text_width(el, txt); a = el.get("text-anchor") or "start"
            x0 = x - w/2 if a == "middle" else (x - w if a == "end" else x)
            oob(x0, y - 12, x0 + w, y + 3, f"texte « {txt} »")
    return errs

def main(paths):
    out, errs = [], 0
    for p in paths:
        src = open(p, encoding="utf-8").read()
        body = src.split("\n# Quiz", 1)[0]
        is_lang = bool(re.search(r"^langue:", body.split("\n## ", 1)[0], flags=re.M))  # étape de parcours : dessin facultatif
        cards = re.split(r"^## ", body, flags=re.M)[1:]
        if not 3 <= len(cards) <= 6: out.append(f"ATTENTION {p} : {len(cards)} cartes (3 à 6 attendues)")
        for i, c in enumerate(cards, 1):
            lines = c.split("\n")
            svgs = [l.strip() for l in lines if l.strip().startswith("<svg")]
            where = f"{p} carte {i}"
            for s in svgs: errs += check_svg(s, where, out)
            text = " ".join(l for l in lines[1:] if not l.strip().startswith("<svg"))
            words = len(re.sub(r"[*]", "", text).split())
            if words > 60: out.append(f"ATTENTION {where} : {words} mots (viser 25–50)")
            if words < 18 and not is_lang: out.append(f"ATTENTION {where} : seulement {words} mots")
            if len(lines[0].split()) > 13: out.append(f"ATTENTION {where} : phrase-titre trop longue (viser ≤ 12 mots)")
    print("\n".join(out) if out else "OK : aucun problème détecté.")
    print(f"\n{len(paths)} fiche(s), {errs} erreur(s).")
    sys.exit(1 if errs else 0)

if __name__ == "__main__":
    main(sys.argv[1:])

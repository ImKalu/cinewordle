#!/usr/bin/env python3
"""Assemble cinewordle.html : valide la base de données puis injecte CSS, JS,
données et icône dans le gabarit HTML. Usage : python3 build.py"""
import base64, glob, hashlib, io, json, os, re, sys, unicodedata

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "cinewordle.html")
CATS = ("film", "acteur", "actrice", "realisateur")


def norm(s):
    s = s.upper().replace("Œ", "OE").replace("Æ", "AE").replace("ß", "SS")
    s = unicodedata.normalize("NFD", s)
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def letters(s):
    return re.sub(r"[^A-Z]", "", norm(s))


def load_db():
    entries, errors = [], []
    for path in sorted(glob.glob(os.path.join(ROOT, "data", "*.txt"))):
        cat = None
        for n, raw in enumerate(open(path, encoding="utf-8"), 1):
            line = raw.rstrip("\n")
            if not line.strip():
                continue
            if line.startswith("#"):
                m = re.match(r"#\s*cat=(\w+)", line)
                if m:
                    cat = m.group(1)
                continue
            parts = line.split("|")
            where = f"{os.path.basename(path)}:{n}"
            if len(parts) != 6:
                errors.append(f"{where} : {len(parts)} champs au lieu de 6")
                continue
            answer, level, year, h1, h2, trivia = (p.strip() for p in parts)
            if cat not in CATS:
                errors.append(f"{where} : catégorie inconnue {cat}")
            if answer != answer.upper():
                errors.append(f"{where} : réponse pas en majuscules")
            nl = len(letters(answer))
            if not 1 <= nl <= 20:
                errors.append(f"{where} : {answer} a {nl} lettres")
            if level not in "1234" or len(level) != 1:
                errors.append(f"{where} : niveau {level}")
            if not re.fullmatch(r"1[89]\d\d|20[0-2]\d", year):
                errors.append(f"{where} : année {year}")
            for label, v in (("hint1", h1), ("hint2", h2)):
                if not v:
                    errors.append(f"{where} : {label} vide")
            e = {"answer": answer, "cat": cat, "level": int(level), "year": int(year),
                 "hint1": h1, "hint2": h2}
            if trivia:
                e["trivia"] = trivia
            entries.append(e)
    seen = {}
    for e in entries:
        k = letters(e["answer"])
        if k in seen:
            errors.append(f"doublon : {e['answer']} ({e['cat']}) / {seen[k]}")
        seen[k] = f"{e['answer']} ({e['cat']})"
    return entries, errors


def report(entries):
    print(f"Total : {len(entries)} entrées")
    limits = {1: 12, 2: 16, 3: 20, 4: 20}
    for c in CATS:
        es = [e for e in entries if e["cat"] == c]
        by = [sum(1 for e in es if e["level"] == l) for l in (1, 2, 3, 4)]
        pools = [sum(1 for e in es if e["level"] <= d and len(letters(e["answer"])) <= limits[d])
                 for d in (1, 2, 3, 4)]
        print(f"  {c:12s} {len(es):4d}  niveaux 1-4 : {by}  pioche Facile/Moyen/Difficile/Expert : {pools}")


def make_icon():
    """Icône 180×180 (apple-touch-icon) : clap de cinéma doré sur fond velours."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return None
    S = 360
    im = Image.new("RGB", (S, S), (20, 6, 10))
    d = ImageDraw.Draw(im)
    for r in range(S, 0, -6):  # vignette rouge velours
        t = r / S
        d.ellipse([S / 2 - r, S / 2 - r * 0.9, S / 2 + r, S / 2 + r * 0.9],
                  fill=(int(110 * (1 - t) + 20), int(12 * (1 - t) + 6), int(24 * (1 - t) + 10)))
    gold, dark = (232, 189, 92), (24, 16, 12)
    # corps du clap
    d.rounded_rectangle([60, 150, 300, 300], 18, fill=gold)
    d.rounded_rectangle([74, 164, 286, 286], 10, fill=dark)
    # bandes du clap (barre inclinée)
    bar = Image.new("RGBA", (260, 52), (0, 0, 0, 0))
    bd = ImageDraw.Draw(bar)
    bd.rounded_rectangle([0, 0, 259, 51], 10, fill=gold)
    for i in range(5):
        x = 18 + i * 50
        bd.polygon([(x, 6), (x + 26, 6), (x + 10, 46), (x - 16, 46)], fill=dark)
    bar = bar.rotate(12, expand=True, resample=Image.BICUBIC)
    im.paste(bar, (52, 70), bar)
    # lettres « CW »
    try:
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf", 84)
    except OSError:
        font = ImageFont.load_default()
    d.text((S / 2, 226), "CW", font=font, fill=gold, anchor="mm")
    im = im.resize((180, 180), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def main():
    entries, errors = load_db()
    report(entries)
    if errors:
        print("\n".join("ERREUR " + e for e in errors))
        sys.exit(1)
    src = os.path.join(ROOT, "src")
    html = open(os.path.join(src, "index.html"), encoding="utf-8").read()
    css = open(os.path.join(src, "style.css"), encoding="utf-8").read()
    js = "\n".join(open(p, encoding="utf-8").read()
                   for p in sorted(glob.glob(os.path.join(src, "[0-9][0-9]-*.js"))))
    data = json.dumps(entries, ensure_ascii=False, separators=(",", ":"))
    data = data.replace("},{", "},\n{")  # une entrée par ligne : lisible et diffable
    icon = make_icon() or ""
    out = (html.replace("/*__CSS__*/", css)
               .replace("/*__DATA__*/", data)
               .replace("/*__JS__*/", js)
               .replace("__ICON__", icon))
    # le jeu, sous deux noms : cinewordle.html (fichier livré) et index.html (adresse courte du site)
    for name in ("cinewordle.html", "index.html"):
        open(os.path.join(ROOT, name), "w", encoding="utf-8").write(out)
    # service worker (facultatif, pour l'ouvrir sans réseau une fois en ligne) : sa version suit le jeu
    version = hashlib.sha256(out.encode("utf-8")).hexdigest()[:12]
    sw = open(os.path.join(src, "sw.js"), encoding="utf-8").read().replace("__VERSION__", version)
    open(os.path.join(ROOT, "sw.js"), "w", encoding="utf-8").write(sw)
    # export JSON séparé pour les tests
    json.dump(entries, open(os.path.join(ROOT, "tests", "db.json"), "w", encoding="utf-8"),
              ensure_ascii=False)
    print(f"Écrit : {os.path.normpath(OUT)} ({len(out) // 1024} Ko), copie index.html, sw.js (version {version})")


if __name__ == "__main__":
    main()

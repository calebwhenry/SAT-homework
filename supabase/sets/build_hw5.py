"""Build the Homework 5 data bundle: Math 1 (Algebra), Math 2 (Geometry & Trig),
Reading (Command of Evidence), Writing (Boundaries).

Run: python3 -I build_hw5.py <out.json>
Inputs (gitignored: they contain answers):
  hw5_math.json  {"Algebra": [...], "Geometry and Trigonometry": [...]}  math already in KaTeX form
  hw5_rw.json    {"evidence": [...], "boundaries": [...]}
Table figures for Command of Evidence live in assets/rw/<question bank id>.png.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from qbank_util import join_verse, split_rationale  # noqa: E402

HW = 5
SETS = [
    ("hw5-algebra", "Math 1 (Algebra)", "math", "Algebra",
     "Hard linear equations, systems, inequalities, and functions. Many answers are typed in."),
    ("hw5-geometry", "Math 2 (Geometry & Trig)", "math", "Geometry and Trigonometry",
     "Hard triangles, trig, circles, area, and volume. Many answers are typed in."),
    ("evidence", "Reading (Command of Evidence)", "multiple_choice", "evidence",
     "Pick the quotation, finding, or data that actually supports the claim."),
    ("boundaries", "Writing (Boundaries)", "multiple_choice", "boundaries",
     "Commas, semicolons, colons, dashes, and periods: where one idea ends and the next begins."),
]
DISPLAY = re.compile(r"\\\[(.*?)\\\]", re.S)


def inline_choice(c):
    """Choices are drawn inline (mc.js adds \\displaystyle). Several equations stack in one block."""
    parts = DISPLAY.findall(c)
    rest = DISPLAY.sub("", c).strip()
    if parts and not rest:
        return f"\\({parts[0]}\\)" if len(parts) == 1 else "\\(\\begin{gathered}" + r" \\ ".join(parts) + "\\end{gathered}\\)"
    return c.replace("\n\n", " ")


def math_rows(set_id, qs):
    rows, keys = [], []
    for i, q in enumerate(qs, 1):
        qid = f"{set_id}-{i:02d}"
        typed = not q["choices"]
        assert "[[IMG" not in q["stem"] + "".join(q["rationale"] + q["choices"]), q["id"]
        stem = re.sub(r"\s*\n\n\s*", " ", q["stem"]).strip()
        choices = {} if typed else dict(zip("ABCD", map(inline_choice, q["choices"])))
        rows.append(dict(id=qid, set_id=set_id, position=i, qbank_id=q["id"], difficulty="Hard",
                         passage=[], stem=stem, choices=choices, figure=None, figure_alt=None))
        if typed:
            acc = [a.strip() for a in q["answer"].split(",") if a.strip()]
            assert acc and all(re.fullmatch(r"-?(\d+\.?\d*|\.\d+)(/\d+)?", a) for a in acc), (q["id"], acc)
            keys.append(dict(question_id=qid, answer=" or ".join(acc), rationale=q["rationale"],
                             why_right=" ".join(q["rationale"]), why_wrong=None, accepted=acc))
        else:
            assert q["answer"] in "ABCD" and len(q["choices"]) == 4, q["id"]
            right, wrong = split_rationale(q["answer"], q["rationale"])
            assert right, ("rationale did not split", q["id"])
            keys.append(dict(question_id=qid, answer=q["answer"], rationale=q["rationale"],
                             why_right=right, why_wrong=wrong, accepted=None))
    return rows, keys


def table_alt(html):
    cap = re.search(r"<caption>(.*?)</caption>", html, re.S)
    cells = [re.sub(r"<[^>]+>", " ", r).split() for r in re.findall(r"<tr>(.*?)</tr>", html, re.S)]
    rows = ["; ".join(x.strip() for x in re.split(r"</t[hd]>", r) if x.strip()) for r in re.findall(r"<tr>(.*?)</tr>", html, re.S)]
    rows = [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", r)) for r in rows]
    title = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", cap.group(1))).strip() if cap else "Table"
    return (f"Table: {title}. " + " | ".join(rows))[:900]


def rw_rows(set_id, qs):
    rows, keys = [], []
    for i, q in enumerate(qs, 1):
        qid = f"{set_id}-{i:02d}"
        assert q["answer"] in "ABCD" and len(q["choices"]) == 4, q["id"]
        fig = alt = None
        if q["tables"]:
            fig = f"rw/{q['id']}.png"
            assert os.path.exists(os.path.join(ROOT, "assets", fig)), fig
            alt = table_alt(q["tables"][0])
        rows.append(dict(id=qid, set_id=set_id, position=i, qbank_id=q["id"], difficulty="Hard",
                         passage=join_verse(q["passage"]), stem=q["stem"],
                         choices=dict(zip("ABCD", q["choices"])), figure=fig, figure_alt=alt))
        right, wrong = split_rationale(q["answer"], q["rationale"])
        assert right, ("rationale did not split", q["id"])
        keys.append(dict(question_id=qid, answer=q["answer"], rationale=q["rationale"],
                         why_right=right, why_wrong=wrong, accepted=None))
    return rows, keys


def main(out):
    math = json.load(open(os.path.join(HERE, "hw5_math.json")))
    rw = json.load(open(os.path.join(HERE, "hw5_rw.json")))
    questions, keys = [], []
    for sid, _, kind, src, _ in SETS:
        r, k = (math_rows if kind == "math" else rw_rows)(sid, (math if kind == "math" else rw)[src])
        questions += r; keys += k
        print(f"{sid}: {len(r)} questions, {sum(x['accepted'] is not None for x in k)} typed, answers "
              + "".join(x["answer"] if x["accepted"] is None else "·" for x in k))
    ids = [q["qbank_id"] for q in questions]
    assert len(ids) == len(set(ids))
    sets = [dict(id=sid, title=t, kind=kind, position=n, homework=HW, blurb=b)
            for n, (sid, t, kind, _, b) in enumerate(SETS, 1)]
    json.dump(dict(sets=sets, questions=questions, keys=keys, modkeys=[]), open(out, "w"), ensure_ascii=False)
    print(len(questions), "questions in all")


if __name__ == "__main__":
    main(sys.argv[1])

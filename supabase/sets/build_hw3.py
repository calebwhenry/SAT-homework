"""Build the Homework 3 data bundle (Math, Grammar (Modifiers), Reading 1, Reading 2).

Run: python3 -I build_hw3.py <out.json>
Inputs: math_bank.py, modifier_bank.py, grammar.json, reading1.json, reading2.json
(all gitignored: they contain answers). The bundle is loaded with load_hw3.sql.
"""
import html, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from math_bank import Q as MATH                  # noqa: E402
from modifier_bank import MODIFIERS, NOT_MODIFIER, category  # noqa: E402
from load_main_idea import join_verse            # noqa: E402

HW = 3
SETS = [
    ("hw3-math", "Math", "math", "Advanced math: quadratics, functions, and equivalent expressions. Some answers are typed in."),
    ("modifiers", "Grammar (Modifiers)", "modifier", "Start with the lesson. Then, for each question: spot it, highlight the modifier, and answer."),
    ("reading-1", "Reading 1 (Words in Context)", "multiple_choice", "Pick the word that fits the passage most logically and precisely."),
    ("reading-2", "Reading 2", "multiple_choice", "Text structure and purpose: what a sentence, or the whole text, is doing."),
]


def plain(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s))


def words_of(p):
    """Word tokens for highlighting; the browser splits the same way (js/modifier.js)."""
    return re.sub(r"_{3,}", " ______ ", plain(p)).split()


HEAD = re.compile(r"^Choices? ([A-D](?:, [A-D])*,? (?:and )?[A-D]?|[A-D]) (?:is|are) (the best answer|correct|incorrect)[.:]?\s*")


def split_rationale(answer, rationale):
    right, wrong = None, {}
    parts = [x for p in rationale for x in re.split(r"(?<=[.”\"!?)])\s+(?=Choices? [A-D](?:,| and| is| are))", p)]
    for p in parts:
        m = HEAD.match(p)
        if not m:
            if right is not None and not wrong:
                right += " " + p            # e.g. an "Alternate approach" paragraph
            continue
        letters = re.findall(r"[A-D]", m.group(1))
        # "Choice A is incorrect. It..." -> "It..."; "Choice A is incorrect because..." stays whole
        body = (p[m.end():].strip() if re.search(r"[.:]\s*$", m.group(0)) else "") or p
        if m.group(2) == "incorrect":
            for L in letters:
                wrong[L] = body
        else:
            right = body
    ok = right and sorted(wrong) == sorted(set("ABCD") - {answer})
    return (right, wrong) if ok else (None, None)


def qbank_set(src, set_id):
    qs = json.load(open(os.path.join(HERE, src)))
    rows, keys = [], []
    for i, q in enumerate(qs, 1):
        qid = f"{set_id}-{i:02d}"
        rows.append(dict(id=qid, set_id=set_id, position=i, qbank_id=q["qbank_id"], difficulty=q["difficulty"],
                         passage=join_verse(q["passage"]), stem=q["stem"], choices=q["choices"]))
        right, wrong = split_rationale(q["answer"], q["rationale"])
        if right is None:
            print("  (keeping plain rationale)", set_id, i)
        keys.append(dict(question_id=qid, answer=q["answer"], rationale=q["rationale"],
                         why_right=right, why_wrong=wrong, accepted=None))
    return qs, rows, keys


def main(out):
    questions, keys, modkeys = [], [], []
    # Math
    for i, q in enumerate(MATH, 1):
        qid = f"hw3-math-{i:02d}"
        typed = not isinstance(q["answer"], str)
        questions.append(dict(id=qid, set_id="hw3-math", position=i, qbank_id=q["qid"], difficulty="Hard",
                              passage=[], stem=q["stem"], choices=q.get("choices", {}),
                              figure=q.get("figure"), figure_alt=q.get("figure_alt")))
        if typed:
            assert "choices" not in q
        else:
            assert sorted(q["wrong"]) == sorted(set("ABCD") - {q["answer"]}), q["qid"]
        keys.append(dict(question_id=qid, answer=" or ".join(q["answer"]) if typed else q["answer"],
                         rationale=[q["right"]], why_right=q["right"], why_wrong=q.get("wrong"),
                         accepted=q["answer"] if typed else None))
    # Grammar (Modifiers)
    gq, rows, ks = qbank_set("grammar.json", "modifiers")
    questions += rows; keys += ks
    for i, (q, row) in enumerate(zip(gq, rows), 1):
        para = next(p for p in reversed(row["passage"]) if "___" in p)
        pi = row["passage"].index(para)
        words = words_of(para)
        if i in MODIFIERS:
            phrase, target = MODIFIERS[i]
            pw = words_of(phrase)
            starts = [k for k in range(len(words)) if words[k:k + len(pw)] == pw]
            assert len(starts) == 1, (i, phrase)
            s = starts[0]
            modkeys.append(dict(question_id=row["id"], is_modifier=True, para=pi, span_start=s, span_end=s + len(pw) - 1,
                                target=target,
                                note=f"The sentence opens with a descriptive phrase that ends in a comma or dash, and the choices start with different nouns. That’s a modifier question."))
        else:
            modkeys.append(dict(question_id=row["id"], is_modifier=False, para=pi, span_start=None, span_end=None,
                                target=None, note="Not a modifier question. " + NOT_MODIFIER[category(i, q["rationale"])]))
    # Reading
    for src, sid in (("reading1.json", "reading-1"), ("reading2.json", "reading-2")):
        _, rows, ks = qbank_set(src, sid)
        questions += rows; keys += ks
    sets = [dict(id=sid, title=t, kind=k, position=n, homework=HW, blurb=b) for n, (sid, t, k, b) in enumerate(SETS, 1)]
    json.dump(dict(sets=sets, questions=questions, keys=keys, modkeys=modkeys), open(out, "w"), ensure_ascii=False)
    print(len(questions), "questions;", sum(m["is_modifier"] for m in modkeys), "modifier questions of", len(modkeys))


if __name__ == "__main__":
    main(sys.argv[1])

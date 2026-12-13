"""Build the Homework 4 data bundle (Inferences, 25 hard questions).

Run: python3 -I build_hw4.py <out.json>
Input: inferences.json (gitignored: it contains answers) — the question bank's
preview data for each question: id, stem, ask, choices, answer, rationale.
The bundle is loaded the same way as Homework 3 (see README).
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from qbank_util import split_rationale    # noqa: E402

HW = 4
SET = ("inferences", "Inferences", "multiple_choice",
       "Finish the passage with the conclusion it actually supports. No more, no less.")


def main(out):
    sid, title, kind, blurb = SET
    qs = json.load(open(os.path.join(HERE, "inferences.json")))
    assert len(qs) == 25 and len({q["id"] for q in qs}) == 25
    questions, keys = [], []
    for i, q in enumerate(qs, 1):
        assert q["skill"] == "Inferences" and q["diff"] == "Hard" and len(q["choices"]) == 4
        qid = f"{sid}-{i:02d}"
        questions.append(dict(id=qid, set_id=sid, position=i, qbank_id=q["id"], difficulty="Hard",
                              passage=q["stem"].split("\n"), stem=q["ask"],
                              choices=dict(zip("ABCD", q["choices"]))))
        right, wrong = split_rationale(q["answer"], q["rationale"])
        assert right, ("rationale did not split", q["id"])
        keys.append(dict(question_id=qid, answer=q["answer"], rationale=q["rationale"],
                         why_right=right, why_wrong=wrong, accepted=None))
    sets = [dict(id=sid, title=title, kind=kind, position=1, homework=HW, blurb=blurb)]
    json.dump(dict(sets=sets, questions=questions, keys=keys, modkeys=[]), open(out, "w"), ensure_ascii=False)
    print(len(questions), "questions; answers", "".join(k["answer"] for k in keys))


if __name__ == "__main__":
    main(sys.argv[1])

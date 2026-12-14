"""Shared helpers for question-bank sets."""
import html
import re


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


def plain(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s))


def join_verse(paras):
    """Short lines (poetry) are joined into one paragraph with line breaks."""
    out, run = [], []
    for p in paras:
        if len(plain(p)) <= 60:
            run.append(p)
        else:
            if run: out.append("\n".join(run) if len(run) > 1 else run[0]); run = []
            out.append(p)
    if run:
        out.append("\n".join(run) if len(run) > 1 else run[0])
    return out

// Grammar (Modifiers): the steps that come before the answer on the multiple-choice screen.
//   1. "Is this a modifier question?"  Yes / No, graded right away.
//   2. Highlight the modifier in the passage (modifier questions only).
//   3. Answer the question. The choices are visible the whole time but locked until 1 and 2 are done.
// The server keeps the first try at each step (submit_modifier_spot / submit_modifier_highlight).

import { esc, richText } from "./ui.js?v=20261118160102";

// Word tokens of a passage paragraph. Must match build_hw3.py words_of(): tags removed, a blank
// ("______") is its own word, split on whitespace. Each word keeps which letters were italic.
export function tokenize(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const chars = [];
  (function walk(node, style) {
    for (const n of node.childNodes) {
      if (n.nodeType === Node.TEXT_NODE) for (let k = 0; k < n.data.length; k++) chars.push([n.data[k], style]);
      else if (n.nodeType === Node.ELEMENT_NODE) {
        const tag = n.nodeName.toLowerCase();
        walk(n, { i: style.i || tag === "i" || tag === "em", u: style.u || tag === "u" });
      }
    }
  })(tpl.content, { i: false, u: false });

  const words = [];
  let cur = null, run = 0;
  const flush = () => { if (cur && cur.length) words.push(cur); cur = null; };
  for (let k = 0; k <= chars.length; k++) {
    const c = chars[k]?.[0];
    if (c === "_") { run++; continue; }
    if (run) {
      if (run >= 3) { flush(); words.push("blank"); } else { cur ??= []; for (let j = 0; j < run; j++) cur.push(["_", chars[k - 1][1]]); }
      run = 0;
    }
    if (c === undefined) break;
    if (/\s/.test(c)) flush();
    else (cur ??= []).push(chars[k]);
  }
  flush();
  return words;
}

function wordHtml(w) {
  if (w === "blank") return '<span class="blank" aria-label="blank"></span>';
  let out = "", i = 0;
  while (i < w.length) {
    const s = w[i][1];
    let j = i, text = "";
    while (j < w.length && w[j][1].i === s.i && w[j][1].u === s.u) text += w[j++][0];
    let h = esc(text);
    if (s.i) h = `<i>${h}</i>`;
    if (s.u) h = `<u>${h}</u>`;
    out += h;
    i = j;
  }
  return out;
}

export const wordText = (w) => (w === "blank" ? "______" : w.map((c) => c[0]).join(""));

// The paragraph with the blank, drawn as selectable words.
//   sel: the student's current selection {a, b}; mine/right: graded spans to mark.
export function paragraphHtml(words, { sel, mine, right }) {
  const inR = (r, i) => !!r && i >= r.a && i <= r.b;
  const marks = (i) => {
    const m = [];
    if (inR(sel, i)) m.push("sel");
    if (inR(right, i)) m.push("hl-right");
    else if (inR(mine, i)) m.push("hl-mine");
    return m;
  };
  let out = "";
  words.forEach((w, i) => {
    if (i) {
      // the space between two words is marked only when both sides are, so a phrase reads as one band
      const both = marks(i - 1).filter((m) => marks(i).includes(m));
      out += `<span class="hg ${both.join(" ")}"> </span>`;
    }
    const m = marks(i);
    const edge = [m.length && !(i && marks(i - 1).some((x) => m.includes(x))) ? "first" : "",
                  m.length && !(i < words.length - 1 && marks(i + 1).some((x) => m.includes(x))) ? "last" : ""];
    out += `<span class="hw${w === "blank" ? " hw-blank" : ""} ${m.join(" ")} ${edge.join(" ")}" data-w="${i}">${wordHtml(w)}</span>`;
  });
  return out;
}

const ICON = { ok: "✓", bad: "✗" };
const row = (ok, html) => `<div class="fb-row ${ok ? "is-ok" : "is-bad"}"><span class="fb-icon" aria-hidden="true">${ok ? ICON.ok : ICON.bad}</span><span class="fb-text">${html}</span></div>`;

// The step card above the choices.
//   m: server state for this question (null before step 1); words/sel: for the highlight preview.
export function stepsHtml({ m, words, sel, busy, answered }) {
  const spotDone = !!m;
  const isMod = m?.is_modifier;
  const hlDone = m?.hl_start != null;
  const needHl = spotDone && isMod && !hlDone;
  const unlocked = spotDone && (!isMod || hlDone);

  // Step 1
  let s1;
  if (!spotDone) {
    s1 = `<div class="yn" role="group" aria-label="Is this a modifier question?">
      <button type="button" class="btn yn-btn" data-spot="yes"${busy ? " disabled" : ""}>Yes</button>
      <button type="button" class="btn yn-btn" data-spot="no"${busy ? " disabled" : ""}>No</button></div>`;
  } else {
    const said = m.said_modifier ? "Yes" : "No";
    s1 = row(m.spot_correct, m.spot_correct
      ? `<b>${said}</b> is right. ${richText(m.note)}`
      : `You said <b class="strike">${said}</b>. ${isMod ? "It <b>is</b> a modifier question." : ""} ${richText(m.note)}`);
  }

  // Step 2
  let s2 = "", s2state;
  if (spotDone && !isMod) {
    s2state = "skipped";
    s2 = `<p class="mstep-note">No modifier here, so there's nothing to highlight.</p>`;
  } else if (needHl) {
    s2state = "active";
    const picked = sel ? words.slice(sel.a, sel.b + 1).map(wordText).join(" ") : "";
    s2 = `<p class="mstep-note">Drag across the modifier in the passage, or tap its first word and then its last word.</p>
      <div class="hl-preview${picked ? "" : " empty"}">${picked ? `“${esc(picked)}”` : "Nothing highlighted yet"}</div>
      <div class="mstep-actions">
        <button type="button" class="btn primary" id="hl-check"${!sel || busy ? " disabled" : ""}>Check highlight</button>
        ${sel ? '<button type="button" class="btn" id="hl-clear">Clear</button>' : ""}
      </div>`;
  } else if (hlDone) {
    s2state = "done";
    const target = richText(m.target || "");
    s2 = row(m.hl_correct, (m.hl_correct ? "Nice: that's the modifier. " : "Not quite. The modifier is shown in green. ") +
      `It describes <b>${target}</b>, so the right choice puts that right after the comma.`);
  } else s2state = "locked";

  // Step 3
  const s3state = answered ? "done" : unlocked ? "active" : "locked";
  const s3 = answered ? "" : unlocked
    ? `<p class="mstep-note">${isMod ? "Pick the choice that puts that noun first." : "Now answer the question."}</p>`
    : `<p class="mstep-note">The choices unlock after ${isMod === undefined ? "steps 1 and 2" : "step 2"}.</p>`;

  const step = (n, title, state, body) => `
    <li class="mstep is-${state}">
      <span class="mstep-n" aria-hidden="true">${state === "done" || state === "skipped" ? "✓" : n}</span>
      <div class="mstep-body"><h3>${title}</h3>${body}</div>
    </li>`;
  return `<ol class="msteps">
      ${step(1, "Is this a modifier question?", spotDone ? "done" : "active", s1)}
      ${step(2, "Highlight the modifier", s2state, s2)}
      ${step(3, "Answer the question", s3state, s3)}
    </ol>
    <button type="button" class="lesson-link" data-lesson>Review the lesson</button>`;
}

export function isUnlocked(m) {
  return !!m && (!m.is_modifier || m.hl_start != null);
}

// Multiple-choice practice (question-bank sets), one question at a time.
// Also runs Math (equations, figures, typed answers) and Grammar (Modifiers), which adds the
// spot → highlight steps before the answer (see modifier.js).
import * as api from "./api.js?v=20261213194021";
import { $, show, esc, richText, showDone, typeset } from "./ui.js?v=20261213194021";
import { tokenize, paragraphHtml, stepsHtml, isUnlocked } from "./modifier.js?v=20261213194021";
import { lessonSeen } from "./lesson.js?v=20261213194021";

const LETTERS = ["A", "B", "C", "D"];
const st = {
  set: null,
  questions: [],
  results: {},   // question id -> graded result
  picks: {},     // question id -> letter chosen (or number typed) but not yet submitted
  mod: {},       // modifiers: question id -> step state from the server
  sel: {},       // modifiers: question id -> {a, b} words highlighted, not yet checked
  idx: 0,
  busy: false,
  returnTo: null, // question to come back to after looking at the lesson
};

const cur = () => st.questions[st.idx];
const firstOpen = () => st.questions.findIndex((q) => !st.results[q.id]);
const isMod = () => st.set?.kind === "modifier";
const typed = (q) => !Object.keys(q.choices || {}).length;
// The paragraph with the blank: the one the modifier lives in.
const blankPara = (q) => { for (let i = q.passage.length - 1; i >= 0; i--) if (/_{3,}/.test(q.passage[i])) return i; return -1; };

export async function openChoiceSet(set) {
  if (st.set?.id !== set.id) {
    const [questions, results, mods] = await Promise.all([
      api.loadChoiceQuestions(set.id), api.myChoiceResults(),
      set.kind === "modifier" ? api.myModifierResults() : Promise.resolve([]),
    ]);
    st.set = set;
    st.questions = questions;
    st.results = {};
    st.picks = {};
    st.mod = {};
    st.sel = {};
    const ids = new Set(questions.map((q) => q.id));
    for (const r of results) if (ids.has(r.question_id)) st.results[r.question_id] = r;
    for (const m of mods) if (m && ids.has(m.question_id)) st.mod[m.question_id] = m;
    for (const q of questions) q.words = isModQ(set, q) ? tokenize(q.passage[blankPara(q)]) : null;
    buildStrip();
  }
  $("mc-title").textContent = set.title;
  $("mc").dataset.kind = set.kind;
  const lesson = $("mc-lesson");
  lesson.hidden = set.kind !== "modifier";
  lesson.href = `#${encodeURIComponent(set.id)}/lesson`;
  // Grammar (Modifiers) starts with the lesson the first time.
  if (isMod() && !Object.keys(st.mod).length && !lessonSeen(set.id)) return location.replace(lesson.href);
  // Coming back from the lesson: return to the same question.
  if (st.returnTo !== null) {
    const i = st.returnTo;
    st.returnTo = null;
    show("mc");
    return goTo(i);
  }
  const open = firstOpen();
  if (open === -1) return finish();
  show("mc");
  goTo(open);
}

// Remember where the student was when they open the lesson from a question.
export function rememberSpot() {
  if (!$("mc").hidden && st.set) st.returnTo = st.idx;
}
$("mc-lesson").addEventListener("click", rememberSpot);

const isModQ = (set, q) => set.kind === "modifier" && blankPara(q) >= 0;

function buildStrip() {
  const strip = $("mc-strip");
  strip.innerHTML = "";
  st.questions.forEach((q, i) => {
    const b = document.createElement("button");
    b.className = "seg";
    b.setAttribute("aria-label", `Question ${i + 1}`);
    b.title = `Question ${i + 1}`;
    b.onclick = () => goTo(i);
    strip.appendChild(b);
  });
}

function paintStrip() {
  [...$("mc-strip").children].forEach((b, i) => {
    const r = st.results[st.questions[i].id];
    b.className = "seg" + (r ? (r.correct ? " right" : " wrong") : "") + (i === st.idx ? " here" : "");
    b.setAttribute("aria-current", i === st.idx ? "step" : "false");
  });
}

function goTo(i) {
  st.idx = Math.max(0, Math.min(st.questions.length - 1, i));
  render();
  $("mc-passage").scrollTop = 0;
  document.querySelector(".mc-right").scrollTop = 0;
}

function passageHtml(q) {
  const m = st.mod[q.id];
  const bp = q.words ? blankPara(q) : -1;
  return q.passage.map((p, i) => {
    const cls = /^©/.test(p) ? "credit" : p.includes("\n") ? "verse" : "";
    if (i !== bp) return `<p class="${cls}">${richText(p)}</p>`;
    // Modifier questions: the blank's paragraph is drawn word by word for highlighting.
    const live = m && m.is_modifier && m.hl_start == null;
    const graded = m && m.hl_start != null;
    const html = paragraphHtml(q.words, {
      sel: live ? st.sel[q.id] : null,
      mine: graded ? { a: m.hl_start, b: m.hl_end } : null,
      right: graded ? { a: m.span_start, b: m.span_end } : null,
    });
    return `<p class="${cls} hl-para${live ? " live" : ""}" ${live ? 'aria-label="Passage: highlight the modifier"' : ""}>${html}</p>`;
  }).join("");
}

function render() {
  const q = cur();
  const r = st.results[q.id];
  const pick = r ? r.choice : st.picks[q.id];
  const m = st.mod[q.id];
  const locked = isMod() && !r && !isUnlocked(m);

  $("mc-count").textContent = `Question ${st.idx + 1} of ${st.questions.length}`;
  $("mc").classList.toggle("no-passage", !q.passage.length);
  $("mc-passage").innerHTML = passageHtml(q);
  $("mc-stem").innerHTML = richText(q.stem);

  const fig = $("mc-figure");
  fig.hidden = !q.figure;
  fig.innerHTML = q.figure ? `<a href="assets/${esc(q.figure)}" target="_blank" rel="noopener" title="Open full size">` +
    `<img src="assets/${esc(q.figure)}" alt="${esc(q.figure_alt || "Figure for this question")}"></a>` : "";
  // A reading passage's table goes above the passage, as on the SAT; math figures stay with the question.
  if (q.figure && q.passage.length) $("mc-passage").before(fig);
  else $("mc-stem").after(fig);

  const steps = $("mc-steps");
  steps.hidden = !isMod();
  if (isMod()) steps.innerHTML = stepsHtml({ m, words: q.words, sel: st.sel[q.id], busy: st.busy, answered: !!r });

  const box = $("mc-choices");
  box.innerHTML = "";
  box.classList.toggle("locked", locked);
  box.setAttribute("aria-disabled", String(locked));
  for (const L of LETTERS) {
    if (!(L in q.choices)) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "choice";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(pick === L));
    // Math choices are drawn in display style so fractions are full size.
    const text = st.set.kind === "math" ? richText(q.choices[L]).replaceAll("\\(", "\\(\\displaystyle ") : richText(q.choices[L]);
    b.innerHTML = `<span class="choice-letter">${L}</span><span class="choice-text">${text}</span>`;
    if (r) {
      b.disabled = true;
      if (L === r.answer) b.classList.add("ok");
      else if (L === r.choice) b.classList.add("bad");
    } else if (locked) {
      b.disabled = true;
    } else {
      if (pick === L) b.classList.add("picked");
      b.onclick = () => { st.picks[q.id] = L; render(); };
    }
    box.appendChild(b);
  }

  // Typed (student-produced) math answers
  const tbox = $("mc-typed"), input = $("typed-input");
  tbox.hidden = !typed(q);
  if (typed(q)) {
    input.value = pick || "";
    input.disabled = !!r;
    tbox.classList.toggle("is-ok", !!r && r.correct);
    tbox.classList.toggle("is-bad", !!r && !r.correct);
  }

  const fb = $("mc-feedback");
  if (r) {
    fb.innerHTML = feedbackHtml(q, r);
    fb.hidden = false;
  } else {
    fb.hidden = true;
    fb.innerHTML = "";
  }

  $("mc-submit").hidden = !!r;
  $("mc-submit").disabled = st.busy || !pick || locked;
  $("mc-back").disabled = st.idx === 0;
  $("mc-next").classList.toggle("primary", !!r);
  $("mc-next").textContent = st.idx === st.questions.length - 1 ? "Finish" : "Next";
  paintStrip();
  if (st.set.kind === "math") typeset($("mc"));
}

// Wrong answer: why your choice is wrong, then why the answer is right, then the other two (folded).
// Right answer: why it's right, then the three wrong choices (folded).
function feedbackHtml(q, r) {
  const section = (title, text, cls) => `<div class="fb-part ${cls}"><h4>${title}</h4><p class="fb-why">${richText(text)}</p></div>`;
  if (typed(q)) {
    const answers = (r.accepted || [r.answer]).map((a) => `<b>${esc(a)}</b>`).join(" or ");
    return `<div class="fb-row ${r.correct ? "is-ok" : "is-bad"}">
        <span class="fb-icon" aria-hidden="true">${r.correct ? "✓" : "✗"}</span>
        <span class="fb-text">${r.correct ? `Correct: <b>${esc(r.choice)}</b>.` : `You entered <b class="strike">${esc(r.choice)}</b>.`}
          ${(r.accepted || []).length > 1 ? `Accepted answers: ${answers}.` : r.correct ? "" : `The answer is ${answers}.`}</span>
      </div>` + section("How to get it", r.why_right || (r.rationale || [])[0] || "", "part-ok");
  }
  const label = (L) => `${L} (${richText(q.choices[L] || "")})`;
  const head = `
    <div class="fb-row ${r.correct ? "is-ok" : "is-bad"}">
      <span class="fb-icon" aria-hidden="true">${r.correct ? "✓" : "✗"}</span>
      <span class="fb-text">${r.correct ? `Correct. The answer is <b>${r.answer}</b>.`
        : `You chose <b class="strike">${r.choice}</b>. The answer is <b>${r.answer}</b>.`}</span>
    </div>`;
  const wrong = r.why_wrong || {};
  if (!r.why_right || !Object.keys(wrong).length) {
    // Older format: show the explanation paragraphs as they are.
    const [why, ...others] = r.rationale || [];
    return head + (why ? `<p class="fb-why">${richText(why)}</p>` : "") +
      (others.length ? `<details class="fb-more"><summary>Why the other choices are wrong</summary>${others.map((p) => `<p class="fb-why">${richText(p)}</p>`).join("")}</details>` : "");
  }
  let html = head;
  if (!r.correct && wrong[r.choice]) html += section(`Why ${label(r.choice)} is wrong`, wrong[r.choice], "part-bad");
  html += section(`Why ${label(r.answer)} is right`, r.why_right, "part-ok");
  const rest = Object.keys(wrong).sort().filter((L) => L !== r.choice);
  if (rest.length) {
    html += `<details class="fb-more"><summary>Why ${rest.length === 3 ? "the other choices are" : rest.join(" and ") + " are"} wrong</summary>` +
      rest.map((L) => section(`Choice ${label(L)}`, wrong[L], "")).join("") + `</details>`;
  }
  return html;
}

async function submit() {
  const q = cur();
  const pick = st.picks[q.id];
  if (st.busy || st.results[q.id] || !pick) return;
  if (isMod() && !isUnlocked(st.mod[q.id])) return;
  st.busy = true;
  $("mc-submit").disabled = true;
  $("mc-submit").textContent = "Checking…";
  try {
    st.results[q.id] = await api.submitChoice(q.id, pick);
  } catch (e) {
    showError(`Your answer wasn't saved: ${e.message}.`);
  } finally {
    st.busy = false;
    $("mc-submit").textContent = "Submit";
  }
  if (st.results[q.id]) {
    render();
    if (window.matchMedia("(max-width: 860px)").matches) $("mc-feedback").scrollIntoView({ behavior: "smooth", block: "start" });
  } else $("mc-submit").disabled = false;
}

function showError(msg) {
  const fb = $("mc-feedback");
  fb.innerHTML = `<p class="error">${esc(msg)} Check your connection and try again.</p>`;
  fb.hidden = false;
}

// ---- Grammar (Modifiers) steps ----
async function step(fn) {
  const q = cur();
  if (st.busy) return;
  st.busy = true;
  render();
  try {
    st.mod[q.id] = await fn(q);
    delete st.sel[q.id];
  } catch (e) {
    st.busy = false;
    render();
    return showError(`That wasn't saved: ${e.message}.`);
  }
  st.busy = false;
  render();
}

const spot = (yes) => step((q) => api.submitModifierSpot(q.id, yes));
const checkHighlight = () => {
  const s = st.sel[cur().id];
  if (s) step((q) => api.submitModifierHighlight(q.id, s.a, s.b));
};

$("mc-steps").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.spot) spot(b.dataset.spot === "yes");
  else if (b.id === "hl-check") checkHighlight();
  else if (b.id === "hl-clear") { delete st.sel[cur().id]; render(); }
  else if ("lesson" in b.dataset) { rememberSpot(); location.hash = $("mc-lesson").getAttribute("href"); }
});

// Highlighting: drag across words, or tap a first word and then a last word.
const drag = { on: false, from: 0, moved: false, tap: false };
const wordAt = (x, y) => document.elementFromPoint(x, y)?.closest(".hl-para.live .hw");
function setSel(a, b) {
  const q = cur();
  const n = q.words.length;
  let [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  // never include the blank itself
  while (lo <= hi && q.words[lo] === "blank") lo++;
  while (hi >= lo && q.words[hi] === "blank") hi--;
  if (lo > hi || hi >= n) return;
  st.sel[q.id] = { a: lo, b: hi };
}
function paintSel() {
  const q = cur();
  const para = document.querySelector(".hl-para.live");
  if (para) para.innerHTML = paragraphHtml(q.words, { sel: st.sel[q.id] });
}
$("mc-passage").addEventListener("pointerdown", (e) => {
  const w = e.target.closest(".hl-para.live .hw");
  if (!w || st.busy) return;
  e.preventDefault();
  const i = +w.dataset.w;
  const s = st.sel[cur().id];
  if (drag.tap && s && s.a === s.b && i !== s.a) {   // second tap: extend to here
    setSel(s.a, i);
    drag.tap = false;
    return render();
  }
  drag.on = true; drag.from = i; drag.moved = false;
  setSel(i, i);
  paintSel();
});
window.addEventListener("pointermove", (e) => {
  if (!drag.on) return;
  const w = wordAt(e.clientX, e.clientY);
  if (!w) return;
  const i = +w.dataset.w;
  if (i !== drag.from) drag.moved = true;
  setSel(drag.from, i);
  paintSel();
});
window.addEventListener("pointerup", () => {
  if (!drag.on) return;
  drag.on = false;
  const s = st.sel[cur().id];
  drag.tap = !drag.moved && !!s && s.a === s.b;
  render();
});

// ---- typed answers ----
$("typed-input").addEventListener("input", (e) => {
  const q = cur();
  const v = e.target.value.replace(/\s+/g, "").replace(/−/g, "-");
  if (v) st.picks[q.id] = v; else delete st.picks[q.id];
  $("mc-submit").disabled = st.busy || !v;
});

function next() {
  if (st.idx < st.questions.length - 1) return goTo(st.idx + 1);
  const open = firstOpen();
  if (open === -1) return finish();
  goTo(open);
}

function finish() {
  const rs = Object.values(st.results);
  const right = rs.filter((r) => r.correct).length;
  const n = st.questions.length;
  let detail = right === n ? "A perfect set." : `Review the ${n - right} you missed to see why the right answer works.`;
  if (isMod()) {
    const ms = Object.values(st.mod);
    const spotted = ms.filter((m) => m.spot_correct).length;
    detail = `You spotted ${spotted} of ${n} correctly as modifier or not. ` + detail;
  }
  showDone({
    title: `${st.set.title}: all ${n} answered`,
    score: `${right} of ${n} correct`,
    detail,
    onReview: () => { show("mc"); goTo(0); },
  });
}

$("mc-submit").onclick = submit;
$("mc-back").onclick = () => goTo(st.idx - 1);
$("mc-next").onclick = next;

document.addEventListener("keydown", (e) => {
  if ($("mc").hidden) return;
  const q = cur();
  if (!q) return;
  if (e.target.closest("input, textarea")) {
    if (e.key === "Enter" && e.target.id === "typed-input") { e.preventDefault(); st.results[q.id] ? next() : submit(); }
    return;
  }
  if (e.target.closest("summary")) return;
  const key = e.key.toUpperCase();
  const m = st.mod[q.id];
  if (isMod() && !st.results[q.id] && !m && (key === "Y" || key === "N")) return spot(key === "Y");
  if (LETTERS.includes(key) && !e.ctrlKey && !e.metaKey && !st.results[q.id] && key in q.choices && !(isMod() && !isUnlocked(m))) {
    st.picks[q.id] = key;
    render();
  } else if (e.key === "ArrowRight") next();
  else if (e.key === "ArrowLeft" && st.idx > 0) goTo(st.idx - 1);
  else if (e.key === "Enter" && !e.target.closest("button")) {
    e.preventDefault();
    if (st.results[q.id]) next();
    else if (isMod() && m?.is_modifier && m.hl_start == null) checkHighlight();
    else if (st.picks[q.id]) submit();
  }
});

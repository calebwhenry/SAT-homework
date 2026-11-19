// Teacher dashboard: class totals, per-student scores, most-missed questions.
import * as api from "./api.js?v=20261118160102";
import { showAuth } from "./auth.js?v=20261118160102";

const $ = (id) => document.getElementById(id);
const SCREENS = ["loading", "auth", "denied", "dash"];
const show = (s) => SCREENS.forEach((x) => ($(x).hidden = x !== s));

let data = null;       // subject/verb data
let choice = null;     // multiple-choice sets, attempts and keys
let trim = null;       // cross-out sets
let mods = { attempts: [], keys: [] };   // grammar (modifiers): the spot and highlight steps
let activeSet = null;
let openStudent = null;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pct = (n, d) => (d ? Math.round((100 * n) / d) + "%" : "–");
const both = (a) => a.subject_correct && a.predicate_correct;

async function start() {
  show("loading");
  let user = await api.currentUser();
  if (!user) {
    show("auth");
    ({ user } = await showAuth());
    show("loading");
  }
  if (!(await api.isTeacher())) {
    $("denied-email").textContent = user.email;
    return show("denied");
  }
  await load();
  show("dash");
}

async function load() {
  $("refresh").disabled = true;
  try {
    [data, choice, trim, mods] = await Promise.all([api.teacherData(), api.teacherChoiceData(), api.teacherTrimData(),
      api.teacherModifierData()]);
    if (!activeSet || !choice.sets.some((x) => x.id === activeSet)) {
      const newest = Math.max(...choice.sets.map((x) => x.homework));
      activeSet = choice.sets.filter((x) => x.homework === newest).sort((a, b) => a.position - b.position)[0].id;
    }
    renderTabs();
    render();
    $("updated").textContent = "Updated " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } finally {
    $("refresh").disabled = false;
  }
}

function renderTabs() {
  const nav = $("set-tabs");
  nav.innerHTML = "";
  const weeks = [...new Set(choice.sets.map((x) => x.homework))].sort((a, b) => b - a);
  for (const hw of weeks) {
    const group = document.createElement("div");
    group.className = "tab-group";
    group.innerHTML = `<span class="tab-group-label">Homework ${hw}</span><div class="segmented" role="tablist" aria-label="Homework ${hw}"></div>`;
    const seg = group.querySelector(".segmented");
    for (const set of choice.sets.filter((x) => x.homework === hw).sort((a, b) => a.position - b.position)) {
      const b = document.createElement("button");
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(set.id === activeSet));
      b.textContent = set.title;
      b.onclick = () => { activeSet = set.id; openStudent = null; renderTabs(); render(); };
      seg.appendChild(b);
    }
    nav.appendChild(group);
  }
  const set = choice.sets.find((x) => x.id === activeSet);
  $("dash-set-title").textContent = set ? set.title : "Results";
}

function render() {
  const set = choice.sets.find((s) => s.id === activeSet);
  if (set && ["multiple_choice", "math", "modifier"].includes(set.kind)) return renderChoice(set);
  if (set && set.kind === "trim_subject_verb") return renderTrim(set);
  $("questions-note").textContent = '"Top wrong pick" is the decoy students chose most often.';
  renderSubjectVerb();
}

function renderSubjectVerb() {
  const { students, attempts, keys } = data;
  const total = keys.length;
  const byStudent = new Map(students.map((s) => [s.user_id, []]));
  for (const a of attempts) if (byStudent.has(a.user_id)) byStudent.get(a.user_id).push(a);
  const studentAttempts = attempts.filter((a) => byStudent.has(a.user_id));

  // Totals
  const finished = students.filter((s) => byStudent.get(s.user_id).length === total).length;
  $("totals").innerHTML = [
    [students.length, "students signed up"],
    [finished, "finished all " + total],
    [studentAttempts.length, "answers submitted"],
    [pct(studentAttempts.filter(both).length, studentAttempts.length), "fully correct"],
  ].map(([n, l]) => `<div class="total"><span class="total-n">${n}</span><span class="total-l">${l}</span></div>`).join("");

  // Students
  const rows = students.map((s) => {
    const as = byStudent.get(s.user_id);
    const last = as.reduce((m, a) => (a.created_at > m ? a.created_at : m), "");
    return { s, as, last,
      subj: as.filter((a) => a.subject_correct).length,
      verb: as.filter((a) => a.predicate_correct).length,
      full: as.filter(both).length };
  });
  $("students").innerHTML = `
    <thead><tr><th>Student</th><th class="num">Answered</th><th class="num">Subject</th><th class="num">Verb</th><th class="num">Both right</th><th>Last active</th></tr></thead>
    <tbody>${rows.length ? rows.map((r) => `
      <tr class="clickable${openStudent === r.s.user_id ? " open" : ""}" data-id="${r.s.user_id}" tabindex="0">
        <td><div class="name">${esc(r.s.full_name)}</div><div class="muted-sm">${esc(r.s.email)}</div></td>
        <td class="num">${r.as.length} / ${total}</td>
        <td class="num">${pct(r.subj, r.as.length)}</td>
        <td class="num">${pct(r.verb, r.as.length)}</td>
        <td class="num"><b>${pct(r.full, r.as.length)}</b></td>
        <td>${r.last ? new Date(r.last).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not started"}</td>
      </tr>`).join("") : `<tr><td colspan="6" class="empty">No students yet. Share the practice page link so they can create accounts.</td></tr>`}
    </tbody>`;
  $("students").querySelectorAll("tr.clickable").forEach((tr) => {
    const open = () => { openStudent = openStudent === tr.dataset.id ? null : tr.dataset.id; render(); };
    tr.onclick = open;
    tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
  });
  renderStudentDetail(rows.find((r) => r.s.user_id === openStudent), keys);

  // Questions
  const qrows = keys.map((k) => {
    const as = studentAttempts.filter((a) => a.question_id === k.question_id);
    const wrongS = topPick(as.filter((a) => !a.subject_correct).map((a) => a.subject_words));
    const wrongV = topPick(as.filter((a) => !a.predicate_correct).map((a) => a.predicate_words));
    return { k, n: as.length,
      sOk: as.filter((a) => a.subject_correct).length,
      vOk: as.filter((a) => a.predicate_correct).length,
      full: as.filter(both).length, wrongS, wrongV };
  }).sort((a, b) => (a.n ? a.full / a.n : 2) - (b.n ? b.full / b.n : 2) || b.n - a.n || a.k.q_position - b.k.q_position);

  $("questions").innerHTML = `
    <thead><tr><th class="num">#</th><th>Sentence and answer</th><th class="num">Answers</th><th class="num">Both right</th><th class="num">Subject</th><th class="num">Verb</th><th>Top wrong pick</th></tr></thead>
    <tbody>${qrows.map((r) => `
      <tr>
        <td class="num qnum">${r.k.q_position}</td>
        <td class="sent"><div>${esc(r.k.sentence)}</div>
          <div class="key"><span class="tag s">S</span> ${esc(r.k.subject_words)} <span class="tag v">V</span> ${esc(r.k.predicate_words)}</div></td>
        <td class="num">${r.n}</td>
        <td class="num">${bar(r.full, r.n)}</td>
        <td class="num">${pct(r.sOk, r.n)}</td>
        <td class="num">${pct(r.vOk, r.n)}</td>
        <td class="picks">${r.wrongS ? `<div><span class="tag s">S</span> ${esc(r.wrongS.word)} <span class="muted-sm">×${r.wrongS.count}</span></div>` : ""}
          ${r.wrongV ? `<div><span class="tag v">V</span> ${esc(r.wrongV.word)} <span class="muted-sm">×${r.wrongV.count}</span></div>` : ""}
          ${!r.wrongS && !r.wrongV ? `<span class="muted-sm">–</span>` : ""}</td>
      </tr>`).join("")}
    </tbody>`;
}

function renderStudentDetail(row, keys) {
  const box = $("student-detail");
  if (!row) { box.hidden = true; return; }
  const byQ = new Map(row.as.map((a) => [a.question_id, a]));
  const strip = keys.map((k) => {
    const a = byQ.get(k.question_id);
    const cls = !a ? "" : both(a) ? "right" : a.subject_correct || a.predicate_correct ? "half" : "wrong";
    return `<span class="seg ${cls}" title="Question ${k.q_position}"></span>`;
  }).join("");
  const misses = keys.filter((k) => byQ.has(k.question_id) && !both(byQ.get(k.question_id)));
  box.innerHTML = `
    <h3>${esc(row.s.full_name)}</h3>
    <div class="strip mini">${strip}</div>
    ${misses.length ? `<table class="misses">
      <thead><tr><th class="num">#</th><th>Sentence</th><th>Their pick</th><th>Answer</th></tr></thead>
      <tbody>${misses.map((k) => {
        const a = byQ.get(k.question_id);
        return `<tr><td class="num qnum">${k.q_position}</td><td class="sent">${esc(k.sentence)}</td>
          <td><div class="${a.subject_correct ? "" : "wrong-pick"}"><span class="tag s">S</span> ${esc(a.subject_words)}</div>
              <div class="${a.predicate_correct ? "" : "wrong-pick"}"><span class="tag v">V</span> ${esc(a.predicate_words)}</div></td>
          <td><div><span class="tag s">S</span> ${esc(k.subject_words)}</div><div><span class="tag v">V</span> ${esc(k.predicate_words)}</div></td></tr>`;
      }).join("")}</tbody></table>`
    : `<p class="muted-sm">${row.as.length ? "No misses so far." : "This student hasn't answered any questions yet."}</p>`}`;
  box.hidden = false;
}

// ---------- multiple-choice sets ----------

const snippet = (html, n = 120) => {
  const t = html.replace(/<[^>]+>/g, "").replace(/_{3,}/g, "____");
  return t.length > n ? t.slice(0, n).trimEnd() + "…" : t;
};

// Math stems are LaTeX: show them whole (cutting LaTeX breaks it), with display equations inline.
const qText = (k, n) => k.passage.length ? esc(snippet(k.passage[0], n)) : esc(k.stem.replace(/\\\[/g, "\\(").replace(/\\\]/g, "\\) "));
const isTyped = (k) => !Object.keys(k.choices || {}).length;
const pickText = (k, c) => isTyped(k) ? esc(c) : `${c}. ${esc(k.choices[c] || "")}`;

function typeset(el) {
  if (!window.renderMathInElement) return;
  window.renderMathInElement(el, { delimiters: [{ left: "\\(", right: "\\)", display: false }], throwOnError: false });
}

function renderChoice(set) {
  const isMod = set.kind === "modifier";
  const modKey = new Map(mods.keys.map((k) => [k.question_id, k]));
  const modBy = new Map(mods.attempts.map((a) => [a.user_id + "|" + a.question_id, a]));
  const students = data.students;
  const keys = choice.keys.filter((k) => k.set_id === set.id);
  const total = keys.length;
  const keyIds = new Set(keys.map((k) => k.question_id));
  const byStudent = new Map(students.map((s) => [s.user_id, []]));
  for (const a of choice.attempts) if (keyIds.has(a.question_id) && byStudent.has(a.user_id)) byStudent.get(a.user_id).push(a);
  const all = [...byStudent.values()].flat();

  const finished = students.filter((s) => byStudent.get(s.user_id).length === total).length;
  $("totals").innerHTML = [
    [students.length, "students signed up"],
    [finished, "finished all " + total],
    [all.length, "answers submitted"],
    [pct(all.filter((a) => a.correct).length, all.length), "correct"],
  ].concat(isMod ? [[pct(mods.attempts.filter((a) => keyIds.has(a.question_id) && a.spot_correct).length,
    mods.attempts.filter((a) => keyIds.has(a.question_id)).length), "spotted modifier or not"]] : []).map(([n, l]) => `<div class="total"><span class="total-n">${n}</span><span class="total-l">${l}</span></div>`).join("");

  const rows = students.map((s) => {
    const as = byStudent.get(s.user_id);
    const ms = keys.map((k) => modBy.get(s.user_id + "|" + k.question_id)).filter(Boolean);
    const hls = ms.filter((m) => m.hl_correct !== null);
    return { s, as, right: as.filter((a) => a.correct).length,
      spot: pct(ms.filter((m) => m.spot_correct).length, ms.length), hl: pct(hls.filter((m) => m.hl_correct).length, hls.length),
      last: as.reduce((m, a) => (a.created_at > m ? a.created_at : m), "") };
  });
  $("students").innerHTML = `
    <thead><tr><th>Student</th><th class="num">Answered</th>${isMod ? '<th class="num">Spotted</th><th class="num">Highlight</th>' : ""}<th class="num">Correct</th><th>Last active</th></tr></thead>
    <tbody>${rows.length ? rows.map((r) => `
      <tr class="clickable${openStudent === r.s.user_id ? " open" : ""}" data-id="${r.s.user_id}" tabindex="0">
        <td><div class="name">${esc(r.s.full_name)}</div><div class="muted-sm">${esc(r.s.email)}</div></td>
        <td class="num">${r.as.length} / ${total}</td>
        ${isMod ? `<td class="num">${r.spot}</td><td class="num">${r.hl}</td>` : ""}
        <td class="num"><b>${pct(r.right, r.as.length)}</b></td>
        <td>${r.last ? new Date(r.last).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not started"}</td>
      </tr>`).join("") : `<tr><td colspan="${isMod ? 6 : 4}" class="empty">No students yet.</td></tr>`}
    </tbody>`;
  $("students").querySelectorAll("tr.clickable").forEach((tr) => {
    const open = () => { openStudent = openStudent === tr.dataset.id ? null : tr.dataset.id; render(); };
    tr.onclick = open;
    tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
  });

  // Student detail: their misses
  const row = rows.find((r) => r.s.user_id === openStudent);
  const box = $("student-detail");
  if (!row) box.hidden = true;
  else {
    const byQ = new Map(row.as.map((a) => [a.question_id, a]));
    const misses = keys.filter((k) => byQ.has(k.question_id) && !byQ.get(k.question_id).correct);
    box.innerHTML = `
      <h3>${esc(row.s.full_name)}</h3>
      <div class="strip mini">${keys.map((k) => {
        const a = byQ.get(k.question_id);
        return `<span class="seg ${a ? (a.correct ? "right" : "wrong") : ""}" title="Question ${k.q_position}"></span>`;
      }).join("")}</div>
      ${misses.length ? `<table class="misses"><thead><tr><th class="num">#</th><th>Question</th><th>Their pick</th><th>Answer</th></tr></thead><tbody>
        ${misses.map((k) => {
          const a = byQ.get(k.question_id);
          return `<tr><td class="num qnum">${k.q_position}</td><td class="sent">${qText(k, 120)}</td>
            <td class="wrong-pick">${pickText(k, a.choice)}</td><td>${pickText(k, k.answer)}</td></tr>`;
        }).join("")}</tbody></table>`
        : `<p class="muted-sm">${row.as.length ? "No misses so far." : "This student hasn't answered any questions yet."}</p>`}`;
    box.hidden = false;
    if (set.kind === "math") typeset(box);
  }

  // Questions, most missed first, with how often each choice was picked
  $("questions-note").textContent = "Counts show how many students picked each choice. Green is the answer; red is the most popular wrong choice.";
  const qrows = keys.map((k) => {
    const as = all.filter((a) => a.question_id === k.question_id);
    const counts = Object.fromEntries(["A", "B", "C", "D"].map((L) => [L, as.filter((a) => a.choice === L).length]));
    const wrong = ["A", "B", "C", "D"].filter((L) => L !== k.answer && counts[L] > 0).sort((x, y) => counts[y] - counts[x])[0];
    // typed answers: the most common wrong entries
    const typedWrong = Object.entries(as.filter((a) => !a.correct).reduce((m, a) => ((m[a.choice] = (m[a.choice] || 0) + 1), m), {}))
      .sort((x, y) => y[1] - x[1]).slice(0, 4);
    const ms = mods.attempts.filter((m) => m.question_id === k.question_id);
    const hls = ms.filter((m) => m.hl_correct !== null);
    return { k, n: as.length, right: as.filter((a) => a.correct).length, counts, wrong, typedWrong,
      mk: modKey.get(k.question_id), spot: [ms.filter((m) => m.spot_correct).length, ms.length],
      hl: [hls.filter((m) => m.hl_correct).length, hls.length] };
  }).sort((a, b) => (a.n ? a.right / a.n : 2) - (b.n ? b.right / b.n : 2) || b.n - a.n || a.k.q_position - b.k.q_position);
  $("questions").innerHTML = `
    <thead><tr><th class="num">#</th><th>Question</th><th class="num">Answers</th>${isMod ? '<th class="num">Spotted</th><th class="num">Highlight</th>' : ""}<th class="num">Correct</th><th>Picks</th></tr></thead>
    <tbody>${qrows.map((r) => `
      <tr>
        <td class="num qnum">${r.k.q_position}</td>
        <td class="sent"><div>${qText(r.k, 160)}</div>
          ${isMod && r.mk ? `<div class="key">${r.mk.is_modifier ? "Modifier question" : "Not a modifier question"}</div>` : ""}
          <div class="key">Answer: <b>${pickText(r.k, r.k.answer)}</b></div></td>
        <td class="num">${r.n}</td>
        ${isMod ? `<td class="num">${bar(...r.spot)}</td><td class="num">${r.mk?.is_modifier ? bar(...r.hl) : "–"}</td>` : ""}
        <td class="num">${bar(r.right, r.n)}</td>
        <td>${isTyped(r.k)
          ? (r.typedWrong.length ? `<div class="dist">${r.typedWrong.map(([v, c]) => `<span class="top-wrong">${esc(v)} ×${c}</span>`).join("")}</div>` : '<span class="muted-sm">No wrong answers</span>')
          : `<div class="dist">${["A", "B", "C", "D"].map((L) =>
          `<span class="${L === r.k.answer ? "ans" : L === r.wrong ? "top-wrong" : ""}" title="${esc(r.k.choices[L] || "")}">${L} ${r.counts[L]}</span>`).join("")}</div>`}</td>
      </tr>`).join("")}
    </tbody>`;
  if (set.kind === "math") typeset($("questions"));
}

// ---------- cross out, then find ----------

function renderTrim(set) {
  const students = data.students;
  const keys = trim.keys.filter((k) => k.set_id === set.id);
  const total = keys.length;
  const keyIds = new Set(keys.map((k) => k.question_id));
  const byStudent = new Map(students.map((s) => [s.user_id, []]));
  for (const a of trim.attempts) if (keyIds.has(a.question_id) && byStudent.has(a.user_id)) byStudent.get(a.user_id).push(a);
  const all = [...byStudent.values()].flat();
  const three = (a) => a.removal_correct && a.subject_correct && a.predicate_correct;

  const finished = students.filter((s) => byStudent.get(s.user_id).length === total).length;
  $("totals").innerHTML = [
    [students.length, "students signed up"],
    [finished, "finished all " + total],
    [all.length, "answers submitted"],
    [pct(all.filter(three).length, all.length), "fully correct"],
  ].map(([n, l]) => `<div class="total"><span class="total-n">${n}</span><span class="total-l">${l}</span></div>`).join("");

  const rows = students.map((s) => {
    const as = byStudent.get(s.user_id);
    return { s, as, last: as.reduce((m, a) => (a.created_at > m ? a.created_at : m), ""),
      cut: as.filter((a) => a.removal_correct).length, subj: as.filter((a) => a.subject_correct).length,
      verb: as.filter((a) => a.predicate_correct).length, full: as.filter(three).length };
  });
  $("students").innerHTML = `
    <thead><tr><th>Student</th><th class="num">Answered</th><th class="num">Cross out</th><th class="num">Subject</th><th class="num">Verb</th><th class="num">All three</th><th>Last active</th></tr></thead>
    <tbody>${rows.length ? rows.map((r) => `
      <tr class="clickable${openStudent === r.s.user_id ? " open" : ""}" data-id="${r.s.user_id}" tabindex="0">
        <td><div class="name">${esc(r.s.full_name)}</div><div class="muted-sm">${esc(r.s.email)}</div></td>
        <td class="num">${r.as.length} / ${total}</td>
        <td class="num">${pct(r.cut, r.as.length)}</td>
        <td class="num">${pct(r.subj, r.as.length)}</td>
        <td class="num">${pct(r.verb, r.as.length)}</td>
        <td class="num"><b>${pct(r.full, r.as.length)}</b></td>
        <td>${r.last ? new Date(r.last).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "Not started"}</td>
      </tr>`).join("") : `<tr><td colspan="7" class="empty">No students yet.</td></tr>`}
    </tbody>`;
  $("students").querySelectorAll("tr.clickable").forEach((tr) => {
    const open = () => { openStudent = openStudent === tr.dataset.id ? null : tr.dataset.id; render(); };
    tr.onclick = open;
    tr.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } };
  });

  const row = rows.find((r) => r.s.user_id === openStudent);
  const box = $("student-detail");
  if (!row) box.hidden = true;
  else {
    const byQ = new Map(row.as.map((a) => [a.question_id, a]));
    const misses = keys.filter((k) => byQ.has(k.question_id) && !three(byQ.get(k.question_id)));
    box.innerHTML = `
      <h3>${esc(row.s.full_name)}</h3>
      <div class="strip mini">${keys.map((k) => {
        const a = byQ.get(k.question_id);
        const n = a ? [a.removal_correct, a.subject_correct, a.predicate_correct].filter(Boolean).length : -1;
        return `<span class="seg ${n === 3 ? "right" : n === 0 ? "wrong" : n > 0 ? "half" : ""}" title="Question ${k.q_position}"></span>`;
      }).join("")}</div>
      ${misses.length ? `<table class="misses"><thead><tr><th class="num">#</th><th>Sentence</th><th>What went wrong</th><th>Answer</th></tr></thead><tbody>
        ${misses.map((k) => {
          const a = byQ.get(k.question_id);
          const notes = [
            !a.removal_correct && a.missed_words ? `Left in: <span class="wrong-pick">${esc(a.missed_words)}</span>` : "",
            a.cut_core_words ? `Crossed out: <span class="wrong-pick">${esc(a.cut_core_words)}</span>` : "",
            !a.subject_correct ? `<span class="tag s">S</span> <span class="wrong-pick">${esc(a.subject_words)}</span>` : "",
            !a.predicate_correct ? `<span class="tag v">V</span> <span class="wrong-pick">${esc(a.predicate_words)}</span>` : "",
          ].filter(Boolean).map((x) => `<div>${x}</div>`).join("");
          return `<tr><td class="num qnum">${k.q_position}</td><td class="sent">${esc(k.sentence)}</td><td>${notes}</td>
            <td><div><span class="tag s">S</span> ${esc(k.subject_words)}</div><div><span class="tag v">V</span> ${esc(k.predicate_words)}</div></td></tr>`;
        }).join("")}</tbody></table>`
        : `<p class="muted-sm">${row.as.length ? "No misses so far." : "This student hasn't answered any questions yet."}</p>`}`;
    box.hidden = false;
    if (set.kind === "math") typeset(box);
  }

  $("questions-note").textContent = '"Left in most" is the extra information students most often forgot to cross out.';
  const qrows = keys.map((k) => {
    const as = all.filter((a) => a.question_id === k.question_id);
    return { k, n: as.length, full: as.filter(three).length,
      cut: as.filter((a) => a.removal_correct).length, subj: as.filter((a) => a.subject_correct).length,
      verb: as.filter((a) => a.predicate_correct).length,
      leftIn: topPick(as.filter((a) => !a.removal_correct && a.missed_words).map((a) => a.missed_words)),
      wrongS: topPick(as.filter((a) => !a.subject_correct).map((a) => a.subject_words)),
      wrongV: topPick(as.filter((a) => !a.predicate_correct).map((a) => a.predicate_words)) };
  }).sort((a, b) => (a.n ? a.full / a.n : 2) - (b.n ? b.full / b.n : 2) || b.n - a.n || a.k.q_position - b.k.q_position);
  $("questions").innerHTML = `
    <thead><tr><th class="num">#</th><th>Sentence and trimmed answer</th><th class="num">Answers</th><th class="num">All three</th><th class="num">Cross out</th><th class="num">Subject</th><th class="num">Verb</th><th>Left in most / top wrong picks</th></tr></thead>
    <tbody>${qrows.map((r) => `
      <tr>
        <td class="num qnum">${r.k.q_position}</td>
        <td class="sent"><div>${esc(r.k.sentence)}</div><div class="key">${esc(r.k.trimmed)}</div></td>
        <td class="num">${r.n}</td>
        <td class="num">${bar(r.full, r.n)}</td>
        <td class="num">${pct(r.cut, r.n)}</td>
        <td class="num">${pct(r.subj, r.n)}</td>
        <td class="num">${pct(r.verb, r.n)}</td>
        <td class="picks">${r.leftIn ? `<div>Left in: ${esc(r.leftIn.word)} <span class="muted-sm">×${r.leftIn.count}</span></div>` : ""}
          ${r.wrongS ? `<div><span class="tag s">S</span> ${esc(r.wrongS.word)} <span class="muted-sm">×${r.wrongS.count}</span></div>` : ""}
          ${r.wrongV ? `<div><span class="tag v">V</span> ${esc(r.wrongV.word)} <span class="muted-sm">×${r.wrongV.count}</span></div>` : ""}
          ${!r.leftIn && !r.wrongS && !r.wrongV ? `<span class="muted-sm">–</span>` : ""}</td>
      </tr>`).join("")}
    </tbody>`;
}

function topPick(words) {
  const counts = new Map();
  for (const w of words) counts.set(w, (counts.get(w) || 0) + 1);
  let best = null;
  for (const [word, count] of counts) if (!best || count > best.count) best = { word, count };
  return best;
}

function bar(n, d) {
  if (!d) return `<span class="muted-sm">–</span>`;
  const p = Math.round((100 * n) / d);
  const color = p >= 80 ? "var(--ok)" : p >= 50 ? "var(--half)" : "var(--bad)";
  return `<span class="bar"><span style="width:${p}%;background:${color}"></span></span> ${p}%`;
}

$("refresh").onclick = load;
const out = async () => { await api.signOut(); location.reload(); };
$("dash-out").onclick = out;
$("denied-out").onclick = out;

start().catch((e) => {
  $("loading").innerHTML = `<p class="error">The dashboard couldn't load: ${esc(e.message)}. Refresh the page to try again.</p>`;
  show("loading");
});

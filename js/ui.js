// Small helpers shared by the student page modules.
export const $ = (id) => document.getElementById(id);

const SCREENS = ["loading", "auth", "profile", "menu", "practice", "mc", "trim", "lesson", "done"];
const SCENIC = new Set(["auth", "profile", "menu", "done"]);
const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function show(screen) {
  for (const s of SCREENS) if ($(s)) $(s).hidden = s !== screen;
  document.body.dataset.screen = screen;
  scene(SCENIC.has(screen));
}

// The dusk video plays only behind the scenic screens, and never under Reduce Motion.
function scene(on) {
  const v = $("ambient-video");
  if (!v) return;
  if (!v.dataset.wired) {
    v.dataset.wired = "1";
    v.addEventListener("playing", () => document.body.classList.add("scene-live"), { once: true });
  }
  if (on && !calm.matches) v.play().catch(() => {});
  else v.pause();
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Question text from the database may contain <i> (titles), <u> (underlined portions) and
// <em>/<b> (emphasis in explanations). Escape everything, allow only those tags back,
// and draw "______" as a blank line.
export function richText(s) {
  return esc(s)
    .replace(/&lt;(\/?)(i|u|em|b)&gt;/g, "<$1$2>")
    .replace(/_{3,}/g, '<span class="blank" aria-label="blank"></span>');
}

// Done screen shared by every set.
export function showDone({ title, score, detail, onReview }) {
  $("done-title").textContent = title;
  $("done-score").textContent = score;
  $("done-detail").textContent = detail;
  $("review").onclick = onReview;
  show("done");
}

// Math is written as LaTeX between \( \) (inline) and \[ \] (display); KaTeX draws it.
export function typeset(el) {
  if (!el || !window.renderMathInElement) return;
  window.renderMathInElement(el, {
    delimiters: [{ left: "\\[", right: "\\]", display: true }, { left: "\\(", right: "\\)", display: false }],
    throwOnError: false,
  });
  // Keep punctuation that follows an equation on the same line as it ("…, where a, b, and c").
  for (const k of el.querySelectorAll(".katex:not(.katex-display .katex)")) {
    const t = k.nextSibling;
    const m = t && t.nodeType === Node.TEXT_NODE && t.data.match(/^[,.;:!?)]+/);
    if (!m || k.parentElement.classList.contains("nobr")) continue;
    const wrap = document.createElement("span");
    wrap.className = "nobr";
    k.replaceWith(wrap);
    wrap.append(k, m[0]);
    t.data = t.data.slice(m[0].length);
  }
}

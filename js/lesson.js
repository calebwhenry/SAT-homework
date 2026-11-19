// The Modifiers lesson. It has its own address (#<set id>/lesson), so it can be opened any time:
// from the home screen, the Lesson button on the question screen, or "Review the lesson".
import { $, show } from "./ui.js?v=20261119115517";

const KEY = (id) => `lesson-seen:${id}`;

export function lessonSeen(setId) {
  try { return localStorage.getItem(KEY(setId)) === "1"; } catch { return false; }
}

export function openLesson(set) {
  const started = lessonSeen(set.id);   // seen before: they're coming back from the questions
  try { localStorage.setItem(KEY(set.id), "1"); } catch { /* private mode: fine */ }
  for (const b of document.querySelectorAll("[data-lesson-start]")) {
    b.href = "#" + encodeURIComponent(set.id);
    b.textContent = started ? "Back to the questions" : "Start the questions";
  }
  show("lesson");
  $("lesson-scroll").scrollTop = 0;
  window.scrollTo(0, 0);
}

// Practice check: tap the noun the modifier describes.
document.querySelectorAll(".try-it").forEach((box) => {
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-right]");
    if (!b || box.classList.contains("solved")) return;
    const ok = b.dataset.right === "yes";
    b.classList.add(ok ? "ok" : "bad");
    const out = box.querySelector(".try-out");
    out.hidden = false;
    out.className = "try-out " + (ok ? "is-ok" : "is-bad");
    out.innerHTML = ok ? box.dataset.yes : `${b.dataset.why || ""} ${box.dataset.no}`;
    if (ok) box.classList.add("solved");
  });
});

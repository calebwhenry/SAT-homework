// The Modifiers lesson: shown before the first question, and from "Review the lesson".
import { $, show } from "./ui.js?v=20261118160102";

let onDone = null;

export function openLesson(done) {
  onDone = done;
  show("lesson");
  $("lesson-scroll").scrollTop = 0;
  window.scrollTo(0, 0);
}

for (const b of document.querySelectorAll("[data-lesson-start]")) {
  b.onclick = () => (onDone ? onDone() : (location.hash = ""));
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

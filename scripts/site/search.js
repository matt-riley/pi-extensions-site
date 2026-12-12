// The server-rendered catalogue remains the index even when scripts are disabled.
const dialog = document.querySelector("dialog");
const input = dialog.querySelector("input");
const results = dialog.querySelector(".matches");
const statusLine = dialog.querySelector('[role="status"]');
const entries = [...document.querySelectorAll(".catalogue-list a")].map((link) => ({
  url: link.href,
  category: link.closest("section").id,
  name: (link.querySelector("h4, code") ?? link).textContent.trim(),
  text: link.textContent.toLowerCase(),
}));

function search() {
  const needle = input.value.trim().toLowerCase();
  const terms = needle.split(/\s+/);
  const matches = entries
    .filter((item) => terms.every((term) => item.text.includes(term)))
    .sort((a, b) => Number(b.name.toLowerCase() === needle) - Number(a.name.toLowerCase() === needle));
  statusLine.textContent = matches.length
    ? `${matches.length} result${matches.length === 1 ? "" : "s"}`
    : "No matches. Try a shorter name.";
  results.replaceChildren(
    ...matches.map((item) => {
      const link = document.createElement("a");
      link.href = item.url;
      link.textContent = item.name;
      const category = document.createElement("small");
      category.textContent = item.category;
      link.append(category);
      return link;
    }),
  );
  results.scrollTop = 0;
}

function openSearch() {
  input.value = "";
  search();
  dialog.showModal();
  input.focus();
}

document.querySelector("#find a").textContent = "Search the catalogue ↗";
for (const link of document.querySelectorAll(".find-link, #find a")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    openSearch();
  });
}
input.addEventListener("input", search);
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    results.querySelector("a")?.click();
  }
});
if (location.hash === "#find") {
  history.replaceState(null, "", location.pathname + location.search);
  openSearch();
}

// Keep the enlarged view through pauses so the terminal can be read frame by frame.
const player = document.querySelector("#intro video");
if (player) {
  const workflow = player.closest(".workflow");
  const resize = document.createElement("button");
  resize.type = "button";
  resize.className = "player-size";
  resize.hidden = true;
  player.after(resize);

  function setWide(wide, ended = false) {
    // Measure the live frame first, including any unfinished resize.
    const before = player.getBoundingClientRect();
    const height = workflow.offsetHeight;
    workflow.classList.remove("resizing");
    workflow.classList.toggle("wide", wide);
    resize.hidden = ended;
    resize.textContent = wide ? "Compact view" : "Expand video";
    const after = player.getBoundingClientRect();
    const animate = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches && after.width > 0 && after.height > 0;
    if (!ended) player.scrollIntoView({ block: "center", behavior: animate ? "smooth" : "instant" });
    if (!animate) return;

    // The grid changes rows. Animate from the previous rectangle without replacing the video.
    workflow.style.setProperty("--previous-height", height + "px");
    workflow.style.setProperty("--next-height", workflow.offsetHeight + "px");
    player.style.setProperty("--previous-frame",
      `translate(${before.left - after.left}px, ${before.top - after.top}px) scale(${before.width / after.width}, ${before.height / after.height})`);
    workflow.classList.add("resizing");
  }

  player.addEventListener("animationend", (event) => {
    if (event.animationName === "resize-player") workflow.classList.remove("resizing");
  });

  player.addEventListener("play", () => {
    if (!resize.hidden) return;
    setWide(true);
  });
  resize.addEventListener("click", () => setWide(!workflow.classList.contains("wide")));
  player.addEventListener("ended", () => {
    setWide(false, true);
  });

  const chapters = workflow.querySelector(".chapters");
  if (chapters) {
    chapters.hidden = false;
    for (const button of chapters.querySelectorAll("button")) {
      button.addEventListener("click", () => {
        player.currentTime = Number(button.dataset.seek);
        player.play().catch(() => player.focus());
      });
    }
  }
}

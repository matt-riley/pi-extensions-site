// HTML shell and fragments for the generated documentation site.
import { captionAsset } from "./videos.mjs";

const SITE_REPO = "matt-riley/pi-extensions-site";
export const CONTENT_REPO = "matt-riley/pi-extensions";
export const SITE_URL = "https://pi-extensions.mattriley.tools";
const SITE_NAME = "pi-extensions";
// One π drawn as three strokes for the favicon and 404 page.
const PI_PATHS =
  "<path d='M16 40c5-11 11-14 21-14h47'/><path d='M42 26v34c0 10-4 16-13 18'/><path d='M66 26v37c0 11 6 16 17 12'/>";
const piMark = (className) =>
  `<svg class="${className}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">${PI_PATHS}</svg>`;
const FAVICON =
  "data:image/svg+xml," +
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%23ff6c2f'/>" +
  `<g fill='none' stroke='%231a1917' stroke-width='9' stroke-linecap='round' stroke-linejoin='round'>${PI_PATHS}</g></svg>`;

// "3" followed by `count` decimals of π (Machin's formula), the footer texture.
function piDigits(count) {
  const scale = 10n ** BigInt(count + 10);
  const arctanInverse = (x) => {
    let term = scale / x;
    let sum = term;
    let sign = -1n;
    for (let k = 3n; term > 0n; k += 2n, sign = -sign) {
      term /= x * x;
      sum += sign * (term / k);
    }
    return sum;
  };
  return (16n * arctanInverse(5n) - 4n * arctanInverse(239n)).toString().slice(0, count + 1);
}
const PI_DECIMALS = piDigits(320).slice(1);

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function link(url, label, current) {
  const active = url === current ? ' aria-current="page"' : "";
  return `<a href="${escapeHtml(url)}"${active}>${escapeHtml(label)}</a>`;
}

function navGroup(title, items, current) {
  if (items.length === 0) return "";
  const entries = items
    .map((item) => `        <li>${link(item.url, item.label, current)}</li>`)
    .join("\n");
  const proseClass = title === "Guides" ? " nav-group-prose" : "";
  return `      <section class="nav-group${proseClass}">
        <details${items.some(item => item.url === current) ? " open" : ""}>
        <summary>${escapeHtml(title)} <span>${items.length}</span></summary>
        <ul>
${entries}
        </ul>
        </details>
      </section>`;
}

function renderSidebar(model, current) {
  const groups = [
    ["Extensions", model.extensions],
    ["Prompts", model.prompts],
    ["Skills", model.skills],
    ["Guides", model.guides],
  ]
    .map(([title, items]) => navGroup(title, items, current))
    .filter(Boolean)
    .join("\n");
  // The checkbox opens the navigation on narrow screens without any script.
  return `    <div class="sidebar">
      <input class="nav-toggle" type="checkbox" id="nav-toggle" />
      <label class="nav-toggle-label" for="nav-toggle">Browse the docs</label>
      <nav class="nav" aria-label="Documentation">
        <p class="nav-home">${link(model.gettingStarted.url, "Getting started", current)}</p>
${groups}
      </nav>
    </div>`;
}

function footer({ contentSha, siteSha }) {
  const commit = (repo, sha, label) =>
    sha === "local"
      ? `${label}@local`
      : `<a href="https://github.com/${repo}/commit/${escapeHtml(sha)}">${label}@${escapeHtml(sha.slice(0, 7))}</a>`;
  return `      Content from ${commit(CONTENT_REPO, contentSha, "pi-extensions")} · built by
      ${commit(SITE_REPO, siteSha, "site")} · <a href="/llms.txt">llms.txt</a>`;
}

/**
 * An asset's URL with its content hash (`?v=`), so a changed file is fetched at once. Assets are
 * cached for hours under a fixed name; without the hash a deploy that changes HTML and CSS
 * together can pair new HTML with a stale stylesheet (the intro video once rendered at its full
 * 1920px width that way). `build.assets` maps a file under assets/ to its hash.
 */
export function assetUrl(file, build) {
  const version = build?.assets?.[file];
  return `/assets/${file}${version ? `?v=${version}` : ""}`;
}

export function renderPageVideo(entry, origin, build, caption = "") {
  if (!entry) return "";
  const media = (asset) => escapeHtml(origin === null ? assetUrl(asset.key, build) : `${origin}/${asset.key}`);
  const chapters = entry.chapters?.map(({ label, start }) =>
    `<button type="button" data-seek="${Number(start)}">${escapeHtml(label)}</button>`).join(" ");
  return `<figure class="page-video">
          <video controls preload="none" playsinline width="1920" height="1080" poster="${media(entry.poster)}">
            ${entry.webm ? `<source src="${media(entry.webm)}" type="video/webm" />` : ""}
            <source src="${media(entry.mp4)}" type="video/mp4" />
            <track kind="captions" src="${escapeHtml(assetUrl(captionAsset(entry), build))}" srclang="en" label="English (narration)" />
          </video>
          ${chapters ? `<div hidden class="chapters" aria-label="Video chapters" role="group">Jump to ${chapters}</div>` : ""}${caption ? `\n          <figcaption>${caption}</figcaption>` : ""}
        </figure>`;
}

export function renderPage({ model, current, title, description, content, build, video, mediaOrigin, indexable = true }) {
  if (video) content = content.replace(/<\/h1>/, (heading) => `${heading}\n${renderPageVideo(video, mediaOrigin, build)}`);
  const pageTitle = current === "/" ? SITE_NAME : `${title} — ${SITE_NAME}`;
  const canonical = escapeHtml(SITE_URL + current);
  const alternate = indexable && current !== "/"
    ? `\n    <link rel="alternate" type="text/markdown" href="${escapeHtml(`${SITE_URL}${current}index.md`)}" />`
    : "";
  const metadata = indexable
    ? `<link rel="canonical" href="${canonical}" />${alternate}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:title" content="${escapeHtml(pageTitle)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${escapeHtml(pageTitle)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />`
    : '<meta name="robots" content="noindex" />';
  // The landing page and 404 already link everywhere, so they skip the sidebar.
  const sidebar = current === "/" || current === "/404" ? "" : `${renderSidebar(model, current)}\n`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    ${metadata}
    <link rel="icon" href="${FAVICON}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,700..900,60,1;1,9..144,700..900,60,1&amp;family=IBM+Plex+Mono:ital,wght@0,400;0,500;0,600;1,400&amp;family=Space+Grotesk:wght@400..700&amp;display=swap" />
    ${current === "/" ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&amp;display=swap" />' : ""}
    <link rel="stylesheet" href="${assetUrl("style.css", build)}" />
  </head>
  <body>
    <a class="skip-link" href="#main-content">Skip to content</a>
    <header class="topbar">
      <a class="brand" href="/"><span><b>pi</b>-extensions</span></a>
      <a class="start-link" href="/getting-started/">Getting started</a>
      <a class="jump-link" href="/#extensions">Extensions</a>
      <a class="jump-link" href="/#guides">Guides</a>
      <a class="repo" href="https://github.com/${CONTENT_REPO}">GitHub</a>
      <a class="find-link" href="/#find" aria-label="Find in catalogue"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l7 7"/></svg> Find<span>…</span></a>
    </header>
    ${current === "/" ? `<script defer src="${assetUrl("search.js", build)}"></script>
    <dialog aria-label="Search the catalogue">
      <form method="dialog"><input type="search" aria-label="Find in catalogue" placeholder="Find a command or topic" autofocus /><button>Close</button></form>
      <p role="status"></p>
      <div class="matches"></div>
    </dialog>` : ""}
    <div class="shell${sidebar ? "" : " wide"}">
${sidebar}      <main class="content" id="main-content">
${content}
      </main>
    </div>
    <footer class="footer">
      <p class="footer-digits" aria-hidden="true">3.${PI_DECIMALS}</p>
      <p class="footer-meta">
${footer(build)}
      </p>
    </footer>
  </body>
</html>
`;
}

// Set the shared "pi-" prefix in mono while the extension name leads.
function extensionName(label) {
  return label.startsWith("pi-") ? `<span>pi-</span>${escapeHtml(label.slice(3))}` : escapeHtml(label);
}

function extensionEntry(extension) {
  return `        <li class="extension-entry">
          <a href="${escapeHtml(extension.url)}">
            <h4>${extensionName(extension.label)}</h4>
            <p>${escapeHtml(extension.description)}</p>
          </a>
        </li>`;
}

function renderExtensionIndex(extensions) {
  const spreads = [];
  for (const extension of extensions) {
    const initial = extension.label.replace(/^pi-/i, "").charAt(0).toUpperCase();
    let range = "Other";
    if (/^[A-Z]$/.test(initial)) {
      range = initial < "E" ? "A–D" : initial < "Q" ? "E–P" : "Q–Z";
    }
    if (spreads.at(-1)?.range !== range) spreads.push({ range, entries: [] });
    spreads.at(-1).entries.push(extension);
  }
  const layouts = { "A–D": "opening", "E–P": "inset" };
  return spreads.map(({ range, entries }) => `        <div class="extension-spread extension-spread--${layouts[range] ?? "index"}">
          <h3 class="range-heading">${range}</h3>
          <ul class="catalogue-list extension-list" role="list">
${entries.map(extensionEntry).join("\n")}
          </ul>
        </div>`).join("\n");
}

export function renderLanding({ model, build, video, mediaOrigin }) {
  const linkList = (items, renderLabel) =>
    items.length === 0
      ? ""
      : `\n${items.map((item) => `        <li><a href="${escapeHtml(item.url)}">${renderLabel(item)}</a></li>`).join("\n")}`;
  const commandLabel = (label, title) =>
    `<code>${escapeHtml(label)}</code>${title ? ` <span class="entry-separator">—</span> <span class="entry-title">${escapeHtml(title)}</span>` : ""}`;
  const linkSection = (id, heading, items, renderLabel) => `      <section class="index catalogue" id="${id}">
        <h2>${heading} <span class="tally">${items.length}</span></h2>
        <ul class="catalogue-list reference-list" role="list">${linkList(items, renderLabel)}
        </ul>
      </section>`;
  const count = (items, noun, id) =>
    `<li><a href="#${id}"><b>${items.length}</b> ${noun}${items.length === 1 ? "" : "s"}</a></li>`;
  const available = new Set([...model.extensions, ...model.prompts].map(item => item.url));
  const steps = [
    ["/plan", "/extensions/plan-mode/"],
    ["/workflow", "/prompts/workflow/"],
    ["/review", "/prompts/review/"],
    ["/ship", "/prompts/ship/"],
    ["/retro", "/prompts/retro/"],
  ].filter(([, url]) => available.has(url))
    .map(([label, url]) => link(url, label, "/"))
    .join(" ");
  const content = `      <section class="hero">
        <h1 aria-label="pi-extensions">
          <svg viewBox="0 0 1000 164" aria-hidden="true" focusable="false">
            <text x="1" y="146" textLength="990" lengthAdjust="spacingAndGlyphs">pi-extensions</text>
          </svg>
        </h1>
        <img class="cover-art" src="${assetUrl("art/cover.webp", build)}" width="1536" height="1024" alt="" fetchpriority="high" />
        <div class="lead">
          <div class="folio"><i>No. 01</i> <a href="#install">Install ↓</a></div>
          <p>${escapeHtml(model.description)}</p>
          <a class="lead-story" href="${video ? "#intro" : "/getting-started/"}">
            <em>From /plan <br />to /ship</em>
            <span>${video ? "Watch the workflow" : "Getting started"} ↗</span>
          </a>
        </div>
        <ul class="stats">
          ${count(model.extensions, "extension", "extensions")}
          ${count(model.prompts, "prompt", "prompts")}
          ${count(model.skills, "skill", "skills")}
          ${count(model.guides, "guide", "guides")}
        </ul>
      </section>
${video ? `      <section id="intro">
        <div class="paste-up">
          <img src="${assetUrl("art/xerox.webp", build)}" width="1536" height="1024" loading="lazy" alt="" />
          <h2><span>Ship a</span> <span>feature</span></h2>
        </div>
        <div class="workflow">
          <div>
            <p>Watch Pi plan a change, check the code and ask before pushing.</p>
            ${steps ? `<nav aria-label="Workflow commands">${steps}</nav>` : ""}
          </div>
          ${renderPageVideo(video, mediaOrigin, build, "Recorded in Pi with scripted model replies.")}
        </div>
      </section>
` : ""}
      <section id="install">
        <div>
          <h2>Install</h2>
          <div class="hero-links">
            <a class="button" href="/getting-started/">Getting started</a>
            <a class="button ghost" href="https://github.com/${CONTENT_REPO}">Source</a>
          </div>
        </div>
        <div class="terminal">
          <p class="terminal-bar">Terminal</p>
          <pre><code><span class="line">git clone https://github.com/${CONTENT_REPO} \\
    ~/.pi/agent/extensions/pi-extensions</span>
<span class="line">cd ~/.pi/agent/extensions/pi-extensions &amp;&amp; npm install</span></code></pre>
          <p class="terminal-note">Then run <code>/reload</code> in pi. See Getting started for prompt and skill setup.</p>
        </div>
      </section>
      <div id="find"><a href="#extensions">Browse the catalogue ↓</a></div>
      <section class="index catalogue" id="extensions">
        <h2>Extensions <span class="tally">${model.extensions.length}</span></h2>
${renderExtensionIndex(model.extensions)}
      </section>
${linkSection("prompts", "Prompts", model.prompts, (prompt) => commandLabel(prompt.label, prompt.title))}
${linkSection("skills", "Skills", model.skills, (skill) => commandLabel(skill.label, skill.title === skill.label ? "" : skill.title))}
${linkSection("guides", "Guides", model.guides, (guide) => `<span class="entry-title">${escapeHtml(guide.title)}</span>`)}`;
  return renderPage({
    model,
    current: "/",
    title: SITE_NAME,
    description: model.description,
    content,
    build,
  });
}

export function renderNotFound({ model, build }) {
  const content = `      <section class="notfound">
        <p class="notfound-code" aria-hidden="true">4${piMark("notfound-mark")}4</p>
        <h1>Page not found</h1>
        <p>That page does not exist. Try one of these starting points:</p>
        <ul class="links">
          <li><a href="/">Home</a></li>
          <li><a href="/getting-started/">Getting started</a></li>
          <li><a href="/#extensions">Extensions (${model.extensions.length})</a></li>
          <li><a href="/#prompts">Prompts (${model.prompts.length})</a></li>
          <li><a href="/#skills">Skills (${model.skills.length})</a></li>
          <li><a href="/#guides">Guides (${model.guides.length})</a></li>
        </ul>
      </section>`;
  return renderPage({
    model,
    current: "/404",
    title: "Page not found",
    indexable: false,
    description: "That page does not exist.",
    content,
    build,
  });
}

/* Minimal hash router with query parsing and race-safe async renders. */

const routes = new Map();
let current = { path: "home", query: {}, raw: "" };
let token = 0;

function escHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function parseHash() {
  let raw = location.hash.replace(/^#\/?/, "");
  try { raw = decodeURI(raw); } catch { /* keep raw hash if malformed */ }
  const [pathPart, queryPart = ""] = raw.split("?");
  const path = (pathPart || "home").replace(/\/+$/, "") || "home";
  const query = {};
  for (const pair of queryPart.split("&")) {
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const k = eq >= 0 ? pair.slice(0, eq) : pair;
    const v = eq >= 0 ? pair.slice(eq + 1) : "";
    let key = k, value = v;
    try { key = decodeURIComponent(k); } catch { /* keep raw key */ }
    try { value = decodeURIComponent(v.replace(/\+/g, " ")); } catch { /* keep raw value */ }
    if (key) query[key] = value;
  }
  return { path, query, raw };
}

export function registerRoute(path, view) {
  routes.set(path, view);
}

export function currentRoute() { return current; }

export function navigate(path, { replace = false } = {}) {
  const hash = "#/" + String(path).replace(/^#?\/?/, "");
  if (location.hash === hash) { handleRoute(); return; }
  if (replace) location.replace(hash);
  else location.hash = hash;
}

export function routeHref(path) { return "#/" + String(path).replace(/^#?\/?/, ""); }

export async function handleRoute(root, hooks = {}) {
  const parsed = parseHash();
  current = parsed;
  const view = routes.get(parsed.path);
  const my = ++token;
  if (hooks.onBeforeRoute && hooks.onBeforeRoute(parsed) === false) return;
  if (!view) {
    if (my === token) {
      document.title = "Page not found · GNDEC Pulse";
      root.innerHTML = `<div class="page"><div class="card"><div class="empty"><span class="empty-ico">?</span><strong>Page not found</strong><p>The page “${escHtml(parsed.path)}” doesn't exist. Use the navigation or press Ctrl K to search.</p><div class="row wrap" style="justify-content:center"><a class="btn btn-primary" href="#/home">Back to home</a><button class="btn btn-outline" type="button" data-route-search>Search Pulse</button></div></div></div></div>`;
      root.querySelector("[data-route-search]")?.addEventListener("click", () => {
        try { window.dispatchEvent(new CustomEvent("pulse:open-palette")); } catch { /* ignore */ }
      });
      if (hooks.onAfterRoute) hooks.onAfterRoute(parsed);
    }
    return;
  }
  try {
    await view.render(root, parsed, () => my === token);
  } catch (err) {
    console.error("Route render failed:", err);
    if (my !== token) return;
    const message = String(err?.message || err || "Unknown error");
    root.innerHTML = `<div class="page"><div class="card"><div class="empty"><span class="empty-ico">!</span><strong>Something went wrong rendering this page</strong><p>${escHtml(message)}</p><div class="row wrap" style="justify-content:center"><button class="btn btn-primary" type="button" data-route-retry>Try again</button><a class="btn btn-outline" href="#/home">Back to home</a></div></div></div></div>`;
    root.querySelector("[data-route-retry]")?.addEventListener("click", () => { handleRoute(root, hooks); });
    return;
  }
  if (my === token) {
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    if (hooks.onAfterRoute) hooks.onAfterRoute(parsed);
  }
}

export function rerender(root, hooks) { return handleRoute(root, hooks); }

/**
 * Plain-JS twin of the route sync in the live app's inspector client (packages/sandbox
 * template), injected into instant-preview HTML: reports route changes to the builder and
 * follows its address bar. Inert when the page is opened outside the builder.
 */
export const INSTANT_ROUTE_SYNC_SCRIPT = `(function () {
  if (window.parent === window) return;
  var PROTOCOL = "sparkweb:bridge:v1";
  function route() { return location.pathname + location.search + location.hash; }
  var last = "";
  function report() {
    var r = route();
    if (r === last) return;
    last = r;
    window.parent.postMessage({ protocol: PROTOCOL, type: "PREVIEW_NAVIGATE", source: "sparkweb:instant", payload: { path: r }, timestamp: Date.now() }, "*");
  }
  ["pushState", "replaceState"].forEach(function (method) {
    var original = history[method];
    history[method] = function () {
      var result = original.apply(this, arguments);
      setTimeout(report, 0);
      return result;
    };
  });
  addEventListener("popstate", report);
  addEventListener("hashchange", report);
  addEventListener("message", function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.protocol !== PROTOCOL || data.type !== "PREVIEW_NAVIGATE") return;
    var target = data.payload && typeof data.payload.path === "string" ? data.payload.path : "/";
    var url;
    try { url = new URL(target, location.origin); } catch (e) { return; }
    if (url.origin !== location.origin) return;
    var next = url.pathname + url.search + url.hash;
    if (next === route()) return;
    if (url.pathname === location.pathname && url.search === location.search) { location.hash = url.hash; return; }
    history.pushState(history.state, "", next);
    dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
  });
  report();
})();`;

/** Adds the route sync script as the first thing in <head> (or the document). */
export function injectRouteSync(html: string): string {
  const tag = `<script data-spark-route-sync>${INSTANT_ROUTE_SYNC_SCRIPT}</script>`;
  const headMatch = /<head[^>]*>/i.exec(html);
  if (headMatch) {
    const at = headMatch.index + headMatch[0].length;
    return `${html.slice(0, at)}${tag}${html.slice(at)}`;
  }
  return `${tag}${html}`;
}

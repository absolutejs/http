// Only inspect syntax. Never send a request, run a fixture or display a URL.
const root = "@absolutejs/http";
const target = (name, path = "", methods = []) => ({
  name,
  from: root + path,
  methods,
});
const targets = [
  target("createAbsoluteHttpTransport", "", ["fetch"]),
  target("createSsrHttpTransport", "/ssr", ["fetch"]),
  target("createWebHttpTransport", "/web", ["fetch"]),
  target("createTestHttpTransport", "/testing", ["fetch"]),
  target("createAbsoluteHttpClient", "", [
    "delete",
    "fetch",
    "get",
    "json",
    "origin",
    "patch",
    "post",
    "put",
    "request",
    "text",
  ]),
  target("installAbsoluteHttpTransport"),
  target("installAbsoluteHttpTransport", "/runtime"),
  target("withAbsoluteHttpTransport", "/bun"),
  target("inspectAbsoluteHttpConformance", "/conformance"),
  target("assertAbsoluteHttpConformance", "/conformance"),
];
function inspectHttp(r, { absent, unknown }) {
  const { call, get, prod, pending, warnings, errors } = r;
  const name = call.name;
  const runtimes = ["native", "ssr", "test", "web"];
  function check(v, key, valid, optional = false) {
    if (v === unknown) pending.add(key);
    else if (!(optional && v === absent) && !valid(v))
      errors.add("Check " + key);
  }
  function origin(v, optional = false) {
    if (v === absent && optional) return;
    if (v === unknown) {
      pending.add("origin");
      return;
    }
    try {
      if (typeof v !== "string" || !/^https?:\/\/[^/\\?#@\s]+\/?$/iu.test(v))
        throw Error();
      const u = new URL(v);
      if (u.hostname.includes("*") || u.username || u.password) throw Error();
      if (u.protocol === "http:") {
        if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
          throw Error();
        if (prod) warnings.add("Use a deployed HTTPS origin in production");
      }
      return u.origin;
    } catch {
      errors.add(
        "Supply an HTTPS origin without credentials, path, query or fragment. HTTP is limited to loopback",
      );
    }
  }
  function transport(key) {
    const factory =
      key === "$self" ? call.argumentAdapters(0, false)[0] : call.factory(key);
    const found = targets.find(
      (t) =>
        t.from === factory?.from &&
        t.name === factory?.name &&
        t.methods.includes("fetch") &&
        t.name !== "createAbsoluteHttpClient",
    );
    if (found) {
      if (found.name === "createAbsoluteHttpTransport")
        return key === "$self"
          ? call.argumentFactoryLiteral(0, "runtime")
          : unknown;
      return {
        createWebHttpTransport: "web",
        createSsrHttpTransport: "ssr",
        createTestHttpTransport: "test",
      }[found.name];
    }
    if (key !== "$self" && !r.object(key)) return unknown;
    const prefix = key === "$self" ? "" : key + ".";
    origin(get(prefix + "origin"));
    r.callback(prefix + "fetch");
    const runtime = get(prefix + "runtime");
    check(runtime, "runtime", (v) => runtimes.includes(v));
    return runtime;
  }
  if (call.method) {
    if (name !== "createAbsoluteHttpClient") {
      warnings.add(
        "Direct transport.fetch skips client origin and response limits. Check that this is intentional",
      );
      return;
    }
    const method = call.method;
    if (method === "origin") {
      if (call.argumentLiteral(0) !== absent)
        warnings.add("origin takes no arguments");
      return;
    }
    const target = call.argumentLiteral(0);
    const configured = call.receiverLiteral("transport.origin");
    if (target === unknown) pending.add("request URL");
    else if (typeof target !== "string") errors.add("Supply a request target");
    else {
      const base =
        typeof configured === "string" ? origin(configured) : undefined;
      try {
        const u = new URL(target, base ?? "https://relative.invalid");
        if (
          u.username ||
          u.password ||
          !["http:", "https:"].includes(u.protocol)
        )
          throw Error();
        if (base && u.origin !== base) throw Error();
        if (!base && /^([a-z][\w+.-]*:|[/\\]{2})/iu.test(target.trim()))
          pending.add("configured origin");
      } catch {
        errors.add(
          "Use a credential-free request URL on the configured origin",
        );
      }
    }
    const index = ["patch", "post", "put"].includes(method) ? 2 : 1;
    for (const key of ["credentials", "redirect"]) {
      const v = call.argumentLiteral(index, key);
      if (v === unknown) pending.add(key);
      else if (v !== absent) errors.add("Leave " + key + " to the runtime");
    }
    for (const key of [
      "authorization",
      "Authorization",
      "cookie",
      "Cookie",
      "cookie2",
      "Cookie2",
      "host",
      "Host",
      "proxy-authorization",
      "Proxy-Authorization",
    ]) {
      const v = call.argumentLiteral(index, "headers." + key);
      if (v === unknown) pending.add("headers");
      else if (v !== absent)
        errors.add("Remove transport-owned credential and host headers");
    }
    const body = call.argumentLiteral(index, "body");
    if (
      method === "get" &&
      body !== absent &&
      body !== null &&
      body !== unknown
    )
      errors.add("GET cannot carry a body");
    if (index === 2 && body !== absent && body !== unknown)
      warnings.add("Pass the JSON payload as argument two");
    return;
  }
  switch (name) {
    case "createAbsoluteHttpClient":
      r.limit("timeoutMs");
      r.range("timeoutMs", 2147483647);
      r.limit("maxResponseBytes");
      if (get("transport") !== absent) transport("transport");
      break;
    case "installAbsoluteHttpTransport":
    case "withAbsoluteHttpTransport": {
      const scoped = name === "withAbsoluteHttpTransport";
      const runtime = transport("$self");
      if (runtime === unknown) pending.add("transport runtime");
      else if (scoped !== (runtime === "ssr"))
        errors.add(
          "Use request scope for SSR and global installation only for non-SSR transports",
        );
      if (scoped) check(call.argumentCallback(1), "run", (v) => v === true);
      break;
    }
    case "assertAbsoluteHttpConformance":
    case "inspectAbsoluteHttpConformance":
      r.callback("inspect");
      transport("transport");
      check(
        get("exerciseProvider"),
        "exerciseProvider",
        (v) => typeof v === "boolean",
        true,
      );
      if (get("exerciseProvider") === true)
        warnings.add(
          "Exercise only an isolated fixture without production credentials",
        );
      break;
    default:
      origin(
        get("origin"),
        ["createTestHttpTransport", "createWebHttpTransport"].includes(name),
      );
      if (name === "createTestHttpTransport") r.callback("handler");
      else r.callback("fetch", true);
      if (name === "createAbsoluteHttpTransport")
        check(get("runtime"), "runtime", (v) => runtimes.includes(v));
  }
}
export default {
  contract: 1,
  check(context) {
    if (!context.reviewSource)
      return [
        {
          id: "source",
          label: "http diagnostics",
          status: "skip",
          detail: "Use Doctor 0.147.0 or later for package source checks.",
        },
      ];
    return context.reviewSource(targets, inspectHttp);
  },
};

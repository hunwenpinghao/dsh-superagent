/**
 * Compatibility layer: @reserendipity/dsh-superagent 0.2.10 -> dsh 0.4.0-rc.1.
 *
 * dsh 0.4 removed the three legacy `subagents` service methods
 * (listChildren / drainChildren / waitForChildren) and replaced them with
 * `subagents.manager` (SubagentManager). It also introduced explicit
 * `--trusted-host` authorities for non-loopback browser access. This module
 * restores the legacy contract on top of the 0.4 runtime without modifying dsh.
 *
 * Pure ESM with no imports so it can be loaded from the bundled lib/index.js.
 */

const isLoopbackName = (name) =>
  name === "127.0.0.1" || name === "localhost" || name === "[::1]" || name === "::1";

/** Strip brackets from an IPv6 literal authority. */
const unbracket = (host) => host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;

/**
 * Authorities explicitly trusted via `dsh --trusted-host <authority...>`.
 * dsh accepts `host` or `host:port`; browser requests always carry `host:port`,
 * so a bare host is expanded with the web server port.
 */
export function trustedAuthorities(ctx, port) {
  const startup = typeof ctx?.get === "function" ? ctx.get("webStartup") : undefined;
  const list = startup?.trustedHosts;
  if (!Array.isArray(list) || !list.length) return [];
  const result = [];
  for (const raw of list) {
    const value = String(raw ?? "").trim();
    if (!value || value.includes("/")) continue;
    const hasPort = /:\d+$/.test(value);
    const authority = hasPort ? value : `${value.replace(/:\s*$/, "")}:${port}`;
    const [host] = authority.split(/:(?=\d+$)/);
    if (isLoopbackName(unbracket(host))) continue;
    if (!result.includes(authority)) result.push(authority);
  }
  return result;
}

/** Whether the web server binding is allowed to host the management API. */
export function allowsTrustedManagementHost(ctx) {
  const host = ctx?.webServer?.host;
  const port = ctx?.webServer?.port ?? 0;
  if (isLoopbackName(host)) return true;
  if (!host) return false;
  const authority = host.includes(":") && !host.startsWith("[") ? `[${host}]:${port}` : `${host}:${port}`;
  return trustedAuthorities(ctx, port).includes(authority);
}

/**
 * dsh 0.4 equivalent of the upstream sameOrigin() check.
 * Accepts loopback Hosts plus authorities explicitly trusted by the operator.
 */
export function sameOrigin(req, port, ctx) {
  const host = req?.headers?.host;
  if (!host) return false;
  const allowed = new Set([`127.0.0.1:${port}`, `localhost:${port}`, ...trustedAuthorities(ctx, port)]);
  if (!allowed.has(host)) return false;
  if (req.headers["x-orchestrator-request"] !== "1") return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  if (origin === `http://${host}`) return true;
  return Boolean(ctx?.webServer?.tls) && origin === `https://${host}`;
}

/** Resolve the exact Agent of a dsh 0.4 resident activation, if local. */
const activationAgent = (activation) => activation?.kind === "local" ? activation.handle?.agent : undefined;

/**
 * Restore `listChildren`, `drainChildren`, `waitForChildren` on the dsh 0.4
 * `subagents` service. Idempotent; a no-op on dsh <=0.2 services that still
 * provide those methods.
 */
export function subagentsOf(ctx) {
  const service = typeof ctx?.get === "function" ? ctx.get("subagents") : undefined;
  if (!service) return undefined;
  if (typeof service.listChildren === "function" &&
      typeof service.drainChildren === "function" &&
      typeof service.waitForChildren === "function") return service;

  const manager = () => service.manager;

  service.listChildren = async (agentId) => {
    const m = manager();
    if (!m?.resident) return [];
    const children = [];
    for (const activation of m.resident.values()) {
      if (!activation.ancestors?.includes(agentId)) continue;
      const agent = activationAgent(activation);
      if (agent?.id) children.push({ id: agent.id, rootId: activation.root?.id });
    }
    return children;
  };

  service.drainChildren = async (_agent, live) => {
    const m = manager();
    if (!m || !Array.isArray(live) || !live.length) return;
    const roots = new Map();
    for (const id of live) {
      const agent = ctx.agents?.get?.(id);
      if (!agent) continue;
      try {
        const root = m.rootOf(agent);
        if (root?.id) roots.set(root.id, root);
      } catch {
        // Agent or tree was already disposed while draining.
      }
    }
    if (roots.size) await m.drainDescendants([...roots.values()]);
  };

  service.waitForChildren = async (agent) => {
    const m = manager();
    if (!m) return false;
    return m.waitForTreeWork(agent);
  };

  return service;
}

/** Log AggregateError causes so background worker failures are diagnosable. */
export function logBackgroundError(error) {
  const causes = error?.errors?.length ? error.errors : [error];
  console.error("[superagent-bg-error]", ...causes);
}

/**
 * Extra Executor Session tool names admitted by the operator, comma-separated
 * in DSH_SUPERAGENT_EXTRA_WORK_TOOLS (e.g. `mcp__twin-agent__twin_status`).
 * Upstream WORK_TOOLS is a closed allow-list, which otherwise masks MCP tools
 * from ticket workers. Empty by default: upstream behavior is unchanged.
 */
export function extraWorkTools(env = process.env) {
  const raw = env?.DSH_SUPERAGENT_EXTRA_WORK_TOOLS ?? "";
  return [...new Set(
    String(raw)
      .split(",")
      .map((name) => name.trim())
      .filter((name) => /^[A-Za-z0-9_.-]+$/.test(name)),
  )];
}

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  allowsTrustedManagementHost,
  extraWorkTools,
  logBackgroundError,
  sameOrigin,
  subagentsOf,
  trustedAuthorities,
} from "../lib/dsh04-compat.js";

const ctxWith = (trustedHosts, host = "127.0.0.1", port = 3080) => ({
  webServer: { host, port },
  get: (name) => name === "webStartup" ? { trustedHosts } : undefined,
});

test("trustedAuthorities expands bare hosts and keeps host:port", () => {
  assert.deepEqual(
    trustedAuthorities(ctxWith(["172.18.10.92:3080", "app.example"], "127.0.0.1", 3080), 3080),
    ["172.18.10.92:3080", "app.example:3080"],
  );
  assert.deepEqual(trustedAuthorities(ctxWith(["127.0.0.1:3080", "bad/path"]), 3080), []);
  assert.deepEqual(trustedAuthorities({ get: () => undefined }, 3080), []);
});

test("allowsTrustedManagementHost accepts loopback or trusted binding", () => {
  assert.equal(allowsTrustedManagementHost(ctxWith([])), true);
  assert.equal(allowsTrustedManagementHost(ctxWith([], "172.18.10.92")), false);
  assert.equal(allowsTrustedManagementHost(ctxWith(["172.18.10.92:3080"], "172.18.10.92")), true);
});

test("sameOrigin allows loopback and explicitly trusted authorities", () => {
  const ctx = ctxWith(["172.18.10.92:3080"]);
  const req = (host, origin = undefined, withFlag = true) => ({
    headers: {
      host,
      ...(withFlag ? { "x-orchestrator-request": "1" } : {}),
      ...(origin === undefined ? {} : { origin }),
    },
  });
  assert.equal(sameOrigin(req("127.0.0.1:3080"), 3080, ctx), true);
  assert.equal(sameOrigin(req("172.18.10.92:3080", "http://172.18.10.92:3080"), 3080, ctx), true);
  assert.equal(sameOrigin(req("172.18.10.92:3080", "http://evil.example"), 3080, ctx), false);
  assert.equal(sameOrigin(req("172.18.10.92:3080", undefined, false), 3080, ctx), false);
  assert.equal(sameOrigin(req("10.0.0.1:3080"), 3080, ctx), false);
});

test("subagentsOf restores the legacy contract on a dsh 0.4 service", async () => {
  const root = { id: "root" };
  const child = { id: "child-1" };
  const grandchild = { id: "child-2" };
  const drained = [];
  const waited = [];
  const resident = new Map([
    ["child-1", {
      kind: "local", handle: { agent: child }, root,
      ancestors: ["root"],
    }],
    ["child-2", {
      kind: "local", handle: { agent: grandchild }, root,
      ancestors: ["root", "child-1"],
    }],
  ]);
  const manager = {
    resident,
    rootOf: (agent) => agent === root || agent === child || agent === grandchild ? root : undefined,
    drainDescendants: async (roots) => drained.push(...roots.map((r) => r.id)),
    waitForTreeWork: async (agent) => { waited.push(agent.id); return true; },
  };
  const service = { manager };
  const agents = new Map([["root", root], ["child-1", child], ["child-2", grandchild]]);
  const ctx = { agents, get: (name) => name === "subagents" ? service : undefined };

  const restored = subagentsOf(ctx);
  assert.equal(restored, service);
  assert.deepEqual((await restored.listChildren("root")).map((c) => c.id), ["child-1", "child-2"]);
  await restored.drainChildren(root, ["child-1", "child-2"]);
  assert.deepEqual(drained, ["root"]);
  assert.equal(await restored.waitForChildren(root), true);
  assert.deepEqual(waited, ["root"]);
  assert.equal(subagentsOf(ctx), service, "idempotent");
  assert.equal(typeof service.listChildren, "function");
});

test("logBackgroundError forwards AggregateError causes", () => {
  const orig = console.error;
  const calls = [];
  console.error = (...args) => calls.push(args);
  try {
    logBackgroundError(new AggregateError([new TypeError("boom")], "failed"));
  } finally {
    console.error = orig;
  }
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "[superagent-bg-error]");
  assert.equal(calls[0][1].message, "boom");
});

test("extraWorkTools parses and deduplicates operator-admitted MCP tools", () => {
  assert.deepEqual(extraWorkTools({}), []);
  assert.deepEqual(
    extraWorkTools({
      DSH_SUPERAGENT_EXTRA_WORK_TOOLS:
        " mcp__twin-agent__twin_status , mcp__twin-agent__twin_status, bad/tool; , mcp__twin-agent__ask_twin ",
    }),
    ["mcp__twin-agent__twin_status", "mcp__twin-agent__ask_twin"],
  );
});

test("local-mode setup resolves Feishu Source without requiring GitHub", () => {
  const src = readFileSync(new URL("../lib/index.js", import.meta.url), "utf8");
  const start = src.indexOf('if (machine.mode === "local") {');
  const end = src.indexOf('const ids = instancesOf(settings, "github");', start);
  assert.ok(start > 0 && end > start);
  const localBranch = src.slice(start, end);
  assert.match(localBranch, /resolveFeishuBot\(machine, settings\.sources\.feishu\?\.config, probe\)/);
  assert.match(localBranch, /applyEnvironmentFor\(feishu \? \{ \.\.\.local, feishu \} : local, settings\)/);
});

test("settings view and panel expose bot chat membership and the user lark-cli (0.4.4)", () => {
  const index = readFileSync(new URL("../lib/index.js", import.meta.url), "utf8");
  const client = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
  const feishu = readFileSync(new URL("../lib/feishu-CGuZ277u.js", import.meta.url), "utf8");
  const poll = readFileSync(new URL("../lib/poll-3NBiwq9w.js", import.meta.url), "utf8");
  assert.match(index, /botChats: store\.get\(KV\.sources\.botChats\(instance\.id\)\) \?\? \[\]/);
  assert.match(client, /botNotInChat:/);
  assert.match(client, /botChats: source\.botChats/);
  assert.match(client, /botChats\.includes\(option\)/);
  assert.match(client, /feishuUserCliBotOnly:/);
  assert.match(feishu, /larkUser\(members\)/);
  assert.match(feishu, /error\.code !== 232011/);
  assert.match(feishu, /key: "userCli"/);
  assert.match(feishu, /userChats|commands\.larkUser\(\[\s*"im",\s*"\+chat-list"/);
  assert.match(poll, /async larkUser\(args, cwd\)/);
  assert.match(poll, /resolveFeishuUserCli/);
  assert.match(poll, /feishuUserCliBotOnly/);
});

test("chat dropdowns follow the stored activity order instead of sorting by name (0.4.5)", () => {
  const client = readFileSync(new URL("../lib/client.js", import.meta.url), "utf8");
  const feishu = readFileSync(new URL("../lib/feishu-CGuZ277u.js", import.meta.url), "utf8");
  assert.doesNotMatch(client, /Object\.entries\(labels\)\.sort\(byName\)/);
  assert.match(client, /Object\.entries\(labels\)\.map\(\(\[option, name\]\)/);
  assert.match(client, /const choices = \(id\) => Object\.entries\(labels\)\.filter\(/);
  assert.doesNotMatch(client, /botChats\.includes\(option\)\)\)\.sort\(byName\)/);
  assert.equal((feishu.match(/"--sort",\s*"active_time"/g) ?? []).length, 2);
});

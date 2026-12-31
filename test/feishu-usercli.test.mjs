// Functional tests for the Feishu user-identity channel (0.4.4). They import the built chunks, which
// resolve the peer package @deepseek-ai/schemastery from the dsh profile's node_modules; run this file
// where the plugin is installed (see README.DSH04.md), e.g.
//   cd ~/.dsh/profiles/web/node_modules/@hunwenpinghao/dsh-superagent && node --test test/*.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { l as refreshChatNames } from "../lib/feishu-CGuZ277u.js";
import { O as Commands, h as resolveFeishuBot, N as SetupError } from "../lib/poll-3NBiwq9w.js";

const feishuCtx = ({ bot = [], user = [], userCli = true, stored, storedBotChats } = {}) => {
  const kv = new Map();
  if (stored) kv.set("source-labels:feishu", stored);
  if (storedBotChats) kv.set("source-bot-chats:feishu", storedBotChats);
  const calls = [];
  const commands = {
    withSignal: () => commands,
    lark: async (args) => {
      calls.push(["bot", args]);
      if (bot instanceof Error) throw bot;
      return { chats: bot };
    },
    larkUser: async (args) => {
      calls.push(["user", args]);
      if (user instanceof Error) throw user;
      return { chats: user };
    },
  };
  const ctx = {
    commands,
    state: { get: (key) => kv.get(key), set: (key, value) => kv.set(key, value) },
    deployment: { feishu: { cli: "/opt/bot/lark-cli", ...(userCli ? { userCli: { cli: "/opt/user/lark-cli", name: "Wanpeng Hu" } } : {}) } },
  };
  return { ctx, kv, calls };
};

test("refreshChatNames merges the bot's chats with every chat the operator is in", async () => {
  const { ctx, kv, calls } = feishuCtx({
    bot: [{ chat_id: "oc_bot", name: "twin" }],
    user: [
      { chat_id: "oc_bot", name: "twin" },
      { chat_id: "oc_user", name: "video team" },
    ],
  });
  const names = await refreshChatNames(ctx, new AbortController().signal);
  assert.deepEqual(names, { oc_bot: "twin", oc_user: "video team" });
  assert.deepEqual(kv.get("source-labels:feishu"), names);
  assert.deepEqual(kv.get("source-bot-chats:feishu"), ["oc_bot"]);
  assert.deepEqual(calls.map(([identity, args]) => [identity, args[1]]), [
    ["bot", "+chat-list"],
    ["user", "+chat-list"],
  ]);
});

test("refreshChatNames stays bot-only without userCli and keeps earlier user chats on user failure", async () => {
  const plain = feishuCtx({ bot: [{ chat_id: "oc_bot", name: "twin" }], userCli: false });
  const only = await refreshChatNames(plain.ctx, new AbortController().signal);
  assert.deepEqual(only, { oc_bot: "twin" });
  assert.equal(plain.calls.length, 1);

  const failing = feishuCtx({
    bot: [{ chat_id: "oc_bot", name: "twin" }],
    user: new Error("token expired"),
    stored: { oc_bot: "twin", oc_user: "video team" },
    storedBotChats: ["oc_bot"],
  });
  const kept = await refreshChatNames(failing.ctx, new AbortController().signal);
  assert.deepEqual(kept, { oc_bot: "twin", oc_user: "video team" });
  assert.deepEqual(failing.kv.get("source-bot-chats:feishu"), ["oc_bot"]);

  const broken = feishuCtx({ bot: new Error("cli failed"), user: [], stored: { oc_bot: "twin" }, storedBotChats: ["oc_bot"] });
  await assert.rejects(() => refreshChatNames(broken.ctx, new AbortController().signal), /cli failed/);
  assert.deepEqual(broken.kv.get("source-labels:feishu"), { oc_bot: "twin" });
});

test("refreshChatNames lists chats most recently active first and asks lark-cli to sort by active_time (0.4.5)", async () => {
  const { ctx, kv, calls } = feishuCtx({
    bot: [
      { chat_id: "oc_botonly", name: "bot only" },
      { chat_id: "oc_bot", name: "twin" },
    ],
    user: [
      { chat_id: "oc_recent", name: "recent" },
      { chat_id: "oc_bot", name: "twin" },
      { chat_id: "oc_old", name: "old" },
    ],
  });
  const names = await refreshChatNames(ctx, new AbortController().signal);
  assert.deepEqual(Object.keys(names), ["oc_recent", "oc_bot", "oc_old", "oc_botonly"]);
  assert.deepEqual(Object.keys(kv.get("source-labels:feishu")), ["oc_recent", "oc_bot", "oc_old", "oc_botonly"]);
  for (const [identity, args] of calls) {
    assert.equal(identity === "bot" ? args[0] : args[0], "im");
    const sort = args.indexOf("--sort");
    assert.ok(sort > 0, `${identity} call passes --sort`);
    assert.equal(args[sort + 1], "active_time");
  }

  // When the user read fails, the chats stored earlier keep their activity order and bot-only chats follow.
  const failing = feishuCtx({
    bot: [{ chat_id: "oc_bot", name: "twin" }],
    user: new Error("token expired"),
    stored: { oc_recent: "recent", oc_bot: "twin", oc_old: "old" },
    storedBotChats: ["oc_bot"],
  });
  const kept = await refreshChatNames(failing.ctx, new AbortController().signal);
  assert.deepEqual(Object.keys(kept), ["oc_recent", "oc_old", "oc_bot"]);
});

test("Commands.larkUser adds --as user while keeping bot identity for lark", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sa-lark-"));
  const log = join(dir, "argv.txt");
  const fake = join(dir, "fake-lark.sh");
  writeFileSync(fake, `#!/bin/sh\necho "$@" >> "${log}"\necho '{"ok":true,"identity":"user","data":{"chats":[]}}'\n`, { mode: 0o755 });
  const commands = new Commands(
    () => ({ feishu: { cli: fake, userCli: { cli: fake } } }),
    {},
    new AbortController().signal,
  );
  await commands.larkUser(["im", "+chat-list"]);
  await commands.lark(["im", "+chat-list"]);
  const lines = readFileSync(log, "utf8").trim().split("\n");
  assert.match(lines[0], /--as user --format json$/);
  assert.match(lines[1], /--as bot --format json$/);
  assert.equal((lines[0].match(/--as/g) ?? []).length, 1);
});


const botAndUser = (userMode) => {
  const dir = mkdtempSync(join(tmpdir(), "sa-feishu-setup-"));
  const bot = join(dir, "bot.sh");
  const user = join(dir, "user.sh");
  writeFileSync(bot, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(user, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  const probe = async (argv) => {
    const command = argv.slice(1).join(" ");
    if (argv[0] === bot) {
      if (command === "auth status") return JSON.stringify({ appId: "cli_test", brand: "feishu", identities: { bot: { status: "ready" } } });
      if (command === "config strict-mode") return "strict-mode: bot";
      if (command.startsWith("api GET /open-apis/bot/v3/info")) return JSON.stringify({ bot: { open_id: "ou_bot1", app_name: "wphu-twin" } });
    } else if (argv[0] === user) {
      if (command === "auth status") return JSON.stringify({ appId: "cli_test", brand: "feishu", identities: { bot: { status: "not_configured" }, user: { status: "ready", userName: "Wanpeng Hu", openId: "ou_user1" } } });
      if (command === "config strict-mode") return `strict-mode: ${userMode} (source: profile "cli_test")`;
    }
    throw new Error(`unexpected probe: ${argv.join(" ")}`);
  };
  return { dir, bot, user, probe };
};

test("resolveFeishuBot resolves the optional user-identity lark-cli into the deployment", async () => {
  const { dir, bot, user, probe } = botAndUser("user");
  const feishu = await resolveFeishuBot({ stateDir: dir }, { cli: bot, userCli: user }, probe, dir);
  assert.equal(feishu.cli, bot);
  assert.equal(feishu.botId, "ou_bot1");
  assert.equal(feishu.userCli.cli, user);
  assert.equal(feishu.userCli.name, "Wanpeng Hu");
  const plain = await resolveFeishuBot({ stateDir: dir }, { cli: bot }, probe, dir);
  assert.equal(plain.userCli, undefined);
});

test("resolveFeishuBot rejects a user-identity lark-cli in strict mode bot", async () => {
  const { dir, bot, user, probe } = botAndUser("bot");
  await assert.rejects(
    () => resolveFeishuBot({ stateDir: dir }, { cli: bot, userCli: user }, probe, dir),
    (error) => error instanceof SetupError && error.code === "feishuUserCliBotOnly",
  );
});

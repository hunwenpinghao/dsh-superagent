#!/usr/bin/env python3
"""Rebuild lib/index.js and lib/client.js from pristine upstream bundles.

Usage: python3 scripts/build.py
Sources: upstream/index.js, upstream/client.js (verbatim @reserendipity/dsh-superagent@0.2.10)
Outputs: lib/index.js, lib/client.js
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "upstream" / "index.js"
DST = ROOT / "lib" / "index.js"
CLIENT_SRC = ROOT / "upstream" / "client.js"
CLIENT_DST = ROOT / "lib" / "client.js"
CLIENT_ID_OLD = '\tid: "@reserendipity/dsh-superagent",'
CLIENT_ID_NEW = '\tid: "@hunwenpinghao/dsh-superagent",'

IMPORT_LINE = (
    'import { allowsTrustedManagementHost as _dsh04AllowsTrustedManagementHost, '
    'extraWorkTools as _dsh04ExtraWorkTools, '
    'logBackgroundError as _dsh04LogBackgroundError, '
    'sameOrigin as _dsh04SameOrigin, '
    'subagentsOf as _dsh04SubagentsOf } from "./dsh04-compat.js";\n'
)

SAME_ORIGIN = """function sameOrigin(req, port) {
\tconst host = req.headers.host;
\tif (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
\treturn req.headers["x-orchestrator-request"] === "1" && (req.headers.origin === void 0 || req.headers.origin === `http://${host}`);
}
"""

SUBAGENTS_OLD = 'const subagentsOf = (ctx) => ctx.get("subagents");'
SUBAGENTS_NEW = 'const subagentsOf = _dsh04SubagentsOf;'

GUARD_OLD = 'if (ctx.webServer.host !== "127.0.0.1") throw new Error("Orchestrator management requires a loopback Web server");'
GUARD_NEW = ('if (!_dsh04AllowsTrustedManagementHost(ctx)) throw new Error('
             '"Orchestrator management requires a loopback Web server or a validated --trusted-host entry");')

CHECK_OLD = 'if (!sameOrigin(req, ctx.webServer.port ?? 0)) {'
CHECK_NEW = 'if (!_dsh04SameOrigin(req, ctx.webServer.port ?? 0, ctx)) {'

BG_OLD = """\t\t}, (error) => {
\t\t\thealth.set({
\t\t\t\tstate: "error",
\t\t\t\tdetail: String(error),
\t\t\t\tat: now$3()
\t\t\t});
\t\t});"""
BG_NEW = """\t\t}, (error) => {
\t\t\t_dsh04LogBackgroundError(error);
\t\t\thealth.set({
\t\t\t\tstate: "error",
\t\t\t\tdetail: String(error),
\t\t\t\tat: now$3()
\t\t\t});
\t\t});"""

PKG_ROOT_OLD = 'if (JSON.parse(readFileSync(manifest, "utf8")).name === "@reserendipity/dsh-superagent") return cached = directory;'
PKG_ROOT_NEW = (
    'const _dsh04ManifestName = JSON.parse(readFileSync(manifest, "utf8")).name;\n'
    '\t\t\tif (_dsh04ManifestName === "@reserendipity/dsh-superagent" || '
    '_dsh04ManifestName === "@hunwenpinghao/dsh-superagent") return cached = directory;'
)

WORK_TOOLS_OLD = 'const allow = WORK_TOOLS.filter((name) => agent.ctx.tools.get(name, parent));'
WORK_TOOLS_NEW = 'const allow = [...WORK_TOOLS, ..._dsh04ExtraWorkTools()].filter((name) => agent.ctx.tools.get(name, parent));'

# Upstream binds the Feishu Source only in `mode: github`. Allow it in `mode: local`
# too, so an inbox-only deployment can consume Feishu without a GitHub repository.
# When `sources.feishu.config.cli` is unset, resolveFeishuBot returns undefined and
# local behavior is unchanged.
LOCAL_FEISHU_OLD = r"""			if (!atLeast || Number(atLeast[1]) * 100 + Number(atLeast[2]) < 228) throw new SetupError("gitUnavailable", { output: version.trim() || "git --version produced nothing" });
			return this.applyEnvironmentFor(local, settings);"""
LOCAL_FEISHU_NEW = r"""			if (!atLeast || Number(atLeast[1]) * 100 + Number(atLeast[2]) < 228) throw new SetupError("gitUnavailable", { output: version.trim() || "git --version produced nothing" });
			const feishu = await resolveFeishuBot(machine, settings.sources.feishu?.config, probe).catch((error) => {
				if (!(error instanceof SetupError)) throw error;
				this.feishuProblem = error.problem;
				context.logger.warn("dsh-superagent leaves Feishu out: %s", error.message);
			});
			return this.applyEnvironmentFor(feishu ? { ...local, feishu } : local, settings);"""


# 0.4.4: expose the chat IDs the bot has joined so the Feishu settings panel can tell the operator's chats
# (user voice) from chats that receive messages (bot), and annotate choices accordingly.
BOT_CHATS_OLD = '\t\t\t\tlabels: store.get(KV.sources.labels(instance.id)) ?? {},\n'
BOT_CHATS_NEW = (
    BOT_CHATS_OLD
    + '\t\t\t\tbotChats: store.get(KV.sources.botChats(instance.id)) ?? [],\n'
)

CLIENT_PATCHES = [
    (
        'function RowsField({ field, value, saved, onChange, labels, refreshLabels }) {',
        'function RowsField({ field, value, saved, onChange, labels, refreshLabels, botChats }) {',
        'client RowsField botChats prop',
    ),
    (
        'const choices = (id) => Object.entries(labels).filter(([option]) => option === id || !rows.some((other) => other[key.key] === option)).sort(byName);',
        'const choices = (id) => Object.entries(labels).filter(([option]) => (option === id || !rows.some((other) => other[key.key] === option)) && '
        '(!(Array.isArray(botChats) && botChats.length > 0) || option === id || botChats.includes(option))).sort(byName);',
        'client rows choices bot-only filter',
    ),
    (
        'function SourceField({ field, value, saved, fact, onChange, labels, refreshLabels }) {',
        'function SourceField({ field, value, saved, fact, onChange, labels, refreshLabels, botChats }) {',
        'client SourceField botChats prop',
    ),
    (
        '\t\t\t\t\t\t\tObject.entries(labels).sort(byName).map(([option, name]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {\n'
        '\t\t\t\t\t\t\t\tvalue: option,\n'
        '\t\t\t\t\t\t\t\tchildren: name\n'
        '\t\t\t\t\t\t\t}, option))\n'
        '\t\t\t\t\t\t]\n'
        '\t\t\t\t\t}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Input, {',
        '\t\t\t\t\t\t\tObject.entries(labels).sort(byName).map(([option, name]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {\n'
        '\t\t\t\t\t\t\t\tvalue: option,\n'
        '\t\t\t\t\t\t\t\tchildren: Array.isArray(botChats) && botChats.length > 0 && !botChats.includes(option) ? `${name} · ${t("botNotInChat")}` : name\n'
        '\t\t\t\t\t\t\t}, option))\n'
        '\t\t\t\t\t\t]\n'
        '\t\t\t\t\t}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Input, {',
        'client choose select bot-not-in-chat suffix',
    ),
    (
        '\t\t\t\tcase "rows": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RowsField, {\n'
        '\t\t\t\t\tfield,\n'
        '\t\t\t\t\tvalue,\n'
        '\t\t\t\t\tsaved,\n'
        '\t\t\t\t\tonChange,\n'
        '\t\t\t\t\tlabels,\n'
        '\t\t\t\t\trefreshLabels\n'
        '\t\t\t\t});',
        '\t\t\t\tcase "rows": return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(RowsField, {\n'
        '\t\t\t\t\tfield,\n'
        '\t\t\t\t\tvalue,\n'
        '\t\t\t\t\tsaved,\n'
        '\t\t\t\t\tonChange,\n'
        '\t\t\t\t\tlabels,\n'
        '\t\t\t\t\trefreshLabels,\n'
        '\t\t\t\t\tbotChats\n'
        '\t\t\t\t});',
        'client rows dispatch botChats',
    ),
    (
        '\t\t\t\t\t\tpolicy.fields.map((field) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SourceField, {\n'
        '\t\t\t\t\t\t\tfield,\n'
        '\t\t\t\t\t\t\tvalue: part[field.key],\n'
        '\t\t\t\t\t\t\tsaved: saved[field.key],\n'
        '\t\t\t\t\t\t\tfact: void 0,\n'
        '\t\t\t\t\t\t\tlabels: source.labels,\n',
        '\t\t\t\t\t\tpolicy.fields.map((field) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SourceField, {\n'
        '\t\t\t\t\t\t\tfield,\n'
        '\t\t\t\t\t\t\tvalue: part[field.key],\n'
        '\t\t\t\t\t\t\tsaved: saved[field.key],\n'
        '\t\t\t\t\t\t\tfact: void 0,\n'
        '\t\t\t\t\t\t\tlabels: source.labels,\n'
        '\t\t\t\t\t\t\tbotChats: source.botChats,\n',
        'client policy SourceField botChats',
    ),
    (
        '\t\t\tconst field = (spec) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SourceField, {\n'
        '\t\t\t\tfield: spec,\n'
        '\t\t\t\tvalue: value.config[spec.key],\n'
        '\t\t\t\tsaved: saved.config[spec.key],\n'
        '\t\t\t\tlabels: source.labels,\n'
        '\t\t\t\trefreshLabels,\n',
        '\t\t\tconst field = (spec) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SourceField, {\n'
        '\t\t\t\tfield: spec,\n'
        '\t\t\t\tvalue: value.config[spec.key],\n'
        '\t\t\t\tsaved: saved.config[spec.key],\n'
        '\t\t\t\tlabels: source.labels,\n'
        '\t\t\t\tbotChats: source.botChats,\n'
        '\t\t\t\trefreshLabels,\n',
        'client SourceCard field botChats',
    ),
    (
        '\t\t\tlabelsAdded: ["列表已更新，新增：{names}", "List updated, added: {names}"],',
        '\t\t\tbotNotInChat: ["机器人未在群", "Bot not in chat"],\n'
        '\t\t\tlabelsAdded: ["列表已更新，新增：{names}", "List updated, added: {names}"],',
        'client botNotInChat text',
    ),
    (
        '\t\t\tfeishuNoBot: ["feishu", "The Feishu bot API did not return the bot\'s open_id."]\n\t\t};',
        '\t\t\tfeishuNoBot: ["feishu", "The Feishu bot API did not return the bot\'s open_id."],\n'
        '\t\t\tfeishuUserCliFailed: ["feishu", "The user-identity lark-cli does not work."],\n'
        '\t\t\tfeishuUserNoApp: ["feishu", "auth status of the user-identity lark-cli did not report the app."],\n'
        '\t\t\tfeishuUserNotReady: ["feishu", "The user identity of the user-identity lark-cli is {status}; sign in to that lark-cli configuration with a user account."],\n'
        '\t\t\tfeishuUserCliBotOnly: ["feishu", "The user-identity lark-cli is restricted to strict mode {mode}; it must allow the user identity (strict mode user or off)."]\n'
        '\t\t};',
        'client SETUP_PROBLEMS user cli entries',
    ),
    (
        '\t\t\t"setup.feishuNoBot": ["飞书机器人接口没有返回机器人的 open_id。", SETUP_PROBLEMS.feishuNoBot[1]],',
        '\t\t\t"setup.feishuNoBot": ["飞书机器人接口没有返回机器人的 open_id。", SETUP_PROBLEMS.feishuNoBot[1]],\n'
        '\t\t\t"setup.feishuUserCliFailed": ["用户身份的 lark-cli 不可用。", SETUP_PROBLEMS.feishuUserCliFailed[1]],\n'
        '\t\t\t"setup.feishuUserNoApp": ["用户身份的 lark-cli 的 auth status 没有报告应用。", SETUP_PROBLEMS.feishuUserNoApp[1]],\n'
        '\t\t\t"setup.feishuUserNotReady": ["用户身份的 lark-cli 的用户身份状态是 {status}；在该 lark-cli 配置里登录飞书用户。", SETUP_PROBLEMS.feishuUserNotReady[1]],\n'
        '\t\t\t"setup.feishuUserCliBotOnly": ["用户身份的 lark-cli 限制为 strict mode {mode}；它必须允许用户身份（strict mode user 或 off）。", SETUP_PROBLEMS.feishuUserCliBotOnly[1]],',
        'client zh setup.feishuUser* texts',
    ),
]


def apply_once(text: str, old: str, new: str, label: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"expected exactly 1 occurrence of {label}, found {count}")
    return text.replace(old, new, 1)


def main() -> None:
    s = SRC.read_text(encoding="utf-8")
    s = apply_once(s, SAME_ORIGIN, "", "sameOrigin definition")
    s = apply_once(s, SUBAGENTS_OLD, SUBAGENTS_NEW, "subagentsOf definition")
    s = apply_once(s, GUARD_OLD, GUARD_NEW, "loopback guard")
    s = apply_once(s, CHECK_OLD, CHECK_NEW, "sameOrigin call")
    s = apply_once(s, BG_OLD, BG_NEW, "background error handler")
    s = apply_once(s, PKG_ROOT_OLD, PKG_ROOT_NEW, "packageRoot manifest name")
    s = apply_once(s, WORK_TOOLS_OLD, WORK_TOOLS_NEW, "worker tools allow-list")
    s = apply_once(s, LOCAL_FEISHU_OLD, LOCAL_FEISHU_NEW, "local-mode Feishu setup")
    s = apply_once(s, BOT_CHATS_OLD, BOT_CHATS_NEW, "settings view bot chats")
    if s.startswith(IMPORT_LINE):
        raise SystemExit("upstream/index.js already contains the compat import")
    s = IMPORT_LINE + s
    DST.write_text(s, encoding="utf-8")
    print(f"built {DST} ({len(s)} chars)")
    c = apply_once(CLIENT_SRC.read_text(encoding="utf-8"), CLIENT_ID_OLD, CLIENT_ID_NEW, "client module id")
    for old, new, label in CLIENT_PATCHES:
        c = apply_once(c, old, new, label)
    CLIENT_DST.write_text(c, encoding="utf-8")
    print(f"built {CLIENT_DST} ({len(c)} chars)")


if __name__ == "__main__":
    main()

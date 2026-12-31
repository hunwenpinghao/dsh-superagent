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
    if s.startswith(IMPORT_LINE):
        raise SystemExit("upstream/index.js already contains the compat import")
    s = IMPORT_LINE + s
    DST.write_text(s, encoding="utf-8")
    print(f"built {DST} ({len(s)} chars)")
    c = apply_once(CLIENT_SRC.read_text(encoding="utf-8"), CLIENT_ID_OLD, CLIENT_ID_NEW, "client module id")
    CLIENT_DST.write_text(c, encoding="utf-8")
    print(f"built {CLIENT_DST} ({len(c)} chars)")


if __name__ == "__main__":
    main()

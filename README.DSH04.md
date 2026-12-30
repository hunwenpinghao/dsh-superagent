# @hunwenpinghao/dsh-superagent-dsh04 (0.4.0)

基于 `@reserendipity/dsh-superagent@0.2.10` 的 dsh `0.4.0-rc.1` 适配版。发布包名 `@hunwenpinghao/dsh-superagent-dsh04`，不改 dsh 本体；上游 MIT 许可与 NOTICE 完整保留。

## 为什么需要适配

| 不兼容点 | 旧版假设 (0.2.x) | dsh 0.4 实际 | 适配处理 |
| --- | --- | --- | --- |
| `subagents` 服务 | `listChildren` / `drainChildren` / `waitForChildren` | 仅暴露 `subagents.manager`（`SubagentManager`） | `lib/dsh04-compat.js` 用 `manager.resident` / `ancestors` / `rootOf` / `drainDescendants` / `waitForTreeWork` 重建旧接口 |
| 后台清理错误 | 无明细 | 抛 `AggregateError: Stopping the background work ... failed`，看不到内部 `TypeError` | `logBackgroundError` 展开 `errors` 输出真实原因 |
| 管理 API Host 校验 | 强制 `ctx.webServer.host === "127.0.0.1"`，`sameOrigin` 仅接受 loopback | 提供 `--trusted-host` 显式信任外部 authority | `allowsTrustedManagementHost` / `sameOrigin` 接受 loopback 及 `webStartup.trustedHosts`，无需额外反代 |
| 版本约束 | `engines.dsh >=0.2.1-alpha.2 <0.3.0` | `0.4.0-rc.1` | 更新 `engines` 与 `peerDependencies` |

## 文件结构

- `upstream/index.js`：上游 0.2.10 原始 bundle，用于可重复构建
- `lib/dsh04-compat.js`：兼容层（无外部依赖的纯 ESM 模块）
- `lib/index.js`：由 `scripts/build.py` 从上游 bundle + 兼容层生成
- `scripts/build.py`：幂等重建脚本
- `test/compat.test.mjs`：兼容层单元测试（`node --test`）

## 重建与测试

```bash
python3 scripts/build.py
node --check lib/index.js
node --test test/compat.test.mjs
```

## 在 dsh profile 中安装

npm 安装（推荐，dsh 0.4）：

```bash
dsh plugin --profile web add @hunwenpinghao/dsh-superagent-dsh04
```

GitHub 源安装（公开仓库，HTTPS 无需密钥）：

```bash
dsh plugin --profile web add https://github.com/hunwenpinghao/dsh-superagent-dsh04.git#v0.4.0
# 有 SSH key 时也可用 git@github.com:hunwenpinghao/dsh-superagent-dsh04.git#v0.4.0
```

本地目录 / tarball 直装：

```bash
dsh plugin --profile web add file:/path/to/dsh-superagent-dsh04
# 或先 npm pack，再安装 .tgz
dsh plugin --profile web add file:/path/to/hunwenpinghao-dsh-superagent-dsh04-0.4.0.tgz
```

若使用 dsh 0.4 的 `compatibility.json`，需为 `@hunwenpinghao/dsh-superagent-dsh04@0.4.0` 保留对应宿主版本条目（原 `@reserendipity/dsh-superagent` 条目需移除，避免 loader id 冲突）。

启动参数二选一：

```bash
# 仅本机访问
dsh --profile web --port 3080 --host 127.0.0.1 --no-open

# 局域网访问（显式信任外部 authority，无需额外代理）
dsh --profile web --port 3080 --host 172.18.10.92 \
    --trusted-host 172.18.10.92:3080 --no-open
```

`--trusted-host` 是操作者显式授权；未列出的 Host 仍会被 `sameOrigin` 拒绝（403）。

## 致谢与许可

沿用上游 MIT 许可与 NOTICE；本适配版仅新增兼容层。

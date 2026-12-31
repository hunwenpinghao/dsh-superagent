# @hunwenpinghao/dsh-superagent (0.4.5)

基于 `@reserendipity/dsh-superagent@0.2.10` 的 dsh `0.4.0-rc.1` 适配版。发布包名 `@hunwenpinghao/dsh-superagent`，不改 dsh 本体；上游 MIT 许可与 NOTICE 完整保留。

`0.4.5` 让飞书群下拉（「同步来源群」与「接收的群」）按**最近活跃时间倒序**排列：群列表改用 `lark-cli im +chat-list --sort active_time` 拉取，并以你（用户身份）的活跃顺序为准、机器人才有的群排在后面；选择框不再按群名排序，最近用过的群排在最前。

`0.4.4` 为飞书来源新增可选的**用户身份 `lark-cli`**（`sources.feishu.config.userCli`）：指向一个允许用户身份（strict mode `user` 或 `off`）的 `lark-cli` 配置后，「同步来源群」下拉会列出**你所在的所有群**（包括机器人未加入的群），并用「机器人未在群」标出哪些群不能接收消息；选中这类群做成员同步时，会自动改用用户身份读取成员名单。机器人 `cli` 仍是 strict mode `bot` 且只用于收发消息，用户身份 CLI 不会暴露给 worker。没配 `userCli` 时行为不变；消息接收范围仍只覆盖机器人所在群与私聊。

`0.4.3` 让 `mode: local` 也解析可选的飞书 Source（`sources.feishu.config.cli` 指向 strict-mode bot 的 `lark-cli`），本地 inbox 部署无需 GitHub 仓库即可启用飞书来源；未配置 `cli` 时行为与上游完全一致。

`0.4.2` 修复前端模块 ID 仍为旧包名 `@reserendipity/dsh-superagent` 导致侧边栏「DSH-Superagent」面板不加载的问题；`lib/client.js` 已改由 `upstream/client.js` 重建，ID 与 `@hunwenpinghao/dsh-superagent` 对齐。

`0.4.2` 新增可选 `DSH_SUPERAGENT_EXTRA_WORK_TOOLS` 环境变量（逗号分隔的工具名）：上游 `WORK_TOOLS` 为封闭白名单，会屏蔽工单执行器会话里的 MCP 工具；配置后可将指定 MCP 工具（如 `mcp__twin-agent__twin_status`）放行给 worker。默认空，行为与上游一致。

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

**安装命令**：`dsh plugin --profile web add @hunwenpinghao/dsh-superagent`

## 著作权与源仓库

| 层级 | 源仓库 | 著作权 / 许可 | 本包包含的内容 |
| --- | --- | --- | --- |
| 直接源码来源 | [ReSerendipity/dsh-superagent](https://github.com/ReSerendipity/dsh-superagent) (`@reserendipity/dsh-superagent@0.2.10`) | ReSerendipity，MIT | `upstream/index.js` 未修改的原始 bundle，以及 `lib/`、`prompts/`、`skills/`、`schema/`、`locale/`、`examples/` 等大部分文件 |
| 再上游原型 | [deepseek-ai/dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype) | Copyright (c) 2026 DeepSeek Harness Team，MIT；研究原型，**非 DeepSeek 官方产品** | 领域模型、引擎、Sources、Prompts 与面板设计 |
| Windows 适配来源 | [Check-mj/dsh-superagent-windows](https://github.com/Check-mj/dsh-superagent-windows) | Check-mj，MIT | 已移除的 `windows-app/` 与 `docs/011–015、017` 的起源，归属记录保留在 `NOTICE` |
| 本适配版新增 | [hunwenpinghao/dsh-superagent](https://github.com/hunwenpinghao/dsh-superagent) | hunwenpinghao，MIT | `lib/dsh04-compat.js`、`scripts/build.py`、`test/compat.test.mjs`、`README.DSH04.md`，以及 `lib/index.js` 中的 dsh 0.4 兼容改动 |

所有上游版权与 MIT 许可声明原样保留在 [`LICENSE`](LICENSE) 与 [`NOTICE`](NOTICE)；本适配不是 DeepSeek 官方产品。

## 为什么需要适配

| 不兼容点 | 旧版假设 (0.2.x) | dsh 0.4 实际 | 适配处理 |
| --- | --- | --- | --- |
| `subagents` 服务 | `listChildren` / `drainChildren` / `waitForChildren` | 仅暴露 `subagents.manager`（`SubagentManager`） | `lib/dsh04-compat.js` 用 `manager.resident` / `ancestors` / `rootOf` / `drainDescendants` / `waitForTreeWork` 重建旧接口 |
| 后台清理错误 | 无明细 | 抛 `AggregateError: Stopping the background work ... failed`，看不到内部 `TypeError` | `logBackgroundError` 展开 `errors` 输出真实原因 |
| 管理 API Host 校验 | 强制 `ctx.webServer.host === "127.0.0.1"`，`sameOrigin` 仅接受 loopback | 提供 `--trusted-host` 显式信任外部 authority | `allowsTrustedManagementHost` / `sameOrigin` 接受 loopback 及 `webStartup.trustedHosts`，无需额外反代 |
| 版本约束 | `engines.dsh >=0.2.1-alpha.2 <0.3.0` | `0.4.0-rc.1` | 更新 `engines` 与 `peerDependencies` |
| 前端模块 ID | `lib/client.js` 注册 `id: "@reserendipity/dsh-superagent"` | boot manifest 按包名 `@hunwenpinghao/dsh-superagent` 装配客户端模块 | `scripts/build.py` 由 `upstream/client.js` 重建并替换 ID，侧边栏面板恢复 |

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

`test/feishu-usercli.test.mjs` 是 `0.4.4` 用户身份通道的功能测试，直接 import 构建产物（需要宿主 profile 的 `@deepseek-ai/schemastery` 等 peer 依赖），在已安装的 profile 里运行：

```bash
cd ~/.dsh/profiles/web/node_modules/@hunwenpinghao/dsh-superagent
node --test test/*.mjs
```

## 用户身份的 lark-cli（0.4.4）

要让「同步来源群」列出你所在的全部群（而不只是机器人加入的群）：

1. 准备一份与机器人分离的 `lark-cli` 配置（strict mode `user`，已用用户账号登录同一飞书应用），例如给它一个独立的 `HOME`：
   `HOME=~/.dsh/lark-user-home lark-cli config strict-mode user`
2. 用包装脚本固定这个 `HOME` 并 `exec` 真正的 `lark-cli`，确保脚本可执行。
3. 在「设置 › 来源 › 飞书」把「用户身份的 lark-cli（可选）」填为该脚本路径并保存（会触发重启校验：需要用户身份 ready、strict mode 不能是 `bot`）。

只改「同步来源群」可选范围与成员同步；**接收消息仍只限机器人所在的群和私聊**，机器人不在的群不会收到事件。

## 在 dsh profile 中安装

npm 安装（推荐，dsh 0.4）：

```bash
dsh plugin --profile web add @hunwenpinghao/dsh-superagent
```

GitHub 源安装（公开仓库，HTTPS 无需密钥）：

```bash
dsh plugin --profile web add https://github.com/hunwenpinghao/dsh-superagent.git#v0.4.2
# 有 SSH key 时也可用 git@github.com:hunwenpinghao/dsh-superagent.git#v0.4.2
```

本地目录 / tarball 直装：

```bash
dsh plugin --profile web add file:/path/to/dsh-superagent
# 或先 npm pack，再安装 .tgz
dsh plugin --profile web add file:/path/to/hunwenpinghao-dsh-superagent-0.4.2.tgz
```

若使用 dsh 0.4 的 `compatibility.json`，需为 `@hunwenpinghao/dsh-superagent@0.4.2` 保留对应宿主版本条目（原 `@reserendipity/dsh-superagent` 条目需移除，避免 loader id 冲突）。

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

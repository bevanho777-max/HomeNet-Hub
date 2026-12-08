# Changelog

All notable changes since the initial release (`bf92853`).

Deploy on the host with:

```bash
cd <repo> && git pull

# server/ or web/ changed  →  rebuild the image
docker compose up -d --build

# only config/ changed (a bare version bump counts)  →  no rebuild.
# The YAML hot-reloads on its own; this is only to move the footer version.
docker compose restart homenet-hub
```

**Which one:** `--build` is required whenever `server/` or `web/` changed — the frontend
is baked into the image. Commits that only touch `agents/` or `docs/` need `git pull`
alone. Each entry below is tagged accordingly.

**Why `restart` and not `up -d` for a config release.** Since v2.13.1 the version string
is read from a bind-mounted `package.json` rather than the copy baked into the image, so
a no-rebuild release *can* move the footer — but only if the process restarts, and only
if the container re-reads the file. Both of those need `restart`:

- `VERSION` is read **once at import**, so a running process keeps reporting the old
  number no matter what the file says.
- `docker compose up -d` recreates the container **only when the compose file, image or
  env changed**. After a config-only release it prints `Container homenet-hub Running`
  and does nothing.
- A single-file bind mount binds an **inode**. An in-place rewrite is seen immediately;
  `git pull` writes a new file and renames over the old one, so the container keeps
  serving the *previous* contents until it is restarted. (Measured, not assumed — in a
  throwaway container: in-place edit → visible at once; rename-replace → still the old
  bytes; `docker restart` → the new ones.)

So: `--build` after a code release, `restart` after a config release, and `git pull`
alone only when nothing needs to reach the running container.

**Releasing:** bump `version` in `package.json` and add the matching section heading
here, in the same commit. The panel reads that field at startup and shows it in the
page footer, so `package.json` is the authority — if the two ever disagree, the version
on screen is the one from `package.json`, and this file is what needs fixing.

> **发布约定:** 改 `package.json` 的 `version` 与新增本文件的章节标题,放在同一个提交里。
> 面板启动时读的是那个字段并显示在页脚,所以 `package.json` 是准的 —— 两者不一致时,
> 屏幕上显示的是 `package.json` 里的版本,该改的是本文件。

---

## v2.53.2 — 2026-12-08

Import Basalt's recent finished timings using a separate watermark. A previous compatibility poll or prefill-only request no longer hides the most recent decode recorded by Basalt.

---

## v2.53.1 — 2026-12-08

Use the Node base image’s headers for native dependencies so builds do not need to download them again. Monitoring behavior is the same as v2.53.0.

---

## v2.53.0 — 2026-12-08

- Recognize Basalt before its llama.cpp-compatible slot API. The inference card shows the engine version, live slots, and the engine's finished-request timings.
- Discover Basalt under `/api/prom/sd/basalt`, with the model reported by the engine. A dedicated Prometheus job scrapes `/metrics` with its own credentials.
- Use Basalt's native prompt, cache, generated token, request, and timing series. Keep older series in the node ledger when an engine changes on the same port.

Rebuild required for server and web changes.

---

## v2.52.0 — 2026-11-25

**`GET /api/target-errors`:hub 自己监测的项目里,哪些正在报错、从什么时候起、原因是什么** —— health-lite 新的「Hub-target-errors」层读它,
连续报错超过 1 小时就发 Telegram(每 10 分钟查一次)。

*Rebuild required — `server/` 改了。*

- **起因**:搬瓦工 VPS 卡片 11-24 15:19 到 11-25 20:05 一直「API 错误」(KiwiVM 700005 认证失败,`.env` 被改坏),29 小时没有任何告警 ——
  卡片沿用最后一次成功的数据,连「在线」都还是 true。
- 新模块 `server/target_errors.js`,每分钟算一次(有自己开始时间的用它的,没有的从 hub 第一次看到起算):
  监测项读不到(API / HTTP 错误、认证、解析失败、服务不通,从离线开始算)、搬瓦工 API 错误(从这一轮第一次失败算)、主机不符被拒收的推送、
  推理节点卡读不到 litellm 路由、引擎在跑但 Prometheus 计数器读不到 / 停更、配置重载被拒。
- **不算错误**(按面板自己的规则):机器关机 / 未开机(不推送的机器,以及它上面的服务 —— 机器取 `machine`、`source.node`,或按服务网址的地址
  对上推送来源);只在打开时才运行的服务(`always_on: false`,例如 m110 / m136 的 ComfyUI 或大模型)没在运行或连不上;测试中。
  这类服务出别的错(HTTP 错误、认证、回答不对)仍然算。
- 搬瓦工采集器记下这一轮 API 错误的开始时间 `err_since`(存进数据库,重启不丢),快照的 `extra.vps.api.err_since`。
- `npm test` 28 项(新增 6 项:KiwiVM 错误照 `err_since` 计时、机器关机 / 开机、随用随开、第一次看到起算与清除、计数器、推送与配置)。

---

## v2.51.1 — 2026-11-24

**建镜像时可以指定 Debian 镜像站(`APT_MIRROR`)。** 功能同 v2.51.0。

*Rebuild required — `Dockerfile`、`docker-compose.yml` 改了。*

- **起因**:24 的磁盘清理(BACKLOG 66)清掉了 Docker 的建置快取,部署 v2.51.0 时 builder 阶段的 `apt-get update` / 装 g++ 要重新下载 ——
  24 连 deb.debian.org 只有约 25 KB/s(经代理也一样),光工具链就要近一小时;USTC 镜像约 11 MB/s。
- `Dockerfile` builder 阶段 `ARG APT_MIRROR`(主机名,例如 `mirrors.ustc.edu.cn`):有设就把 `debian.sources` 里的 `deb.debian.org` 换成它;
  不设照旧。`docker-compose.yml` 从 `.env` 的 `APT_MIRROR` 传进 build。只影响建镜像,不影响运行。v2.51.0 没有单独部署,直接部署这一版。

---

## v2.51.0 — 2026-11-24

**m110 跑 Strata 时,Prometheus 照 m25 / m133 的方式抓它的计数器;ComfyUI / LLM 节点只在引擎真的在跑时才列进抓取清单。**

*Rebuild required — `server/` 改了;`docker-compose.yml` 多传一个环境变数 `NODE_KEY_M110`(容器要重建)。*

- **起因**(BACKLOG 66):m110 的 Strata Q4 要 key,hub 探测得到 401,只能当成「要 key 的引擎」(`auth`),不进 `/api/prom/sd`,用量只能靠
  litellm 4003 的逐笔记录(≈)。
- **`/api/prom/sd/<job>`**:`follow` 节点(m110 / m136)只在 **机器开着、agent 回报有大模型进程、而且侦测到的端口就是 agent 回报的端口** 时列入
  (`EngineDetector.scrapable`)。关机或跑 ComfyUI 时不列 —— Prometheus 根本不去抓,不会有失败的抓取、`up == 0` 或告警;卡片照旧保留最后的引擎。
  固定节点(m25 / m26 / m133)不受影响:它们的引擎常驻,抓取失败照旧是真的故障。
- **设定**:`targets.yaml` 的 m110 节点 `engine.key_env: NODE_KEY_M110`;`.env` 的 `NODE_KEY_M110`(`docker-compose.yml` 传进容器)。
  Prometheus 另加 job `strata_m110`(只留 `192.168.1.110`,用 m110 的 key;`strata` job 改成去掉 .25 与 .110)。
  用量账本不用改:follow 节点的计数器选择器本来就涵盖该机任何端口,和 m25 / m26 / m133 同一套 `nodeFigures`(计数器为准,LiteLLM 逐笔补)。
- `npm test` 22 项(新增:Strata 在 8082 跑 → 列入;ComfyUI 角色 / 关机 / 只绑 127.0.0.1 / hub 没 key → 不列;都没有 → 空组取代旧清单)。

---

## v2.50.2 — 2026-11-22

**「ComfyUI / LLM 节点」卡的「≠ :端口」:设了 `llm_port_follow` 时,提示说明会自动跟随。** hub 本身照旧不改 litellm。

*Rebuild required — `server/`、`web/` 改了。*

- **起因**:m110 / m136 跑大模型时,引擎实际端口可能和 litellm 4003 / 4004 的后端端口不同(例如 m110 的 Strata Q4 在 8082、LM Studio 在 12345)。
  部署端(这里是 24 上的定时任务)现在会在不一致持续 10 分钟后把 litellm 的后端改成实际端口、只重启那一个实例;卡片上的黄色「≠ :端口」
  在 litellm 改好、hub 重新读到 `/model/info` 后自己消失 —— 这部分 v2.50 就是这样算的,不用改。
- **新设定** `targets.yaml` → ComfyUI 节点 `llm_port_follow: <分钟>`(可选,1–1440):只用来在「≠ :端口」的提示里写明「持续 N 分钟以上会自动改成 :端口
  (只重启这一个实例,会发通知),改好后这个标记自己消失」;不设就照旧写「不会自动改 litellm 的设定」。快照里 `roles[<机器>].mismatch` 多一个 `follow`
  (分钟),hub 日志的那行也照样说明。旧版本遇到这个字段只警告、略过(v2.48.1 的设定容错)。
- `npm test` 21 项(新增:设了 `llm_port_follow` 时 mismatch 带 `follow`;litellm 重启中保留原来的后端端口、标记还在;litellm 改到引擎端口后标记消失;
  没设就不带 `follow`)。

---

## v2.50.1 — 2026-11-21

**Windows agent:收进 m136 上 2026-11-11 的低 WMI 改动,大模型侦测也照同样做法。** 只改 `agents/homenet-agent.ps1`(两台照流程换版)。

*Rebuild required — 只为了让 release 导出里的 agent(hub 比对「agent 与 HEAD 一致」用)换成这一版;`server/`、`web/`、`config/` 没改。*

- **起因**:换 v2.50.0 的 agent 时发现 m136 跑的不是 v2.43 那份,而是 2026-11-11 01:02 另一个会话(Codex,备份在 m136
  `C:\homenet-agent\backups\codex-wmi-20261111-010827\`)改过的版本:记忆体与开机时间改读原生 API(`GlobalMemoryStatusEx`、`GetTickCount64`),
  磁盘改用 `DriveInfo`,ComfyUI 进程按 python 进程的签名缓存 —— 少很多 WMI / CIM 查询,CIM 留作退路。v2.50.0 换上去把它盖掉了;这一版把那次改动
  原样收进仓库(m110 也一起受益),不回退别人的工作。任务计划 `HomeNetAgent` 那次没改。
- **大模型侦测(`extra.llm`)同样少用 WMI**:进程名改用原生 `Get-Process`;只有 `ollama.exe`(要排除 runner)和原生拿不到启动时间的进程才查命令行;
  Strata 直接用 ComfyUI 那边缓存的 python 快照,不另查。回报格式不变。
- 验证:m110 / m136 / m133 `-Once` 输出正常(记忆体、磁盘、开机时间、`comfyui`、`llm`;m133 的真 Strata 照样认出);m133 上假的 llama.cpp / Ollama /
  LM Studio(40 秒、只听 127.0.0.1)各认对引擎、模型与忙碌数。

## v2.50.0 — 2026-11-21

**「ComfyUI 节点」改成「ComfyUI / LLM 节点」:m110(RTX 5090)和 m136(RTX 5090 Laptop)轮流跑 ComfyUI 或大模型(一台同时只跑一种),
每栏按角色显示 —— 位置不动、两种模式同样一排 6 个同样大小的格子,切换时版面不跳;顶部的灯跟着角色变(「110 · LLM」/「136 · ComfyUI」);
跑大模型时的用量记进同一份用量账本。大模型经 litellm 4003(m110)/ 4004(m136)对外,不设备援。**

*Rebuild required — `server/`、`web/`、`agents/` 改了;`config/` 要加 m110 / m136 的推理节点与 4003 / 4004(见下)。Windows agent 要换版。*

- **角色判断(`server/roles.js`,hub 端)**:哪个服务在就是哪个角色(在 = 连得上,或 agent 报告进程在跑);两个都在(切换过程中)时
  正在工作的优先(ComfyUI 队列不为空 / 大模型有进行中的请求),都闲置以最后启动的为准(两边进程的启动时间);新角色要**连续侦测到 2 次**
  (每 10 秒一次)才切换,重启时画面不来回跳;两个都离线时保留最后的角色和最后的数值。状态、角色、最后看到的模型 / 引擎 / 端口 / GPU
  存在 hub 的数据库(`node_role`),重启 hub 也保留;每次变化记进 `role_log`(详情的时间轴)并打日志 `[role] m136: comfy -> llm (busy-llm)`。
- **卡片(`web/renderers/comfy.js`)**:第一行加角色标签(ComfyUI 橘色、LLM 紫色),例如「m110 · LLM · llama.cpp · litellm 4003」;
  第二行 ComfyUI 是 GPU,LLM 是「模型 · GPU · 显存」。ComfyUI 模式的 6 格同前;LLM 模式:状态(第二行延迟)、并发 / 排队、Prefill(「上次」)、
  Decode(「上次」)、今日请求、今日 Tokens —— 直接用「推理节点」卡的格子(`nodes.js` 的 `speedCells` / `usageCells`,同一数据来源、
  同一「上次」规则、同一「≈」、Prefill 只算 32 个以上提示词 token 的请求),不另写一套。两个都离线:整栏变暗,状态格灰色「离线 · 最后为 LLM 12:20」,
  机器关机时写「未开机」,其他格保留最后的数值;今日张数 / 请求 / Tokens 过北京时间午夜才归零。litellm 4003 / 4004 的后端端口和引擎实际端口
  不一致时,第一行黄色「≠ :端口」(提示里两个端口;不会自动改 litellm)。机器卡标题旁的用途标签也跟着角色。
- **顶部的灯**:`role_chip: m136` 的灯按角色显示「136 · ComfyUI」/「136 · LLM」,m110 新增「110 · ComfyUI / LLM」(`svc_comfy110`)。
  颜色照旧:灰色 = 未开机 / 未运行 / 已手动停止 / 离线,黄色 = 连线中断,红色只有自动修复失败(m136 看门狗放弃)。
- **详情**:最上面一条角色时间轴(今天 / 3d / 7d,ComfyUI 橘、LLM 紫、离线灰,图例算各占多久;`GET /api/roles/timeline`),
  下面 ComfyUI、LLM 两个分页,预设打开当前角色那一页;LLM 页 = 那台推理节点的速度、请求、Tokens、并发曲线与顶部摘要(tokens、经 LiteLLM、请求数、累计)。
- **Windows agent(`agents/homenet-agent.ps1`)**:新增 `extra.llm` —— 每 10 秒按进程名找 llama.cpp(`llama-server*.exe`)、LM Studio、Ollama、
  Strata(`python -m serve.server`),对它们监听的端口经本机回环探测 `/v1/status`、`/props`、`/slots`、`/metrics`、`/api/version`、`/api/v0/models`、
  `/health`、`/v1/models` 确认引擎类型与模型;回报程序、端口、绑定地址、进行中的请求数。只侦测,不启动、不停止任何服务(m110 照旧不自动启动任何东西)。
  格式见 `docs/AGENT_PROTOCOL.md`。
- **引擎识别(`server/engine.js`)**:节点写 `engine.follow: <机器>` 时,先问那台 agent 回报的端口(端口跟随,不用改配置;只绑 127.0.0.1 的不算),
  agent 说没有大模型进程或机器离线时不探测;另认得 Ollama / LM Studio / 一般 OpenAI 接口(只看在线、延迟与模型);引擎要 key 而 hub 没有时以 agent 的识别为准。
  计数器选择器对这种节点取整台主机的任何端口。实时读取(`live.js`)多了延迟,Ollama / LM Studio / 要 key 的引擎只看 `/health` 或 `/v1/models`。
- **用量**:m110 / m136 加进 `inference_nodes`(不上「推理节点」卡),用量账本、Token Usage 卡、详情曲线、顶部摘要、00:10 的自动核对都涵盖它们;
  以引擎自己的计数器为准,没涵盖的用 litellm 4003 / 4004 的逐笔记录补(和 m25 / m26 / m133 同一套 `nodeFigures`)。`endpoints` 支持 `"host:*"`
  (`server/endpoints.js`):4003 / 4004 的后端端口和引擎实际端口不同时请求照样归这台。账本回填:这种节点某天完全没有计数器序列(引擎没跑)时,
  照存 LiteLLM 得出的数字(多半是 0),不再算「缺」;m110 2026-10-20 – 10-28 当推理节点的旧数字以「旧口径」收进账本。
- **m136 看门狗(私有仓 `m136/comfy-watchdog.ps1`)**:有大模型服务进程在跑就是 `llm-role`,不动作,计时在大模型离开后重来 ——
  以前「ComfyUI 卡住 + 大模型闲置(GPU < 5%)」5 分钟后会重启 ComfyUI,和大模型抢显存(模拟测试 11 项,旧版在新增的情况上失败)。
- **设定(`config/`)**:`nodes` 目标加 4003 / 4004 实例与 m110 / m136 节点(`endpoints: ["192.168.1.110:*"]`、`engine: { …, follow: m110 }`);
  `comfy` 目标的节点加 `llm: m110` / `llm: m136`;`svc_comfy136` 加 `role_chip`,新增 `svc_comfy110`;卡片改名、加 `usage: nodes` / `live: live`;
  Token Usage 的分类正则加 `-llm\b`(4003 / 4004 的固定模型名 `m110-llm` / `m136-llm`)。旧版 hub(v2.48.1 起)读到 `follow` / `llm` / `role_chip`
  只记警告、照常启动。
- **测试**:`test/roles.test.mjs` —— 角色规则、连续 2 次才切换、时间轴、m136 从 ComfyUI 切到 LLM(中间重叠)/ 两个都离线 / 关机 / hub 重启后保留、
  `host:*` 端点、跟随端口与不探测的时机。`npm test` 共 20 项。另在测试实例上用模拟的两台机器(私有仓 `scripts/homenet-role-sim.cjs`:
  假 ComfyUI、假 llama.cpp、假 agent)走完各种情况并截图,版面检查 9 宽 × 中英全部为 0。

## v2.49.0 — 2026-11-13

**推理节点的用量不再出现「计数来源异常」:重启、计数器归零、短暂抓取失败都自动接上(重启前最后读数 + 重启后增量 + 重启前没采到的部分,
由 LiteLLM 逐笔记录补),数字永远显示;真的不确定时数字前加一个黄色小「≈」,原因与采用的数据来源在提示里。m25、m26、m133 都适用。**

*Rebuild required — `server/`、`web/` 改了。`config/` 不用改。*

- **起因(m25,2026-11-13)**:06:54:32 m25 的 unattended-upgrade 升级 libc6,needrestart 06:54:38 重启 `strata-q5-resident`(不是人为实验),
  06:57:59 才就绪;Prometheus 06:54:40–06:57:55 连续 14 次抓取失败,06:58:10 计数器从 5484 归零。重启前最后一次抓取在 06:54:25.5,
  之后旧进程又做完 2 笔经 LiteLLM 的请求就被停掉:A(06:54:19 开始、06:54:26 结束,778 tokens)和 B(06:54:26 开始、06:54:33 结束,814 tokens)。
  v2.46 的「重启丢失」规则只认**开始于最后一次抓取之前**的请求,补回了 A、漏了 B;从此计数器比 LiteLLM 少 1 笔 / 814 tokens,
  卡片的「计数器低于 LiteLLM」检查(严格小于)只要当下没有进行中的请求把差额盖住就判异常 —— 06:57 起、08:01–09:40 每 11 分钟约 9 分钟、
  11:47–12:09 断断续续,一共 93 分钟。Strata 的 journal 逐笔(`done:`)、LiteLLM SpendLogs、计数器三方对账:12:00 时实际 2732 笔 / 6,189,082 tokens,
  计数器 2730 / 6,187,490,差的正是 A、B;当天没有直连请求。
- **规则(`server/collectors/nodes.js` `nodeFigures`)**:每项 = max(计数器 + 重启丢失, 计数器在采时经 LiteLLM 的量) + 计数器没采到的时段的 LiteLLM。
  - 重启丢失:**结束于**重启前最后一次抓取(p)之后、旧进程停止(cut = p 之后第一次失败的抓取,Prometheus `up` = 0)之前的 LiteLLM 请求,不论何时开始;
    没有失败的抓取(秒级重启、计数器被重置)时,取 (p, q] 内 LiteLLM 的量减去新进程在第一次抓取 q 时已计的数 —— 一笔请求不会算两次。
  - 计数器下降不再在覆盖区间开洞(v2.29–v2.48 把洞里的 LiteLLM 请求按开始的分钟补上,新进程在 q 之前做的请求被算两次:m25 11-07 多算 2 笔 / 2,222 tokens)。
  - 「计数器低于 LiteLLM」只比较**在计数器最后一次抓取之前已结束**的请求(Strata 在请求结束时才计数);原来按「开始超过 2 分钟」比较,
    刚做完、还没被抓取的长请求就会误判。真的低于时数字取 LiteLLM 的量(总数不小于经 LiteLLM 的部分)。
  - 读不到 Prometheus 时(实时):沿用上一次读到的数字 + 之后经 LiteLLM 的请求,不再空白。
- **标记(`kinds[k].mark`,卡片的黄色「≈」)只在真的不确定时出现**:计数器低于 LiteLLM(`low`)、节点在线但计数器超过 2 分钟没采到(`stale`:
  之后的量来自 LiteLLM,直连请求等计数器恢复再补)、读不到计数器(`read`)。重启、归零、2 分钟以内的抓取失败都不标。提示里另列这项接过哪几次重启、
  补回多少,以及有多少来自 LiteLLM(计数器没采到的时段)。格子尺寸不变(「≈」在数值行里,和数值一起由 fit.js 缩放)。
- **帐本(`server/node_usage.js`)**:规则版本 `RULES = 'v2.49'`(记在 `tsdb_meta`)。版本变了,启动时把 LiteLLM 逐笔记录与 Prometheus 都还在的
  已存日子重算一次,有变化的才改写并重新核对(日志 `[ledger] rules v2.49`):m25 11-07 −2 笔 / −2,222 tokens(上面的重复计算)、
  11-11 +1 笔 / +864 tokens(那天两次重开机,漏补的一笔)。
- **测试**:`test/node_counters.test.mjs`,假的 Prometheus + 模拟的一天(请求结束时计数、每 15 秒抓取、LiteLLM 结束后 1 秒写入):
  Strata 重启(照 m25 06:54 的时序)、计数器归零(没有失败的抓取)、连续 3 次抓取失败、10 分钟抓取失败、Prometheus 读不到、日结;
  每次轮询检查数字不下降、不超过实际服务的量、全部抓到后精确相等、不出现异常。7 项;同一组测试在 v2.48.2 上 7 项全失败。`npm test` 共 14 项。

## v2.48.2 — 2026-11-13

**「不支援的设定类型」占位卡的样式:保留卡片的深色底,灰色虚线框、灰色文字(v2.48.1 用 `filter: grayscale` 把底色洗成浅灰)。功能与 v2.48.1 相同。**

*Rebuild required — `web/` 改了。*

- v2.48.1 的 tag 在测试通过前就随一次提交的自动推送(`push.followTags`)上了 origin;已推送的 tag 不改写,样式另发 v2.48.2。

## v2.48.1 — 2026-11-13

**设定容错:为更新版本写的配置不再让 hub 起不来。不认识的 target 类型跳过、不认识的卡片类型换成灰色小卡「不支援的设定类型:<类型>」、
不认识的字段忽略,每项都记警告(日志 `[config:warn]`、`/healthz` 的 `config.warnings`),其余卡片照常。YAML 坏掉、缺必填字段、类型不对仍然拒绝,
热重载时保留旧配置。新增检查模式 `node server/config/check.js`:只载入配置、不起服务,`homenet-deploy.sh --rollback` 退回前用它(或临时容器)检查。**

*Rebuild required — `server/`、`web/` 改了。`config/` 不用改。*

- **起因**:v2.48.0 加了 `type: kiwivm` 目标与 `type: vps` 卡,退回 v2.47.1 时旧版开机校验失败直接退出 —— 回退前得手动改 config,紧急时容易出错。
- **`server/config/tolerate.js`**(载入时、严格校验之前):
  - target 的 `source.type` 不认识 → 跳过这个 target;画它的卡片(任何类型)换成占位卡,stack 卡去掉这个子项、nodes 卡去掉以它为 probe / speed 的栏,
    状态栏与 history 的列表去掉它的 id;
  - 卡片 `type` 不认识 → 同一位置换成占位卡(`type: unsupported`,带 `unsupported_type` / `target` / `title`);
  - schema 不允许多余字段的地方出现不认识的字段(`additionalProperties: false`:指标门槛、节点 `engine` / `live` / `counters`、`when_down` …)→ 忽略那个字段;
    本来就允许多余字段的地方(target、source、卡片本身)照旧不管。
  - 其他错误(YAML 语法、缺必填、类型 / 格式不对、指向不存在的 target)照旧:开机拒绝,热重载保留上一份。
- **占位卡(`web/renderers/unsupported.js`)**:灰色虚线框、一栏宽、不拉宽,标题「不支援的设定类型:<类型>」/「Unsupported config type: <type>」,
  一行小字「此版本不认识,已跳过 · 目标 … · 原标题」(放不下就缩、再去掉后段,全文在提示里)。
- **`server/config/check.js`**:`node server/config/check.js` 用 `CONFIG_DIR`(默认 `/app/config`)按开机同样的方式载入配置,输出一行 JSON
  (`ok`、`version`、`warnings` / `skipped_targets` / `unsupported_cards`,或 `errors`),退出码 0 = 能启动、1 = 不能。不连网、不碰数据库。
- **测试**:`npm test`(`node --test`,`test/config_tolerance.test.mjs`):未知 target、未知卡片类型、未知字段、YAML 损坏(热重载保留旧配置)、
  格式错误仍被拒绝、检查模式的退出码 —— 7 项,Node 20 / 24 都通过。
- 私有仓 `homenet-deploy.sh --rollback` 同时加了退回前的设定检查与自动修正(只拿掉目标版本不认识的项目,先整份备份),见 REBUILD §7。

## v2.48.0 — 2026-11-13

**新增「搬瓦工 VPS」卡片:从 KiwiVM 官方 API(`api.64clouds.com/v1`,只读)读一台搬瓦工 VPS —— 本月已用 / 套餐总量与进度条(80% 黄、95% 红)、
下次重置日期与剩余天数、月底推算(超过总量红字)、运行状态、内存、磁盘、近 30 天每日流量;API 出错时沿用最后一次成功的数据,标出时间与错误。**

*Rebuild required — `server/`、`web/` 改了。`docker-compose.yml` 加 `KIWIVM_VEID` / `KIWIVM_API_KEY` / `KIWIVM_PROXY` 三个环境变量(值在 `.env`)。
`config/` 新增 `vps_bwg` 目标、`vps_*` 指标与 `type: vps` 卡片(新镜像跑起来之后再加:旧版 schema 不认)。*

- **新的 source 类型 `kiwivm`(`server/collectors/kiwivm.js`)**:每 `interval`(5 分钟)只调 `getLiveServiceInfo`(它包含 `getServiceInfo` 的全部字段,
  外加状态、内存、磁盘);它失败时才改调 `getServiceInfo` 补流量数字(状态、内存、磁盘沿用最后一次 Live 的,提示里写明时间),两个都失败才算 API 错误。
  `getRawUsageStats` 每 `usage_every`(1 小时,其间用缓存)。单次逾时 15 秒。(Bevan 2026-11-13 定:每轮只调一个。)
  - **凭据**:VPS 编号与 API key 只在环境变量(`veid_env` / `key_env`,默认 `KIWIVM_VEID` / `KIWIVM_API_KEY`),配置里只写变量名。所有错误文字
    (连套接字层抛出的)先遮蔽 key 与 URL 里的 `api_key=` / `veid=`;采集器只放出白名单里的数字,email、IP、SSH 端口、MAC、主机名、截屏都不进快照。
  - **代理**:`proxy_env`(默认 `KIWIVM_PROXY`)设成 `http://host:port` 就经 CONNECT 隧道走代理,不设 = 直连(Node 内建 `https`,不加依赖)。
  - **失败**:沿用最后一次成功的数据(`extra.vps.api` 记错误、连续次数、下次重试);连续失败按 5 → 10 → 20 → 40 → 60 分钟退避,`getRawUsageStats` 另有自己的退避。
    最后一次成功的数据存进 `kiwivm_state`,API 不通时重启照样显示;从没成功过才把目标标成离线。不影响其他采集器(各自的计时器,单次最长约 45 秒)。
  - **历史**:`vps_traffic`(%)、`vps_used_gb`、`vps_mem`、`vps_disk` 只在这一轮 Live 成功时写进时序库(改由 getServiceInfo 补或失败时不重复写旧值);每天的流量按北京日
    存进 `kiwivm_day`(同一个数据库文件,不受时序 30 天保留期限制;同一天只被样本数不少于它的回应覆盖)。
- **换算**:按 API 文档,`data_counter` 与 `plan_monthly_data` 都要乘 `monthly_data_multiplier`(这台是 1);单位与 KiwiVM 套餐一致 —— 「3 TB」套餐的
  `plan_monthly_data` = 3221225472000 = 3000 × 2³⁰,所以 1 GB = 2³⁰ 字节、1 TB = 1000 GB。`getRawUsageStats` 每 5 分钟一个样本,字段刚开机时是
  `network_in_kbytes` / `network_out_kbytes`,之后是 `network_in_bytes` / `network_out_bytes`(两种都认);**`data_counter` = 进 + 出**:2026-11-13 逐样本累加
  与六次读到的 `data_counter` 相差都不到 1.2 KB,所以每日流量用进 + 出、乘同一个系数。
- **月底推算**:本周期日均(已用 ÷ 已过天数,都已乘系数)推到 `data_next_reset` 那一刻;周期起点 = hub 看到的上一次重置时刻,还没看到过就按重置时刻前推
  一个日历月;满 1 天才推算(之前显示「不足 1 天」)。提示里写明算法与起点。
- **`type: vps` 卡片(`web/renderers/vps.js`)**:标题右边 = 运行状态(运行中 / 已停止 / 已暂停)与数据时间,API 出错时是黄色「API 错误 · 最后成功时间」
  (提示里有原因、连续次数、下次重试、每日流量更新时间、套餐与机房);流量行与进度条;四格(下次重置 + 剩余、月底推算 + 日均、内存、磁盘,都是
  108–150px 的标准格子,窄卡 2 × 2、内宽 456px 起一排四格);近 30 天每日流量柱状图,吃掉行高剩下的高度(不留空白),没数据的日子画淡色短柱。
  一栏宽,放在 Token Usage / Per-Project 之后:三栏时与 Per-Project 同一行,九栏时三张并排。中英文都有,时间一律北京时间。
- **其他**:`cellHtml`(`web/renderers/common.js`)可带 `last`(值右边的小字,同推理节点卡的「上次」)与 `title`,不带时输出不变。
  `config.example/`、`.env.example`、README 加了范例与说明。

## v2.47.1 — 2026-11-10

**修正 v2.47.0 旧口径搬迁漏掉的请求数:请求计数器还不存在的日子(m26 10-13 – 10-20,计数器 10-21 才开始),Token Usage 卡当时用的是
LiteLLM 的请求数(例:10-20 的 52 笔),账本却没有这一项 —— Token 卡那几天的请求数变成 0。现在照搬当时的数;生产上那 7 个节点日删掉后由启动回填重建。**

*Rebuild required — `server/` 改了。*

## v2.47.0 — 2026-11-10

**推理节点的用量改成单一来源:每台每个北京日的 tokens / 请求数只算一次、存一份(`node_day`),Token Usage 卡(这台的部分)、推理节点卡(今天)、
详情曲线、详情顶部摘要都读它,同一台同一天的数字完全一致。每天 00:10 结算前一天并逐处核对,有差异记日志、health-lite 报出来。
m26 的 llama-log-exporter 记住读到的日志位置,重启接着读,不再重放 8 分钟。**

*Rebuild required — `server/`、`web/` 改了。`agents/llama-log-exporter.py` 改了(`--state`),m26 已换上。`config/queries/` 新增
`node_requests.sql`;`config/targets.yaml` 的 m25 `engine` 加 `counter_ports: [9878]`(新镜像跑起来之后再加:旧版 schema 不认)。*

- **起因**:v2.46 的摘要对齐曲线后,有几天和 Token Usage 卡不一样(例:m133 11-08 曲线 421,689、Token 卡 505,087)。逐台逐天(10-20 起)比对后,原因有四种:
  1. **跨午夜的请求**(m26 11-02 / 11-04 / 11-07 / 11-09,m25 10-31):LiteLLM 按请求*开始*的日子记,服务器计数器在读完提示词(llama.cpp)/ 请求结束时计入,
     落在第二天。Token 卡遇到「计数器 < 它覆盖的 LiteLLM」就把那台那天整天换成 LiteLLM —— 结果跨午夜那笔被算两次(例:11-09 23:58 开始、11-10 00:05 结束的
     62,006 tokens,在 11-09 的 LiteLLM 和 11-10 的计数器里各一次),或两天都没算(11-08 那笔 31,222)。m26 日志逐笔核对:连续两天合计,服务器与计数器一致。
  2. **服务器重启前没被抓到的计数**(m133 11-08):19:19–19:35 Strata 重启三次,19:32:56–19:34:07 那笔(32,860 + 96)结束后、Prometheus 下次抓取前就重启了,
     计数器少了 32,956。这里 LiteLLM 对。
  3. **曲线停住**:计数器读到比 LiteLLM 少时,节点卡标「计数来源异常」并**不再写**这项 —— 曲线停在出错前的值(m133 11-08 停在 421,689)。
  4. **曲线日终少最后一两分钟**:当天最后一个取样在 23:59 左右,之后结束的请求只进了结算(m25 11-09 差 2,366,m26 11-08 差 1,348)。
  另:10-23 / 10-24 m25 计数器坏了(473 / 0,LiteLLM 6.5M / 12.8M),Token 卡的 LiteLLM 值对、曲线错。嵌入单独计(不进 tokens),fallback 请求按实际服务的
  后端记(LiteLLM 的 api_base 正确),health-lite 的测试请求两边都算(各 1 次)。
- **以哪边为准**:推理服务器自己的计数器(按它实际计入的时刻归日),计数器没覆盖的分钟补 LiteLLM,再补「重启前没被抓到」的请求(LiteLLM 里开始于最后一次抓取之前、
  结束于重启之前的那几笔)。
- **`server/collectors/nodes.js` `nodeFigures`**:上面这个算法,任意时间窗;今天(每分钟)、结算(00:10)、回填都用它。LiteLLM 改成逐笔读
  (`node_requests.sql`,有开始与结束时间;`requests_query_file`,旧的 `query_file` 留给回退)。计数器偏低 / 没被抓只**标记**,数字照写。
  `coverOf` 另报每次计数器下降(重启)的前后两个取样时刻。
- **`server/node_usage.js` 账本(`node_day`)**:今天 = 节点卡的实时值;结束的一天 00:10 用原始记录结算一次,曲线那天以 23:59:59 的结算点收尾(当天没有更高的点)。
  回填(一次):Prometheus(15 天)与 LiteLLM 逐笔记录(7 天)还在的日子重算;没有逐笔记录时,计数器整天覆盖且没重启的日子照样精确;其余沿用 Token 卡当时存的数,
  方法记 `legacy`,详情图上灰底标「旧口径」,摘要的提示里列出。目前旧口径:m26 10-13–10-25 与 11-02,m25 10-20–11-03(那时的请求计数器现在的设置已读不到),
  m133 10-29–10-31 与 11-02。
- **Token Usage 卡(`server/usage.js`)**:账本有的节点日,这台的数字就是账本的(它的 LiteLLM 行算在里面),不再套「计数器偏低换成 LiteLLM」的规则。
- **每日核对**:00:10 结算后比对前一天每台的 tokens / 请求数 / 经 LiteLLM:账本、曲线结算点、Token 卡、摘要必须相同,结果存 `usage_check`、写日志;
  `GET /api/usage-check?day=`(`today` = 现在的实时值)。health-lite(05:00)加一项 `Hub-usage-check`,不一致列出数字并告警;LiteLLM 高于总数(跨午夜)只作附注。
  回填后 10-13 到 11-09 每一天全部一致。
- **m25 `engine.counter_ports: [9878]`**:只加进计数器选择器(不探测),11-04 前 m25 的 llama.cpp 镜像序列,重算旧日子用。
- **`agents/llama-log-exporter.py` `--state`**:读到的 journal 位置(cursor —— 指向日志条目本身,journald 轮替文件后照样有效,是 journal 版的 inode + 偏移量)
  和累计值(计数器、invocation、逐笔请求)一起原子写盘(临时文件 + rename,10 秒内有变化才写,SIGTERM 时也写);启动时从 cursor 之后接着读,不重放。
  存档不是这些单元的、或 journalctl 找不到 cursor(停机期间被 vacuum)才重放。m26:`StateDirectory=homenet-llama-exporter`,
  `--state /var/lib/homenet-llama-exporter/state.json`;`/metrics` 多 `homenet_llama_exporter_resumed`。

## v2.46.0 — 2026-11-10

**推理节点卡的 Prefill / Decode 改成一套规则(三台一样):大数字只显示正在跑的请求(Prefill = 本次请求的值,Decode = 实时),
没有就是「—」;右边小字「上次 xx / Last xx」是最近一笔*已完成*请求的值 —— 推理服务器自己的逐笔记录,闲着也照样显示,第二行是那笔
结束的时间(推理中照旧写「本次 / 实时 / 预填中」)。每笔已完成请求同时是详情里 Prefill / Decode 曲线上的一个点,卡片和曲线用同一个来源、
数值一致。详情最上面加一行用量摘要;推理节点栏的 litellm 路由标示按 litellm 自己的 fallbacks 顺序显示「4001 备援1 / 备援2」。**

*Rebuild required — `server/`、`web/` 都改了。`agents/llama-log-exporter.py` 改了(多 `/requests`),m26 已换上(2026-11-10 00:37)。
`config/targets.yaml` 的 4001 实例拿掉写死的 `fallback: [m26]`(新镜像跑起来之后再拿,旧版还靠它)。*

- **起因**:m25 的卡片 Prefill 一直是「—」、第二行「结束后」,详情 1d 的 Prefill 曲线却有数(199 t/s)。
  - 卡片(v2.25–v2.45):有请求在跑时只显示*这一笔*的 Prefill;Strata 单请求路径读提示词时不报进度(`live.prompt_read` = null),
    hub 量不到,要等请求结束才在 `requests[]` 里看到精确值 —— 而 m25 的请求一笔接一笔(每笔约 12–15 秒),卡片永远停在「推理中」,
    所以永远是「—」。另外,同一条单请求路径上前后两笔衔接时,上一笔被当作「计数器倒退」结束,没对上 Strata 的记录,连「最后」值也丢了。
  - 详情曲线:Prometheus 的 `rate(llamacpp:prompt_tokens_total[5m]) / rate(llamacpp:prompt_seconds_total[5m])`,5 分钟均值,
    和卡片根本不是同一个数。m133 闲着时卡片显示的「— / 最后 05:05 · 9」也是这个 5 分钟均值。
- **数据来源(`server/collectors/live.js`)**:每笔*已完成*请求的 Prefill / Decode 都取推理服务器自己的记录,写进时序库
  (`live` 目标的 `<node>_prefill` / `<node>_decode`,时间 = 请求结束的时刻,一笔一个点),卡片的「上次」= 最后一点(重启后从库里读回):
  - **Strata(m25、m133)**:`/metrics` 的 `requests[]`(`prompt_read / prompt_ms`、`decode_tok_s`,结束时间 = `time + duration_s`),
    推理中每次轮询都读;闲着时 `/v1/status` 的 `last_timings` 一变(有请求结束)就读,另外每 30 秒一次。
  - **llama.cpp(m26)**:llama-server 释放槽位时写进日志的那笔请求的计时(`prompt eval time = X ms / N tokens`、`eval time = Y ms / M tokens`),
    由 m26 上的 `llama-log-exporter.py` 读日志、在 `/requests` 提供(节点 `engine.logs`);短到 2 秒轮询看不到的请求也有。
    没有 exporter 的 llama.cpp 节点:请求结束时用 hub 自己量的值(单独跑的请求是计数器差值的精确值,否则估算)。
  - Prefill 只算实际读了 ≥ 32 个提示词 token 的请求(几乎全命中缓存的请求没有有意义的速度),这种请求照样记 Decode;
    所以「上次」的 Prefill 和 Decode 可能是不同的两笔,各自的第二行写各自的时间。
  - 推理中的大数字:Strata 单请求开始生成后,用它自己报的本次 prefill(`live.prefill_tok_s_mean`,原来没用上);
    llama.cpp 照旧(单独跑时用计数器差值的精确值,预填中按已读进度估算)。
- **`agents/llama-log-exporter.py`**:日志过滤加上计时行(`-g 'slot\s+release|eval time ='`);每个对话单元保留当前这次运行最近
  20000 笔已完成请求的计时;`GET /requests[?unit=&since=&limit=]`(JSON,旧的在前)。计数逻辑不变,m26 换版前后
  `homenet_llama_requests_total` 都是 516 / 195。注意:换版重启时它要重放这次开机以来的日志(m26 约 8 分钟),这段时间 `/metrics` 回 503。
  hub 第一次读时把 m26 这次运行(11-02 15:55 起)的 513 笔全部补进时序库。
- **`server/store/sqlite.js`**:`recordAt()` 写自带时间的点(不降采样;比原始层还旧的直接并进 5 分钟层);`lastPoint()`;
  降采样后的曲线最后一点一定是真实的最后一笔(图例的「最新值」= 卡片的「上次」)。
- **卡片(`web/renderers/nodes.js`、`tokens.css`)**:「上次 xx」在数值同一行的右边、贴格子右缘,自己一栏;格子尺寸不变、不换行。
  放不下时 fit.js 先缩字(最小 10px),再依次换「上次 194」→「上 194」→「194」(≥ 1 万写 23.5K);五位数挤在最窄的格子里仍放不下时
  整个隐藏(格子的 title 里有),不用省略号。title 写这一笔的完整数值、结束时间、来源。卡片不再读 Prometheus 的 `speed*` 目标。
- **详情曲线(`web/renderers/machine_detail.js`、`chart.js`)**:Prefill / Decode 画逐笔记录,图例一位小数;开始逐笔记录之前的时段
  画旧的 Prometheus 5 分钟均值(虚线、淡色,「旧 · 5 分钟均值」),下方注明从何时起逐笔记录。`drawMulti` 多 `dash` / `alpha` / `digits` / `min`。
- **详情顶部摘要(`server/node_usage.js`、`GET /api/node-usage?node=&range=`)**:点推理节点栏(m133 / m25 / m26)或这三台的机器卡打开详情,
  最上面一行:所选时段的 tokens(服务端计数)、经 LiteLLM 的 tokens、请求数,以及开始记录以来的累计 tokens(标明从哪天起)。
  1d / 24h = 北京时间今天,3d / 7d / 30d = 含今天往前的天数。数字来自下方曲线的同一组序列(`nodes` 目标的 `<node>_tokens` 等,
  每天的值 = 当天累计线的最高点;今天 = 当前值),K / M / B 缩写,鼠标移上去是完整数字。完结的日子存进 `node_usage_day`(不再重算;
  时序库 5 分钟层只留 30 天,累计靠这张表),启动 30 秒后和每小时补一次。
- **路由标示(`server/collectors/nodes.js`)**:每个 litellm 实例除了 `/model/info`,再读 `/router/settings` 的 `fallbacks`
  (LiteLLM 尝试的顺序),某实例所服务节点的模型的第 n 个 fallback 模型落在哪台,那台就是这个实例的「备援n」。
  现在:m133「litellm 4000 · 4001 备援1」,m26「litellm 4001 备援2 · litellm 4002」(之前 m133 被标成「~~litellm 4001~~ 待移除」)。
  以后改 fallbacks 顺序会自己跟着变;读不到 router settings 时才退回配置里的 `fallback: [...]`。

## v2.45.0 — 2026-11-09

**`GET /api/node-states` 多一个 `nodes`:推理节点卡每一栏(m133 / m25 / m26)的状态、在用槽位与 `skip` —— 每日健康检查
health-lite 据此把面板上「未开机 / 无服务」(灰,例如 m133 笔电睡眠)和「忙碌」(在线、槽位全满,例如 m26 1/1 被长请求占着)的
节点记为略过,和「测试中」一样不算失败、不告警。判断都在 `web/renderers/node_state.js`,面板与服务端共用。**

*Rebuild required — `server/`、`web/` 都改了。agent、config 没改。*

- **起因**:health-lite 两种误报 —— m133 是笔电,睡眠(modern standby)时 4000 的生成请求逾时;m26 只有一个槽,
  OpenClaw 的长请求占着时 4002 的健康请求排队到逾时。面板对这两种情况本来就不显示故障(灰色「未开机 / 无服务」、
  青色「推理中 1/1」)。
- **`node_state.js`**:`machineUp`(机器的 agent 在线、没过期;`strataAlive` / `testingPorts` 改用它,规则不变);
  `nodeBusy`(面板的「推理中」,从 `nodes.js` 原样搬出,`nodes.js` 改用它);`liveSlots(state, live)` → `{ used, max, queued, full }`
  (就是面板显示的「N/M」,`full` = 槽位全满);`healthSkip(state, slots)` → `'testing'` / `'off'`(state `idle`,即灰色
  「未开机 / 无服务」,只有 `always_on: false` 的机器)/ `'busy'` / `null`。常开机器连不上(红色故障)不略过。
- **`server/index.js`**:`/api/node-states` 原来的 `targets` 不变;新增 `nodes`,按布局里 `type: nodes` 卡的每一栏
  (node → probe 目标、同名机器、卡的 `live`)计算,live 取推送(SSE)与快照中较新的一份,和面板一样:
  `{ probe, state, machine_online, testing_ports, slots, skip }`。m26(probe 目标 `inference`,没写 `machine`)也在里面。
- health-lite(私有仓 `scripts/openclaw-model-health-lite`):检查前按 `skip` 略过(TESTING / OFF / BUSY);逾时或连不上之后
  再问一次 hub,此刻是这三种之一也照样略过;4001 有备援,三台都略过才略过。模拟三轮验证过(检查前未开机 + 忙碌、
  逾时后改判忙碌、逾时后不忙仍是失败)。

## v2.44.0 — 2026-11-08

**「OpenClaw」灯改探 OpenClaw gateway 本身(18789 的 `/readyz`),gateway 停了就是红色;原来那盏查的是 3099 —— ESP32 面板的后端,
改名「ESP32 面板 / ESP32 Panel」另成一灯。新的只读接口 `GET /api/node-states`:用面板自己的规则给出各推理目标的状态
(在线 / 未开机 / 测试中 / 连线中断 / 故障),每日健康检查 health-lite 据此跳过「测试中」的节点。**

*Rebuild required — `server/`、`web/` 都改了。agent 没改。`targets.yaml` 加 `svc_openclaw`、`svc_api` 改名,
`layout.yaml` 的状态灯列表加 `svc_openclaw`(配置热重载,新目标的 schema 早已支持)。*

- **起因(2026-11-08)**:OpenClaw gateway 从 11-04 05:02 起停了 3.5 天(升级后要 `openclaw doctor --fix`),顶部「OpenClaw」灯一直是绿的
  —— 它查的是 `192.168.1.24:3099/api/dashboard`(`~/workspace/projects/esp32-dashboard`,ESP32 面板的后端),状态取它回报的
  `modules.openclaw.status`。
- **`svc_openclaw`「OpenClaw」**:`http://192.168.1.24:18789/readyz`(OpenClaw 自己的就绪检查:200 `{"ready":true}` = 就绪,503 = 没好,
  连不上 = 没在跑;hub 的 http 采集遇到非 2xx 或连不上就判离线 → 红)。验证:预览里把它模拟成离线,灯变红(截图见私有仓 BACKLOG 55),
  没有停正式的 gateway。
- **`svc_api` 改名「ESP32 面板」**:灯只表示 3099 这个服务自己活着,不再取它回报的 OpenClaw 状态;procs / sessions / skills 照记历史。
- **`web/renderers/node_state.js`(新)**:`nodeState` / `strataAlive` / `testingPorts` 从 `nodes.js` 原样搬出(不 import 任何东西),
  面板(`nodes.js`、`app.js`)与服务端共用一份规则。
- **`server/index.js`**:`GET /api/node-states`(VIEW 权限)—— 每个写了 `machine` 的目标:`{ machine, state, testing_ports }`。
  health-lite(私有仓 `scripts/openclaw-model-health-lite`)把 hub 判为 `testing` 的后端记成「测试中、略过」:不算失败、不发告警。

## v2.43.0 — 2026-11-08

**ComfyUI 状态改版 + m136 看门狗:ComfyUI 不在时一律灰色 —— m136 有「手动停止」标记时是「已手动停止 / Stopped by hand」,
没有时是「未运行 / Not running」;进程在但连不上照旧黄色「连线中断」;只有 m136 的看门狗超过重启上限仍修不好时,才是红色
「自动修复失败 / Auto-repair failed」。ComfyUI 节点卡与顶部「ComfyUI · 136」灯一致。m110 维持 v2.42 的规则。**

*Rebuild required — `server/` 没改,`web/` 改了。Windows agent 要换成这一版(`extra.comfyui` 多 `manual_stop`、`watchdog`,
只在 `agent.env.ps1` 设了 `$ComfyStopMarker` / `$ComfyWatchdogStatus` 的机器上报 —— 只有 m136)。Linux / NAS agent 没改。*

- **m136 看门狗**(私有仓 `m136/comfy-watchdog.ps1`,装在 m136 的 `E:\Ai_server\comfyui_mcp\scripts`,排程任务
  `\ComfyUI-Watchdog-136` 每分钟,Yang、交互登录、受限权限 —— 和桌面「启动 ComfyUI」同一个使用者与会话):
  - 只在「ComfyUI 进程在、同一个 PID 连续 5 分钟没监听任何端口、这 5 分钟 GPU 都 < 5 %、没有手动停止标记」时动手:
    结束卡住的 python,等旧的 `comfy-run-once.ps1` 启动器退出(它握着 mutex `Local\ComfyUI-5090-8188`;20 秒不退就结束它),
    再照 `start-with-status.ps1` 的方式(同参数、同工作目录)跑 `comfy-run-once.ps1`;
  - 进程不在一律不动(有没有标记都一样);1 小时内最多自动重启 2 次,再要第 3 次就停手(重启后没有进程也算),
    直到 ComfyUI 恢复监听、出现手动停止标记或换了进程;
  - 每次动作一行日志(时间、原因、旧 PID、新 PID):`comfyui_mcp\logs\comfy-watchdog.log`;
    状态 `comfy-watchdog-status.json` 由 agent 读给 hub。
  - 验证:模拟 7 种情况全过(卡住无标记 → 第 5 分钟重启;有标记、进程不在(有 / 无标记)、在监听 → 不动;
    GPU 忙 → 等满 5 分钟安静才重启;连续卡住 → 重启 2 次后第 3 次停手);另用假进程(只 sleep 的 python、假的
    `comfy-run-once`)经排程任务实测:结束卡住进程、旧启动器退出放锁、新进程拉起,任务结束后新进程仍在。真的 ComfyUI 没碰。
- **Windows agent(`agents/homenet-agent.ps1`)**:`extra.comfyui.manual_stop`(标记文件在不在)、`extra.comfyui.watchdog`
  (`state` / `age_s` / `restarts_1h` / `last_restart` / `gave_up_at` / `reason`),见 `docs/AGENT_PROTOCOL.md`。
- **`web/renderers/comfy.js`**:新的 `comfyDownState`(节点卡与状态灯共用):`failed`(看门狗放弃、状态 5 分钟内)→ 红;
  进程在 → 黄;`manual` → 灰「已手动停止」;其余 → 灰「未运行」。v2.41 的红色 `down` 拿掉。
- **`web/app.js`**:`process: comfyui` 的灯走同一套判断;旧 agent(不报 `extra.comfyui`)照旧红。

## v2.42.0 — 2026-11-08

**ComfyUI 节点可设 `on_demand: true`(m110):这台的 ComfyUI 只在主人自己打开时运行,机器在线、没有 ComfyUI 进程时显示灰色
「未运行 / Not running」(第二行「需手动打开」),不再是红色;开了但连不上照旧黄色「连线中断」,机器关着照旧灰色「未开机」。**

*Rebuild required — `server/`、`web/` 都改了。agent 没改。`targets.yaml` 的 ComfyUI 节点 m110 加 `on_demand: true`
(要在新镜像跑起来之后再加:旧版 schema 不认这个键,热重载会被拒、保留旧配置)。*

- **起因(2026-11-08)**:m110 是 Bevan 的日常主力机,ComfyUI 只在他自己打开时才运行,任何程序都不得在 m110 上自动启动或
  重启 ComfyUI。v2.41 起机器在线而没有 ComfyUI 进程一律红色「未运行」,m110 平常就是这个状态,红色是误报。
  - 同日只读核查 m110:登录时拉起 ComfyUI 的排程任务 `\ComfyUI-5090`(LogonTrigger,`comfyui_5090_run_once.ps1`)已停用(没删除);
    其他排程任务、启动文件夹、Run 键、服务、WMI 订阅、`HomeNetAgent` 与它每分钟的保活触发器、`agent.env.ps1` 都不会启动 ComfyUI。
    hub 与 agent 本来就只读、不做任何自动处理。
- **`server/config/schema.js`**:comfyui 目标的节点多一个可选的 `on_demand`(布尔)。
- **`server/collectors/comfyui.js`**:节点 view 带 `on_demand: true`(热重载改这个键不会重连节点)。
- **`web/renderers/comfy.js`**:新状态 `stopped` —— `on_demand` 的节点、机器在线、`extra.comfyui.procs` = 0 → 灰色「未运行」,
  title 说明这台的 ComfyUI 只在手动打开时运行、不会被自动启动、不算故障;列同「未开机」一样是灰的。
  没设 `on_demand` 的节点(m136)不变:没有进程 = 红色。
- `config.example/targets.yaml`、`docs/AGENT_PROTOCOL.md` 同步。

## v2.41.0 — 2026-11-05

**ComfyUI 的端口自动跟随、「连线中断」:Windows agent 上报 ComfyUI 的进程和实际监听的端口,hub 探测跟着那个端口走;
机器在线、探测失败时,ComfyUI 进程还在 = 黄色「连线中断 / Unreachable」,进程不在 = 红色,机器关着才是灰色「未开机」。**

*Rebuild required — `server/`、`web/` 都改了。Windows agent 要换成这一版(多一个 `extra.comfyui`);Linux / NAS agent 没改。
`targets.yaml` 的「ComfyUI · 136」加 `process: comfyui`。*

- **起因(2026-11-05)**:顶部「ComfyUI · 136」红灯,m136 机器卡显存一直占着 19.6 G、GPU 0 %。
  - ComfyUI 进程(便携版,PID 340832,11-02 11:46 启动)还在,但**没有任何端口在监听**,本机 `127.0.0.1:8188` 也连不上;
  - 它的 stderr 最后几行:asyncio 的 accept 在 `0.0.0.0:8188` 上失败(`OSError: [WinError 64] 指定的网络名不再可用`),
    接着 `Accept failed on a socket` —— Windows 的 ProactorEventLoop 遇到这个错误会关掉监听套接字,进程照跑、已建立的连线还在,
    但再也不接新连线。hub 最后一次连上是 11-03 17:01:52。
  - 防火墙规则 `homenet-comfyui-8188` 还在;佔显存的是这个 ComfyUI(模型还在显存里)和 Blender。
  - 原来的灯只能说「连不上」,看不出是 ComfyUI 卡住、换了端口还是没在跑。
- **Windows agent(`agents/homenet-agent.ps1`)**:新的 `extra.comfyui`(见 `docs/AGENT_PROTOCOL.md`),每 10 秒一次,一直发。
- **端口跟随(`server/comfy_follow.js`)**:
  - ComfyUI 节点卡的每个节点(id = 机器 id)、`process: comfyui` 的 http 目标,探测的端口取 agent 报的监听端口
    (配置端口在其中就用它,否则 `--port`,否则最小的;只绑 loopback 的不算)。8188 便携版、8000 桌面版、任何 `--port` 都不用改配置。
  - 节点卡的 view 多了 `port` / `followed`;状态灯目标的快照 `extra` 记这次探测的端口。端口一变就关掉 /ws、立刻重探。
  - 新端口的 Windows 防火墙规则由 24 上的 `homenet-comfy-fw-follow.timer` 每分钟补(私有仓 BACKLOG 52;agent 不提权,补不了)。
- **ComfyUI 节点卡(`web/renderers/comfy.js`)**:节点连不上时看同 id 机器卡的 `extra.comfyui`:
  - 进程在 → 黄色「连线中断」,第二行说明「进程在 · 未监听」/「只绑 127.0.0.1」/「端口 N 不通」,title 写 PID、启动时间、监听端口;
  - 机器在线、没有进程 → 红色「未运行 / Not running」;
  - 机器关着,或 agent 不报这个字段 → 照旧灰色「未开机」。
- **状态灯(`web/app.js`)**:`process: comfyui` 的灯同样处理;探测跟随到别的端口时 title 会写出来。
- `server/config/schema.js` / `loader.js`:target 的 `process`(只接受 `comfyui`)进公开配置。
- 「测试中」的 title 改成 4001 的新备援顺序(先 m133 的 flash-iq3,再 m26)。
- `docs/AGENT_PROTOCOL.md` 同步。

## v2.40.0 — 2026-11-05

**推理节点「测试中 · <端口>」:常驻 Strata 没在跑、但机器上有别的 Strata 实例(Bevan 的测试)在听时,显示青色
「测试中 · 18082 / Testing · 18082」;推理节点卡认得 litellm 实例的备援路由(`fallback`),显示「litellm 4001 备援」。**

*Rebuild required — `server/`、`web/` 都改了。Linux agent 要换成这一版(`extra.strata` 多了 `listen`);m25 的 agent env 加
`STRATA_RESIDENT_UNIT=strata-q5-resident.service`。NAS / Windows agent 没改。*

- **起因(2026-11-04)**:Bevan 的 Codex 会话在 m25 测试时停常驻实例(127.0.0.1:18081)、在 18082 起测试实例。
  - m25 的转发口改成只跟随常驻实例(私有仓 BACKLOG 51),测试期间探测连不上;
  - litellm 4001 的请求经 fallback 落到 m26。
  - 卡面应该说明「在测试」,而不是「连线中断」或「故障」。
- **推理节点卡(`web/renderers/nodes.js`)**:新状态 `testing`。条件:
  - 探测失败;
  - 同 id 机器卡在线;
  - agent 的 `extra.strata` 有 `resident_unit`,`listen` 里没有常驻实例、但有别的端口。
  - 显示青色「测试中 · <端口>」,第二行「常驻实例未运行」;title 写常驻 unit、测试实例的端口与 unit,并说明请求落到 m26、hub 不打扰测试实例。
  - 状态灯同样处理。hub 不向测试实例发任何请求:端口、unit 都来自 agent 本机的 `/proc` 与 `ss`。
- **备援路由(`server/collectors/nodes.js`)**:inference_nodes 的 `instances` 可写 `fallback: [节点]`。
  - 这个实例到该节点的 live 路由算「预期」,显示「litellm 4001 备援」(灰),不再是「待移除」,也不带实例的对外名(lm2)。
  - m26 一栏的标题按端口排成「litellm 4001 备援 · litellm 4002」。
- **Linux agent**:`extra.strata` 多了 `listen: [{port, unit, resident}]` 与 `resident_unit`(要设 env `STRATA_RESIDENT_UNIT`),仍是每 10 秒一次。
- `docs/AGENT_PROTOCOL.md` 同步。

## v2.39.0 — 2026-11-04

**推理节点「连线中断」:探测失败、但机器在线而且 Strata 进程还在时,推理节点卡显示黄色「连线中断 / Unreachable」,
不再是红色「故障」;Linux agent 上报 Strata 进程数。**

*Rebuild required — `web/` 改了。Linux 机器的 agent 要换成这一版(多一个 `extra.strata`);NAS / Windows agent 没改。*

- **起因(2026-11-04 22:13 起)**:Bevan 的 Codex 会话在 m25 修 Strata 时停了常驻实例(127.0.0.1:18081),在 127.0.0.1:18082
  起候选实例测试。24 进 m25 的转发口 192.168.1.25:18090 还指着 18081,hub 和 litellm 4001 都连不上。推理节点卡显示红色
  「故障 · 无法连接」,其实 Strata 一直在跑。m25 那一侧的修复(转发口每 30 秒自动跟随 Strata 的端口)在私有仓 BACKLOG 50。
- **推理节点卡(`web/renderers/nodes.js`)**:新状态 `cut`,黄色「连线中断」,第二行「探测路径不通」。条件:
  - 探测失败;
  - 同 id 的机器卡在线、不陈旧;
  - 它的 agent 报 `extra.strata.procs` > 0。
  - title 写明是探测路径的问题(转发口、端口、防火墙),不是 Strata 停了。
  - Strata 进程也不在时照旧是红色「故障」;`always_on: false` 的节点照旧是灰色。
- **状态灯(`web/app.js` `chip()`)**:有 `machine:` 的服务目标同样处理,黄色。另外 `machineOff`(灰色「未开机」)只对
  `always_on: false` 的机器生效 —— 常开的 m25 不会因为 agent 断了就显示「未开机」。
- **Linux agent(`agents/homenet-agent.sh`)**:每 10 秒 `pgrep -fc 'serve/server\.py .*--engine strata'`,大于 0 才发
  `extra.strata: { procs: N }`。
- `docs/AGENT_PROTOCOL.md`:`extra.strata`。

## v2.38.0 — 2026-11-04

**机器卡显示「空闲轮询」:多卡 Strata 节点没有请求、GPU 却读 100 % 时,GPU 环改成灰色「空闲轮询 / Idle spin」,不着红;
另记 `idle_spin` 序列,机器弹窗把这段时间画成淡色背景。Linux agent 多报显存时钟和显存读写率。**

*Rebuild required — `server/`、`web/` 都改了。Linux 机器的 agent 要换成这一版(多两个字段);NAS / Windows agent 没改。*

- **为什么**:m25 的 Strata 把模型分在两张卡上,卡与卡交接时用一个在 GPU 上自旋的单线程 kernel 等主机内存里的旗标
  (Strata 源码 `src/split/src/hip/cuda.h`)。没有请求时 `gpu_busy_percent` 也是 100,核心 3 GHz,但显存时钟 96 MHz、CPU 闲置,
  两卡合计约 230 W(BACKLOG 47)。卡面一直是红色 100 %,看起来像故障。
- **判断(`server/idle_spin.js`,push 时对照 2 秒一次的推理节点实时状态)**:
  - 这台机器的推理节点(同 id)被引擎识别为 Strata,实时状态 10 秒内读到;
  - Strata 进行中 0、排队 0,最后一个请求结束已 ≥ 10 秒(agent 是 2 秒的平均,请求刚结束的尾巴不算);
  - push 里 ≥ 2 张卡,平均 GPU busy ≥ 90 %;
  - 每张卡显存时钟 < 500 MHz(RX 7900 XTX 最低两档 96 / 456,干活时 1249)。agent 没报时钟时才用显存读写率 ≤ 5 % ——
    实测推理进行中读写率大多也是 0–1 %,它只是后备。
  - 单卡、llama.cpp 节点、NVIDIA / Windows agent(不报这两个字段)都不判断,行为不变。
- **卡面(`web/renderers/common.js` `ring()`)**:GPU 环灰色、中心两行「空闲 / 轮询」(英文 Idle / spin),弧长仍是实际的 busy;
  title 写实际 busy(每张卡)、原因、显存时钟、此时功耗。有请求时恢复正常显示。hub 把 `gpu` 与每卡 `gpuN` 的等级设成
  `cool`,不触发红色。
- **历史**:`gpu`、`gpuN` 照写实际值;另写 `idle_spin`(1 / 0)。机器弹窗(`machine_detail.js`)的使用率、功耗两张图把
  `idle_spin` 为 1 的时段画成淡色背景,图例多一项「空闲轮询」(`chart.js` `drawMulti` 的新选项 `bands` / `bandLabel`)。
- **Linux agent(`agents/homenet-agent.sh`)**:AMD 每卡多报 `mem_busy_pct`(周期内多次采样的平均)和 `mclk_mhz`
  (`pp_dpm_mclk` 当前档,周期内的最大值:升降频时会短暂落在低档,取一个点会把干活的卡误报成闲置)。
- `docs/AGENT_PROTOCOL.md`:两个新字段与「空闲轮询」的规则。

## v2.37.1 — 2026-11-04

**By Model 的第二槽(litellm 4001 / m25)改由 agent 的 env 决定:`LITELLM_4001_LIKE` / `LITELLM_4001_LABEL`。**

*No rebuild for the panel itself — only `agents/` and docs changed. Linux agents should be replaced so they match HEAD;
the hub is redeployed from the tag only so its agent-version check knows the new script. Windows / NAS agents unchanged.*

- **Linux agent(`agents/homenet-agent.sh`)**:第二槽以前写死 `%flashnext%`,而且排在 `%27b%` 之后;m25 的模型换过好几次
  (35b → flashnext → 27b q8 → 2026-11-04 Strata 的 `flashnext-q5-single-256k`),每次都得改脚本,带 27b 的部署名还会被算进
  m26 的 `27b` 槽。现在和第三槽(4000)一样:`LITELLM_4001_LIKE`(SQL LIKE,只接受 `[A-Za-z0-9._%-]`,空串 = 该槽恒为 0)、
  `LITELLM_4001_LABEL`(上标),排在 `%27b%` 之前判。**没设时是 `%flashnext%` / `flashnext`**,输出与 v2.37.0 逐字相同
  (同一个库、同一时刻实测五个槽一样),所以只有网关机要改 env。
- **网关机 m24**:`/etc/homenet-agent.env` 加 `LITELLM_4001_LIKE=%flashnext-q5-single-256k%`、`LITELLM_4001_LABEL=flash-q5`。
- `docs/AGENT_PROTOCOL.md` 的 by_model 一段同步。

## v2.37.0 — 2026-11-03

**Agent 的间隔计时改用单调时钟,对时往回拨不再让重新探测显卡停摆几小时。网格栏数改成通用规则:取机器卡数的因数,
放得下的最大那个。compose 传 `PUSH_TOKEN_M28`。**

*Rebuild required — `web/`、compose 都改了。Linux 机器和 NAS 的 agent 要换成这一版;Windows agent 没改。*

- **Linux agent(`agents/homenet-agent.sh`)**:重新探测 AMD 卡、网速的周期、litellm 缓存的 TTL 与陈旧判断都改用
  `/proc/uptime`,墙钟只用于 payload 的 `ts`。v2.34.1 的重新探测按 bash 的 `SECONDS` 计时,注释说它不受对时影响,这是
  错的:`SECONDS` 是当前时间减 shell 启动时间,对时往回拨多少就倒退多少。VM 开机时时钟快 8h13m、agent 又早于第二张卡
  初始化,于是只认到一张卡,而且约 8 小时内不再重新探测。
- **NAS agent(`agents/nas75-agent.sh`)**:同类问题。网速周期和 df / mdstat / synodisk 的缓存时间戳改用 `/proc/uptime`。
  以前对时往回拨时,磁盘温度不再刷新,也不会判定为过期。
- **Windows agent**:检查过,没有同类问题,不改。它只用墙钟算网速周期,往回拨时只有一个样本偏高,下一拍就恢复;
  其余计数都按循环次数。
- **验证**:同版本 bash 下用 `LD_PRELOAD` 把墙钟往回拨 8h13m,其余不动。旧版回拨后重新探测、litellm 采集、synodisk 刷新
  全部停止,卡数一直是 1;新版重新探测仍每 30 秒一次,认回第二张卡,其余刷新也照常。
- **网格栏数(`web/app.js` `pickColumns`、`web/tokens.css`)**:不再是 CSS 里的宽度表。`packGrid()` 取机器卡张数的因数,
  在每张卡不小于 `--machine-min`(300px)的前提下取最大的:九张是 1 / 3 / 9 栏(3 栏从 992px、9 栏从 2888px),
  八张是 1 / 2 / 4 / 8 栏。增减机器不用再改规则。代价是质数张(例如 7、11)只有 1 栏和全部并排两种。
  300px 是实测的:格子放进 258px 就够,但英文标题 + `2× 7900 XTX` + uptime 要 278px 才不截断,再留出 `120d 12h` 的位置。
  卡片固定尺寸、格子 108–150px、三种排法自动切换、不留空洞的规则都没变。容器查询换成 `ResizeObserver`,滚动条
  出现时栏数照样跟着实际宽度变。
- **推理节点卡**:连不上时状态格第二行由「连不上」改为「无法连接」(三个字在宽格子里不到内容宽度的 25%)。
- **compose**:传 `PUSH_TOKEN_M28`(机器 28 的推送 token)。

## v2.36.0 — 2026-11-02

**生产只从已提交的版本 build:compose 的 `config/`、`data/` 挂载可以指向绝对路径,镜像就能在 release tag 的干净
导出目录里 build;仓库加 `.gitattributes`,一律存 LF。Windows agent 不再上报不合理的 GPU 读数。**

*Rebuild required — 挂载方式变了,容器要从新的导出目录重建。Windows agent 要换成这一版(`agents/homenet-agent.ps1`)。*

- **compose**:`config/`、`data/` 的挂载改为 `${HOMENET_CONFIG_DIR:-./config}`、`${HOMENET_DATA_DIR:-./data}`。在 `.env`
  里设成绝对路径,就可以在另一个目录(例如 `git archive <tag>` 导出的干净目录)里 build 和启动:工作副本里没提交的
  改动不会进镜像。不设时和以前一样。`agents/` 与 `package.json` 仍用相对路径 —— 在导出目录里它们就是这个 tag 的文件,
  没提交的 agent 修改或版本号不会被挂进生产。`.env.example` 有说明。
- **`.gitattributes`**:仓库里一律存 LF(`* text=auto eol=lf`,并逐类列出 js / json / yaml / md / sh / py 等)。
  `*.ps1` 也是 LF,BOM 属于文件内容,照常保留。用 CRLF 保存的文件,提交时会转回 LF,一行改动不会再变成整个文件的 diff。
- **Windows agent 的 GPU 读数**:读不到有效值就不报(卡上显示 `—`),不再把不合理的数字送上来:
  - 使用率不在 0–100、温度不在 1–129 ℃、显存已用超过总量:省略这一项。独显进入休眠的过程中,温度读到过 0 ℃。
  - 功耗超过 `power.max_limit` 的 1.5 倍时再读一次,仍超过就不报。m133 的 RTX 4070 Laptop(上限 105 W)
    10-29 至 11-02 空闲时有 2990 个样本读到 588 / 590 W,都是零星的单个样本,历史图因此出现尖峰。
  - `power.max_limit` 作为 `power_cap_w` 上报,hub 已有的功耗合理性检查(超过上限 1.5 倍即丢弃该样本)也对 NVIDIA 卡生效。
  - nvidia-smi 回的错误行(没有卡序号的行)整行跳过。
- 同期核对(不是读数问题):m133 GPU 长时间显示 98% 时,确实一直有推理请求在跑。10-29 以来 2308 个 ≥ 90% 的样本里,
  有 2307 个落在 litellm 有请求在 m133 上执行的时段;空闲时 nvidia-smi 读到的是 0%、约 1.5 W、P8。
  Strata 空闲时不会占着 GPU 轮询。m110、m136 的历史里没有这两种异常。

---

## v2.35.0 — 2026-11-02

**顶部状态灯加两台笔电的服务:「推理 · 133」(m133 Strata 8080 的 `/health`)和「ComfyUI · 136」(m136 ComfyUI 8188 的
`/system_stats`),排在 llama · 26 后面,显示延迟。笔电没开机时灯是灰色「未开机」,不着红。**

*Rebuild required — `server/` and `web/` changed. 配置:`config/targets.yaml`(`inference133` 改名、加 `machine`;新目标
`svc_comfy136`)、`config/layout.yaml` 的 `status_bar.targets`。*

- **新字段 `machine:`**(服务目标上,写它所在机器的 push 目标 id):服务连不上时,那台机器没在上报 → 灰色「未开机」
  (悬停显示最后上报时间);机器在线、服务不响应 → 红色(悬停「机器在线,服务没有响应」)。没写 `machine:` 的服务照旧,
  连不上就是红色。`config.example/targets.yaml` 有一个示例(`laptop_service_example`)。
- **判红要机器「整段都在」**:红色要求机器在失败的那次探测开始前就已经在上报,而且在服务断掉之后还上报过。
  合盖时服务探测可能比 agent 被判离线(10 秒)早几秒失败,刚唤醒时 agent 可能比下一次服务探测(15 秒)早回来 ——
  这两种情况都显示灰色,不会闪红。为此快照多了两个字段:`since`(这一段在线 / 离线从何时开始)和 `tried`
  (离线时,最近一次失败的尝试何时开始),`/api/snapshot` 一并返回。
- 「推理 · 133」沿用推理节点卡已有的 `inference133` 探测(15 秒一次,不多打一个请求),只改了显示名(英文 Inference · 133)。
  「ComfyUI · 136」是新的 15 秒探测(3 秒超时);「ComfyUI 节点」卡自己的采集不变。

---

## v2.34.2 — 2026-11-02

**每个推理节点可以有自己的 API key:新增 `NODE_KEY_M26` / `NODE_KEY_M133`,由 `targets.yaml` 的 `engine.key_env` 指定。**

*Recreate required — `docker-compose.yml` passes two new variables. 配置:`config/targets.yaml` 的 m26 / m133 节点加 `key_env`。*

- **背景**:2026-11 起后端 key 轮换(私有仓 BACKLOG 29-3)—— 原来四台后端共用一把(也是旧 litellm master 的值),现在每台
  各一把;m26 的 llama-server(`--api-key-file`)与 m133 的 Strata(`"api_key"`)原本不验 key,这次也开起来。开了以后
  llama.cpp 的 `/slots`、`/metrics` 和 Strata 的 `/v1/status` 都要带 key,hub 读实时状态时得按节点带上对的那一把。
- **改动**:compose 把 `NODE_KEY_M26`、`NODE_KEY_M133` 传进容器(`.env.example` 有说明);引擎探测与实时读取早就按
  `engine.key_env` 取 key(v2.25 起),只是此前只有 m25 配了 `STRATA_API_KEY`。key 只在请求头里用,不写日志、不进浏览器。
- 节点还没开 key 时带上也无妨(不验 key 的服务忽略这个头),所以先部署 hub、再逐台切后端,切的时候 hub 不用再动
  (m25 仍用 `STRATA_API_KEY`,它切换时只改 `.env` 并重建容器)。

---

## v2.34.1 — 2026-11-02

**Linux agent 运行期重新探测 AMD 卡(把 m25 上 10-29 的现场热修并回仓库),m24–m27 统一换成 HEAD 的 agent。**

*No rebuild — only `agents/homenet-agent.sh` changed (bind-mounted); restart the hub for the footer version. 无配置变更。*

- **问题**:agent 原来只在启动时探测一次 GPU。2026-10-29 20:39 m25 重启后 amdgpu 晚于 agent 初始化,agent 认不到卡,
  一直报「没有 GPU」;当晚另一个会话在 m25 上就地加了运行期重新扫描(20:58,留了 `.bak.gpu-rescan-20261029_205844`),
  但没有进仓库 —— m25 跑的 agent 从此和 HEAD 不一致,而 m26 / m27 还停在 v2.31.0 的版本。
- **改动**:`gpu_rescan_if_due` 每 30 秒(按 `SECONDS` 计,不受开机对时跳变影响)在采样周期开头重新跑一次
  `amd_probe`,卡数或 PCI 地址变了记一行 `gpu rescan:`;`amd_probe` 先清空所有卡和传感器数组,重复探测不会重复追加。
  NVIDIA 机器不扫。逻辑与 m25 上的热修一致,只是叠在 v2.32 的「4000 槽改名」(`LITELLM_4000_*`)之上。
- **部署**:m24 / m25 / m26 / m27 都换成这一版(各留 `.bak.pre-v2.34.1`),上报的 `extra.agent.sha256` 与 HEAD 一致。

---

## v2.34.0 — 2026-10-30

**格子固定尺寸(108–150px);机器卡三种排法(窄 / 标准 / 宽)按卡宽切换;栏数 1 / 2 / 4 / 8,卡片填满整行,不再置中留边。**

*Rebuild required — `web/`、`server/config/schema.js` changed. 配置:`config/layout.yaml` m27 加两格(`cpu`、`uptime`)与 `cell_labels`。*

- **格子(`.kv .item`)宽 108–150px**(`--cell-min` / `--cell-max`),高度与字号不变。下限按实测:机器格里最宽的
  日常读数是 Network「↓1.5M ↑8.5M」91px,格子左右内边距从 11px 改为 9px(加 1px 边框),108px 的格子放得下。
  卡片变宽时格子最多长到 150px,多出的宽度全部进格子之间的间距(`justify-content: space-between`),不拉宽格子。
  机器卡、推理节点、ComfyUI 节点、并发条的格子都是这个尺寸;表格的数字栏(Token Usage、Per-Project)最宽也是
  150px,名称栏最多两格宽(308px),只有所有数字栏都到 150px 后才拿剩下的宽度。
- **机器卡三种排法**,用 container query 按卡片内宽(卡宽 − 34px)切换,三种都是六个格位(By Model 占两格):

  | 排法 | 卡片内宽 | 卡宽 | 内容 |
  |---|---|---|---|
  | 窄 | < 340px | 258–373px | 三个环缩到 64px;格子 2 × 3(按行排) |
  | 标准 | 340–577px | 374–611px | 与之前相同:80px 的环在上,格子 3 × 2 |
  | 宽 | ≥ 578px | ≥ 612px | 64px 的环在左,格子 3 × 2 在右;卡高 190px(标准 306px) |

  最小宽度:窄 2 × 108 + 8 = 224px(内宽);标准 3 × 108 + 2 × 8 = 340px;宽 环 3 × 64 + 2 × 12 = 216px + 间距 22px +
  格子 340px = 578px。少卡警告、推送主机警告、灰色「未开机」在三种排法下都照常显示(注入状态逐一看过)。
- **栏数只用能整除 8 的 1 / 2 / 4 / 8**,每档从「这一档的卡达到它所用排法的最小宽度」开始(宽度是页面实际可用宽度,
  `.board` 是 size container,桌面浏览器的滚动条已扣掉;卡间距 16px,页边 2 × 30px):

  | 页面宽度 | 栏数 | 卡宽 | 机器卡排法 |
  |---|---|---|---|
  | < 824px | 1 | 宽度 − 60(手机 − 32) | 按卡宽:窄 / 标准 / 宽(800px 时 740px,宽版) |
  | 824–1139px | 2 | 374–531px | 标准(= 2 × 374 + 16 + 60) |
  | 1140–3163px | 4 | 258–764px | 窄(= 4 × 258 + 48 + 60);1604px 起标准;2556px 起宽 |
  | ≥ 3164px | 8 | ≥ 374px | 标准(= 8 × 374 + 112 + 60) |

  八个检查宽度的结果:390 → 1 栏窄 358px;800 → 1 栏宽 740px;1000 → 2 栏标准 462px;1280 → 4 栏窄 293px;
  1440 → 4 栏窄 333px;1600 → 4 栏窄 373px;1920 → 4 栏标准 453px;2560 → 4 栏宽 613px;3200 → 8 栏标准 379px。
  任何宽度下八张机器卡都没有空洞,也不置中留边;顶栏、状态胶囊、推理节点、ComfyUI 节点、Token Usage / Per-Project、
  Dual Compare、页脚与卡片区同宽(`--page-max: 100%`)。
  - 与原先设想的差别:二栏档的卡只有 374–531px 宽,横向的宽版要 612px,所以 1000px 是 **二栏标准版**(二栏宽版要
    1300px 以上,那时已进四栏);四栏从 1140px 起(窄版最小 258px),八栏从 3164px 起(标准版最小 374px)。
- **推理节点 / ComfyUI 节点**:格子固定尺寸,栏宽不够就换排法,不拉伸:每个节点栏的六格是 2 × 3(按行:状态 | 延迟、
  预填 | 解码、请求 | tokens)、3 × 2(按列,同之前)或一排六格;栏宽够两格时节点栏并排,否则上下排。
  分界(卡片内宽):推理节点 上下排 2 格 < 340、3 格 < 678、6 格 < 738;并排 2 格 738 起、3 格 1086 起、6 格 2100 起。
  ComfyUI 上下排 2 格 < 340、3 格 < 481;并排 2 格 481 起、3 格 713 起、6 格 1389 起。并发条(m25 两路)在格数整除时用
  格子的栏(subgrid,继承格子的间距),否则用自己的定宽格子。
- **m27 加两格**:CPU 占用、Uptime(这台 VM 只有六个读数),八张机器卡都是六个格位,窄版下也同高。新的 `cell_labels`
  / `cell_labels_en`(机器卡)给格子单独命名 —— m27 的 CPU 格写「CPU 占用 / CPU Usage」,不和环同叫 CPU。
- 推理节点单路节点的第二行由「单路」改为「单路推理」(格子 150px 时两个字太空);「单路」仍是窄格的短形式。
- 机器卡标题右侧(型号 │ 运行时间)多一个更短的形式:只剩型号的数字(「5090」,fit.js 新增 `data-short3`)——
  英文 293px 的窄卡上 m136 的「5090 Laptop」原本要截断。
- 版面检查第 14 项 **cellsize**:板上每个格子在 108–150px 之内(两格宽的 By Model 除外)、表格数字栏不超过 150px;
  检查宽度加 3200(共 390 / 800 / 1000 / 1280 / 1440 / 1600 / 1920 / 2560 / 3200)。

---

## v2.33.0 — 2026-10-29

**机器卡固定尺寸;整页只用 1 / 2 / 4 栏,置中。**

*Rebuild required — `web/` changed. 配置:`config/layout.yaml` 八张机器卡去掉 `stretch`。*

- **机器卡固定 420px 宽**(`--card-w`),不被加宽、不被拉高;同一页八张机器卡宽高一致(版面检查新增第 13 项
  「机器卡尺寸一致」,误差 ≤ 1px)。网关卡也一样。
- **栏数只用能整除 8 的 1 / 2 / 4,不用 3 栏**,任何宽度都没有空洞。分界点按「每张卡 420px、固定宽度」算
  (卡间距 16px,页边 2 × 30px):

  | 视窗宽度 | 栏数 | 内容区宽 |
  |---|---|---|
  | < 916px | 1 | 420px(手机上窄于 420 + 32px 时缩到放得下) |
  | 916 – 1787px | 2 | 2 × 420 + 16 = 856px |
  | ≥ 1788px | 4 | 4 × 420 + 3 × 16 = 1728px |

  视窗在两档之间时,整个内容区(顶栏、状态胶囊、卡片、Dual Compare、页脚)置中,多出的宽度留在两侧,
  不拿去撑大任何卡片。实现:`web/tokens.css` 的 `:root` 按档设 `--cols` 与 `--page-max`,页面各区原本就用
  `--page-max` 置中。
- **全宽卡与机器卡区域对齐**:推理节点、ComfyUI 节点、Dual Compare 与机器卡区同宽;Token Usage、Per-Project
  各 `span: 2`,四栏时并排,两栏以下各占一整行。
- 为固定宽度做的几处调整(卡片内部版面、零截断 / 零换行 / 零多余空白的规则不变):
  - 机器卡六格排成 3 × 2 的门槛从卡内宽 340px 降到 300px(手机上那一栏只有 358px,三行格子会让六格的卡比
    四格的 m27 高)。
  - 顶栏的紧凑排法(右侧换行、语言开关与管理按钮变小)从 ≤ 560px 扩到一栏档(≤ 915px):那时顶栏也只有 420px。
  - Dual Compare 三个面板改按区块自身宽度(容器查询)决定:< 1084px 上下排,不再出现 2 + 1。
  - 推理节点卡「六格一行」的门槛从 1700px 降到 1690px:四栏档它固定 1728px(内宽 1696px)。

---

## v2.32.0 — 2026-10-29

**两台 Windows 笔电上板(m133、m136);「ComfyUI 节点」卡;litellm 4000 改接 m133;常关机的机器卡变灰写「未开机」。**

*Rebuild required — `server/` 和 `web/` changed. 配置:`config/targets.yaml`、`config/layout.yaml`(见下);
`.env` 新增 `PUSH_TOKEN_M133` / `PUSH_TOKEN_M136`(docker-compose.yml 已透传)。m24 的 agent 改了变量名(兼容旧名)。*

- **机器卡**:m133(RTX 4070 Laptop,LLM)与 m136(RTX 5090 Laptop,ComfyUI)排在 m26 之后,同 m110 的
  Windows agent(`agents/homenet-agent.ps1`,任务计划 + 每分钟保活,REBUILD §8.6)。标签取自 nvidia-smi 的型号。
  - 目标新字段 `role`:标题旁的用途小标签(m110、m136 = ComfyUI;m25、m26、m133 = LLM)。
  - `always_on: false` 的机器(m110、m133、m136)离线时**不再显示「Host offline」**:卡片保持原样变灰,
    环和格子是「—」,只留关机也不变的(显存 / 内存总量「—/8G」、最后一次上报的磁盘用量),标题右侧写
    「未开机」(悬停看最后上报时间)。不着红。读不到的值(笔电功耗上限等)照旧是「—」。
  - 标题右侧的标签加了短格式(只留型号 → 去掉 RTX/RX 前缀),窄卡不再被截断。
- **ComfyUI 节点卡**(全宽,推理节点下面;m110、m136 各一栏):状态(生图中 / 空闲 / 未开机)、队列(跑 N · 排队 K)、
  当前进度(第 x / y 步、已耗时)、最近完成、今日张数、平均每张。点一栏 → 队列长度与每小时完成数(张 / 任务)。
  - 新采集器 `server/collectors/comfyui.js`(`type: comfyui`),**只读**:每 2 秒两个极小的 `GET /api/jobs`
    (运行中 / 排队),任务结束时读一次已完成列表存进 hub 自己的表 `comfy_jobs`(今日张数、平均每张不随
    ComfyUI 重启清零),每分钟 `/system_stats`(版本、GPU、显存);外加一条只听不发的 `/ws`(Node 20 没有
    WebSocket,内置一个最小的只收客户端)取步数。从不提交 / 取消任务,不读 `/queue`、`/history`。
  - **步数只对不带 client_id 提交的任务可见**:ComfyUI 只把 `progress` 发给提交任务的客户端,浏览器里提交的
    任务显示「已 x:xx · 步数不可见」(悬停有说明)。运行中任务的开始时间 ComfyUI 不报,从 hub 第一次看到它
    在跑算起;hub 启动时任务已在跑则标「≥」。
  - 连不上退避到 30 秒一次;离线整栏变灰,今日数字照旧(来自 hub 的表)。新接口 `/api/comfy/hourly`。
  - 顶部「ComfyUI · 110」胶囊并进这张卡,`svc_imagegen` 目标删除。
- **推理节点卡第一栏 m110 → 「m133 · litellm 4000」**(`always_on: false`):m133 的 Strata(8080,`--parallel 1`,
  不带 API key)经引擎自动识别、实时状态、并发条、计数器与 Prometheus(http_sd 自动加入 133:8080)。
  `inference110` / `speed110` 换成 `inference133` / `speed133`。
- **网关卡 By Model**:第三槽从「m110 的模型」改成「litellm 4000 的模型」(现在是 m133 的
  `qwen3.8-flash-next-iq3_xxs`,上标 `flash-iq3`,窄格缩写 `iq3`)。agent 变量按实例命名:
  `LITELLM_4000_LIKE` / `LITELLM_4000_LABEL`;旧名 `LITELLM_M110_*` 在新名未设时仍生效。
- **版面**:八张机器卡在 1 / 2 / 3 / 4 栏都无空洞(三栏 3 + 3 + 2,最后一行由 stretch 补满);顺序
  机器卡 → 推理节点 → ComfyUI 节点 → Token Usage、Per-Project → Dual Compare(下拉加 m133、m136)。
- schema:`source.type` 加 `comfyui`;目标加 `role`、节点项加 `url`;卡片类型加 `comfy`(nodes 卡的 `probe`
  改为只对 nodes 卡必填)。`config.example/` 加 ComfyUI 节点与 Windows 笔电的示例。

---

## v2.31.1 — 2026-10-29

**真实客户端 IP:只信任来自 Lucky 的转发头,经 Cloudflare 的公网访客取 `CF-Connecting-IP`。**

*Rebuild required — `server/` changed. 无配置变更(可选环境变量 `TRUSTED_PROXIES`,默认 `192.168.1.5`)。*

- **问题**:Lucky(192.168.1.5)会**覆写** `X-Forwarded-For` 为它自己看到的对端 —— 局域网客户端是客户端本身,
  经 Cloudflare 来的公网访客则是 `127.0.0.1`(cloudflared 在 Lucky 那台机器上走环回连 Lucky),访客地址只在
  `CF-Connecting-IP` 里。原来的 `trustProxy: true` + 「转发链最后一跳」于是把所有公网访客都当成 `127.0.0.1`:
  登录限流的客户端一档全挤在一个桶里,首次设置的「仅限局域网」判断也会把公网访客看成私网地址。
- **新 `server/client_ip.js`**:socket 对端是可信反代(`TRUSTED_PROXIES`)才看转发头,直连端口的一律用 socket
  地址;`X-Forwarded-For`(没有就 `X-Real-IP`)从右往左跳过可信反代;遇到环回跳 = cloudflared,取
  `CF-Connecting-IP`(没有就当未知、失败关闭);全是反代就记反代本身。
- 登录 / 改密码的限流、首次设置的局域网判断、push 主机绑定的来源 IP 都改用它;Fastify 的 `trustProxy` 改成只信
  `TRUSTED_PROXIES`(`req.protocol` 仍认 Lucky 的 `X-Forwarded-Proto`)。删掉 `net_guard.js` 的 `forwardedClientAddr`。
- 排查用:`HOMENET_DEBUG_CLIENT_IP=1` 时每个请求记一行 `[client-ip] … -> <IP> (<来源>)`,默认关。

---

## v2.31.0 — 2026-10-26

**主机绑定:每个 push target 绑定到第一台上报它的主机,别的主机拿同一个 token 推会被挡下,卡片上显示警告。
m110 的推理候选端口加上 8080。**

*Rebuild required — `server/` + `web/` changed; `agents/` 三个脚本都改了,要逐台重新部署。配置变更:
`config/targets.yaml` 的 m110 节点 `engine.ports` / `endpoints` 加 8080,`inference110` 加 `fallback_urls`。*

- **agent**(`homenet-agent.sh` / `nas75-agent.sh` / `homenet-agent.ps1`):`extra.host = { machine_id, hostname }`。
  `machine_id` 是本机唯一 ID 的 sha256 —— Linux `/etc/machine-id`、Windows `MachineGuid`、群晖序列号
  (`/proc/sys/kernel/syno_serial`,没有时退回 `/etc/machine-id`);原值不出本机。
- **hub**(`server/store/push_bindings.js`):token 之后、写入之前检查。第一次收到带 `extra.host` 的上报 → 绑定
  (`push_bindings` 表,记下来源 IP);之后 `machine_id` 或主机名不同 → **409、不写入**,日志
  `[push:HOST] …`(同一来源每 10 分钟一行),快照里该 target 带 `push_alert`(24 小时)。绑定后不带 `extra.host`
  的上报同样拒收;未绑定时照收(旧 agent 过渡期)。来源 IP 取转发链最后一跳,不信 `req.ip`。`machine_id`
  只在绑定表里,快照里的 `extra.host` 只剩主机名。
- **重设**:`docker exec homenet-hub node server/push_bindings_cli.js list | reset <id> | clear-alert <id>`
  (换机器 / 重装系统后 `reset`,下一次上报重新绑定)。
- **卡片**:机器卡顶部红条「收到来自其他主机的上报:<IP>(<主机名>)」/「Push from unexpected host: <IP>
  (<hostname>)」,样式同「只检测到 n/m 张卡」;悬停显示次数与时间。离线的卡也显示。
- **http 探测**:普通模式(非 `readiness`)也可写一个 `fallback_urls`,先试 `url`,不通再试它,各分一半超时。
  m110 的 `inference110` 用它同时探 8082 / 8080。
- `docs/AGENT_PROTOCOL.md`:§2 加 409,§4.4 加 `extra.host`,§7.6 主机绑定。
- **顺带修的原有问题**:1000 宽(两栏)推理节点卡,m25 多路推理时状态格「推理 1/2」/「Gen 1/2」仍被省略号截断
  (只在推理中出现,v2.30 检查时节点空闲没碰上)。节点格子的值加第二个短式 `short2`,这里退到「推理」/「Gen」——
  每一路的状态在下面的并发条里。

---

## v2.30.1 — 2026-10-26

**Windows agent:自报版本、`-Once` 试跑,配置移到 `agent.env.ps1`;GPU 温度取整。**

*No rebuild — only `agents/` and `docs/` changed (plus the version string: `docker compose restart homenet-hub`).*

- `agents/homenet-agent.ps1`:
  - `extra.agent = { file, sha256 }`,机器弹窗显示与 HEAD 是否一致(与 Linux / NAS agent 同一套)。
  - 每台机器的配置(`$PushToken` 等)改写在同目录 `agent.env.ps1`,启动时 dot-source;脚本本身不再改,
    部署的文件与仓库逐字节相同,sha256 才对得上。
  - `-Once`:采集一个周期、打印 payload、不推送。
  - nvidia-smi 6xx 驱动的 `temperature.gpu` 带两位小数(`37.97`),`temp_c` 四舍五入成整数(协议要求整数);
    利用率 / 温度 / 功耗读到非数字(`[N/A]`)时省略该字段,不再原样写进 JSON。
- `docs/AGENT_PROTOCOL.md` §4.4 / §5.2 / §6.2 同步:配置文件、试跑、S4U 任务帐号、没装 nvidia-smi 时 `gpus: []`。

---

## v2.30.0 — 2026-10-26

**卡片顺序改为:六张机器卡 → 推理节点(整行)→ Token Usage、Per-Project → Dual Compare。整行卡是分隔,补位不会把
它后面的卡拉到它上面;四栏时机器卡 4 + 2,第二行两张各加宽到 2 栏,加宽的机器卡用容器查询重排。**

*Rebuild required — `web/` + `server/`(schema:metrics 的 `label_short`)changed. 配置变更:`config/layout.yaml` 与
`config.example/layout.yaml` 的卡片顺序,六张机器卡都加 `stretch: true`;两份 `metrics.yaml` 的 `procs` 加 `label_short`。*

- **顺序是硬性的**(`web/app.js` `packLayout`):一行排不满时,先加宽这一行的 `stretch` 卡,没有才从后面拉卡补位 ——
  v2.30 起拉卡**不越过整行卡**(推理节点),所以 Token Usage / Per-Project 在任何栏数下都在推理节点下面。
- **各栏数的排法**(生产):
  - 1 栏:逐张一列(m110、m25、m26、m27、m24、nas75、推理节点、Token Usage、Per-Project);
  - 2 栏:机器卡 2 + 2 + 2,推理节点整行,Token Usage、Per-Project 各占一整行;
  - 3 栏:机器卡 3 + 3,推理节点整行,Token Usage、Per-Project 各加宽到一整行;
  - 4 栏:机器卡 4 + 2(m24、nas75 各加宽到 2 栏),推理节点整行,Token Usage + Per-Project 各 2 栏。
  任何栏数都没有空洞,也不插空白卡。
- **加宽的机器卡**(`web/tokens.css`,容器查询,取代 v2.23 的 900px / 1400px 两档):格子保持单栏机器卡的宽度
  (约 130–150px),环占其余:
  - 卡内宽 ≥ 760px(1800 / 1920 宽时 m24、nas75 约 830 / 890px):环在左(约 46%),格子在右 3 × 2;
  - 卡内宽 ≥ 1100px(2560 宽时约 1160px):环区收窄(约 26%),六个格子排成一行。
  实测格子 134–151px,文字占格子宽 37–74%(单栏卡 28–46%)。
- **Per-Project 表格**:四栏时它从整行变成 2 栏宽,加宽表格平分栏宽会把「首次」日期截成「2026-0…」;日期栏现在固定
  118px(含与前面数字栏的 36px 间距),数字栏平分其余。所有宽度下表格不再截断。
- **推理节点卡的窄栏简写**(1000、1800 宽英文版原有的省略号截断):Latency → Lat、on demand → on call(中文「按需」)、
  ≤2 streams → max 2(中文「≤2」)、every 15s → 15s,完整文字在 title。
- **演示配置(config.example)的两处原有问题**(生产看板没有这两种卡):
  - 服务卡四个格子横排的门槛 400px → 380px —— 1800 宽时单栏卡内宽 391px,原来排成 2 × 2,「Skills 4」独占 167px 的格子;
  - stack 子卡一行的格子都 ≥ 240px 时,第二行小字跟在数值后面(v2.28 的 sub-inline),不再单独一行 —— 2560 宽时
    「online / Latency 4ms」在 270px 的格子里只占 24%(随机延迟一位数时);
  - metrics 模板新增可选的 `label_short`(`label_short_en`):格子标签放不下时的简写(演示的 Processes → Procs)。
- **版面检查**:生产在 390 / 1000 / 1280 / 1440 / 1800 / 1920 / 2560 × 中英文,12 项全部为 0(除标准五种宽度,另补了
  两栏的 1000 和四栏最窄的 1800);config.example(演示)同样 7 种宽度 × 中英文全部为 0。各栏数下的卡片位置逐一核对过,
  Token Usage / Per-Project 都在推理节点下面。截图:`/home/openclaw/homenet-shots/v2.30.0/{prod,demo}/`(整页 +
  各卡 + 各弹窗;加宽的机器卡是 `w1800 / w1920 / w2560-*-card-gateway-m24.png` 与 `*-card-nas.png`)。

## v2.29.0 — 2026-10-25

**推理节点自动识别引擎(llama.cpp / Strata),换模型、换引擎、换端口不再断数据;m25 恢复实时状态、Prefill / Decode、
今日请求 / tokens 与 Prometheus 历史;计数来源异常时显示「计数来源异常」而不是 0;小字不再被省略号截断。**

*Rebuild required — `server/` + `web/` changed. 配置变更:`nodes` 目标的节点改用 `engine` + `prom_labels`(旧的
`live` / `counters` 写法照常可用),速度目标改为 `type: node_speed`,`queries/node_usage.sql` 与 `usage_rows.sql`
各加一列;Prometheus 的 `strata` / `llamacpp` / `llama_logs` job 改为 `http_sd_configs`(见下)。m25 新增
`homenet-llama-exporter.service`。*

- **原因(m25,2026-10-23 11:40 起)**:m25 从 Strata(`strata-flashnext.service`,绑 192.168.1.25:8080)换成了
  llama.cpp —— `securities-q8.service` 的 llama-server 只绑 **127.0.0.1:18081**(`--parallel 2`,别名
  `qwen38-27b-q8-shared256k`),8080 换成了证券网关(`securities-gateway.service`,uvicorn,只转发 `/health`、
  `/v1/models` 和聊天接口)。hub 三条路都还指着 8080 上的 Strata:实时读 `/v1/status`(404 →「无实时状态」)、
  Prometheus 抓 `/metrics/prometheus`(404 → Prefill / Decode 停在 10-23 11:40)、计数器查
  `{instance="192.168.1.25:8080"}`(没有新样本 → 今日请求 / tokens 为 0,而「经 LLM」照常增长)。
- **m25 只读旁路**:`agents/llama-log-exporter.py` 新增 `--unit auto`(跟随当前跑 llama-server 的单元,按 /proc 每
  15 秒检查)和 `--mirror PORT`(本机 llama-server 的只读镜像:`/slots` 只留数字、`/metrics` 附
  `homenet_llama_process_start_seconds`、`/props` / `/health` / `/v1/models`;只回 GET,`--allow` 限来源)。上游
  从 /proc 找(最新的非 embedding llama-server 的 `--host/--port/--api-key[-file]`),换端口或换 key 不用改它;key
  不出机器。m25 上以 `aiserver2` 身份运行(要读 llama-server 的 key 文件),`--port 9877 --unit auto --mirror 9878
  --allow 192.168.1.24`,推理服务本身没有动。静态 `--unit` 的输出不变(m26 不受影响)。
- **引擎自动识别**(`server/engine.js`):节点写 `engine: { host, ports: [候选...], key_env, logs }`。启动时、每 3 分钟
  (连不上时每 1 分钟)、以及实时读取连续 3 次失败后,按顺序问每个端口:`/v1/status` 有回应 = Strata,`/slots`
  (或 `/props`)= llama.cpp,第一个回应的端口胜出;都不回应的节点保留上次的引擎(关机不算换引擎)。变化时记
  容器日志与 `engine_log` 表(`[engine] m25: Strata@8080 -> llama.cpp@9878 (mirror)`),识别结果存 `engine_state`
  表(重启不丢)。节点栏与栏头的 title 显示:引擎 · 地址(经只读镜像)· N 路并发 · 识别时间 · 候选端口 · 最近探测。
  - 实时状态:按识别到的引擎和端口读(换了就从头读);
  - Prometheus:新接口 `GET /api/prom/sd/<strata|llamacpp|llama_logs>`(只限局域网直连),给 `http_sd_configs`
    用;标签取节点的 `prom_labels`(与原静态 job 一致,m26 / m110 的序列原样接上)。空结果返回一个空目标组
    (Prometheus 收到空列表会一直抓 reload 前的旧目标);
  - 计数器:选择器由引擎配置生成,覆盖**所有候选端口**(Strata 也导出 `llamacpp:*`,当天中途换引擎不丢),请求数
    取 Strata 的 `strata:requests_total` 或日志 exporter 的(`role="chat"`,或 `logs_unit` 指定的单元);显式写的
    `counters` 种类优先(m26 的 embedding);
  - Prefill / Decode:`type: node_speed`(`nodes_target` + `node`),查询由候选端口生成、不限 job,形状与原手写
    查询 URL 相同(map / freshness 不变)。
  m110、m25、m26 都改成这种写法;m25 候选 8080 → 9878(换回 Strata 时自动切回 8080)。
- **计数器只算它采到的时段**:`promCounterWindow` 给出今日增量和**覆盖时段**:午夜前就在的序列从 0 点起;新序列若
  exporter 报了服务进程的启动时间且在窗口内,从启动时刻起、基线 0(m25 的 llama-server 04:35:25 启动,第一次被抓
  是 21:00 左右,仍从 04:35 算起);否则从第一个样本起;序列停掉处结束,跨长缺口回落处断开。今日数 = 计数器 + 它
  没覆盖的分钟里经 LiteLLM、产生了 token 的请求(title 写明哪几段、多少来自 LiteLLM)。Token Usage 同一口径:
  没覆盖的分钟里的 LiteLLM 行不算「已被计数器覆盖」,按 LiteLLM 计。
- **数据合理性防护**:计数器读不到、引擎在线但 Prometheus 没在抓(或抓取失败)、或覆盖时段内计数 < 同时段经 LiteLLM
  的(最近 2 分钟不比,LiteLLM 已记下的请求可能还没进最新一次抓取)时,那一格显示黄色「计数来源异常 / Counter error」
  (窄时「计数异常 / Ctr error」),原因在 title;不显示 0,Token Usage 里这一项当天按 LiteLLM 计。已存的日子里计数器
  比它覆盖的 LiteLLM 还少的(m25 的 10-23、10-24;m26 的 10-19 差 15 tokens),改按 LiteLLM 计并标 partial ——
  10-24 补回 m25 经 8080 的 39 笔 / 451K tokens。
- **「经 LLM」只算产生了 token 的请求**:没出 token 就失败的调用没在节点上做任何事,节点自己的计数器也看不到
  (`node_usage.sql` 按分钟 × 是否有 token 返回)。m25 的端点加上 `192.168.1.25:18080`(10-23 ~ 10-25 06:15 网关的
  端口,当天打到它的 75 笔原先算「未归属」)。
- **小字不再被省略号截断**:「无实时状态」放不下时为「无实时 / no live」;「最后 10-23 11:40 · 44.3」放不下时依次
  「10-23 11:40 · 44.3」→「10-23 11:40」(数值进 title);`fit.js` 在写好的简写都放不下时,自动依次去掉末尾的
  「 · …」段再试,最后才用省略号。小字移进格子 title 时,保留渲染器自己写的 title(接在后面)。
- **版面检查**(`scripts/homenet-layoutcheck.cjs`,私有仓)新增第 12 项 `ellipsis`:除表格的文字栏(非数字的
  td / th、By Model 名称)外,任何被省略号截断的文字都算违规 —— 带 title 也算。
- **核对(2026-10-25 21:24:09 生产,Bevan 在 m25 上的真实流量,同一次抓取对比)**:卡上 m25 计数部分 10,060,066
  tokens = llama-server `/metrics` 的 prompt 1,867,630 + 缓存 7,956,240 + 生成 236,196;请求 148 = exporter 148 =
  journal 本次启动以来的 slot release 148。加上 00:00–04:35 经 LiteLLM 的 45 笔 / 1,332,181 tokens,今日 193 笔 /
  11,392,247 tokens ≥ 经 LiteLLM 186 / 11,228,130。m26 不变(36 / 1,559,824)。Token Usage 今日 12,952,071 =
  m25 + m26,请求 229 = 193 + 36,≥ 经 LiteLLM 的 12,480,179(升级前生产这里是 4.92M,比经 LiteLLM 的部分还小)。
  实时:m25 2 路并发、推理中 1/2、单路 decode 34.5 t/s;Prefill / Decode 406 / 35.4(21:24)。
- **版面检查**:生产在 390 / 1280 / 1440 / 1920 / 2560 × 中英文,12 项(溢出、越界、重叠、横向滚动、空洞、对齐、
  稀疏、换行、空白、行数一致、字体、省略号)全部为 0;另用模拟数据(m25 计数来源异常 + 无实时状态、m26 计数偏低 +
  覆盖缺口)跑了同样一轮,也全部为 0。升级前生产有 8 处小字被省略号截断(390、1920 宽的节点卡「10-22 17:05 · 681.9」
  等)、390 宽 Per-Project 弹窗标题被截断 —— 现在分别显示「10-22 17:05」(数值进 title)与「Per-Project Tokens
  (共 9)」。截图:`/home/openclaw/homenet-shots/v2.29.0/prod/`。

## v2.28.0 — 2026-10-22

**格子不再预留空行:高度 = 实际行数 + 统一内边距;同一行的格子行数一致 —— 整行都需要小字时三行对齐,只有个别格子有
小字时并进数值那一行。**

*Rebuild required — `server/` + `web/` changed. 无配置变更;`/api/config` 的每个 target 多一个 `interval` 字段。*

- **格子高度**:撤销 v2.27 的固定 70px(`--cell-h`)。格子 = 标签(14px)+ 数值(20px)[+ 小字(14px)]+ 上下各 8px
  内边距:只有标签和数值的格子两行高(54px),有小字的三行(70px);格子网格行高随内容,格子不被拉伸。
- **同一行行数一致**(`web/fit.js` 的 `lineRows`,按实际排版取行 —— 同一张卡片里顶边相同的格子,推理节点三栏共用行):
  - 整行每一格都有小字 → 三行、对齐(推理节点六格、并发条、config.example 的推理后端)。
  - 只有个别格子有小字 → 小字并进数值那一行,用较小的灰字跟在数值后面(「13 · 近 5 分钟 0」);放不下时先缩到
    10px、再换简写,仍放不下就移到格子的 title 提示里(NAS 的 HDD 温度「最高 · 最低」),不为一格多出一行。
- **推理节点**:每一格在任何状态下都有小字,节点的格子行恒为三行:状态格「最多 3 路并发 / 单路 / 按需开机 / 探测超时
  / 连不上 / 无实时状态」,多路推理中没有排队时「无排队」;延迟格「每 8s 探测」(该 target 的 `interval`,
  `/api/config` 新增这一个字段,只给间隔、不给 URL);并发条里空闲且没有缓存的一路写「无缓存」;请求 / tokens
  还没读到计数时写「经 LLM —」。
- **网关卡 By Model**:改为一行(数值那一行),非 0 的项按数值从大到小,放得下几项显示几项,其余计作「+N」,全部
  项目在 title 里;只有 0–1 项时(刚过零点)格子只占一格宽,让出的那一格放真实内容:卡片的 `subs` 指标恢复成
  独立的格子,排在原格子后面(网关卡「Chat Today」旁边的「近 5 分钟」);卡片没有 `subs` 时才把最后一个普通格子
  加宽。格子网格不留洞、也不稀疏。
- **检查**(`layoutcheck4`):「高度检查」改为「空白检查」—— 任何格子(`.kv` 格子、表格单元格、页头 chip)最后
  一行内容(行盒)的下缘到格子内框下缘,超过下内边距 4px 以上就列出(按钮、输入框按整块算);新增「行数一致
  检查」—— 同一行(同一卡片 / 弹窗里顶边相同的格子、表格的一行、页头的 chip)文字行数不同就列出;溢出、空洞、
  对齐、空白(填充率)、换行、字体照旧。截图改为按整页实际高度截取,另存机器卡、NAS 卡、网关卡、推理节点卡、
  Token / Per-Project 卡与各弹窗的单独截图(五种宽度 × 中英文)。

## v2.27.0 — 2026-10-21

**全站格子与表格不再被长字段换行、撑高或拉宽:标准格子高度 + fit-text(缩字 → 简写 → 省略号)+ 固定布局表格。**

*Rebuild required — `server/` + `web/` changed. 新增 `web/fit.js`、`web/fmt.js`。layout 新增可选字段 `subs`;
私有配置:m24 的「近 5 分钟」改到「Chat Today」格的小字,GPU Temp / GPU Power / RAID State / Chat Today 改名。*

- **标准格子**:一行标签(14px)+ 一行数值(20px)+ 至多一行小字(14px),外框固定 70px,机器卡、服务卡、信息卡、
  堆叠卡、推理节点卡(含并发条)全部一样;格子内一律不换行,格子行高固定 70px,不会因为邻格变高而被拉高。
  撤销 v2.23 的 `alignKvRows`(按行拉伸等高)—— 同一行卡片靠格子行数一致来对齐。
- **fit-text**(`web/fit.js`):放不下时依次 ① 缩小字体(数值最小 13px,标签和小字最小 10px)② 换成简写
  (`data-short` / `data-short2`,或整格换成 `.alt-form`)③ 省略号截断并加 title 显示全文。按 Range 量小数宽度
  (scrollWidth 取整会漏掉 0.3px 的溢出)。只对内容或宽度变了的卡片重算。
- **多值格子**:HDD/SSD 温度一行放不下时卡面改为「最高(盘号)· 最低」,小字「最高 · 最低」;颜色仍按每颗盘判断、
  格子边框取最差的一颗;每颗盘的温度在机器弹窗里(新增一行表格)。By Model:为 0 的项不显示,其余最多两行、
  数字右对齐,格子占两格宽;名称放不下时缩字再换简写(flashnext → flash、orcarouter → orca)。
- **不显示重复信息**:推理节点只有 1 路在生成时,Decode 小字只写「实时」,≥2 路才写「Σ · 每路 X」。
- **简写表**(`web/i18n.js` 的 `abbr_*`,中英共用一套键):Total · Avg per stream → Σ · 每路 / Σ · /stream;
  via LiteLLM → 经 LLM / via LLM;Measured 13:30 → 测 13:30 / @13:30;推理中 N/M → 推理 N/M / Gen N/M;
  未开机 / 无服务 → 离线 / Off;Prefill t/s → Prefill;最后测量 → 测;嵌入 → 嵌 / e;已生成 N → 生成 N;
  并发条各路的计数换成 K;表头 累计 / 今日 / 净增 / 请求 / 经 LLM。
- **数字格式**:全站 K / M / G、最多 3 位有效数字(`web/fmt.js` 的 `si3`,服务端两份副本;B 改为 G;
  `13.9K` 而不是 `13,912`;`73.0/244.0G` → `73/244G`)。服务端通用数值同样处理,parts 带原始数值 `v` 供采样。
- **表格**:卡面表、Token 弹窗、Per-Project 明细、客户端列表全部 `table-layout: fixed`,数字列宽按该列最长的数字
  固定,名称列取剩余宽度、过长省略并加 title;手机宽度下 8 栏的 Per-Project 明细在框内横向滚动、首列固定。
- **Token 卡正面改为表格**:每类一行(Total 在最后),列为 累计 / 今日 / 净增 / 请求 / 经 LLM,柱状图不变。
- **推理节点卡**:卡宽 ≥1700px 时六格一行(状态、延迟稍窄,用量稍宽,格间距与左右内边距收小);节点名一行、
  模型名一行(过长省略);并发条进度条贴在格子底边、不占高度;解码中的每一路小字加上该路 prompt 长度(宽屏)。
- **弹窗与页头**:弹窗标题、图表面板标题一行(省略 + title),关闭按钮不折行;卡片标题右侧的标签过长时缩字后省略。
- **配置**:`subs: { <格子>: <指标> }`(machine / service / stack 卡)把第二个指标放到那一格的小字上。
  config.example:网关 6 格、堆叠卡用 subs 改成两格、GPU Temp / GPU Power 标签、About 版本文字。
- **检查**(在原有溢出、空洞、对齐、空白四项之外新增):换行(标签 / 数值 / 小字各 1 行,By Model 2 行)、
  高度(与 70px 相差 >1px)、字体(数值 <13px、其他 <10px);弹窗(Token、Per-Project、客户端、机器、节点)与页头
  也包括在内;另外测量每张卡内容底部到外框底部的空白(列出,不计入)。

## v2.26.0 — 2026-10-21

**推理节点卡显示并发:几路在跑、每一路各自的阶段与速度(m25 的 Strata 是 3 路并发)。**

*Rebuild required — `server/` + `web/` changed. 无配置变更。*

- **数据来源(都从服务端读,不写死)**:
  - Strata:最大并发 = `/metrics` 的 `live.parallel`(空闲时 `/v1/status` 的 `concurrency.serving`);在跑的路数 =
    在 slot 里的请求 + 单路通道上的那一个;每一路 = `live.slots[]`(state reading/generating/idle、generated、
    prompt_tokens、读 prompt 时的 prompt_read、elapsed_s;空闲 slot 的 held_tokens);只有一个请求时它走 Strata 的单路
    通道、不进 slot,数据在 `live.*` 顶层(含 max_tokens),显示在第一个空格子;排队 = `live.queued` + 在飞但没拿到
    slot 的请求。slot 里的请求**读不到 max_tokens**,所以那一路只显示数字、没有进度条。
  - llama.cpp:最大并发 = `/slots` 的个数;每一路 = 该 slot 的 is_processing、n_decoded、n_prompt_tokens(_processed)
    与请求的 `params.n_predict`。
  - 每一路的即时速度 = 它自己已生成 token 数在近 ~10 秒读数间的增量 ÷ 时间差;读不到的项显示「—」,不拿总数平均冒充。
- **卡片**:状态格「推理中 N/M」(N 在跑、M 最大并发),有排队时小字「排队 K」;Decode 格大字为各路合计、小字「合计 ·
  平均每路 X」;Prefill 格为最近一次 prefill,有某路在预填时小字「#n 预填中」。M>1 的节点在六格下方加一条常驻并发条,
  格数 = M(不随忙闲变化):#n、阶段、该路速度、已生成数(知道 max_tokens 时带细进度条)、预填中显示 prompt 长度与已读,
  空闲那一路变灰并写它缓存的 token 数。并发条与上方格子共用列(CSS subgrid);一张卡里只要有一个节点有并发条,
  每一栏都留出同一行,三栏格子的顶边、底边仍然对齐。单路节点(m26、m110)不加并发条,显示与原来一样。
- **历史**:每个节点「在跑的路数」、总 decode 和每一路的 decode 写进时序库(`live` 目标的 `<node>_streams`、`<node>_tps`、
  `<node>_s<n>_tps`);节点弹窗新增「并发」曲线(drawMulti 新增 `leftMax`:左轴画路数 0–4,右轴画每一路的 t/s)。
- Strata 空闲时每 30 秒读一次 `/metrics`(其余时候读 `/v1/status`),让并发条里空闲那几路的缓存 token 数保持最新。
- **核对**:m25 真实流量(Bevan 这段时间一直是单路 1/3,45 分钟录制中 running 最大为 1):预览 75 个样本 N/M 75/75、
  阶段 73/75(两次差在预填→生成的那一瞬间,hub 的读数早 0.2 / 2.2 s)、合计 = 各路之和 75/75、每路速度 vs 原始
  generated 增量 中位 1.1% / 最大 2.9%;生产 75 个样本 N/M、阶段、合计全部一致。3/3、排队、部分空闲用独立预览实例回放
  录下的真实 m25 请求(按 Strata `slots_view()` 的字段):按 hub 读数时刻对齐后 N/M 99/100、排队 99/100、阶段 97/100、
  合计 100/100、每路速度中位 0.7%。5 种状态 × 5 种宽度 × 中英文 50 张截图,版面四项检查全部为 0。
- **实时通道**:被隐藏的标签页关闭 SSE、显示时重连 —— 直连 `http://<IP>:3100`(HTTP/1.1)时浏览器对同一主机最多 6 个
  连接,开着很多标签页会把第 7 个卡住。Strata 空闲时改读 `/v1/status`(本身就不含生成文本)。
- 修正:Strata `/metrics` 的 `requests[]` 是新的在前,v2.25 匹配刚结束的请求时按旧→新找,可能对到更早的一条。

## v2.25.0 — 2026-10-21

**推理节点卡实时显示「推理中」与实时 prefill / decode 速度:hub 每 2 秒直接读各推理服务,经 SSE 推给浏览器。**

*Rebuild required — `server/` + `web/` changed. 新增 `server/collectors/live.js`;`.env` / `docker-compose.yml`
新增 `STRATA_API_KEY`(Strata 的 /status、/metrics 要它)。*

- **为什么原来慢**:推理服务的 token 计数器在请求**结束时**才累加,Prometheus 定时抓、rate 至少要两个样本,hub 再
  轮询 Prometheus、前端再刷新 —— 模型跑了快 2 分钟才出数字,推理期间看不出在推理。
- **新的实时采集**(`type: inference_live`,节点的 `live` 块):每 2 秒、每节点一个小请求、1 秒超时、连不上指数退避
  (2→4→8…最长 30 秒)。
  - llama.cpp(m26):`GET /slots`(本版本推理中也 ~2 ms 就答):在处理的 slot 数、`n_decoded`、prompt 已处理数;
    请求开始和开始生成时各读一次 `/metrics`:本版本在第一次出结果的那个 batch 把 prompt 计数器刷进去,两次读数之差
    就是这次请求精确的 prefill 速度。
  - Strata(m25、m110):空闲时 `GET /status`(~0.2 KB,只看忙不忙;它带的 `tail` 生成文本一到就丢弃,不存不传),
    忙时 `GET /metrics` 的 `live`(m25 有并行 slot,`/status` 会一直停在「reading the prompt」、generated=0,只有
    `live` 是对的)。请求结束时用同一响应里 `requests[]` 的 prompt_read / prompt_ms / decode_tok_s。
- **卡片**:有请求在跑时状态格立刻变青色「推理中 / N 个请求」(英文 Generating),不等速度算出来;Decode = 进行中各请求
  已生成 token 数在近 ~10 秒读数间的增量 ÷ 时间差(并行时合计,小字写明并行数);Prefill:llama.cpp 处理中按批次估算,
  一开始生成就换成本次请求的精确值;Strata 在请求结束时给出。请求结束后保留「测量于 HH:MM」,超过 10 分钟变「最后
  HH:MM · 值」,规则与原来一致(取实时与 Prometheus 两条路里较新的一条)。
- **推送**:`/api/live/stream`(Server-Sent Events),hub 一读到就推;推不过来时前端每 2 秒轮询 `/api/live`。只重绘推理
  节点卡的内容和 Token Usage 右上角那一格;顺带所有卡片内容没变时不再重写 DOM。
- **Token Usage 右上角**「当前生成 X t/s」改用实时数据(各节点当前 decode 之和),悬停列各节点。
- Prometheus 那条路保留,只用于历史与对账;实时数据不写历史。
- **实测(生产,直连请求)**:m26(prompt 1305、max_tokens 1500)请求发出 → 卡片「推理中」1.12 s,开始生成 → 出现 decode
  速度 3.12 s;卡片 prefill 218.3 vs llama-server timings 213.4(2.3%),生成中 decode 31.4–34.5 vs 33.30(最大 5.7%),
  结束后 33.2(0.3%)。m110(300 token)1.20 s / 2.17 s,结束后与 Strata 自己的记录一致。Strata 的 generated 是成批跳的,
  短请求 2 秒窗口的读数会偏 ±15–20%;长请求(10 秒窗口)实测中位 2.8%、最大 8.4%。

## v2.24.0 — 2026-10-21

**Token Usage 改为所有用量(以推理服务自己的计数器为准);全站「今日」与日期统一为北京时间自然日;
右上角改为实时生成吞吐。**

*Rebuild required — `server/` + `web/` changed. 新增 `server/usage.js`、`queries/usage_rows.sql`、
`queries/usage_legacy.sql`(config.example 同步);`agents/homenet-agent.sh` 的 LiteLLM 查询改写(网关机重新部署)。*

- **Token Usage = 所有用量**:新 source `type: usage`。Chat = 三台推理节点 chat 计数器之和(m110、m25 的 Strata,
  m26 的 llama.cpp),Embedding = m26 的 embedding exporter,Other 是没落到任何节点上的 LiteLLM 请求。每个框:
  大数字为累计,下面是今日 / 净增(实算的 prompt + 生成,不含命中缓存)/ 今日请求数,灰色小字「其中经 LiteLLM」。
  卡片标题去掉「经 LiteLLM」。
- **不重复计算**:经 LiteLLM 的请求同时也在推理服务的计数器里。每个节点、每种计数器记下开始采集的时刻 T(只算
  一次、存进库,Prometheus 保留期滚动也不会让它移动);T 之后打到这个节点端点的 LiteLLM 行不再相加,T 之前和
  没有计数器的端点照常计入。卡片说明写明各节点「直连用量自 X 日起计入,此前只含经 LiteLLM」,弹窗列出每种计数器
  的精确时刻。
- **北京时间自然日**:LiteLLM 部分改读 `LiteLLM_SpendLogs` 逐笔记录(startTime 有索引,按分钟聚合),不再用按
  UTC 分桶的日表。SpendLogs 只保留约 7 天,所以每个北京日结束 10 分钟后由 hub 落库(`usage_ll` / `usage_ctr`),
  之后不再依赖 SpendLogs;`logs_since`(2026-10-13 00:00 UTC)之前的历史只有日表,保留其 UTC 日期标签并在弹窗注明。
  今日部分每 30 秒算一次,计数器部分直接取推理节点卡的同一组数字(推理节点每次更新后立刻重算),两张卡按构造一致;
  hub 刚启动、推理节点还没采到时先不出数(最多 3 分钟),不显示一个马上会跳的数。
- **Per-Project**:由同一引擎计算,每把 API key 一行 + 一行「直连(未经 LiteLLM)」= 各节点计数器总量 − 经 LiteLLM
  的部分,各行合计 = Token Usage 的 Chat 总量;7d / 30d / 首次 / 最近都按北京时间日。客户端面板的用量同一来源。
- **按模型明细弹窗**:同一口径;「24h」改为「今日」(北京时间);表格加「经 LiteLLM」列与合计行。
- **网关卡**:m24 agent 的 LiteLLM 查询改读 SpendLogs 北京时间今日 —— 今日请求 = 今天的行数(成功 + 失败,
  非 embedding),Success = 成功行 / 全部行,Cache = 成功行的缓存命中 prompt / 全部 prompt,By Model = 各槽行数。
  北京 0–8 点不再显示「—」。
- **右上角速度**:原来是 SpendLogs 最近 10 个流式请求的 Σ(completion−1) / Σ(endTime − completionStartTime) —— 排除了
  prefill,但只有经 LiteLLM 的请求、不限时间(可能是几小时前的)、几台机混在一起平均。现在 = 各节点生成 token
  计数器近 1 分钟 rate 之和,「当前生成 X t/s」/「Generating X t/s」,都没在生成时显示「—」,悬停列出各节点。
  节点计数器在请求结束时才累加,单个请求超过 1 分钟时这个数会滞后、呈脉冲。
- 节点 `counters` 新增 `net`(实算 prompt + 生成)与 `generated`(实时 t/s);Chat 正则补上 `flash-?next|orcarouter|qwen`
  (m110 的部署名原先落在 Other)。

## v2.23.0 — 2026-10-21

**卡片之间零空洞(可拉宽卡片补满整行)、格子内部对齐与留白、m26 的请求数与 embedding 用量有了服务端计数。**

*Rebuild required — `server/` + `web/` changed. 新增 `agents/llama-log-exporter.py`;config.example 同步 `stretch`
与 `embed_requests` / `embed_tokens`。*

- **排版:显式排位,任何栏数都没有空洞**:layout 新增 `stretch: true`(可拉宽)。前端先按 span 逐行排卡;某行有剩余
  栏位时,把这一行里可拉宽的卡按 span 比例加宽补满;这一行没有可拉宽的卡,就把后面放得下的卡搬上来;都不行才
  加宽行尾那张卡。从不插入空白卡。推理节点卡仍独占一行。位置写成显式 `grid-row` / `grid-column`(CSS 的
  `grid-auto-flow: dense` 去掉,span 类只作无 JS 时的后备)。私有 layout 顺序回到「六台机器在前、Token / Per-Project
  在后」,Token Usage、Per-Project、网关卡设为可拉宽。
- **被拉宽的卡内部跟着展开**:Token Usage 宽时四个框排成 2×2 放左边、柱状图在右边填满(柱高改为按比例,
  卡片被行高拉高时柱子跟着变高,不再留一条空白);Per-Project 宽时把弹窗才有的列(7d / 30d / 首次 / 最近)也显示
  出来,各列按内容分配宽度;机器卡宽时环在左、格子在右。
- **格子统一**:全站格子同一套字号与内边距(标签 10.5px / 数值 15.5px / 9px 11px / 行高 20px)。机器卡格子改为
  「标签左、数值右」一行,放不下时数值换到下一行右对齐;By Model 等表格型数值独占一行。同一行的机器卡,第 n 排
  格子等高、标签基线对齐(按格子实际落位计算,不同列数的卡也对得上)。6 个格子的机器卡在卡宽 ≥520px 时排 3×2;
  手机宽度下 By Model 占整排、排到最后,剩余格子为奇数时最后一个也占整排,格子网格不留半空的行。
- **推理节点卡**:每栏六格按栏宽排 —— 三格一行(两行,按列分组:状态/延迟、Prefill/Decode、今日请求/tokens,
  状态那列最窄),栏宽 ≥ ~700px 时六格一行。原来栏底下的灰字收进格子第二行:Prefill / Decode 格写「测量于 HH:MM」
  或「最后 HH:MM · 上次读数」,今日请求 / tokens 格写「经 LiteLLM X · 嵌入 Y」。整张卡用 subgrid:三栏同一排格子
  顶边、底边对齐,没有第二行字的格子也同高。
- **表格对齐**:数字列右对齐(表头同)、文字列左对齐、全站 `tabular-nums`(表单控件也加上)。Token 明细弹窗的
  数字列补上右对齐;Per-Project 卡与弹窗按列的 `format` 判断(`text` 的日期列左对齐);客户端面板的列表改成带表头
  的表格(客户端 / Tokens / 净增 / 请求 / 今日)。
- **其它卡型同一套格子规则**:info / service / stack 子卡的格子数按 `data-n` 选列数(3、5 个时先单列,
  4 个在卡宽 ≥520px 时一行四格),stack 子卡自身就是尺寸容器;service 卡 model/role 的 12px 特例去掉(全站同一字号,
  长模型名在格子里折行);格子数值允许在格子内折行,长文本不再撑出卡片。config.example(演示)把 About 设为可拉宽并
  排到 Token 之前,4 栏屏上不再出现一张 2400px 宽、只有四行字的 About。
- **手机宽度的弹窗与页头**:弹窗表格单元格不再折行;≤560px 时次要列让位(Token 明细的 Share、客户端的净增 / 今日),
  客户端名过长省略(悬停看全名);仍放不下的 8 列 Per-Project 明细在自己的框里横向滑动、首列固定,不再撑出弹窗。
  页头按钮与语言开关不再被挤成一字一行 / 被裁成「中 E」,窄屏时整行换行。
- **m26 请求数(BACKLOG 18)**:新增 `agents/llama-log-exporter.py`,在 m26 上以只读方式数 llama-server 每个任务结束
  时写进 journal 的 `slot release … n_tokens = K` 行,出 `homenet_llama_requests_total{unit}` 与 embedding 的
  `homenet_llama_tokens_total`(不碰推理服务)。`inference_nodes` 的 `counters` 新增 `embed_requests` /
  `embed_tokens`;每条序列的午夜基线:午夜前 1 小时内有样本 → 用它;过去 7 天出现过但午夜前后不在
  (机器夜里关着,如 m110)→ 从 0 算;7 天内从没出现过的新序列(新加的 exporter)→ 取当天第一个样本。节点历史弹窗多一条「Embedding(服务端计数)」。
  核对:exporter 与日志手数全量一致(27b 83/83,embedding 110/110 请求、1132/1132 tokens);窗口
  00:28:57–01:00:42 日志 = Prometheus 增量 = 卡上数字(27b 10;embedding 5 请求 / 70 tokens)。
- **自动检查**:390 / 1280 / 1440 / 1920 / 2560 × 中英文,用真实 payload 跑溢出、越界、卡片与卡内元素重叠、页面横滚、
  网格空洞、对齐(同行卡片底边、推理节点三栏格子顶/底边、所有表格数字列右边缘)、留白(格子最宽一行文字 < 25%),
  页头与三个弹窗(Token 明细、Per-Project 明细、客户端)也在检查范围内,全部为 0 才部署。

## v2.22.0 — 2026-10-20

**推理节点的用量改从推理服务自己的计数器统计(直连的请求也算);宽屏版面重做:按屏宽分 1–4 栏、
卡片可占栏、卡片内部按自身宽度调整。**

*Rebuild required — `server/` + `web/` changed. `config/queries/node_usage.sql` 改写(config.example 同步)。*

- **推理节点卡的今日用量 = 机器的真实总量**:`inference_nodes` 新增 `counters`(Prometheus 计数器选择器)与
  source 的 `prometheus`。按北京时间自然日逐样本累加原始样本(不是 `increase()` 的外推):计数器回落 =
  服务重启、新值从 0 计起,所以重启既不漏算也不变负;零点前一小时内的最后一个样本作基准,零点后才出现的
  序列从 0 计。tokens = 实际计算的 prompt + 命中缓存的 prompt + 生成,与 LiteLLM 的 prompt+completion
  同口径。没有请求计数器的服务(llama.cpp)不显示 0,而是写明「服务端没有请求计数器」。
- **「其中经 litellm」灰色小字**:改从 `LiteLLM_SpendLogs` 按北京日、按 `api_base` 的 host:port 精确归属节点
  (`endpoints` / 新的 `embed_endpoints`),不再用模型名正则;chat 与 embedding 分开。
- **节点历史**:总量与经 litellm 的量都进时序库,节点弹窗的请求 / tokens 面板画「总计 vs 经 LiteLLM」两条线。
- **实例标注**:栏标题写「litellm 4001」;实例新增 `serves`(目标架构),不在其中的实时路由灰色删除线并标
  「待移除 / to be removed」,目标里有但还没接上的标「未接入」。`public` 改为域名简称,显示「对外 lm2 /
  Public · lm2」。
- **宽屏版面**:
  - 网格按屏宽固定 1 / 2 / 3 / 4 栏(<700 / 700–1200 / 1200–1800 / ≥1800px),整页居中、最宽 2400px;
    `grid-auto-flow: dense`,同一行等高。原来 `auto-fit` 在 2000px 屏上排出 6 栏、每卡约 310px。
  - layout 新配置项 `span: 1 | 2 | full`(默认 1,与原行为一致);`span: 2` 在只有一栏时占满整行。
  - 卡片 `container-type: inline-size`,内部按卡片自身宽度调整:Token Usage 的框用 `--tk-n` 列、窄卡
    两列换行(原来 4 个框挤在 3 列里,Total 溢出卡片);Per-Project 表改为自动布局 —— 数字列永不截断,
    只有项目名过长时省略并带 title;推理节点卡按卡宽(≤900px)上下排列。
  - metrics 新选项 `parts_layout: table`:网关卡 By Model 的五项排成两栏小表(标签左、数字右对齐),
    窄卡时这一格占满整行。
  - 圆环流光不再用 `transform: rotate` 转整个伪元素(旋转方块的外接框会超出圆环,形成真实的横向溢出),
    改用 `@property --comet` 转渐变起始角,画面不变。
- 验证:无头浏览器在 390 / 1280 / 1440 / 1920 / 2560 宽 × 中英文下自动检查「scrollWidth > clientWidth、
  元素超出卡片、卡片互相重叠、整页横向滚动、同行不等高」,生产面板(用真实 agent 数据)与 config.example
  演示面板全部为 0。
- 运维(不在仓库里,部署前 `.backup` 为 `data/homenet.db.pre-v2.22.0`):删除 `nodes` 目标在 v2.22 之前写入的
  1,212 个样本(22:08–23:48)。`<node>_reqs / _tokens` 的含义变了(原为经 litellm、UTC 日,现为服务端总量、
  北京日),而且 23:13 改写查询文件后旧代码热读新查询、写进了一段假的 0 —— 留着会让节点弹窗的「总计」线前后
  口径不一。其他目标的样本未动(同时段 69,607 个,删除前后一致)。
- 实配(私有):Token Usage 卡改名「Token Usage · 经 LiteLLM / via LiteLLM」并在说明里写明;推理节点卡
  m110 接上(Strata 8082、Speed·110);token / Per-Project `span: 2`,推理节点 `span: full`;By Model
  `parts_layout: table`。

---

## v2.21.0 — 2026-10-20

**多卡卡面只显示合计;网关卡按模型拆成五槽、三个 litellm 实例的请求量都算进来。**

*Rebuild required — `web/` changed;`agents/homenet-agent.sh` 需在各 Linux 机器重新部署
(行为变化只在网关机 m24;m24 的 `/etc/homenet-agent.env` 要加新容器名,见下)。*

- **卡面去掉每卡小字**:多卡机器的 GPU / 显存环下方(「0:80% 1:82%」)与显存 / 温度 / 功耗格里的
  每卡明细行都不再显示,卡面只留合计值。告警不变:hub 给合计值的 level 仍取各卡最差的一张
  (显存 / 温度 / 功耗),环和格子按它着色 —— 任一张卡超阈值就变红。每卡曲线仍在机器弹窗里。
- **agent:`reqs_by_model` 五槽** `27b` / `flashnext` / `m110` / `emb` / `other`(原四槽)。m110 槽的
  SQL LIKE 模式与上标来自环境变量 `LITELLM_M110_LIKE` / `LITELLM_M110_LABEL`(只接受
  `[A-Za-z0-9._%-]`,模式为空时该槽恒为 0),m110 换模型只改 env。卡片的 format 要同步改成
  `{m1} {m2} {m3} {m4} {m5}`,target map 加 `m5` / `m5_label`。
- **`reqs_5m` 三容器累加**:一机一个 litellm 实例后,m24 的 `LITELLM_CONTAINERS` 改为
  `"litellm litellm-agent litellm-m26"`(加了引号,bash 直接 source 也不报错)。
- `docs/AGENT_PROTOCOL.md`:五槽与 m110 env、三容器。
- 实配(私有):m24 卡 `reqs_by_model` 加 m5;推理节点卡的 `instances` 加 4002(litellm-m26)。

---

## v2.20.0 — 2026-10-20

**推理节点卡:每台推理机器一栏,状态 / 速度 / 今日用量 / 实际路由的 litellm 实例合在一张全宽卡上。**

*Rebuild required — `server/` + `web/` changed. 新增 `config/queries/node_usage.sql`(config.example 同步)。*

- **新卡片 `type: nodes`(全宽,按实例端口顺序分栏,窄屏改为上下排列)**。每栏:机器名 · 实例端口
  (公开入口带「对外 / Public」标记)、节点端点实时读到的模型 ID、状态 / 延迟、Prefill / Decode、
  今日请求 / 今日 tokens(embedding 另以小字显示)。点一栏打开该节点的历史弹窗(沿用速度弹窗与
  `drawMulti`):速度两栏 + 今日请求 / tokens 的当日累计,chat 与 embedding 分线。
- **状态统一为三种**:在线(绿)/ 无服务(灰)/ 故障(红),不再出现 ok / online 混用。新的 target
  选项 `always_on`:`false` 的机器连不上时整栏变灰、写「未开机 / 无服务」,模型名以灰色显示最后一次
  看到的名称(存在 tsdb 的 meta 表,hub 重启后仍在);其余机器连不上即为故障。栏位固定,不因离线跳动。
- **新采集类型 `inference_nodes`**:
  - 今日用量:与 Token Usage 卡的 Today 完全同一口径(`LiteLLM_DailyUserSpend` 最新一天、所有 key、
    prompt + completion),按各节点的模型正则(`chat` / `embed`)认领,剩下的记 `unassigned`,
    因此「各栏 + unassigned = Token Usage 今日总量」。写入时序,供节点弹窗画图。
  - 实例路由:每分钟向各 litellm 实例 `GET /model/info`(master key),按部署的 api_base host:port
    对上节点。卡上的端口是查到的实际路由,不是配置里写的 —— 模型搬家后不用改卡片配置。
- 速度过期时保留最后一次的数值作为 `last`(value 仍为 null:不当现值显示、不写历史),卡上以灰色小字
  显示「最后 HH:MM · prefill / decode」。
- 中英文:新卡所有文字都有 EN 版本;配置里的标题 / 说明支持 `_en`。
- 实配(私有,不在本仓库):用推理节点卡取代原 `Inference · 25/26`、`Speed · 25/26` 两张 stack 卡;
  m25 / m26 设 `always_on: true`(移除 inference25 旧的 `when_down`),新增 m110 探测目标
  (`always_on: false`;它的推理端口目前从 hub 连不上,卡上显示「未开机 / 无服务」与「未接入 litellm」)。

---

## v2.19.1 — 2026-10-20

**35b 下线后的面板收尾:网关卡按真实模型拆请求量;速度历史只画真实测量段。**

*Rebuild required — `web/` changed;`agents/homenet-agent.sh` 需在各 Linux 机器重新部署
(只有网关机 m24 的行为有变,其余机器部署是为了 sha 与 HEAD 一致)。*

- **agent**:网关卡 `reqs_by_model` 第二槽从 `35b` 改为 `flashnext`(`%flashnext%`,标签同名)。
  35b 已于 2026-10-20 下线,litellm 里不再有这个模型名;今天早些时候打到旧 35b 部署的请求
  现在归入 `other`。注释里「4000 挂 27b、4001 挂 35b」等过时描述一并更正。
- **图表(`drawMulti`)**:新选项 `maxGapSec`,给可桥接的空档设上限。原来按点间距 p90 × 4 判断
  断档,前提是序列平时连续;推理速度只在有请求时才有,m25 的速度 141 小时里只有 38 小时有测量,
  p90 本身就落在空闲长空档上,于是相隔几天的测量点被连成一条看似持续的平线。速度弹窗现在按
  读取桶宽取上限(3 个桶或 15 分钟取大:1d ≈ 17 分钟、7d ≈ 2 小时),前后都断开的孤立测量点
  画成小圆点。机器卡弹窗与 Dual Compare 不传这个选项,行为不变。
- `docs/AGENT_PROTOCOL.md`:`reqs_by_model` 的槽位与匹配规则。
- 实配(私有,不在本仓库;热重载生效):m27 没有独显,卡片由「GPU · 机器 27 / GPU Node」改为
  「主机 · 机器 27 / Hermes」,环与格子换成 CPU / 内存 / 磁盘 / 负载(原来 GPU 相关读数恒为 "—");
  状态栏 Telegram 灯原是 `type: demo` 的合成数据,改读 OpenClaw dashboard 接口里对
  api.telegram.org 的真实探测。
- 运维(不在仓库里,删除前 `.backup` 为 `data/homenet.db.pre-speedclean`):按 Prometheus 的
  推理活动记录删除 speed25 / speed26 历史里旧查询「保留 24 小时」写入的旧值 —— 原始层 23,222 个
  样本、5 分钟层 8,088 个桶;其余 31 个序列在核对窗口内的行数不变。剩下的样本逐个核对过,
  全部落在有真实推理活动的分钟里。

---

## v2.19.0 — 2026-10-20

**硬件/模型调整后面板跟上:旧速度不再冒充现值,预期内的无服务显示为中性,功耗毛刺挡在入库前,
图表右端标签不再叠字。**

*Rebuild required — `server/` + `web/` changed;`agents/homenet-agent.sh` 需在各 Linux 机器重新部署。*

- **测量时效(hub + 前端)**
  - 新的 target 选项 `freshness: { max_age, lookback, at: { <metric>: <JSONPath> } }`:查询同时
    返回每个值的测量时间,hub 据此判定 —— 2 分钟内 = 正在测量(写历史);`max_age` 内 = 刚测过
    (照常显示,不重复写历史);超过 `max_age` 或没有测量时间 = 卡面显示 "—"、不写历史。
  - 卡片在数值下方标「测量于 14:24」/「最后测量 10-19 20:26」/「近 7 天无测量」。
  - 起因:Speed 卡原来用 `last_over_time(...[24h])` 把最后一次非空闲速度保留 24 小时。m25 的
    35b(旧硬件,`192.168.1.25:12346`)在 10-19 20:26 之后就没有推理了,卡面却一直显示
    209.8 / 26.2,并且每 30 秒当新样本写进历史(speed25 有 1434 个 209.8)。
- **预期内的无服务(hub + 前端)**:target 选项 `when_down: { note, note_en }`。目标连不上时显示灰色
  中性文字(不挂 Offline、不挂徽章),而不是故障样式。用于只在测试时开的推理服务。
- **功耗合理性(hub)**:单卡 `power_w` 超过自身 `power_cap_w` 的 1.5 倍即丢弃该卡这一样本的功耗,
  不写库(日志里每卡 10 分钟记一次)。没有上报 `power_cap_w` 的卡(nvidia-smi)不检查。
- **多卡合计不再漏算(hub)**:检测到的卡里只要有一张缺某一项,`gpu` / `vram_bytes` / `gpu_temp` /
  `gpu_power` 的合计就是 null(不写库),而不是拿剩下几张去平均/相加 —— 那等于把缺的卡当 0。
- **agent(`agents/homenet-agent.sh`)**
  - AMD 功耗改为一个推送周期内多次读取 `power1_average` 取平均(与使用率同一个采样循环),不再
    只取推送那一刻的单次读数。
  - NVIDIA 分支:nvidia-smi 读不到时给 `[N/A]`,原来 awk 的 `%d` 会把它写成 0;现在读不到的字段
    直接省略。(目前没有 Linux 机器走这个分支,属预防。)
- **图表标签避让(`drawMulti`,Dual Compare 与机器弹窗共用)**:标签间距原为固定 13px,对 11px 粗体
  正好贴边,CJK 回退字体(Windows 雅黑行高约 14.5px)下直接重叠 —— m26 空闲时 Temp / Power / GPU
  三条线都贴着底部,三个标签叠成一团。现在按实际字体的行高 + 3px 计算;标签多到绘图区放不下
  (多卡温度面板 6 条)时先用满整个画布高度,再按比例压缩。
- `docs/AGENT_PROTOCOL.md`:`power_w` 的周期平均语义、hub 的 1.5 倍检查、多卡合计的缺值规则。
- 实配(私有,不在本仓库):
  - `Inference · 25`:去掉过期的角色徽章「Overflow」,加 `when_down`(「目前无对外推理服务」);
    `Inference · 26` 的角色徽章一并去掉(角色随模型调整,写死就会过期)。
  - `Speed · 25` / `Speed · 26`:查询改为返回 7 天内最后一次非空闲值 + 测量时间,`max_age: 10m`。
- 运维(不在仓库里,删除前 `.backup` 为 `data/homenet.db.pre-v2.19.0`,镜像回退点
  `homenet-hub-homenet-hub:pre-v2.19.0`):
  - 删除 m25 单卡功耗超过 1.5 倍上限的 5 个样本(444–501W;上限 291 / 303W)及同一时刻的 5 个
    合计值(548–846W)。m26 在 10-17 至 10-19 有 1186 个超过现上限 1.5 倍的样本,全部来自换卡前的
    旧显卡,保留。
  - 核查:m25 / m110 13:40 之后显存在 0/12% 与 95% 之间来回跳是**真实数据** —— 测试中反复重启
    推理服务(m25 `strata-flashnext.service` 14:03:04 重启 ↔ 库里 14:03:07 归零,随后约 1 分钟
    逐步爬升到 94%);每个时间点各项指标齐全,没有缺值补 0。

---

## v2.18.2 — 2026-10-20

**NAS agent:自报版本、`--once` 试跑,只报真正挂载的卷。**

*No rebuild — only `agents/` changed (plus the version string: `docker compose restart homenet-hub`).*

- `agents/nas75-agent.sh`:
  - `extra.agent = { file, sha256 }`,机器弹窗可显示与 HEAD 是否一致(与 Linux agent 同一套)。
  - `--once`:采集一次、打印 payload、不推送、不碰 pidfile,可与在跑的 agent 并存。
  - 只统计**已挂载**的 `/volume*`。卷丢失时目录还在,`df` 会退到 8G 系统分区,卡上显示成
    健康的「Vol 1 2/8G」(2026-10-20 volume1 的 M.2 NVMe 断电后消失时就是这样)。
  - 头部部署说明改成现行方式:`/usr/local/homenet/` + DSM 任务计划(开机任务 + 每分钟保活)
    + `flock -n` 防重复。
- 实配(私有):`vol1_bytes` / `vol2_bytes` 改为按卷名取值,卷丢失时显示 "—" 而不是下标前移。

---

## v2.18.1 — 2026-10-20

**时钟往回跳之后,时序数据不再静默断档。**

*Rebuild required — `server/` changed.*

- `Tsdb.record()` 的 5 秒降采样用「本次时间 − 上次写入时间」判断。系统时钟往回拨
  (2026-10-20:24 开机时被 VMware Tools 按 ESXi 主机时间拨快约 8 小时,NTP 再拨回)后
  这个差是负数,于是每条序列都被丢弃,直到真实时间追上那个错误的「上次写入」——
  一次跳变就是一个 8 小时的空洞。上次写入时间在未来视为时钟故障,不再压制写入。
- 运维(不在仓库里):已删除跳变期间写入、时间戳在未来的 800 个原始样本
  (10-20 06:59:43 – 08:27:10,删除前 `.backup` 为 `data/homenet.db.pre-clockfix`);
  聚合层没有未来的桶,无需重建。

---

## v2.18.0 — 2026-10-20

**多 GPU:双卡机器的每张卡都上卡面、进历史;agent 自报版本,弹窗直接显示是否与 HEAD 一致。**

*Rebuild required — `server/` + `web/` changed;`docker-compose.yml` 新增 `./agents` 只读挂载;
agent 需在各机重新部署。*

- **agent(`agents/homenet-agent.sh`)**
  - AMD 多卡:只认 `vendor=0x1002` 的卡,张数不写死,按 PCI 地址排序编号(重启后
    `cardN` 换序,`idx` 不变)。每卡新增 `pci`、`temp_junction_c`、`temp_mem_c`、
    `power_cap_w`;`temp_c` 仍是 edge;`power1_average` / `power1_input` 二选一;读不到的省略。
  - 使用率改为一个推送周期内多次读取 `gpu_busy_percent` 取平均(`GPU_SAMPLES`,默认 4)。
  - `extra.agent = { file, sha256 }`:脚本自身的 sha256。
  - `--once`:采集一次、打印 payload、不推送,部署前核对输出用。
  - 单卡 / 无卡机器的 payload 与原来相容(只多了上述可选字段)。
- **hub**
  - payload 里 ≥2 张卡或 target 声明 `gpu_count ≥ 2` 时:`gpu` = 平均使用率、`vram_bytes`
    = 已用合计/总量合计、`gpu_temp` = 最高 edge 温度、`gpu_power` = 相加(上限 = 各卡
    `power_cap_w` 相加);另出 `gpuN`、`gpuN_vram_bytes`、`gpuN_temp`、`gpuN_temp_junction`、
    `gpuN_temp_mem`、`gpuN_power`。颜色**按单卡判**(取各卡最差),阈值不变 —— 合计比例永远
    不高于最满的那张卡,按合计判断等于放宽。
  - `gpu_cards`:检测到的卡数;少于 `gpu_count` 时卡面显示「只检测到 N/2 张卡」。
  - `GET /api/agent_heads`:仓库里各 agent 脚本的 sha256(`./agents` 只读挂载进容器,改脚本
    不用重建)。
- **前端**
  - 多卡时环下、格子下逐卡小字(每张卡按自己的状态着色),单卡机器显示完全不变。
  - 机器明细弹窗:多卡机器分四张图(使用率 / 显存 / 温度 edge·junction·mem / 功耗),每卡一
    条线,仍用同一个 `drawMulti`,Dual Compare 不受影响。弹窗顶部显示 agent 与 HEAD 是否一致。

实配:m25 标签「2× RX 7900 XTX」并加 `gpu_count: 2`;m26 标签「RX 6900 XT」。

---

## v2.17.0 — 2026-09-25

**Stack 卡可以点进子卡看历史;弹窗时段可按卡配置;速度卡拆成两张图。**

*Rebuild required — `server/` + `web/` changed.*

- `stack` 卡支持 `clickable: detail`:点哪个子卡就打开哪个 target 的历史弹窗(复用机器卡的
  弹窗与 `/api/history`)。点在子卡之间的分隔线上不响应。
- 卡片可选 `detail_ranges`(取值为 `RANGE_SEC` 的键),替换弹窗默认的 24h / 7d / 30d。
  `RANGE_SEC` 新增 `1d`、`3d`。
- 新角色 `speed`(target 有 `prefill_speed` / `decode_speed`):两条线各画一张图、各自自动
  缩放 —— prefill 约是 decode 的 10 倍,放在同一根轴上 decode 会被压成一条贴底的直线。
  其他卡的弹窗不变。
- 图表左侧 0..100 刻度只在确实有序列画在左轴时才显示(与右轴已有的规则对称)。

实配:速度 stack 加 `clickable: detail` 与 `detail_ranges: [1d, 3d, 7d]`。

---

## v2.16.2 — 2026-09-25

**Token 卡的累计值(All / 请求数 / Net)不再落后于「今日」。**

*Rebuild required — `server/` changed.（同时要改实配的 `config/`,见下。）*

累计值来自 `total_query_file`,为避开全表扫描缓存 10 分钟;今日值来自每 5 分钟一次的窗口查询。
两者不同步,同一张卡上 All 最多落后 Today 约 15 分钟 —— 实测对账时 All 比数据库少 7 个请求、
36 万 token,而 Today 分毫不差。

新增可选 `total_excludes_window: true`:累计查询带 `$1`(= 窗口天数),**只统计窗口开始之前**
的日子,窗口部分每轮用刚取到的数据补上。窗口之前的日子不会再变,缓存也就不会过期;UTC 日期
翻页(LiteLLM 按 UTC 分日)时缓存重新取,因为那一刻正好有一天滑出窗口。不开这个选项时行为不变,
`config.example` 里按 SpendLogs 写的示例查询也不受影响。

**顺带修复:只改 `queries/*.sql` 不生效。** SQL 文件不参与 etag,单独改一个查询文件时热加载判定
为「未变化」直接返回,旧 SQL 一直留在缓存里(实测:`token_speed.sql` 改完后面板仍在跑旧的
`SELECT NULL`)。现在任何配置文件变化都会先清掉 SQL 缓存。

实配需同时:`targets.yaml` 的 token 源加 `total_excludes_window: true`,`queries/token_total.sql`
加 `WHERE date::date < (CURRENT_DATE - ($1::int - 1))`。

---

## v2.16.1 — 2026-09-25

**`REQUIRE_LOGIN_TO_VIEW=lan`:局域网直连端口免登录,经反向代理(域名)访问必须登录。**

*Rebuild required — `server/` changed.*

之前只有两档:全公开(默认),或者连局域网也要登录。经反向代理暴露到公网的面板,两档都不
合适 —— 前者让任何人不登录就能读 `/api/config`、`/api/snapshot`(拓扑、服务名、token 用量),
后者把家里常亮的看板也锁住。新增第三档 `lan`:socket 对端是私网、且**不带任何转发头**
(`X-Forwarded-For` / `X-Forwarded-Host` / `X-Real-IP` / `Forwarded`)的请求放行,其余要会话。

**为什么不按地址判断**(没用首次设置那个 `clientIsPrivate()`):实测 Lucky 把
`X-Forwarded-For` 改写成它自己的内网地址,每个经代理的请求到这里都是
`192.168.1.5, 192.168.1.5` —— 按地址看,公网访客和局域网访客一模一样。代理改不了的是
**它一定会加上这些头**,所以"有转发头 = 走了代理",公网请求没有不带头进来的路。代价:在家
用域名访问也要登录;免登录请用 `http://192.168.1.24:3100` 直连。

`/healthz` 的 `require_login_to_view` 在 `lan` 下报 `true`:经域名访问确实要登录。
`1`/`true`/`on` 与未设置时的行为不变。

---

## v2.16 — 2026-09-10

**中 / EN 语言切换:界面全套双语,配置标签按需加 `_en`。**

*Rebuild required — `web/` + `server/config/` changed.（同时改了 `config/`,但那一半是热加载的。）*

header 里多了一个两段小开关。它是**浏览器本地偏好**:存 `localStorage`,不发给服务端、不进
config etag、不影响别的访客看到的界面 —— 所以两台机器上的选择互不干扰,也不需要登录。点一下
立刻重渲染,刷新后还在。

**硬指标是 zh 不动。** 页面里内联的中文就是 zh 基线,i18n 的 zh 那一遍写回去的是同样的字,
只有 EN 那一遍才真正改 DOM。验证方式是渲染文本对比,不是眼看:同一份 `/api/config` +
`/api/snapshot`(取自线上)喂给改前/改后两棵树,headless 里把所有面板与弹窗打开,取
`document.body.innerText` 逐行 diff —— **唯一的差别是新增的那两个「中 / EN」段**。另外三条
也跑了:点开关切到 EN,结果与直接以 EN 启动**逐字一致**;zh → EN → zh 转一圈回到 zh,
与直接以 zh 启动**逐字一致**;EN 模式下整页只剩一个汉字,就是开关上的「中」。

**前端所有硬编码中文串收进一个字典**(`web/i18n.js`,`{zh, en}` 两套)。之前它们散在
八个 renderer 的模板串里 —— 登录/改密/凭据/客户端/添加目标/演示条的每一句提示、每一个
confirm、每一条错误。字典是 **zh 优先**写的:翻译方向决定了哪一边允许漂,而那一边不是中文。
EN 缺项回落到 zh 而不是回落到 key,半套翻译显示的是原句,不是 `cli_revoke_failed`。

index.html 里的静态文案不动,只挂 `data-i18n` 属性,由字典在首屏前写回 —— zh 下这一遍是
空操作,EN 读者也不会先闪一下中文。

**配置标签支持 `_en` 变体。** schema 显式声明(不是靠 `additionalProperties` 放行),所以
`title_en: 42` 会被和其它畸形值同一道门挡下:

| 位置 | 字段 |
|---|---|
| layout | `title_en` `hint_en` `detail_title_en` `empty_note_en` `more_label_en` `text_en` `labels_en` `columns_en` `detail_columns_en`,以及 `columns` 对象形式里的 `label_en` |
| targets | `name_en` `badge_en` |
| metrics | `label_en` |
| theme | `subtitle_en` |
| info 卡 | 每行的 `label_en` / `value_en` |

**只有散文有变体。** 指标 key、target id、颜色、单位、format 都是**引用**,不给变体 ——
一个引用有两种拼法,配置就会悄悄对不上自己。没写 `_en` 的字段两种语言都渲染原值,所以翻一半
的配置退化成中英混排,而不是空白。

`publicConfig` 是白名单不是黑名单,`name_en` / `badge_en` / `text_en` 因此要逐个放行(实测:
不放行就是英文模式下静默回落)。演示板被清空时 `text_en` 跟着 `text` 一起留下 —— 它是页面
chrome,不是演示内容。

**顺手修掉一个既有 bug。** `mountCards` 是 shell-persist 的,卡片的 `<h2>` 标题只在首次挂载
时写一次 —— 在 YAML 里改 target 的 `name`,卡上的名字要硬刷新才更新(和当初 `.ring-label`
那个问题同源)。语言开关把它照出来了:切到 EN 后满屏都跟着变,只有卡片标题还是中文。现在
标题和 tag 一样每次渲染同步。

**切换不重置正在看的东西。** 语言变化走的是各模块的 `relocalize*`,不是重跑 `initHistory` ——
后者会把历史区间和三个 pane 的选择打回配置默认值,等于切个语言就把你正在看的窗口扔了。
同理,面板上那句**结果**(「密码错误。」)不会被改写成另一种语言:它是当时报出来的事实。

**实配翻译**(同步到私有仓 `homenet-config`):六台机器的 `name_en`(`GPU · 机器 26` →
`GPU · Machine 26` 等)、token 卡与 Per-Project 卡的「净增 / 实际新增 / 首次 / 最近」,以及
Per-Project 那句中英混排的 `hint`。`config.example` 本来就是全英文,所以那边加的 `_en` 是
**示范用的镜像值** + 一段约定说明,让示例文件本身就是这个特性的参考。

## v2.15 — 2026-09-05

**table 卡:放不下的行不再消失,点开看全部。**

*Rebuild required — `web/` + `server/config/schema.js` changed.*

`type: table` 的卡此前把查询返回的每一行都画出来,行数一多就把自己撑得比邻居高;而卡宽只
放得下四列,`7d`/`30d`/首末日期这些查询本来就返回的列根本没地方显示。

- **卡面只留前 N 行**(`front_max`,默认 6 —— 默认卡高放得下的行数)。超过 N 时卡片变成
  可点,底部出一行 `查看全部（共 N）`。**没超过就不可点、不出提示**,和其它没有细节可看
  的卡一致。
- **点开弹窗给全部行 + 全部列**,复用 token / 机器卡那个 `.modal` 壳(它本来就是
  `max-height:90vh; overflow:auto`,滚动是白拿的)。新增 `detail_columns` 配置声明弹窗的
  列;Per-Project 卡由此补齐了 `7d` / `30d` / `首次` / `最近`。
- **纯 view,不需要登录、不发请求。** 弹窗用的就是卡片渲染时那份快照的行,挂在卡对象上
  传过去 —— 所以它和卡面永远不会不一致,也不可能显示公开面板没有的东西。

**列的两级信任。** `columns` / `detail_columns` 里声明的列是有人在 layout.yaml 里做的决定,
原样渲染。没声明 `detail_columns` 时弹窗会从行里**推导**列 —— 那是没人做过的决定,所以推
导出来的列要再过两关:按**列名**(`key`/`api_key`/`token`/`password_hash` 等整词结尾)和按
**值的形状**(`sk-` 前缀、32 位以上连续十六进制)。值检查只作用于推导列,不动声明列 ——
把操作者亲手选的列悄悄抹掉,等于和他正看着的卡片唱反调。

开发中这条规则的第一版把 `token` 当子串匹配,会连 `tokens_total`、`tokens_7d` 一起藏掉 ——
正好是这张卡最重要的列。改成整词结尾后测过:`tokens_total` / `net_total` 放行,
`raw_key` / `api_key` / `key_digest` 拦截。

---

## v2.14 — 2026-09-05

**客户端管理:每个客户端一把 key,卡上按名字看用量。**

*Rebuild required — `server/` + `web/` changed. 另需在 `.env` 里加 `LITELLM_MASTER_KEY`。*

Per-Project Tokens 卡此前只能显 `key:57f0a7fc` 这种短哈希,因为 LiteLLM 的记账表
`LiteLLM_DailyUserSpend.api_key` 存的就是 key 的 sha256 摘要 —— 名字在另一张只读角色看
不到的表里,而 master key 干脆没有行。这一版从 proxy 自己的管理 API 取名字,于是有了一
整套客户端管理。

**新增「客户端」管理页**(登录后可见,与凭据面板同一套壳):

- **新建** —— 输名字 → 调 `/key/generate`。LiteLLM 支持自定义 key 值,所以生成的是
  `sk-homenet-<名字>-<随机后缀>` 这种一眼能认出归属的串,而不是随机 16 位。
  **明文只在创建时返回一次**,之后 litellm 只留摘要,谁都拿不回来 —— 面板用一个红框说
  明这件事,并且不写日志、不进任何存储。
- **列表** —— 名字 + 总量/净增/请求数/今日请求 + 删除。master key 标成「网关自己的 key」
  且不可删(它是 litellm 的配置字面量,不是这里铸的);已删除但仍有历史用量的 key 标
  「已撤销」,用量继续显示 —— 撤销不该让账消失。
- **撤销** —— 调 `/key/delete`。

**Per-Project Tokens 卡改成按名字显示。** 新增 target 配置 `resolve_names: litellm_keys`:
查询多返回一列 `raw_key`(摘要),采集器查 `/key/list` 换成别名写回 `project` 列,
**然后把摘要删掉再交给前端**。查不到名字的行保留短哈希标签。

**一个安全边界值得单独说。** `api_key` 那一列在对外网关上是个垃圾场:每个被拒的请求都按
调用方送来的字符串记账。这台机器上它已经存着扫描器噪声、别人粘错的 shell 片段,以及
**其他服务的真实凭据**(实测有一个 Telegram bot token 和一个 Tavily key)。所以
`/api/clients` 的行集来自 LiteLLM key 接口返回的摘要 + master key 的哨兵值,**任何认不出
的 api_key 值一律不回显**,只折成一个匿名计数(当前 53 个、1834 次请求)。

**环境变量 `LITELLM_MASTER_KEY`**(compose 已透传)。没配也能跑:管理页显示「未配置」、
卡回落成短哈希、其它一切不变 —— 与金库锁定时的行为一致。`LITELLM_BASE_URL` 默认
`http://litellm:4000`,即 compose 上那个外部网络的服务名;**不是 127.0.0.1** —— hub 在自己
的容器里,localhost 是它自己(实测过)。

全部接口 behind `ADMIN`(会话)/ `ADMIN_WRITE`(会话 + 同源):未登录 401,跨源写 403。

---

## v2.13.1 — 2026-09-05

**页脚版本号不再落后:`package.json` 改成从宿主挂载读,配置类发布不用为了一个字符串 rebuild。**

*No rebuild — `docker compose up -d` 重建容器即可(挂上新 volume,几秒)。*

`server/version.js` 在启动时读 `/app/package.json` 的 `version`,而 Dockerfile 是
`COPY package.json ./` —— 版本号被烤进镜像。于是任何**不需要 rebuild** 的发布(只改
`config/` 或 `agents/`)都会留下页脚显示旧版本:v2.11 和 v2.13 各发生过一次,tag 是新的、
屏幕是旧的,而本文件开头就写着「`package.json` 是权威,屏幕上显示的是它」。

修法是一行 compose 挂载:

```yaml
- ./package.json:/app/package.json:ro
```

**不影响任何依赖。** 依赖是构建时 `npm install` 解析并烤进镜像 `node_modules` 的,运行时
不会再读 `dependencies`;`version.js` 也只取 `.version` 一个字段,其余一概不碰。

**两件仍由这个文件在运行时决定的事**,改它的时候要留意:`"type": "module"`(Node 靠最近的
package.json 判断模块类型)和 `imports`/`exports`。宿主上的 package.json 若丢了
`"type": "module"`,容器会起不来 —— 这是新引入的耦合,烤在镜像里的那份没法从外面弄坏。
`version.js` 本身已经是防御性的:文件读不到、或 version 不是普通 semver 字符串,就不报版本
而不是崩掉。

**注意生效时机。** 单文件 bind mount 绑的是 inode:就地改写(编辑器、版本号 bump)容器立刻
看得到;replace-and-rename(`git checkout`)要等容器重建。而 `VERSION` 是 import 时读一次,
所以页脚只在**进程重启后**才动 —— 以后只改 `config/` 的发布,配置本身照旧热重载,想让页脚
一起追上就再跑一次 `docker compose restart homenet-hub`。

---

## v2.13 — 2026-09-05

**Per-Project Tokens 卡也加上"净增":每个 key 的账面量里有多少是真算过的。**

*No rebuild — `config/` + `queries/` only. 热重载即可。*

延续 v2.12 的口径,这次落到按 key 的表上。`queries/project_tokens.sql` 每行多算一个
`net_total = GREATEST(SUM(prompt_tokens) − SUM(cache_read_input_tokens), 0)
+ SUM(completion_tokens)`,仍是 chat 口径(embed/bge/gte-/rerank 照旧排除)。
`GREATEST` 作用在**项目的合计**上而不是逐行,以匹配定义 —— 所以 CTE 里把三个原始列
透传下去,而不是提前合并。

线上实测:

| Project | Tokens | 净增 | 占比 |
|---|---:|---:|---:|
| (master key) | 618.27M | **127.72M** | 20.7% |
| key:f8c96d72 | 231.1K | 33.1K | 14.3% |
| key:57f0a7fc | 21.4K | 21.4K | 99.8% |
| litellm-internal | 620 | 294 | 47.4% |

master key 单日口径更极端:2026-09-04 是 24.11M → 803.9K(**3.33%**),因为那天几乎全是
一条长会话在重放同一段 5 万 token 的上下文。

**`7d` 列让位给了 `净增`。** 这张卡放不下五列 —— 实测 `table-layout:fixed` 把首列固定的
36% 之外均分给四个数字格(每格约 16%),`618.27M` 会被截成 `618…`,连表头 `TOKENS` 都
变成 `TOK…`。同理也没把净增塞进 Tokens 格写成 `618.27M (21%)`:那比两个独立数字更宽,
截得更早。`tokens_7d` / `tokens_30d` 仍由查询返回,想换回来改一行 layout 即可。

`server/` 与 `web/` 零改动 —— table 渲染器本来就是全配置驱动的,加一列不需要碰代码。

---

## v2.12 — 2026-09-05

**Token 卡加"实际新增":总量里有多少是真算过的,多少只是被重放的缓存上下文。**

*Rebuild required — `server/` + `web/` changed.*

起因是查 09-04 那波涨:`qwen3.8-27b` 一天 1880 万 token,但每个请求真正新增的输入只有
110 个 —— 99.8% 的 prompt 是 KV 缓存命中的重放前缀。litellm 按完整重放的上下文记账,
所以一条长会话每轮把 5 万 token 的历史重发一次,账面就是几千万 token,后端其实只算了
那几百个新 token。卡上原来只有总量,看不出这件事。

新增口径 **实际新增 = (prompt − cache_read) + completion**,在两处露出:

- **卡面**每列在 `Today` 下面多一行 `净增 X`(今日值),紧贴总量好直接对比。
- **详情弹窗**表格多一列 `实际新增`,给累计值 + 它占本类总量的百分比。

2026-09-04 实测(桶未封口,数字还在涨):

| | 总量 | 实际新增 | 占比 |
|---|---:|---:|---:|
| qwen3.8-27b-main-128k | 18,808,662 | **466,687** | **2.48%** |
| qwen3.6-35b-a3b-mtp-64k | 2,660,427 | 249,837 | 9.39% |
| Chat / Large(卡面这一列) | 21,469,089 | **716,524** | **3.34%** |
| Embedding | 6,565 | 6,565 | 100%(不走缓存) |
| Chat / Large 累计 | 615.59M | 127.65M | 21% |

`net_tokens` 在 `queries/` 里是**可选列**。查询给了就渲染,没给(demo 板、旧的
queries/ 文件)`pivotTokens` 一路送 null,卡面那行和弹窗那列整个不出现 —— 没测量到
的东西不会被显示成 0。demo 板行为与改前逐字节一致。

标签全部配置驱动:`labels.net`(卡面)/ `columns.net`(弹窗)。

---

## v2.11 — 2026-09-05

**网关卡改 chat-only:`success` 报的一直是 RAG 索引器的重试率,不是对话服务的健康度。**

*No rebuild — `agents/` + `config/` only. Reinstall the agent on the gateway host and
restart it; `config/` hot-reloads.*

这台网关全库 16,711,548 次请求里 16,692,468 次(**99.886%**)是 `mxbai-embed`,而且它
几乎全失败(成功 5,146 / 失败 16,686,876)—— RAG 侧的重试风暴。`success` /
`reqs_today` / `cache_hit` 之前全模型混算,于是卡上那个数由 embedding 的重试次数决定:

| 日期 | 含 embedding(旧) | 只算 chat(新) |
|---|---|---|
| 2026-07-13 | success **0.0%** · reqs 1,760,282 | success **93.9%** · reqs 231 |
| 2026-08-20 | success **0.4%** · reqs 321,276 | success **95.1%** · reqs 588 |
| 2026-08-25 | success 75.6% · reqs 1,151 | success **65.8%** · reqs 821 |
| 全库累计 | success **0.14%** · reqs 16,711,548 | success **92.01%** · reqs 19,080 |

注意 08-25 是**反方向**的:那天失败的是 chat 侧,embedding 把它兑得好看了 —— 两个方向
都失真,因为混合权重跟对话服务无关。`cache_hit` 是 token 加权的,embedding 只占全库
`prompt_tokens` 的 0.066% 且 `cache_read` 恒为 0,实际偏差 ≤0.7pp;一并过滤只是为了让
四个数出自同一个子集,不是因为它算错了。

排除模式复用 `queries/project_tokens.sql` 那一份(`embed` / `bge` / `gte-` / `rerank`),
两处口径从此是同一个定义。

**embedding 没有被藏起来。** `reqs_by_model` 仍是全模型,`emb` 槽照发 —— 风暴期它就是
"数字不对是因为 RAG"的那条线索。四个槽之和因此**不等于** `Chat Requests`,这是刻意的。
近 5 分钟的 embedding 量单独走新字段 `reqs_5m_embed`:默认不上卡,但进 sqlite 时序,
`/api/history` 里能对照 `reqs_5m` 复盘一次暴涨到底来自哪边。

**`reqs_by_model` 补上第四个槽 `other`。** 它此前在 SQL 里算了却从不发出,于是全库请求数
第一的 chat 模型 `qwen3.6-27b-main-128k`(11,548 次)整个落在里面、卡上完全看不到 ——
2026-07-13 那天 226 次请求就是这么消失的,而 `27b` 槽显示 0。同时 `27b` / `35b` 的匹配从
写死的 `%qwen3.8-27b%` / `%qwen3.6-35b%` 放宽到 `%27b%` / `%35b%`,换个小版本号的部署名
不会再静默掉进 `other`。`is_emb` 先判,免得将来名字里同时含 `bge` 和 `27b` 的向量模型
被归进 chat 槽。

**"没数据"和"今天零次对话"分开了。** SQL 多带一个全模型请求数出来判断桶存在性:北京
00:00-08:00 目标桶尚未创建 → `reqs_today` / `reqs_by_model` 整体省略、卡上显 "—"(和以前
一样);桶存在但当天只有 embedding 流量 → `reqs_today` 记 **0**(确实零次对话)而不是
"—",`by_model` 照常发出 `emb` 槽。以前这两种情况在新口径下会被混成同一个"—"。

卡面文案跟着改:`Requests` → `Chat Requests`,`Last 5m` → `Chat · Last 5m`。两个圆环的
label 保持 `Cache` / `Success` 短词 —— `.ring-label` 没有宽度约束,写成 `Chat Success`
会把三环那一行挤换行;口径写在有空间的 KV 项标题和 `docs/AGENT_PROTOCOL.md` 里。

---

## v2.10 — 2026-09-04

**Housekeeping release: one CSS rule that fixes a whole class of bug, and the docs
caught up to v2.9.**

`el.hidden = true` now actually hides the element, everywhere. The browser's own
`[hidden]{display:none}` lives in the UA stylesheet, which **any** author `display`
beats on specificity — so every element this project gave a `display` to silently
ignored its own `hidden` attribute. Five places had already hit this and patched it
locally (`.addOpen`, `.addFoot`, `.credLocked`, `.histErr`, `.demoBar`); the ones nobody
had hit yet were simply broken. `header.clock: false` was one of them: it set the
attribute and the clock stayed on screen. There is now a single global
`[hidden]{display:none!important}` and the five local copies are gone, so the next
element to get a `display` cannot reintroduce the bug.

Documentation is updated to v2.9 throughout: the first-run setup wizard and why its
endpoint is so narrow, the demo bar and what "清空演示" actually does, changing the admin
password from the UI, and the per-project token card — why it groups by API key rather
than by user, why embeddings are excluded, and why rows only appear once you mint
per-project keys. Two new screenshots, the endpoint gate table and the environment table
brought current, and `ADMIN_PASSWORD` correctly described as optional since v2.8.

> **收尾发布:一条 CSS 规则根治一类 bug,文档补齐到 v2.9。**
>
> `el.hidden = true` 现在真的能隐藏元素了,所有地方都是。浏览器自带的
> `[hidden]{display:none}` 在 UA 样式表里,**任何**作者样式的 `display` 都能凭优先级
> 压过它 —— 所以本项目里每个被写了 `display` 的元素,都在悄悄无视自己的 `hidden` 属性。
> 已经有五处踩到并各自打了本地补丁(`.addOpen`、`.addFoot`、`.credLocked`、`.histErr`、
> `.demoBar`);没人踩到的那些就是坏的。`header.clock: false` 就是其中之一:属性设上了,
> 时钟照样显示。现在只有一条全局的 `[hidden]{display:none!important}`,五处本地副本删掉,
> 于是下一个拿到 `display` 的元素不可能再把这个 bug 带回来。
>
> 文档整体补齐到 v2.9:首次运行向导以及它的端点为什么条件这么窄、演示引导条和
> 「清空演示」到底做了什么、在界面里改管理密码、以及每项目 token 卡 —— 为什么按 API key
> 而不是按 user 分组、为什么排除 embedding、为什么要发出分项目的 key 之后才会分行。
> 新增两张截图,端点闸门表和环境变量表更新到位,`ADMIN_PASSWORD` 也正确地标注为
> 自 v2.8 起可选。

**Deploying this release:** `web/` only, but the frontend is baked into the image, so it
still needs `docker compose up -d --build`. No server code changed — `/api/config` is
byte-identical to v2.9, ETag included. No database change.

> **本次部署方式:** 只动了 `web/`,但前端是烤进镜像的,所以仍然需要
> `docker compose up -d --build`。服务端代码一行没改 —— `/api/config` 与 v2.9 逐字节
> 一致,连 ETag 都一样。数据库无需改动。

---

## v2.9 — 2026-09-04

**A fresh install now says that its board is a demo, and can clear it in one click.**
`docker compose up` falls back to `config.example/`, so the first thing anyone sees is
somebody else's machines — with nothing on screen saying so, and no way to get rid of
them short of learning the YAML layout. There is now a banner that says what the board
is, a button that opens the existing add-target flow, and a button that clears the demo
for good.

Clearing writes a flag rather than deleting anything: `config.example/` ships inside the
image and `config/` may be a read-only mount. The loader then keeps falling back for
metric templates and theme — without those there is nothing to render your own card
*with* — and empties only the demo board itself: the example targets, their cards, the
status bar, and the history pane. The collectors are rescheduled in the same step, so the
example targets stop being polled as well as stop being drawn. What is left is an empty
board that says how to add your first machine, plus anything you have already added.

Two dismissals that deliberately do not share state: the banner's **×** hides it in your
browser only (`localStorage`), while **清空演示** is a management action — it needs a
session, it is confirmed, and it applies to everyone who opens this install. An install
with a real `config/` was never on the demo board and never sees any of this.

> **新装的实例现在会说清楚"这块板子是演示",并且一键就能清掉。** `docker compose up`
> 会回退到 `config.example/`,所以打开第一眼看到的是别人的机器 —— 而屏幕上没有任何
> 说明,想去掉还得先学会 YAML 布局。现在有一条横幅说明这块板子是什么,一个按钮直接
> 打开原有的添加目标流程,还有一个按钮把演示彻底清掉。
>
> 清空写的是一个标志位,而不是删文件:`config.example/` 打包在镜像里,`config/` 还可能
> 是只读挂载。清空之后 loader 仍然为指标模板和主题回退 —— 没有它们,你自己的卡片根本
> 没东西可渲染 —— 只清掉演示板本身:示例目标、它们的卡片、状态栏、以及历史面板。
> 采集器在同一步重新调度,所以示例目标不只是不再显示,而是真的不再被轮询。剩下的是一块
> 空板,上面写着怎么添加你的第一台机器,以及你自己已经加过的东西。
>
> 两种"关掉"故意不共用状态:横幅上的 **×** 只在你这个浏览器里隐藏(`localStorage`),
> 而**清空演示**是管理操作 —— 要登录、要确认,而且对所有打开这个实例的人都生效。
> 已经有真实 `config/` 的实例从来就不在演示板上,这一切都不会出现。

**Deploying this release:** `server/`+`web/`, so `docker compose up -d --build`.
No database change — the flag's table is created on demand. An install with its own
`config/` sees no behaviour change at all; `/api/config` gains one boolean, `demo_mode`,
and is otherwise byte-identical.

> **本次部署方式:** `server/`+`web/`,需要 `docker compose up -d --build`。
> 数据库无需改动 —— 存标志位的表按需创建。已有自己 `config/` 的实例行为完全不变;
> `/api/config` 多了一个布尔字段 `demo_mode`,其余逐字节一致。

---

## v2.8 — 2026-09-04

**A fresh install can now get its admin password from the browser instead of from a text
editor.** Until now the only way to unlock the management endpoints was to write
`ADMIN_PASSWORD` into `.env` and restart — fine for the person who built the thing, a
cliff for anyone else. A brand-new install now shows a one-time "set the admin password"
box on first load, and setting it logs you straight in.

Nothing about the fail-closed contract moved. The endpoint that creates the password is
the narrowest one in the project:

- **It exists only while nothing can already manage the install** — no `admin_auth` row
  and no `ADMIN_PASSWORD`. After that it answers `409` forever. There is no reset path
  over HTTP, deliberately; recovery is still `DELETE FROM admin_auth;` and a restart,
  which needs access to the host.
- **It only answers callers on the local network.** Someone who finds a fresh install
  exposed to the internet must not be able to claim it before its owner does. The check
  does *not* use the framework's client IP: with `trustProxy` on, that is the leftmost
  `X-Forwarded-For` entry, which the caller writes. It uses the rightmost entry — the one
  the nearest proxy added and the caller could not forge — and requires the socket peer
  to be private as well.
- **One at a time.** Two simultaneous requests produce exactly one `200`; the loser gets
  `409`. The real arbiter is the database's `ON CONFLICT DO NOTHING`, so it holds across
  processes and not just within one.
- Rate limited on its own budget, so a mistyped confirm box on a new install can never
  walk anyone toward the login lockout.

The password takes the same path as the other two ways that row is created — scrypt over
a fresh random salt, straight into the database. It is never logged, echoed, or returned.
Setting `ADMIN_PASSWORD` still works exactly as before and simply means the wizard never
appears.

> **新装的实例现在可以在浏览器里设管理员密码,不用再去编辑器里改文件。** 在此之前解锁
> 管理端点的唯一办法是往 `.env` 里写 `ADMIN_PASSWORD` 再重启 —— 对自己搭的人没问题,
> 对别人是道坎。全新实例第一次打开时会出现一次性的"设置管理员密码"框,设完直接登录。
>
> fail-closed 的约定一条没动。创建密码的这个端点是全项目条件最窄的一个:
>
> - **只在"还没有任何东西能管理这台机器"时存在** —— 既没有 `admin_auth` 行,也没有
>   `ADMIN_PASSWORD`。设过之后永远返回 `409`。HTTP 上没有重置路径,这是故意的;
>   找回密码仍然是 `DELETE FROM admin_auth;` 加重启,那需要机器本身的访问权。
> - **只接受局域网内的调用方。** 谁要是发现一台暴露在公网上的新实例,不能让他抢在
>   主人前面把管理员占了。这个判断**没有**用框架给的 client IP:开了 `trustProxy` 之后
>   那是 `X-Forwarded-For` 最左边一项,而那一项是调用方自己写的。用的是最右边一项 ——
>   最近一跳代理自己加的、调用方伪造不了的那个 —— 并且要求 socket 对端也是私网地址。
> - **同一时刻只允许一个。** 两个并发请求恰好只有一个 `200`,另一个 `409`。真正裁决的是
>   数据库的 `ON CONFLICT DO NOTHING`,所以跨进程也成立,不只是进程内。
> - 限速用自己独立的额度,所以新装机上把确认框打错几次,绝不会把人推向登录的锁定。
>
> 密码走的是那一行本来就有的两条创建路径同一条:新随机盐上的 scrypt,直接进数据库。
> 不记日志、不回显、不返回。设了 `ADMIN_PASSWORD` 的行为和以前完全一样,只是向导不出现。

**Deploying this release:** `server/`+`web/`, so `docker compose up -d --build`.
An install that already has an admin password sees no change at all — same login box,
same everything. No database change.

> **本次部署方式:** `server/`+`web/`,需要 `docker compose up -d --build`。
> 已经设过管理员密码的实例完全没有变化 —— 还是那个登录框,一切照旧。数据库无需改动。

---

## v2.7 — 2026-09-04

**The per-project token card now splits by API key instead of by the client's `user`
field.** v2.6 grouped on LiteLLM's end-user table, which is exact but only fills in for
callers that bother to send `user` — in practice almost nobody does, so the card sat at
one row waiting on changes to every client. Grouping on `api_key` needs no client
cooperation at all: a project gets its own row the moment it gets its own virtual key,
which is a credential it already has to configure anyway.

Rows are labelled `(master key)` for traffic on the configured master key, `key:<8 hex>`
for a minted key, and the literal (truncated) for anything else — health-check
pseudo-keys and scanner probes stay visible rather than silently vanishing. Keys that
produced no chat tokens at all are dropped: those are rejected probes, not usage.

Readable aliases are deliberately not joined. LiteLLM keeps `key_alias` in a table a
read-only role needs a second grant for, and that join still cannot name the master key
— it is a config literal with no row there, and on a gateway where everything shares one
credential that is the row carrying essentially all the traffic. Mint a couple of real
keys first; the alias grant is worth adding after that, not before.

> **每项目 token 卡改成按 API key 拆,不再按客户端传的 `user` 字段。** v2.6 用的是
> LiteLLM 的 end-user 表,准是准,但只有主动传 `user` 的调用方才有数据 —— 实际上几乎
> 没人传,于是卡停在一行,等着每个客户端都改一遍。按 `api_key` 分组完全不需要客户端
> 配合:项目拿到自己的 virtual key 就自动有了自己的一行,而 key 本来就是它要配的东西。
>
> 行标签:走配置里主口令的流量显示 `(master key)`,签发出来的 key 显示 `key:<8位hex>`,
> 其余字面量原样截断 —— 健康检查的伪 key 和扫描探测仍然可见,而不是被悄悄抹掉。
> 完全没产生 chat token 的 key 会被滤掉:那是被拒的探测,不是用量。
>
> 可读的 alias 名是刻意不 join 的。LiteLLM 把 `key_alias` 放在另一张表,只读账号要再补
> 一条授权才能读,而且那个 join 依然叫不出 master key 的名字 —— 它是配置里的字面量,
> 那张表里根本没有它的行,偏偏在所有人共用一把口令的网关上,它就是几乎扛下全部流量的
> 那一行。先发出几把真的 key,alias 的授权那时候才值得补。

**Deploying this release:** `server/`+`web/`, so `docker compose up -d --build`.
No database change — this release adds and revokes nothing.

> **本次部署方式:** `server/`+`web/`,需要 `docker compose up -d --build`。
> 数据库无需改动 —— 本次不新增也不撤销任何授权。

---

## v2.6 — 2026-09-04

**Token usage can now be split per project.** The token card answers "which model";
this one answers "whose traffic". A new `Per-Project Tokens` card lists one row per
client — cumulative chat tokens, request count, and the last 7 days — read from
LiteLLM's daily end-user aggregate. Two things make it honest. It groups by
**end user** (the OpenAI `user` field the client sends), not by key owner: LiteLLM
keeps those in two different tables, and a caller passing `user: "billing"` shows up
in the end-user one and nowhere else, so a project opts into its own row without
anyone minting it a key. And it **excludes embedding and rerank models**, which on a
gateway doing RAG are >99% of requests and <0.1% of tokens — leaving them in makes
the request column measure indexing runs instead of conversations.

Expect a short card at first. Rows exist only for clients that actually send `user`;
the receiving end is simply in place ahead of the callers.

Underneath it is a general mechanism, not a one-off: a `shape: table` sql source hands
its rows to the frontend untouched, and a `type: table` card names and formats the
columns from `layout.yaml`. Another table card is another `.sql` file plus a layout
block — no code.

> **Token 用量现在能按项目拆开了。** Token 卡回答"哪个模型",这张卡回答"谁在用"。
> 新的 `Per-Project Tokens` 卡每个客户端一行 —— chat token 累计、请求数、近 7 天 ——
> 数据来自 LiteLLM 的每日 end-user 聚合表。两点让它说的是实话。它按 **end user**
> (客户端传的 OpenAI `user` 字段)分组,而不是按 key 的所有者:LiteLLM 把这两者
> 记在不同的表里,一个传了 `user: "billing"` 的调用只会出现在 end-user 那张表,
> 所以项目不需要谁给它发 key 就能自己长出一行。它还**排除 embedding 与 rerank 模型**
> —— 在跑 RAG 的网关上这类流量占请求数 >99%、占 token <0.1%,不排的话请求数那一列
> 量的就是索引任务而不是对话。
>
> 一开始卡上行数会很少。只有真的传了 `user` 的客户端才有行;这只是接收端先就位、
> 等客户端来打 id。
>
> 底下是一套通用机制而不是一次性代码:`shape: table` 的 sql 源把查询结果原样交给前端,
> `type: table` 卡在 `layout.yaml` 里决定列名与数字格式。再加一张表格卡 = 一个 `.sql`
> 文件加一段 layout,不用改代码。

**Deploying this release:** `server/`+`web/`, so `docker compose up -d --build`.
**The read-only DB role needs one new grant**, or the card reports the error instead of
rows — a grant on `LiteLLM_DailyUserSpend` does not cover the end-user table:

```sql
GRANT SELECT ON TABLE "LiteLLM_DailyEndUserSpend" TO <your_readonly_role>;
```

> **本次部署方式:** `server/`+`web/`,需要 `docker compose up -d --build`。
> **只读数据库账号需要补一条授权**,否则卡上显示的是报错而不是数据 —— 对
> `LiteLLM_DailyUserSpend` 的授权并不覆盖 end-user 那张表(上面那条 SQL,
> 要在 psql 里跑,不是 bash 命令)。

---

## v2.5 — 2026-09-03

**The admin password can now be changed from the panel, and it no longer lives in an
env var.** v2.4 compared the submitted password against `ADMIN_PASSWORD` directly, which
meant the only way to rotate it was to edit `.env` and redeploy — and that the plaintext
sat in the container's environment for the life of the process. It now lives hashed in
`data/homenet.db`, and `ADMIN_PASSWORD` is demoted to a one-time bootstrap.

> **管理密码现在能在面板里改了,而且不再住在环境变量里。** v2.4 是拿提交上来的密码直接
> 和 `ADMIN_PASSWORD` 比,所以想轮换密码只能改 `.env` 再重新部署;而且明文在整个进程
> 生命周期里都留在容器环境中。现在它以哈希形式存在 `data/homenet.db` 里,
> `ADMIN_PASSWORD` 降级为一次性引导。

**Deploying this release:** `server/`+`web/`, so `docker compose up -d --build`.
**Everyone gets logged out once.** The session signing key moved from
`scrypt(ADMIN_PASSWORD, …)` to a random secret in the database, so every cookie issued
by v2.4 fails verification after the upgrade. That is a one-time event at this upgrade
only — from here on a restart or a rebuild does not log anyone out, and only a password
change does. **Keep `ADMIN_PASSWORD` in `.env`**: the first boot after the upgrade uses
it to create the `admin_auth` row, and it stays the recovery path for a forgotten
password.

> **本次部署方式:** `server/`+`web/`,需要 `docker compose up -d --build`。
> **所有人会被登出一次。** 会话签名密钥从 `scrypt(ADMIN_PASSWORD, …)` 换成了数据库里的
> 随机 secret,所以 v2.4 签发的每一枚 cookie 在升级后都验不过。这只发生在这一次升级 ——
> 此后重启与重建镜像都不会踢人,只有改密才会。**`.env` 里的 `ADMIN_PASSWORD` 请保留**:
> 升级后第一次启动要靠它创建 `admin_auth` 行,而且它此后是忘记密码时的恢复路径。

### Admin password change (管理员改密)

| Commit | Change | Rebuild |
|---|---|---|
| — | `admin_auth`, a one-row table beside the credentials and timeseries: **scrypt** hash + per-install random salt + a random 32-byte session signing secret. No plaintext column, and no route that reads any of the three back. Its own better-sqlite3 handle, mirroring `UserStore`/`CredStore` | **yes** (server) |
| — | password priority: the `admin_auth` row is authoritative once it exists; `ADMIN_PASSWORD` only **bootstraps** it on an install that has none, and is inert afterwards; neither → the same fail-closed 401 as before. An env password that fails the length rules does **not** bootstrap — a too-short value leaves the install locked rather than installing a password nobody can then change to | **yes** (server) |
| — | escape hatch: `DELETE FROM admin_auth;` + restart re-bootstraps from `ADMIN_PASSWORD`. That is the documented forgotten-password recovery, and the reason the env var is still read after the first boot | **yes** (server) |
| — | `POST /api/admin/password` — admin session **+** same-origin **+** the current password **+** the same 8-256 length rule. On success it re-hashes under a fresh salt, rotates the signing secret in the same write (which is what invalidates every other session — no revocation list could cover a cookie this process never saw), and hands the caller a freshly signed cookie so the person changing the password is not logged out by their own action | **yes** (server) |
| — | the change endpoint shares the **login** rate limiter: the current-password field is a second place to guess at the same secret, and separate budgets would hand an attacker twice the attempts by alternating endpoints. A too-short *new* password does not count against it — a typo about your own account must not lock you out | **yes** (server) |
| — | one password change in flight at a time (409 otherwise). There is an `await` between "is the current password right" and "write the new one", so two concurrent calls could both pass the check and both write — leaving the first caller a `200` and a cookie signed with a secret that no longer existed | **yes** (server) |
| — | frontend: a **改密** button in the admin header opening a three-field panel (current / new / confirm). All three are cleared on **every** path out of a submit — success, rejection, mismatch, network failure — because a password left sitting in the DOM is one "inspect element" away from being displayed | **yes** (web) |

### Security notes

- **Why the signing secret is not derived from the password hash.** The hash is
  *verification* material — a value untrusted input is compared against. The secret is
  *forgery* material — anything holding it can mint a session. Deriving one from the
  other collapses the two roles, so any future accident that exposes the hash (a debug
  route, an error path, a log line) would hand out session forgery on top of an offline
  cracking target. It also decouples session lifetime from the hash's *encoding*:
  re-tuning the scrypt cost later would otherwise log every admin out as a side effect.
- **Why scrypt rather than the sha256 comparison v2.4 used.** The digest is now at rest
  in a database file that travels in backups. A bare sha256 of a password is trivially
  attacked offline; scrypt with a per-install random salt prices that attack.
- **Verification moved off the event loop.** scrypt costs ~50-100ms, and doing that
  synchronously once per login attempt is a denial-of-service lever the rate limiter
  alone should not have to carry. `node:crypto`'s async `scrypt` runs it on the
  threadpool; measured, a `/api/snapshot` issued while a password change is deriving
  still answers in ~3ms.
- **A password length cap (256) is new.** Verification is now a real key derivation
  rather than a hash, so an unbounded password would let one request buy an arbitrary
  amount of work. Applied identically on login, on bootstrap and on change, so a
  password that can be set is always a password that can be used.
- Neither password appears in a response, a log line, an error or the database. The
  `[auth:DENY]` line for a failed change carries the client IP and nothing else.

### Config surface added this release

- no new env. `ADMIN_PASSWORD` keeps its name and its shape; only its **meaning**
  narrows, from "the password" to "the password this install is created with".
- one new table, `admin_auth`, created on first boot like the other four.

---

## v2.4 — 2026-09-03

**The management side of the panel now has a lock on it.** Discovery, adding and
deleting runtime targets, and the whole credentials API sat behind nothing: anyone who
could reach the port could write to them. They now require an admin session, and the
default with no password configured is **401 on every one of them** — an unset env is a
locked install, never an open one.

> **管理面终于上锁了。** 发现主机、增删运行时目标、整个凭据 API,在此之前谁能连上端口
> 谁就能调。现在它们要求管理员会话,而且没配密码时的默认行为是**全部 401** ——
> env 忘了填意味着锁死,绝不意味着敞开。

**Deploying this release:** `server/`+`web/`, so `docker compose up -d --build`.
**Set `ADMIN_PASSWORD` when you deploy this** (`openssl rand -base64 24`, ≥8 chars) —
without it the panel still shows every card exactly as before, but "＋ 添加目标" and
"凭据" disappear and their endpoints answer 401. Viewing is unchanged and stays public
unless you also set the optional `REQUIRE_LOGIN_TO_VIEW=1`.

> **本次部署方式:** `server/`+`web/`,需要 `docker compose up -d --build`。
> **部署时请一并设置 `ADMIN_PASSWORD`**(`openssl rand -base64 24`,≥8 字符)——
> 不设的话看板照常显示所有卡片,但"＋ 添加目标"与"凭据"会消失,对应端点一律 401。
> 只读浏览不受影响、默认仍然公开,除非额外打开可选的 `REQUIRE_LOGIN_TO_VIEW=1`。

### Admin auth (管理鉴权)

| Commit | Change | Rebuild |
|---|---|---|
| `86cf554` | password gate + signed session cookie. `POST /api/login` compares the password in constant time and drops it — the value, its length and any hash reach neither the response, the log line nor an error. The session is a signed cookie, not a server-side table: the HMAC key is `scrypt(ADMIN_PASSWORD, fixed salt)`, so **changing the password invalidates every outstanding session** with no revocation list, and a restart does not log everyone out (a per-boot random key would, on every rebuild). Logout still revokes server-side — deleting only the browser's copy would leave a cookie captured beforehand good for the rest of its 12 h. Cookie is HttpOnly + SameSite=Strict, and `Secure` follows the **request's** protocol so a direct LAN `http://` hit gets a cookie the browser will actually send back | **yes** (server+web) |
| `86cf554` | login rate limit in two tiers — per client IP (`X-Forwarded-For` under `trustProxy`) and per socket peer. The second tier is what bounds an attacker rotating the header we chose to believe. Exponential backoff from the 6th failure, capped at 15 min; the gate is checked **before** the password, so a correct password during a lockout is still 429 | **yes** (server) |
| `86cf554` | every management route gated: `GET /api/discover`, `POST/DELETE /api/user_targets`, and `POST/GET/DELETE /api/credentials`. Writes additionally check `Origin` (a missing `Origin` is allowed on purpose: no browser omits it on a cross-site request that could carry a cookie, so its absence means a non-browser caller with no ambient cookie to abuse). Optional `REQUIRE_LOGIN_TO_VIEW` extends the same gate to `/api/config`, `/api/snapshot`, `/api/history` and `/api/token_detail` | **yes** (server) |
| `86cf554` | frontend session state — admin controls start hidden and are revealed by `/api/session`, so the header never flashes buttons the server would refuse; a 401 from a data poll flips the connection badge to "Login required" and brings the login entry back instead of leaving the page on "Disconnected". The password field is cleared on every outcome, including failure. Hiding is cosmetic and says so in the file: the server refuses either way | **yes** (web) |

### Config surface added this release

- two new **optional** envs: `ADMIN_PASSWORD` (≥8 chars; unset → every management
  endpoint answers 401) and `REQUIRE_LOGIN_TO_VIEW` (default off → the board stays
  public). No new required field in `config/`.
- one new `layout.yaml` text key: `conn_locked` (falls back to `Login required`).

### Notes

- Nothing is stored for this: no user table, no session table on disk. The only
  server-side state is an in-memory revocation map for logged-out sessions, pruned by
  expiry, plus the rate limiter's bounded map. A restart forgets both — the same
  exposure a restart already had, since the signing key comes from the password rather
  than from boot.
- `/healthz` reports `admin: { configured, require_login_to_view }` — booleans only,
  nothing derived from the password.
- Sessions last 12 h. Changing `ADMIN_PASSWORD` ends all of them immediately.

---

## v2.3 — 2026-09-01

**Add a machine by typing its IP.** Point the panel at a private IPv4 address and it
probes what is there — open ports, HTTP banners, TLS certificates, node_exporter — then
offers the capabilities those findings support. Pick some, and they become real targets
and cards, persisted in the database rather than in the read-only YAML. Four collectors
landed to serve them (tcp, tls, prometheus, plus discovery itself), and a capability
catalog is the one place that decides how a finding turns into something monitored.

> **输入一个 IP 就能加一台机器。** 给面板一个私网 IPv4 地址,它去探这台机器上有什么 ——
> 开放端口、HTTP 指纹、TLS 证书、node_exporter —— 然后列出这些发现能支撑的能力。勾选,
> 它们就变成真正的 target 和卡片,持久化在数据库里而不是只读挂载的 YAML 里。为此新增了
> 四个采集器(tcp / tls / prometheus,以及发现本身),并用一份能力目录作为"发现如何变成
> 被监控的东西"的唯一真源。

**Deploying this release:** everything below is `server/`+`web/`, so it needs
`docker compose up -d --build` on the host. Nothing new is required in `config/` —
runtime-added targets and credentials live in `data/homenet.db`, which the compose file
already mounts read-write. One **optional** new env: `VAULT_KEY`. Leave it unset and the
panel behaves exactly as it did, minus credential storage; set it (`openssl rand -base64
32`) to unlock the credential vault and the SSH capability.

> **本次部署方式:** 以下全部是 `server/`+`web/` 改动,要在宿主机上
> `docker compose up -d --build` 才生效。`config/` 无新增必填项 —— 运行时新增的目标与
> 凭据都存在 `data/homenet.db` 里,compose 早已把它挂成可写。新增一个**可选** env:
> `VAULT_KEY`。不设,面板行为和以前完全一样,只是不能存凭据;设了
> (`openssl rand -base64 32`)才解锁凭据金库与 SSH 能力。

### Discovery → add → see (发现→加→看见)

| Commit | Change | Rebuild |
|---|---|---|
| `3ebd37c` | read-only surface discovery — `GET /api/discover?host=`: bounded TCP port sweep, unauthenticated HTTP fingerprint (status / Server / `<title>`), TLS expiry, node_exporter detection; `server/net_guard.js` centralises the private-IPv4 rule and refuses link-local `169.254.0.0/16` | **yes** (server) |
| `25aa031` | runtime user store + effective-config layer — `user_targets` / `user_cards` in the existing SQLite file, merged onto the file config behind the same validate/crossValidate gate. With an empty store the effective config **is** the file config object, so an untouched install is byte-identical | **yes** (server) |
| `3d9078b` | `POST/GET/DELETE /api/user_targets` + capability catalog. The client sends `{host, capability, name?}` and nothing else: a target's `source` is what the scheduler executes, so it is built server-side from constants | **yes** (server) |
| `5f71da0` | catalog becomes the single source of truth (discovery's suggestions are generated from it, so a preview **is** what gets stored); tcp + tls collectors land | **yes** (server) |
| `39be889` | "＋ 添加目标" panel — discover, pick, add, and an added-list with delete. Pending capabilities stay visible and greyed with the reason | **yes** (web) |
| `56f2adf` | `config.example`: tcp/tls source shapes, and `interval`'s h/d units | no (config example) |

### Machine metrics without credentials (零凭据的机器指标)

| Commit | Change | Rebuild |
|---|---|---|
| `cb6aae9` | prometheus collector — one `/metrics` scrape becomes a standard machine card (CPU ring, memory, disk, network, uptime). The four `node_cpu/mem/disk/net` ideas collapse into ONE `node_metrics` capability: four targets would have scraped the same endpoint four times for one host's numbers | **yes** (server) |

### Credentials: encrypted vault + SSH deep collection (凭据金库 + SSH 深度采集)

Deep metrics for a host that runs no exporter and no agent — over SSH, with the password
or key encrypted at rest. A locked vault (no `VAULT_KEY`) refuses writes rather than
degrading to plaintext, so the feature is opt-in and its absence changes nothing.

> **凭据金库 + SSH 深度采集。** 既没有 exporter 也没有 agent 的机器,现在也能拿到深度
> 指标 —— 走 SSH,密码或私钥静态加密存放。金库未配置(无 `VAULT_KEY`)时拒绝写入而不是
> 退化成明文,所以这是个纯可选能力,不启用就等于不存在。

| Commit | Change | Rebuild |
|---|---|---|
| `48cd276` | credential vault — AES-256-GCM over `node:crypto`; key = `scrypt(VAULT_KEY, per-install salt)` derived once at boot; an encrypted verifier catches a WRONG key at startup instead of at first use (which would otherwise leave one database holding two generations of ciphertext). `POST/GET/DELETE /api/credentials` is a write-only door: no plaintext column, the listing never `SELECT`s the ciphertext, and no route returns a secret in any shape | **yes** (server+web) |
| `48cd276` | `ssh` collector + `ssh_metrics` capability — one session, one **constant** remote command (`/proc/stat`, `/proc/meminfo`, `df -kP /`, `/proc/net/dev`, `/proc/uptime`), parsed into the push agent's payload shape so it reuses the same map, templates and machine card. The target stores `credential_id`, never a secret. Host keys are TOFU and a **changed** key aborts in `hostVerifier` — before authentication, so an impostor on that address never receives the credential. `ssh_cpu`/`ssh_mem`/`ssh_disk` collapse into ONE capability for the same reason `node_metrics` is one | **yes** (server+web) |

### Version on screen (版本号上屏)

| Commit | Change | Rebuild |
|---|---|---|
| `3c7273b` | `package.json`'s `version` becomes the single source of truth (it had sat at `1.0.0` since the first release, so "which version is running" was unanswerable on a live system). Read once at startup, exposed through `/api/config` and `/healthz`, shown in the page footer. `VERSION` is folded **into** `computeEtag`, without which a tab polling with `If-None-Match` would keep getting 304 after a deploy and show the old version until someone hard-refreshed | **yes** (server+web) |

### Fixes (修复)

| Commit | Change | Rebuild |
|---|---|---|
| `eb6e4a3` | **chart**: a history line crossing a gap in the data was drawn as one straight segment between the samples either side, inventing a trend across a window where nothing was recorded. The line now breaks instead | **yes** (web) |
| `016e7d3` | **exec**: `sysreport_local`'s `net` returned kbps while `normalize.js` documents that field as bytes/sec — an ~8x error with the wrong unit suffix. Dormant (no target maps it), fixed before the first one does | **yes** (server) |
| `3ebd37c` `5f71da0` | private-IPv4 guard now refuses a leading-zero octet: `010.0.0.1` passed the old `\d{1,3}` check as 10.x while the resolver reads the leading zero as octal and dials 8.0.0.1. `exec.js` shares the guard instead of carrying its own copy | **yes** (server) |

### Config surface added this release

- `targets[].source.type`: `tcp` / `tls` (each requires `host` + `port`), `prometheus`
  (requires `url`), `ssh` (requires `host` + `credential_id`)
- `interval` / `timeout` accept `h` and `d` (`"1h"` previously parsed as one **second**)
- one new **optional** env: `VAULT_KEY` (≥16 chars; unset → the vault stays locked and
  the panel runs exactly as before). No new required field in `config/`.

### Notes

- Runtime-added targets are stored as the same object shape the YAML uses, so the
  scheduler, normalize, `publicConfig` and the whole frontend needed no changes.
- First boot on an existing database creates five empty tables (`user_targets`,
  `user_cards`, `credentials`, `vault_meta`, `ssh_known_hosts`). Rolling back to an
  earlier image leaves them in place, unread.
- **Losing `VAULT_KEY` means losing every stored credential** — they cannot be recovered
  from the database, which is the point. Changing it locks the existing ones out
  permanently; the cure is to delete and re-enter them under the new key.

---

## v2.2 — 2026-09-01

**Deeper views, cheaper history.** Machine cards now open their own multi-metric history
modal, charts name every line **on the plot** in the line's own colour instead of leaving
you to match colours against a legend, and the time-series store moved to a tiered layout
so long-range queries stay cheap as history accumulates. An LLM gateway card, per-drive
NAS temperatures and a dual-timezone header round out the panel.

> **视图更深,历史更省。** 机器卡可以点开自己的多指标历史弹窗;图表把每条线的名字**直接
> 标在图上**、用线本身的颜色,不再让人对着底部图例比色;时序库改为分级存储,历史越积越多
> 也不会拖慢长时段查询。另新增 LLM 网关卡、NAS 逐盘温度与双时区页眉。

**Deploying this release:** the view and time-series entries are `server/`+`web/`, so
they land only after `docker compose up -d --build` on the host. The agent-side entries
travel a different path — install the script on the machine that runs it and restart its
service (`sudo install -m 0755 agents/homenet-agent.sh /opt/homenet-agent/` +
`sudo systemctl restart homenet-agent`); rebuilding the hub does nothing for them.

> **本次部署方式:** 视图与时序两组是 `server/`+`web/` 改动,要在宿主机上
> `docker compose up -d --build` 才生效;agent 那两组走的是另一条路 —— 在跑它的机器上
> 安装脚本并重启服务(`sudo install -m 0755 agents/homenet-agent.sh /opt/homenet-agent/`
> + `sudo systemctl restart homenet-agent`),重建 hub 镜像对它们没有任何作用。

### Views (面板视图)

| Commit | Change | Rebuild |
|---|---|---|
| `b183fd6` | machine card → multi-metric history modal (24h/7d/30d, role-driven series, missing lines noted instead of drawn empty) | **yes** (server+web) |
| `06f02c0` | chart series named on the plot in their own colour — label gutter outside the plot area, collision-resolved with leader lines; shared by the modal and the compare panes | **yes** (web) |
| `0633b7c` | LLM gateway card — CPU / cache-hit / success rings, per-model request counts, 5-minute inbound rate | no (agents) |
| `a8bfe94` | NAS drive temperatures on the card — composite metrics gained per-segment colouring and superscript labels | **yes** (server+web) |
| `ca96b12` `7cafb31` `51b14d5` | dual-timezone header clock; day/night as an inline SVG sun / crescent | **yes** (web) |

### Time-series store (时序库)

| Commit | Change | Rebuild |
|---|---|---|
| `aec7155` | `metrics` covering index — history reads stop going back to the row | **yes** (server) |
| `b9697c6` | tiered downsampling — raw samples for the recent days, 5-minute buckets (min/max/avg/n) for about a month; the rolling job chunks its work and yields between chunks, and a delete is verified against its own aggregate inside the same transaction before it commits | **yes** (server) |
| `57b57e4` | read-side bucketing; fix a full-index scan when listing metric names | **yes** (server) |

### Gateway metrics (网关指标)

| Commit | Change | Rebuild |
|---|---|---|
| `dbd84ff` | litellm same-day figures read the `DailyUserSpend` pre-aggregate, bucketed by local date | no (agents) |
| `436a08c` | `reqs_5m` sums every litellm instance's inbound log — it counted one container, so it read 0 whenever traffic moved to another instance | no (agents) |
| `867abd9` | `LITELLM_CONTAINERS` documented in the agent protocol doc and the config examples | no (docs) |

### Fixes (修复)

| Commit | Change | Rebuild |
|---|---|---|
| `08dc7ea` `0576a4b` `2d91c34` et al. | assorted view and rendering fixes — VRAM series key, ring label not refreshing after a metric swap, card glow, history overlay/timeout handling, resize debounce and per-pane request de-duplication | **yes** (web) |

### Config surface added this release

- `metrics[]`: `divide` scaling, `level_map` text colouring, per-segment colours and
  superscript labels on composite metrics
- agent side (on the gateway host's `/etc/homenet-agent.env`, see
  [`docs/AGENT_PROTOCOL.md`](docs/AGENT_PROTOCOL.md) §6.1): `LITELLM_PG_DSN`,
  `LITELLM_DB_CONTAINER`, `LITELLM_CONTAINERS`

---

## v2.1 — 2026-07-13

**From demo to production.** This release standardizes a machine-initiated **push
protocol** and ships zero-dependency agents for both Linux and Windows, so real
nodes stream live data with **no inbound ports opened**; five production nodes now
run the resident agents. The theme was reconciled **value-for-value with the v1
panel** (warm palette, layered card glow, ring geometry). Token accounting connects
directly to Postgres with a **cumulative all-time** figure plus a live tokens/sec
sample. Identity color can be **decided automatically from live hardware state**
(GPU present → orange, host-only → blue), and new layout primitives — stacked
service cards, N-pane history — landed alongside mobile polling resilience.

> **从 demo 到生产。** 本次发布标准化了机器主动推送协议,并交付 Linux/Windows 双平台
> 零依赖 agent,被监控机**不开任何入站端口**即可常驻上报;五个生产节点已接入真实数据。
> 主题与 v1 面板**逐值对齐**(暖色调、卡片分层辉光、环形几何)。token 记账直连 Postgres,
> 给出**全量累计**口径外加实时 tokens/秒采样。身份色可**随硬件状态自动判定**(有 GPU→橙、
> 纯主机→蓝);另新增堆叠 service 卡、N 屏历史等布局能力,以及移动端轮询韧性。

### Agents & push protocol

| Commit | Change | Rebuild |
|---|---|---|
| `ac95884` | push server: 400 validation layer, per-target `stale_after_s`, preserve `extra` in snapshot; align `AGENT_PROTOCOL.md` | **yes** (server) |
| `35b469d` | Linux push agent (`agents/homenet-agent.sh`) — zero-dep, amdgpu sysfs + nvidia-smi | no (agents/docs) |
| `9edf6e9` | Windows push agent (`agents/homenet-agent.ps1`) — ASCII-only, nvidia-smi + Claude-window passthrough | no (agents/docs) |

### Fixes

| Commit | Change | Rebuild |
|---|---|---|
| `8487655` | **net**: treat `rx_bps`/`tx_bps` as bytes-per-sec (was inflating ~1000×) | **yes** (server) |

### Theme — v1 visual parity (A-series)

| Commit | Change | Rebuild |
|---|---|---|
| `941d064` | A1 warm text (`#cdc4a8`) · A2 KV identity glow + status border + ring glow · A3 card glass layer · unify `--violet` (`#b18cff`) | **yes** (web) |
| `fac0493` | B7 card outer glow → v1 3-layer · B6-addendum Token-card hairline dividers | **yes** (web) |

> B6 (ring geometry) needed no change — verified value-for-value identical to v1.
> §0 hard constraints held throughout (no blur, no conic border-flow, card-bg fixed, 20px accent glow).

### UI & data features (B-series)

| Commit | Change | Rebuild |
|---|---|---|
| `296d985` | B1 status normalization (healthy vocab → green, only failure vocab → red) · B2 ring center always integer `%` | **yes** (web) |
| `d796078` | B3 token `speed` second query (`token_speed.sql`) · B4 cumulative all-time totals (10-min cached) | **yes** (server) |
| `00f99bc` | B5 static assets served `no-cache` + ETag — no more hard-refresh after deploy | **yes** (server) |
| `e13c79b` | B8 `uptime_s` → `{d}d {h}h` in card header (conversion in normalize) + fix tagless-mount header persist | **yes** (server+web) |
| `c9d6f9d` | B9 history series aligned to v1 (GPU% / VRAM% / Temp / Power; dropped CPU + mem) | **yes** (web) |
| `4381512` | B10 history N-pane compare via `layout.panes` (backward-compatible with `default`) · B11 service `/stats` phase-2 contract in example | **yes** (web+config) |
| `93428f8` | B12 `type: stack` card — multiple service targets in one frame, backward-compatible | **yes** (server+web) |
| `df766f8` | B12-addendum stack `direction: row\|column` with narrow fallback · empty-`items` shows a note instead of a silent blank card | **yes** (server+web) |
| `59ca08e` | B12-addendum stack **requires `items`** — a stack with no `items` is now a config validation error (previous good config kept) | **yes** (server) |
| `1496213` | B13 machine `header_right` array (`[badge, uptime]` → "machine-1 │ 15d 7h") with a vertical hairline, backward-compatible | **yes** (server+web) |
| `50f4d79` | B14 `color: auto` — identity color decided by role (gpu/host/service) from live `gpus[]`; manual `color` wins; `theme.roles` overridable | **yes** (server+web) |
| `086e7d9` | B15 resilient polling — visibility-aware refresh, fetch AbortController timeouts, reconnect badge (Online/Reconnecting/Disconnected), mobile cadence relaxation | **yes** (web) |
| `527a1b1` | B12-row width-measured row/column threshold (`min_row_width`, default children×180) so a ~400px card slot rows and a narrow one wraps; robust vs overflow feedback | **yes** (server+web) |

### Config surface added this release

- `targets[].source`: `stale_after_s`, `token_env`, `speed_query_file`, `speed_samples`, `total_query_file`
- `targets[].color: auto` (role-based auto identity color)
- `layout.grid[]`: `type: stack`, `children`, `direction`, `min_row_width`, `header_right: [array]`
- `layout.history`: `panes: [...]`
- `layout.text`: `conn_reconnecting`
- `theme`: `roles: { gpu, host, service }`
- queries: `queries/token_speed.sql`, `queries/token_total.sql`

### Notes

- **Stack row threshold** — a `direction: row` stack lays out horizontally only when
  its card is at least `min_row_width` wide (default `children × 180`); a narrower
  slot (e.g. a 4-column grid or a phone) wraps back to column. Lower `min_row_width`
  if your card slots are tighter than ~392px.

---

Initial release: `bf92853` — config-driven self-hosted homelab monitor (v2.0).

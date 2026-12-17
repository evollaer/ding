# 盯盘看板 · 项目交接说明（给 Agent）

> 本文件随项目文件夹迁移，确保在任何一台电脑的新会话中，Agent 打开本项目即可接着干，无需用户重新解释背景。
> 用户偏好：中文交流；结论优先、结构化输出；涨红跌绿、货币 ¥；事实与观点分离、关键结论可回溯。
> **当前运行环境（2026-12-17 起）：macOS**，项目路径 `/Users/evollaer/Desktop/myProject/git/ding`，shell 用 bash/zsh，Python 用 `python3`（3.13.12），Node `v22.23.4`。原 Windows 路径 `D:\aMyProject\ding` / PowerShell 仅作历史参考。

## 一、项目定位
- 个人自用的 A 股盯盘 / 自选 / 大模型辅助分析工具。**不上架、不对外、不收费、不给出买卖结论**。
- 两种模式：`cloud.html`（云同步版，主推）+ `web/index.html`（本地版，走本机 JSON 文件）。
- 合规红线：只做客观信息整理，禁止"买入/卖出/推荐/目标价"等措辞；界面已内置免责声明；行情来自腾讯公开接口，可能有延迟。

## 二、工作约定（最高优先级，务必遵守）
1. **改代码只在本地 `/Users/evollaer/Desktop/myProject/git/ding` 进行。**
2. **未经用户明确说"发版"，绝不调用发布工具、绝不发布。** 用户改动较多，习惯"我先本地改 → 用户验收 → 用户说发版 → 再基于本地文件发布"。
3. 发版时**必须复用同一 appId**（见下），覆盖更新已发布应用，不能新建。
4. 本地无法登录（Auth 仅支持已注册的 HTTPS 发布域名），登录 / 云数据库读写 / 大模型调用只能在发版后线上验证；本地只能验证 UI、交互、行情加载。

## 三、云端身份（换电脑/重装不要改这些）
- applicationId / appId：`wbapp_TT9s7xtkDaiLIlGyROjYCW`
- 域名前缀：`ding-stock-monitor`，应用域名：`https://ding-stock-monitor.app.workbuddy.host`
- 分享链接（必须带分享码）：`https://ding-stock-monitor.app.workbuddy.host/?sharecode=QJIMNR62W3`
- `cloud.html` 内 `publicConfig` 含 endpoint 与 publishableKey，SDK 初始化必须同时传这两个参数。
- 工作区根目录的 `.wbapp_TT9s7xtkDaiLIlGyROjYCW.genie` 标记文件含 appId / localDir / entryHtml，迁移项目时一并带上。
- 云数据库三表（均启用 RLS，`owner_id = auth.uid()`，客户端不传 owner_id）：`watch_groups` / `watch_stocks` / `analysis_history`。同一账号在任意设备看到同一份数据。
- ⚠️ 本机目录缺少原应用发布绑定文件 `.wbapp_TT9s7xtkDaiLIlGyROjYCW.genie`（以及 `.workbuddy/applications.yaml`），它们未随 git 仓库迁移。
- ⚠️ **2026-12-17 发版事故**：在 Mac 上执行发布时，发布工具按"目录→应用"记录查找，本机无原应用记录，**新建了一个独立应用** `wbapp_HsDM9mC4zt4ckddo940h8k`（域名 `https://ding-stock-monitor-97710.app.workbuddy.host`，分享码 `LSEF3X7P3F`），目录内生成了 `.wbapp_HsDM9mC4zt4ckddo940h8k.genie`。给 `appId` 传原 appId 无效，工具仍新建。
  - 新应用页面内 `publicConfig.endpoint` 仍指向原应用云服务 `https://ding-stock-monitor.app.workbuddy.host`；实测从新域名调用 `.cloud/auth/v1/signin` 被 CORS 拦截（`MissingAllowOriginHeader`），**新链接无法登录 / 读写云表 / 调大模型**。
  - 原应用（`wbapp_TT9s7xtkDaiLIlGyROjYCW`）未被改动，线上仍是旧版（`cloud-app.js` 22KB，无多分组、无演示模式、无分时修复），旧链接 `https://ding-stock-monitor.app.workbuddy.host/?sharecode=QJIMNR62W3` 仍可正常登录使用。
  - 结论：**当前 Mac 目录已绑定新 appId，后续在此目录发布只会覆盖新应用，无法再更新原应用**。要更新原应用，必须在保留原绑定记录的旧 Windows 机器上操作；否则只能给新应用单独开通云服务并迁移数据（旧三表数据需另行导出/导入）。

## 四、文件职责
| 文件 | 作用 |
|---|---|
| `cloud.html` | 云同步版页面：登录/注册/OTP/找回密码 + 主应用 DOM + publicConfig |
| `cloud-app.js` | 核心逻辑：Auth、云表 CRUD、行情加载、名称/代码解析、大模型流式分析、行情监控计算与渲染、本地演示模式 |
| `cloud.css` | 云同步版样式（含行情监控模块、演示提示条） |
| `server.py` + `web/` + `data/` | 本地版：Python 标准库 HTTP 服务 + 前端 + JSON 存储 |
| `docs/行情监控模块设计方案.md` | 行情监控模块设计（v1.1，一/二期已实现未发版） |
| `.codebuddy/CODEBUDDY.md` | 本文件，项目级交接约定 |

## 五、当前进度（截至 2026-12-17，macOS 适配完成）
- 已迁移到 macOS（`/Users/evollaer/Desktop/myProject/git/ding`）。本地版启动：`python3 server.py`，访问 `http://127.0.0.1:8765`。
- `server.py` 行情已做跨平台适配：本机无 `westock` CLI 时自动改走腾讯公开接口——`qt.gtimg.cn` 快照（GBK，字段映射同旧表）+ `web.ifzq.gtimg.cn` 日线补全 `chg_5d/20d/60d/ytd` 与 52 周高低；仅在 `WESTOCK_BIN` 或 PATH 中存在 `westock` 时才走旧 CLI。实测本地接口返回正常。
- 支持「一只自选属于多个分组」：不改云表结构，`watch_stocks.group_key` 存逗号分隔 gkey 列表（本地版 `stock.group` 同理），旧单值数据天然兼容；`stockGroups()/inGroup()/joinGroups()` 统一解析，监控引擎所有分组过滤都走 `inGroup`。交互：目标分组下再次添加已有股票=追加归属；分组内 × 仅移出当前分组（仅剩该组时确认后彻底移除）；「全部自选」点 × 直接移除，侧栏显示分组标签，行情表新增「分组」列。已用本机 headless Chrome（CDP）在云端演示模式和本地版实测通过。
- 云服务已开通、三表已建、云同步版已发布一次（线上为旧版，尚未包含行情监控模块与演示模式）。
- 添加自选支持中文名称/代码：`searchSymbol()` 走腾讯 smartbox，`resolveInput()` 解析，`correctCode()` 纠正市场前缀。
- 行情监控模块（一/二期）已本地实现：分时图、组基准、五维共振评分、组内对比、跨组矩阵、逆势走强/走弱榜、异动高亮、状态覆盖；**未发版**。
- 本地演示模式：hostname 为 127.0.0.1/localhost 时自动跳过登录、注入示例数据、支持按名称/代码添加自选（仅本地生效、不写云端），分析按钮停用；含 3.5 秒内置数据兜底。线上域名绝不触发演示模式。
- 所有改动均已通过 `node --check` 与 Node vm 模拟渲染验证。本机无真实浏览器（Chromium 下载超时），无法做截图级验证。

## 六、待办
1. 原应用 `wbapp_TT9s7xtkDaiLIlGyROjYCW` 仍需更新到最新代码：可行路径只有两条——(A) 把最新 `cloud.html/cloud-app.js/cloud.css` 拷回旧 Windows 机器 `D:\aMyProject\ding`（保留其原 `.genie` 与 `.workbuddy/applications.yaml`）后在那里发版；(B) 给 Mac 新建的 `wbapp_HsDM9mC4zt4ckddo940h8k` 开通云服务、改 `publicConfig` 指向新 endpoint，并从旧应用迁移 `watch_groups`/`watch_stocks`/`analysis_history` 三表数据。未决定前不要在本目录再次发布。
2. 线上真实验证（原应用更新后）：注册/登录、云表读写、多设备同步、大模型分析、行情监控模块登录后表现、演示模式在线上不触发。
3. 新建的 `wbapp_HsDM9mC4zt4ckddo940h8k` 目前无云服务、登录不可用，待用户决定保留/下线。
4. 三期可选（未做）：行业板块基准插件（需解决板块归属数据源）、共振历史复盘。

## 七、关键经验（避免重复踩坑）
- 腾讯 `qt.gtimg.cn` 快照：`v_sh600519="~字段…"`，GBK，用 `<script charset="GBK">` 加载读全局变量；字段按 `~` 切分（现价[3]、昨收[4]、涨跌[31]、涨跌幅[32]、换手[38]、PE[39]、PB[46]、量比[49]）。
- 腾讯 `smartbox.gtimg.cn/s3/?q=关键词&t=all`：GBK，返回 `v_hint="市场~代码~\u名称~拼音~类型^..."`，多条用 `^` 分隔，A 股类型 `GP-A` 优先；`\uXXXX` 用 `JSON.parse('"'+nm+'"')` 解码。
- 分时接口 `web.ifzq.gtimg.cn/appstock/app/minute/query?code=sh600519`：UTF-8 纯 JSON、CORS=*，可直接 fetch；结构 `data[code].data.data=["HHMM 价格 累计量 累计额",...]`，昨收在 `data[code].qt[code][4]`；指数分时同理（code=sh000001）。
- 市场前缀：6/9 开头为 sh，0/3 开头为 sz；代码首位推断可纠正错误前缀（如 sh002261 → sz002261）。
- 名称回填 / 兜底数据匹配一律按股票 code，不要按数组下标（新增股票会导致错位）。
- WorkBuddy 静态发布访问须带 `?sharecode=...`；重新发布必须复用同一 appId，否则域名变、登录 Origin 不匹配。
- 本机验证 localhost：`curl --noproxy '*' http://127.0.0.1:8765/...` 绕过系统代理。
- macOS 本机工具：`python3`（3.13.12，`/Users/evollaer/.workbuddy/binaries/python/versions/3.13.12/bin/python3`）；`node` v22.23.4（`/Users/evollaer/.workbuddy/binaries/node/platforms/darwin-arm64/...`）。原 Windows 托管路径已失效。
- 腾讯行情字段注意：`amount` 在 `qt.gtimg.cn` 字段[37] 是**万元**，需 ×10000 换成元；总市值字段[45] 单位是亿；时间字段[30] 为 `YYYYMMDDHHMMSS`，展示时截成 `HH:MM:SS`。
- 本地版移除自选必须按 `code` 过滤，不能按 `id`（演示数据无 id，旧代码 `x.id!==s.id` 会把全部自选删光，已修）。
- 分时刷新 `refreshMinutes` **不能**依赖 `validStock`/`STATE.quotes`：首次加载时快照还没回来，会把所有个股过滤掉只拉指数分时；演示模式随后又被 `demoFallback` 灌入内置正弦示例数据（如比亚迪 prevClose=280.15、+2.1%），看起来像真实走势但完全不对，且非交易时段要 5 分钟后才刷新。现已改为直接取全部 `STATE.stocks` 代码，示例数据标 `demo:true` 并在 7.5s 后重试真实接口，新增自选时立即拉取该股分时。
- 本机已装 Google Chrome（`/Applications/Google Chrome.app`），可用 headless + `--remote-debugging-port` + Node 22 内置 WebSocket 做 CDP 交互验证；本地版在 8765，云端演示模式可用 `python3 -m http.server 8770` 服务项目根目录后访问 `http://localhost:8770/cloud.html`（hostname 为 localhost 即触发 DEMO，不写云端）。

## 八、换电脑迁移步骤（用户已问过）
1. 拷贝整个项目文件夹（含 `.codebuddy/`、项目根目录的 `.wbapp_TT9s7xtkDaiLIlGyROjYCW.genie` 与 `.workbuddy/applications.yaml`）到新电脑；发布绑定文件不在 git 里，必须手动带或按上文兜底。
2. 新电脑登录同一 WorkBuddy 账号，新建任务时"选择分组"指向该文件夹；macOS/Linux 用 `python3 server.py`，Windows 用原 Python 路径。
3. 对新 Agent 说："继续盯盘项目，先读 `.codebuddy/CODEBUDDY.md`"——本文件会让它立即接上所有约定与进度。
4. 改完说"发版"，复用同一 appId 覆盖更新；线上数据随账号自动同步，无需搬运。

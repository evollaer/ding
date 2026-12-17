# 盯盘看板 · 项目交接说明（给 Agent）

> 本文件随项目文件夹迁移，确保在任何一台电脑的新会话中，Agent 打开本项目即可接着干，无需用户重新解释背景。
> 用户偏好：中文交流；Windows 电脑，默认用 PowerShell 指令（Bash 在本机不可用）；结论优先、结构化输出；涨红跌绿、货币 ¥；事实与观点分离、关键结论可回溯。

## 一、项目定位
- 个人自用的 A 股盯盘 / 自选 / 大模型辅助分析工具。**不上架、不对外、不收费、不给出买卖结论**。
- 两种模式：`cloud.html`（云同步版，主推）+ `web/index.html`（本地版，走本机 JSON 文件）。
- 合规红线：只做客观信息整理，禁止"买入/卖出/推荐/目标价"等措辞；界面已内置免责声明；行情来自腾讯公开接口，可能有延迟。

## 二、工作约定（最高优先级，务必遵守）
1. **改代码只在本地 `D:\aMyProject\ding` 进行。**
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

## 四、文件职责
| 文件 | 作用 |
|---|---|
| `cloud.html` | 云同步版页面：登录/注册/OTP/找回密码 + 主应用 DOM + publicConfig |
| `cloud-app.js` | 核心逻辑：Auth、云表 CRUD、行情加载、名称/代码解析、大模型流式分析、行情监控计算与渲染、本地演示模式 |
| `cloud.css` | 云同步版样式（含行情监控模块、演示提示条） |
| `server.py` + `web/` + `data/` | 本地版：Python 标准库 HTTP 服务 + 前端 + JSON 存储 |
| `docs/行情监控模块设计方案.md` | 行情监控模块设计（v1.1，一/二期已实现未发版） |
| `.codebuddy/CODEBUDDY.md` | 本文件，项目级交接约定 |

## 五、当前进度（截至 2026-12-17）
- 云服务已开通、三表已建、云同步版已发布一次（线上为旧版，尚未包含行情监控模块与演示模式）。
- 添加自选支持中文名称/代码：`searchSymbol()` 走腾讯 smartbox，`resolveInput()` 解析，`correctCode()` 纠正市场前缀。
- 行情监控模块（一/二期）已本地实现：分时图、组基准、五维共振评分、组内对比、跨组矩阵、逆势走强/走弱榜、异动高亮、状态覆盖；**未发版**。
- 本地演示模式：hostname 为 127.0.0.1/localhost 时自动跳过登录、注入示例数据、支持按名称/代码添加自选（仅本地生效、不写云端），分析按钮停用；含 3.5 秒内置数据兜底。线上域名绝不触发演示模式。
- 所有改动均已通过 `node --check` 与 Node vm 模拟渲染验证。本机无真实浏览器（Chromium 下载超时），无法做截图级验证。

## 六、待办（用户说"发版"后执行）
1. 复用 appId `wbapp_TT9s7xtkDaiLIlGyROjYCW` 发布当前本地文件，覆盖线上。
2. 线上真实验证：注册/登录、云表读写、多设备同步、大模型分析、行情监控模块登录后表现、演示模式在线上不触发。
3. 三期可选（未做）：行业板块基准插件（需解决板块归属数据源）、共振历史复盘。

## 七、关键经验（避免重复踩坑）
- 腾讯 `qt.gtimg.cn` 快照：`v_sh600519="~字段…"`，GBK，用 `<script charset="GBK">` 加载读全局变量；字段按 `~` 切分（现价[3]、昨收[4]、涨跌[31]、涨跌幅[32]、换手[38]、PE[39]、PB[46]、量比[49]）。
- 腾讯 `smartbox.gtimg.cn/s3/?q=关键词&t=all`：GBK，返回 `v_hint="市场~代码~\u名称~拼音~类型^..."`，多条用 `^` 分隔，A 股类型 `GP-A` 优先；`\uXXXX` 用 `JSON.parse('"'+nm+'"')` 解码。
- 分时接口 `web.ifzq.gtimg.cn/appstock/app/minute/query?code=sh600519`：UTF-8 纯 JSON、CORS=*，可直接 fetch；结构 `data[code].data.data=["HHMM 价格 累计量 累计额",...]`，昨收在 `data[code].qt[code][4]`；指数分时同理（code=sh000001）。
- 市场前缀：6/9 开头为 sh，0/3 开头为 sz；代码首位推断可纠正错误前缀（如 sh002261 → sz002261）。
- 名称回填 / 兜底数据匹配一律按股票 code，不要按数组下标（新增股票会导致错位）。
- WorkBuddy 静态发布访问须带 `?sharecode=...`；重新发布必须复用同一 appId，否则域名变、登录 Origin 不匹配。
- 本机验证 localhost 要用 `New-Object System.Net.WebClient; .Proxy=$null` 绕过系统代理假 200。
- 本机工具：托管 Python `C:\Users\Evollaer666\.workbuddy\binaries\python\versions\3.13.12\python.exe`；托管 Node `C:\Users\Evollaer666\.workbuddy\binaries\node\versions\22.22.2-3\node.exe`（带 -3 后缀）。

## 八、换电脑迁移步骤（用户已问过）
1. 拷贝整个 `D:\aMyProject\ding` 文件夹（含 `.codebuddy\`）到新电脑；appId 标记 `.wbapp_...genie` 在工作区目录，一并带上。
2. 新电脑登录同一 WorkBuddy 账号，新建任务时"选择分组"指向该文件夹。
3. 对新 Agent 说："继续盯盘项目，先读 `.codebuddy/CODEBUDDY.md`"——本文件会让它立即接上所有约定与进度。
4. 改完说"发版"，复用同一 appId 覆盖更新；线上数据随账号自动同步，无需搬运。

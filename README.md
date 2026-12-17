# 盯盘看板（云同步版）

多平台使用的个人盯盘工具：账号登录 + 自选/分组/分析历史云端同步 + 浏览器直连行情 + 免密钥大模型分析。**不上架、不对外、不收费。**

> **给 Agent / 新设备**：接手本项目请先读 `.codebuddy/CODEBUDDY.md`，内含工作约定（改完本地、用户说"发版"才发布）、云端身份（appId / 分享码）、当前进度与待办、踩坑经验。该文件随项目文件夹迁移，换电脑后仍可无缝接手。

## 两种运行模式

| 模式 | 页面 | 数据 | 适用 |
|---|---|---|---|
| 云同步版（主推） | `cloud.html` | 云数据库，跨设备同步 | 多平台、在线访问 |
| 本地版 | `index.html` | 本机 `data/*.json` | 单机、无网络依赖 |

## 云同步版

- 访问发布的在线链接，任意平台用同一邮箱登录，自选/分组/分析历史自动同步。
- 登录方式：邮箱密码、邮箱验证码、注册、找回密码。
- 行情：浏览器直连腾讯公开快照（sh/sz 前缀），无需本地服务。
- 分析：调用已备案大模型（免密钥），输出为客观整理，结果写入云端 `analysis_history`。

### 云端数据表（RLS 仅本人可见可写）

| 表 | 内容 |
|---|---|
| `watch_groups` | 分组（gkey / name / sort_order） |
| `watch_stocks` | 自选股（code / name / group_key / sort_order） |
| `analysis_history` | 分析历史（需求 / 数据快照 / 结果 / 时间） |

三表均 `ENABLE ROW LEVEL SECURITY`，策略 `owner_id = auth.uid()`；客户端不传 owner_id，由服务端填充。

### 发布

云服务已激活，applicationId `wbapp_TT9s7xtkDaiLIlGyROjYCW`，静态站点入口 `cloud.html`。重新发布时复用该 appId 以保留域名与登录 Origin。

## 本地版

```
& "C:\Users\Evollaer666\.workbuddy\binaries\python\versions\3.13.12\python.exe" `
  "D:\aMyProject\ding\server.py"
```
访问 `http://127.0.0.1:8765`。分析走文件队列：提交后在 WorkBuddy 对话说"处理盯盘分析队列"，由我写回 `data/history.json`。

## 合规边界

- 输出限定为客观信息整理，禁止买卖结论；界面内置免责声明；全链路留痕。
- MVP 仅个人自用、不上架、不对外提供服务、不收费。
- 行情来自公开快照，可能有延迟，以交易所/上市公司披露为准。
- 本工具不构成投资建议，也不构成投资咨询。

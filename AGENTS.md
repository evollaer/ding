# 盯盘看板 · Agent 入口

接手本项目前，**先读 `.codebuddy/CODEBUDDY.md`**。那里有完整的工作约定、云端身份、当前进度和踩坑经验。

## 不可违反的约定
1. 只改本地项目目录（当前 macOS：`/Users/evollaer/Desktop/myProject/git/ding`；原 Windows `D:\aMyProject\ding`）。
2. **用户明确说"发版"之前，禁止发布、禁止调用发布工具。**
3. 发版必须复用 appId `wbapp_TT9s7xtkDaiLIlGyROjYCW` 覆盖更新，不能新建。
4. 本地不登录（Auth 仅 HTTPS 发布域名），登录/云读写/大模型只能线上验证。
5. 中文交流；当前 macOS 用 bash + `python3`（原 Windows 用 PowerShell）；涨红跌绿；只做客观信息整理，不给买卖结论。

用户偏好结论优先、结构化输出、事实与观点分离。

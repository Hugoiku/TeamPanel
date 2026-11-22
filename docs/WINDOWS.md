# Windows 适配说明

本文记录 Windows 10/11 下的已知问题、已修复项和边界。  
目标不是宣称“完整 Windows 生产级”，而是让 **Panel + dsh 员工链路**在 Windows 上可跑、可诊断。

## 启动

~~~bat
git clone https://github.com/Hugoiku/TeamPanel.git
cd TeamPanel
node scripts/init-worktree.js --demo
copy .env.example .env
notepad .env
start.cmd
~~~

打开：

~~~text
http://127.0.0.1:7801/live
~~~

`start.cmd` 会加载根目录 `.env`。  
`dsh` 不在 PATH 时：

~~~bat
set DSH_BIN=C:\path\to\dsh.cmd
start.cmd
~~~

## 已修复的 Windows 问题

### 1. pidAlive() 误判活进程

Windows 上 Git 自带的 ps.exe/pgrep.exe 看不到原生进程，原逻辑会把活进程判死，watchdog 立即 requeue 并杀 worker。

已改为：

~~~js
if (process.platform === "win32") return true;
~~~

前提是 process.kill(pid, 0) 已成功。Windows 没有 POSIX 僵尸态，不需要再查 ps。

### 2. 控制台窗口风暴

broker、run-dag、employee-loop、employee.js 的 spawn 统一补：

~~~js
windowsHide: process.platform === "win32"
~~~

broker 顶层包装了 spawn()，默认隐藏子进程窗口。

### 3. Windows 进程树回收

run-dag 的 killTree() 在 Windows 改用：

~~~bat
taskkill /PID <pid> /T /F
~~~

避免只杀直接子进程，遗留 dsh / mcp-server 孤儿。

### 4. 实时 usage 记账

emit("agent.usage") 现在同时更新：

~~~text
caseTokens
WorkItem tokens
per-agent usage
~~~

面板不再需要重启 broker 才看到 token 变化。  
流式增量事件（live:true）不会重复增加 runs。

### 5. need.spec 形状归一化

兼容：

~~~json
{ "items": [...] }
~~~

和旧形态：

~~~json
[ ... ]
~~~

ensureNeedV2() 统一转成 { items: [...] }，DataTask 回填不会因为数组形态找不到 item。

### 6. 最终报告实时登记

/api/report/final 直接写 docx，不走 /api/file。  
现在生成成功后会补发 file.written，面板无需重启即可看到「查看最终报告」。

### 7. Python 调用

broker 的 Python 调用优先：

~~~text
PYTHON 环境变量
→ Windows: python
→ 其它: python3
~~~

避免 Windows 上找不到 python3。

## 仍需注意

### Claude Code Runtime 不在本仓库

反馈中的 scripts/runtimes/claude-core.js、Claude stream-json adapter 属于定制运行时，不在当前开源仓库。  
本仓库原生支持：

~~~text
dsh
openai-compatible
fake
~~~

如果你的 Windows 方案使用 Claude Code 作为员工运行时，需要额外维护 adapter；上游不会假设 Claude 一定存在。

### runtime 默认值

config/desk.json 当前默认：

~~~json
"scheduler": { "agentLoopRuntime": "dsh" }
~~~

没有 dsh 时不会自动切成 Claude。  
使用其它 runtime 时请显式配置：

~~~json
"scheduler": { "agentLoopRuntime": "openai" }
~~~

或传：

~~~bat
node scripts/run-dag.js --loop-runtime openai ...
~~~

### DataWorker 队列

spawnDataWorker 失败现在会写：

~~~text
runtime/data/workers/error.log
~~~

并发出：

~~~text
data.worker.spawn_failed
~~~

但“queued 超时自动重拉”和“启动时补拉 queued”还没做，属于下一阶段。

### 数据指标目录

白银/黄金/COMEX/汇率/实际利率等指标定义属于 case 数据域，不是 Windows 平台问题。  
如果跑贵金属 case，需要先补 config/data/metrics.json 对应 metric，否则 resolver 会返回 draft/no_source。

### 治理层 Bash 限制

Claude Code 的 PreToolUse 对管道、重定向、&&、.. 的限制属于定制 hook，不在 dsh 路径里。  
如果继续用 Claude Code，需要在该 hook 中给出等价 desk 写法，而不是让模型反复试错。

## Word 图表与浏览器

Word 里的 SVG 图依赖浏览器转 PNG。md_to_docx.py 会按顺序查找：

~~~text
CHROME_PATH
Playwright 自带 Chromium
Windows Chrome / Edge
macOS Chrome / Edge
Linux Chrome / Chromium
~~~

Windows 没有显式配置 Chrome 时，会优先找：

~~~text
%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe
%PROGRAMFILES%\Google\Chrome\Application\chrome.exe
%PROGRAMFILES%\Microsoft\Edge\Application\msedge.exe
~~~

如果找不到浏览器：

~~~text
报告仍会生成
但图表会被跳过
JSON 输出会带 warnings
broker 会 emit report.figure_warning
~~~

建议在 Windows 先确认：

~~~bat
where chrome
where msedge
~~~

或设置：

~~~bat
set CHROME_PATH=C:\path\to\chrome.exe
~~~

## Windows 验收

~~~bat
npm run doctor:windows
curl http://127.0.0.1:7801/api/health
curl http://127.0.0.1:7801/api/doctor
node runtime/agents/employee.js --agent macro --case case-demo --task "windows smoke" --dry-run
~~~

`doctor:windows` 会检查：

~~~text
Node
dsh / DSH_BIN
.env
start.cmd
Python（可选）
PID 存活探测
Panel 7801
~~~

它不会读取或回显任何凭据内容。

最低通过标准：

~~~text
Node.js >= 18
dsh 能找到
/api/health = ok
/api/doctor 的 node/dsh/config/vault 通过
dry-run 不弹控制台、不无限 requeue
~~~

## 测试护栏

~~~bash
npm run test:windows
~~~

它会检查：

~~~text
pidAlive Windows 分支
broker spawn windowsHide
run-dag taskkill
employee-loop / employee.js windowsHide
start.cmd / start.sh 加载 .env
~~~

这是静态护栏，不等于 Windows CI。  
真正的 Windows 回归仍需要在 Windows 机器上跑一次 start.cmd + dry-run + 最小 case。

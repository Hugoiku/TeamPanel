# 智能体工作边界审计

日期：2026-12-03
范围：Lead、macro、industry、stock、audit、legal、trader，以及 Tool Gateway、WorkItem、文件写入、数据采集入口。
结论：存在明显交叉；当前边界主要靠提示词和人工纪律，不是确定性权限。

## 1. 结论摘要

| 等级 | 问题 | 影响 |
|---|---|---|
| P0 | Tool Gateway 向全部 Agent 暴露全部工具 | 审计/法务可采数、可建计划/WorkItem/子代理 |
| P0 | 文件写入只校验锁，不校验角色和路径归属 | 任一 Agent 可改任一 research/review/trade 文件 |
| P0 | data.request 不校验 need 归属 | 任一员工可替其他员工补数或改 need |
| P1 | data.request、data.collect、web.site、web.agent 入口重叠 | 同一 URL 产出不同格式；证据级与探索级混用 |
| P1 | 工具入口与 HTTP API 默认值不同 | 同一参数，Agent 得到 taskId，脚本得到同步记录或 needs_source |
| P1 | data.request 输出状态多，员工提示词只覆盖少数 | partial、scope、candidates、budget 可能被误判 |
| P2 | knowledge.search 与 memory.search 重叠 | 两套检索结果可能不一致 |
| P2 | case.snapshot 与 case.view 状态视图重叠 | Agent 与面板对当前阶段判断不同 |
| P2 | 角色产物路径无 ACL | macro/industry/stock 可互相覆盖；audit/legal/trader 可越界 |
| P2 | 计划/WorkItem 无角色校验 | WorkItem 可声明任意产物，由任意 Agent 执行 |

## 2. 证据

- scripts/tool-gateway.js:45：单一 TOOLS 表；catalog() 无角色参数；invoke() 只做 schema、risk、approval、幂等。
- scripts/agent-runtime.js:70：每次运行把完整 catalog 给所有员工。
- runtime/server/broker.js:3119：PUT /api/file 只校验锁、路径、版本；没有 actor/role 校验。
- runtime/server/broker.js:3836：POST /api/need 接受任意 agent；/api/data/request 未校验 need.agent 与调用者。
- runtime/server/broker.js:4564：POST /api/work/create 只校验输出是合法文件路径，不校验角色允许路径。
- scripts/employee-gate.js:75：只校验声明产物存在，不校验产物归属/路径白名单。
- scripts/employee-loop.js:29/47：提示词只列出少数 data 状态；未覆盖 acquisition_partial、scope_mismatch、candidates、budget_exhausted。
- agents/_COMMON.md：包含禁止修改别人产出、唯一写入口等规范，但属于提示词，不是门禁。

## 3. 角色写入边界（建议）

| 角色 | 可写 | 只读 | 不应拥有 |
|---|---|---|---|
| macro | research/macro.md、research/macro.json | 全部 research/evidence | plan/work/spawn/report 写权 |
| industry | research/industry.md、research/industry.json、research/cases/*、reports/sampling.json | 同上 | macro/stock 底稿 |
| stock | research/stock.md、research/stock.json、research/valuation.json 等个股产物 | 同上 | review/trade |
| audit | review/audit.md、review/audit.json | 全部 research、evidence、reports | 数据采集、research/trade 写权 |
| legal | review/legal.md、review/legal.json | 全部 research、reports | 数据采集、research/trade 写权 |
| trader | trade/plan.md、trade/plan.json | research/stock、review/* | research/review 写权 |
| lead | 不写研究底稿；可写汇总、计划、WorkItem | 全部 | 签发、修改员工底稿 |

## 4. 工具边界（建议）

| 工具组 | 允许角色 |
|---|---|
| case.*、knowledge.search、memory.search、data.* 只读 | 全部 |
| data.request、data.collect、web.site、web.agent | macro、industry、stock |
| need.request | 全部，但只能以自己的 agent 身份 |
| plan.create、plan.revise、work.create、employee.spawn | lead |
| report.assemble | lead/system + 人工审批 |
| task.cancel | lead/system + 人工审批 |
| report.freshness、data.source_health、data.preflight | 全部只读 |

## 5. 输入/输出差异矩阵

| 入口/场景 | 输入 | 输出 | 风险 |
|---|---|---|---|
| data.request 经 Tool Gateway | 同参数 | 默认 auto=true、async=true，返回 acquisition_started | 与 HTTP 行为不一致 |
| data.request 经 HTTP | 同参数 | 默认同步，返回 data_job/needs_source/record | 脚本与 Agent 状态机不同 |
| metric 已注册 | metric/range | data_job | 只有一种结果 |
| metric 未知且 auto | need/item | record/candidates/partial/scope_mismatch | 员工需处理多状态 |
| 来源需付费/凭证 | 同参数 | needs_paid_approval/needs_credential | 不应重试 |
| range 多期只拿到 1 期 | range | acquisition_partial | 提示词未覆盖，可能被当成完成 |
| 口径不一致 | item/candidate | acquisition_scope_mismatch | 不写证据，正确 |
| data.collect | metric/source | 同步 job | 与 data.request 重叠 |
| web.site / web.agent | URL | bundle/records，不写 evidence | 与自动采集证据链重叠 |
| need.request 有 spec | indicator | 按 indicatorIds 合并/扩展 | 可能返回已有 need |
| need.request 无 spec | title | 可能重复 | 无指标级去重 |
| case.create 传 name | name | 唯一 hash caseId | 同名可建多个 case |
| case.create 传 case | case | 固定 ID，冲突 409 | 与上者身份规则不同 |
| knowledge.search | query | 知识/证据视图 | 与 memory.search 结果不同 |
| case.snapshot | case | 文件/锁/版本 | 与 CaseView phase/inbox 不同 |

## 6. 建议修复顺序

### P0

1. Tool Gateway 增加 ROLE_TOOLS，由 ctx.actor 推导角色；越权返回 403。
2. PUT /api/file 增加 pathAllowed(actor, rel)；WorkItem outputs 同规则；Lead/系统例外。
3. /api/data/request 校验 need.agent 与 actor；Lead 可代操作但留痕。
4. audit/legal 只读工具集；禁止 data/web 采集工具。

### P1

5. 统一 data.request 默认值与输出 envelope；工具/HTTP 同一 status/kind/data/coverage/budget/next。
6. 合并或废弃 data.collect；web.site/web.agent 明确为探索工具，不写 evidence。
7. plan.*/work.create/employee.spawn/report.assemble 只给 lead/system。
8. 员工提示词覆盖全部 data 状态；未识别状态一律 blocked，不当作 done。

### P2

9. case.snapshot 与 case.view 合并为单一 case.state。
10. need.request 无 spec 时也生成 dedupeKey；限制重复创建。
11. 增加确定性 ACL 测试：
   - audit 调 data.request -> 403
   - audit 写 research/macro.md -> 403
   - industry 写 review/audit.json -> 403
   - trader 写 research/stock.md -> 403
   - lead 写 research/macro.md -> 403
   - 任何员工调 plan.create -> 403

## 7. 已存在的正向边界

- 计划需人工批准。
- task.cancel / report.assemble 高风险审批。
- 文件锁、版本冲突、写入历史。
- Employee Gate 校验 artifact 存在、evidence 存在、done 时 needs/openQuestions 为空。
- WorkItem lease/heartbeat/attempt/watchdog。
- Employee Loop depth<=1、subagent 数量上限。
- need 按 indicatorIds 做子集/超集合并。

这些是有效控制，但不能替代角色/路径 ACL。

# 乡亲办 v2 · 工程交付

按《核心业务逻辑与系统落地设计 V2.1（冻结）》实现的正式工程。

## 目录

```
xqban-v2/
  server/           零依赖 Node 后端（node:sqlite + 原生 http）
    schema.sql      由《工程交付/01-数据模型.sql》同步（冻结 DDL）
    db.js           建表（幂等）、事务
    seed.js         演示种子数据
    api.js          /api/v1 业务实现
    server.js       HTTP 入口，默认 8012
    test/smoke.mjs  端到端冒烟测试（22 项）
  web/              Vue 3 + TS + Pinia + Router（骨架，待联网安装）
```

## 跑后端（已验证）

```bash
node server/server.js          # http://localhost:8012/api/v1
node server/test/smoke.mjs     # 22 项断言
```

| 套件 | 覆盖 | 结果 |
|---|---|---|
| `smoke.mjs` | 工单 6 态、回调幂等、证据核验、医保台账、代买、权限 | **22 / 22** |
| `security.mjs` | 并发接单、幂等体冲突、授权撤销、迟到回调、证据校验、金额整数、mock 一致性 | **13 / 13** |
| `01b-约束自测.py` | 数据库 CHECK 组合 | **7 / 7** |

> 结论口径：**SQLite 演示环境已通过**；MySQL 未验证。

## 跑前端（需联网）

```bash
cd web && pnpm install && pnpm dev
```

> **当前阻塞**：npm registry 不可达（000）；pnpm 11 的离线元数据格式与本地缓存（v1.3）不匹配；npm 离线缺 `@vitejs/plugin-vue`（ENOTCACHED）。
> `web/` 只交付源码，**未安装、未构建、未联调**。
> 恢复方案与页面验收用例见 `docs/P0-验收用例.md`。

## 已验证的业务约束

| 约束 | 验证方式 |
|---|---|
| mock 结果不能办结 | DB CHECK + 接口 422（测试用例覆盖） |
| 办结必须有已核验证据 | 接口 422 + DB CHECK |
| 状态流转只能按规则 | 409 冲突（重复接单、越级提交） |
| 外部回调幂等 | 同 key 返回首次结果 |
| 职工医保 → na，不写缴费成功 | 测试断言 businessConclusion=na |
| 户汇总四项之和 = 总人数 | summary 接口 sumOk |
| 未授权/未登录拒绝 | 401 / 403 |
| 代买签收必须照片、结算必须金额平衡 | 422 |

## MySQL 注意

DDL 在 SQLite 上自测通过，**不代表 MySQL 通过**。迁移时需复核：

1. `CHECK` 在 MySQL 8.0.16+ 才真正生效，低版本会静默忽略；
2. 布尔用 `TINYINT(1)`，时间用 `BIGINT` 或 `DATETIME(3)` 统一；
3. 事务隔离级别与并发拦截（重复接单需 `SELECT ... FOR UPDATE` 或唯一索引兜底）；
4. 触发器不用于业务规则，规则放在服务层 + 约束双保险。

## 尚未实现

- 政策库版本管理与送达确认
- 督办看板与镇级协同
- 真实方言 ASR（P1，接口已留）
- 前端页面（骨架已给，未安装）

## 2026-11-01 修复记录（外部修复文件已合入）

已替换：server/api.js、web/src/views/Purchase.vue（原文件备份为 *.bak）。

### 修复内容

| 问题 | 修法 |
|---|---|
| 建单 404「关联工单不存在」 | 建单前校验工单存在、事项含「代买/代送」、状态非 done/terminated |
| 路径出现 orders//items | 前端在未建单时禁用全部操作按钮，后端对空 ID 直接 422 |
| 同工单重复建单 | 返回 409 并提示先查询恢复 |
| 商品数量/单价非法 | 必须是正整数分，Number.isSafeInteger 校验 |
| 报价/确认/支付/签收乱序 | 按状态机严格校验（quoting → confirmed → signed → settled） |
| 签收证据不属于本工单 | 证据必须 	ype=service_photo 且 order_no 与代买单一致 |

### 验证结果

| 项 | 结果 |
|---|---|
| 
ode server/test/run.mjs（独立库、独立端口） | smoke 22/22 · security 13/13 |
| 
ode server/test/purchase-flow.mjs | 11/11（建单→加商品→报价→家属确认→支付→签收→结算→复查→重复建单拦截） |
| ite build | 通过 |
| 页面联调 | /purchase 正常渲染，下拉可选工单，未建单时按钮全禁用 |

### 测试隔离

测试现在跑在独立库（	est-<pid>.db）与 8013 端口，跑完自动清理，**不会再往演示库写入 X / ??? 之类的脏数据**。

### 仍需注意

- 证据接口只登记 ileRef，**不接收真实文件**；签收是"演示凭据"，不能当真实照片凭证。
- 报价/支付用代办员，确认用家属，结算用村委——不同角色需分别登录。
## 2026-11-01 安全修复（P0）

按审查结论修复三项 P0：

| 问题 | 修复 |
|---|---|
| Token 可伪造（xqb.<userId>） | 改为 **HMAC-SHA256 签名令牌**（ase64url(payload).base64url(sig)，含 uid/role/exp，默认 8 小时）；伪造或篡改签名一律 401 |
| 工单无对象级授权 | isibleOrders() + ssertOrderAccess()：老人只看本人、家属只看已授权、代办员只看派给自己或待受理、村委看全村 |
| 模拟结果可伪装官方 | 回调只能写 mock；official 必须带 X-Adapter-Key（默认禁用）。办结时来源由服务端推导，无官方回调记录不得记 official |

附带修复：pp_user.elder_id 关联老人档案（老库自动 ALTER），老人端工单列表不再为空。

### 回归结果

| 套件 | 项数 | 结果 |
|---|---|---|
| smoke.mjs | 22 | PASS |
| security.mjs | 20（新增 7 项：伪造令牌/篡改签名/老人越权/家属越权/官方伪装×2/老人列表非空） | PASS |

实测：

`
伪造令牌 xqb.U1003           → 401
篡改签名                      → 401
老人列表只含本人工单且非空      → 共 10 条
无适配器密钥不能声明官方结果    → 403
无官方回调记录不能按 official 办结 → 403
`

备份位于 ackups/（改造前的 xqban.db、pi.js、server.js）。

### 仍存在的风险（未修）

1. 无密码登录（演示账号任意手机号即登录），正式版需接短信/微信授权；
2. 令牌存 localStorage，XSS 可窃取，建议改 HttpOnly Cookie；
3. 无频率限制与登录锁定；
4. 证据只登记 ileRef，不校验真实文件内容；
5. 原版 xqban-demo/js/api.js 在后端失败时会**静默回退 Mock**，需按审查建议改为"仅网络错误回退且标注本地模拟"。
## 2026-11-01 原版适配层（第一批）

原版 xqban-demo 的**工单业务**已接入 V2.1（orderCreate / orderList），其余功能仍走演示后端。

- 三种模式：eal / mock / mixed（默认），切换见 localStorage['xqban.mode']
- 真实业务失败**不再回退 Mock**，页面明确提示"工单未创建"
- 演示身份单独登录 V2.1，不复用原版模拟 token
- 顶栏徽标显示数据来源：真实业务 · V2.1 / 演示后端 / 本地模拟

验收：
ode xqban-demo/test/adapter.test.mjs → 10/10。
详见 xqban-demo/适配层改造说明.md。
## 2026-11-01 V2.2 第一批：身份与联络基线

| 能力 | 状态 |
|---|---|
| 密码登录（scrypt 加盐、5 次锁 10 分钟） | ✅ |
| 6 位短信验证码（哈希存储、5 分钟、用后作废、5 次上限） | ✅ |
| 仅手机号登录 | ⚠️ 仅在 XQB_DEMO_LOGIN=1 时可用，响应带 demo:true |
| 角色不可冒用（令牌角色取自数据库，whoami 返回 elderId） | ✅ |
| 非老人端移除「切回老人本人」按钮 | ✅ |
| 联系人 / 值班 / 会话 / 紧急事件 / 通知 数据模型（7 张表） | ✅ 建表，未接路由 |
| 联系人调度、值班匹配、接警升级 | ⛔ 下一批 |

测试：
ode server/test/run.mjs → smoke 22 + security 20 + auth 11 = **53 项通过**。
详见 docs/V2.2-身份与联络基线.md。

> 演示账号密码统一 xqban@2026；启动演示需 XQB_DEMO_LOGIN=1（正式环境不要开）。
## 2026-11-01 V2.2 第二批：安全补丁 + 联系人调度

| 项 | 状态 |
|---|---|
| 老人不能为他人建单（强制本人 elderId） | ✅ |
| 无短信网关时 503，不谎称已发送 | ✅ |
| 代买订单对象级授权 | ✅ |
| 医护只看派给自己的工单 | ✅ |
| 联系人匹配（家属/值班村医/值班村委/120 热线） | ✅ |
| 会话邀请（calling ≠ 接通）、接听/拒接/结束 | ✅ |
| 紧急事件：并行通知、接警确认、升级 | ✅ |
| 真实音视频 / 短信网关 | ⛔ 未接入，接口返回 
ot_configured |

测试：
ode server/test/run.mjs → 22 + 20 + 11 + 21 = **74 项通过**。
启动：双击 start-v2.bat（演示模式），或 
ode server/server.js（需自行设 XQB_DEMO_LOGIN=1 才能手机号直登）。
## 2026-11-01 V2.2 第三批：六入口闭环

- 修正两处测试缺陷（恒真断言、只验目标不验送达）
- 新增：未接 /calls/:id/missed、候诊三接口、紧急回访、通知列表与重发
- 原版六入口接入真实联系人匹配；政策播报不发起通话；紧急保留 120 直拨
- 新表：consultation_queue

测试：smoke 22 + security 20 + auth 11 + dispatch 25 + batch3 23 + 原版 adapter 10 + entries 14 = **125 项通过**。
详见 docs/V2.2-第三批-六入口闭环.md。
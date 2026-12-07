# R16.3.3.1 数据结构与接口审计

## 一、后端已有接口（可直接复用）

| 方法 | 路径 | 允许角色 |
|---|---|---|
| GET | `/api/v1/audit/access` | village, town |
| GET | `/api/v1/evidence/:id` | village, agent, family, elder |
| GET | `/api/v1/evidence/:id/file` | elder, family, village, agent, doctor, nurse, town |
| GET | `/api/v1/insurance/households` | village, agent, town |
| GET | `/api/v1/insurance/households/:id/summary` | village, agent, town |
| GET | `/api/v1/orders/:no/audit` | elder, family, village, agent, town |
| GET | `/api/v1/orders/:no/audit.csv` | village, town |
| GET | `/api/v1/orders/:no/checklist` | elder, family, village, agent, town |
| GET | `/api/v1/orders/:no/receipts` | elder, family, village, agent, town |
| GET | `/api/v1/retention/scan` | village, town |
| POST | `/api/v1/admin/rewrap` | village, town |
| POST | `/api/v1/consult/appointments/:no/complete` | doctor, nurse |
| POST | `/api/v1/evidence` | village, agent, family |
| POST | `/api/v1/evidence/:id/hold` | village, town |
| POST | `/api/v1/evidence/:id/release` | village, town |
| POST | `/api/v1/evidence/:id/verify` | village |
| POST | `/api/v1/evidence/upload` | elder, family, village, agent |
| POST | `/api/v1/insurance/households/import` | village |
| POST | `/api/v1/insurance/records/:id/verify` | village, agent |
| POST | `/api/v1/orders/:no/complete` | village, agent |
| POST | `/api/v1/orders/:no/materials-complete` | village, agent |
| POST | `/api/v1/orders/:no/receipts` | village, agent |
| POST | `/api/v1/orders/:no/transfer` | village, agent |
| POST | `/api/v1/receipts/:id/verify` | village, town |

共 24 个相关接口。

## 二、原版基座（app.work.js）能力检查

| 能力 | 基座是否已有实现代码 |
|---|---|
| 材料上传 | 是 |
| 人工核验 | 是 |
| 回执登记 | 是 |
| 办结 | 是 |
| 审计流水 | 否（需迁移） |
| 进度页 | 是 |

## 三、迁移判断

- **材料上传**：基座已有骨架，迁移时补齐业务调用
- **人工核验**：基座已有骨架，迁移时补齐业务调用
- **回执登记**：基座已有骨架，迁移时补齐业务调用
- **办结**：基座已有骨架，迁移时补齐业务调用
- **审计流水**：基座无实现，需从当前 app.js 移植整块 UI + 事件
- **进度页**：基座已有骨架，迁移时补齐业务调用

## 四、迁移方式（冻结）

1. 以 `app.base.js` 为基座建分支，不改运行版；
2. 每个能力一组提交：UI 区块 → 事件 → 接口调用 → 测试；
3. 118 个原版事件必须保持可用（静态回归：`data-act` 与 `case` 分支一一对应）；
4. 每次提交前跑 `node --check` 与 `no-undef` 自检。
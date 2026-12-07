# 乡亲办 · REST API 契约（v2.1）

## 0. 通用约定

- Base：`/api/v1`
- 认证：`Authorization: Bearer <token>`；服务端每次校验 **角色 + 具体老人 + scope + 有效期 + 撤销状态**
- 响应包：

```json
{ "code": 0, "message": "ok", "data": {}, "traceId": "..." }
```

- 错误码：`400` 参数错 / `401` 未登录 / `403` 无权限或授权失效 / `404` 不存在 / `409` 状态冲突 / `422` 业务校验失败 / `429` 频率限制 / `500` 服务端错
- **幂等**：所有写操作接受 `Idempotency-Key` 头；重复请求返回首次结果（`external_request_log.idempotency_key` 唯一索引保证）
- **模拟标识**：任何涉及外部的响应必须带 `resultSource`，取值 `mock | manual | official`；`mock` 时 `data.demo = true`
- 时间：毫秒时间戳；金额：**分**（整数）

---

## 1. 工单

### POST /orders 发起诉求
```json
{
  "elderId": "SQ1001",
  "itemCode": "MED_INS_ENROLL",
  "source": "voice",
  "rawText": "我这医保咋整着呢？",
  "asrConfidence": 0.91
}
```
```json
{ "code": 0, "data": { "orderNo": "XQB20261030001", "platformState": "pending_accept" } }
```
错误：`422` 老人不存在 / 事项未开放。

### POST /orders/{no}/accept 接单
```json
{ "assigneeId": "U1002", "assigneeName": "刘小军" }
```
返回 `platformState: "processing"`。冲突：`409` 已被他人接单。

### POST /orders/{no}/need-materials 转待补材料
```json
{ "missing": ["身份证复印件", "参保凭证"] }
```
返回 `platformState: "need_materials"`，同时生成 `order_event(return)`。

### POST /orders/{no}/submit-external 提交外部（模拟）
```json
{ "adapter": "insurance", "payloadRef": "EV-1024" }
```
```json
{ "code": 0, "data": {
  "platformState": "awaiting_external",
  "businessConclusion": "pending",
  "resultSource": "mock",
  "demo": true,
  "requestLogId": "EXT-7781"
} }
```

### POST /orders/{no}/external-callback 外部结果回调（幂等）
```json
{
  "idempotencyKey": "ins-2026-0001",
  "conclusion": "success",
  "resultSource": "mock",
  "receiptRef": "EV-1030"
}
```
校验：`success` 且 `resultSource=mock` → 允许写 `pending`，**不允许**把页面写成"业务已办结"；返回 `demo: true`。

### POST /orders/{no}/complete 办结
```json
{ "businessConclusion": "na", "resultSource": "manual", "evidenceId": "EV-1031", "closedScope": "this_round", "closeReasonCode": "EMPLOYEE_INSURED" }
```
`422` 场景：无已核验证据；`success` 且 `resultSource=mock`。

### POST /orders/{no}/terminate 终止
```json
{ "reasonCode": "REFUSED", "note": "老人明确表示不办" }
```

### GET /orders/{no} 详情
返回三层状态 + `events[]` + `evidence[]` + `timeline[]`。

---

## 2. 医保参保核对台账

### POST /insurance/households/import 名单导入（授权+脱敏）
```json
{ "year": 2027, "sourceOrg": "宝塔区医保局", "authorizationRef": "AUTH-2026-11", "fileRef": "F-889", "count": 195 }
```
```json
{ "code": 0, "data": { "imported": 195, "households": 182, "resultSource": "mock", "note": "名单已导入（演示），未接入官方接口" } }
```
**禁止**返回"已同步医保系统"。

### GET /insurance/households?year=2027&group=二组
户汇总列表，含 `memberTotal / verifiedCnt / paidCnt / noNeedCnt / openCnt`。

### POST /insurance/records/{id}/verify 逐人核实
```json
{
  "insureType": "employee",
  "verifyMethod": "door",
  "conclusionCode": "employee_insured",
  "closedScope": "this_round",
  "evidenceId": "EV-1031",
  "note": "已参加职工医保，无需重复参保"
}
```
返回：`{ platformState: "done", businessConclusion: "na", resultSource: "manual", ledgerConclusion: "closed" }`

### POST /insurance/records/{id}/close 销号
要求 `closeReasonCode` + `evidenceId`；`unreachable` 拒绝销号（`422`）。

### GET /insurance/households/{id}/summary 校验
返回四项之和校验：`{ sumOk: true, memberTotal: 12, verified: 9, paid: 6, noNeed: 2, open: 1 }`

---

## 3. 代买代送

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/purchase/orders` | 建单（关联 `service_order`） |
| POST | `/purchase/orders/{id}/items` | 加商品行（名称/数量/单价；药品 `needPrescription=true` 需处方证据） |
| POST | `/purchase/orders/{id}/quote` | 出报价 `{ amount, by }` |
| POST | `/purchase/orders/{id}/confirm` | 老人/家属确认报价 |
| POST | `/purchase/orders/{id}/pay` | 支付/垫付 `{ kind: "pay", amount, method, payer }` |
| POST | `/purchase/orders/{id}/deliver` | 配送 |
| POST | `/purchase/orders/{id}/sign` | 签收 `{ evidenceId }`（必须照片） |
| POST | `/purchase/orders/{id}/settle` | 结算；校验差额与纠纷 |
| POST | `/purchase/orders/{id}/refund` | 退款/补差 `{ kind: "refund"|"supplement", amount }` |

`settle` 校验：`sum(pay) - sum(refund) + sum(supplement) === quoteAmount` 且 `dispute != 'opened'`。

---

## 4. 授权与审计

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/authorizations` | 家属授权（scope、有效期） |
| DELETE | `/authorizations/{id}` | 撤销（即时生效） |
| GET | `/authorizations?elderId=` | 查询 |
| GET | `/audit/access?elderId=` | 访问审计（村委/镇级可见） |

访问健康字段时中间件校验：`status=active` 且 `valid_to > now` 且 `scope` 含 `view_health`，否则 `403` + 写 `access_audit`。

---

## 5. AI 识别与人工复核

### POST /ai/asr
```json
{ "audioRef": "A-9012", "dialect": "延安话" }
```
```json
{ "code": 0, "data": { "text": "我这医保咋整着呢", "confidence": 0.78, "model": "yanan-asr-v1.2", "needConfirm": true } }
```

### POST /ai/intent
```json
{ "text": "我这医保咋整着呢", "elderId": "SQ1001" }
```
```json
{ "code": 0, "data": {
  "candidates": [
    { "intent": "MED_INS_ENROLL", "score": 0.62 },
    { "intent": "MED_INS_REIMBURSE", "score": 0.21 }
  ],
  "accepted": false,
  "needHuman": true
} }
```

### POST /ai/intent/confirm 人工修正
```json
{ "recordId": "AI-551", "intent": "MED_INS_ENROLL", "correctedBy": "U1002" }
```

**规则**：`confidence < asr_conf_low(0.60)` → `needConfirm=true` 且前端必须出现文字输入；`accepted=false` 时不得自动建单。

---

## 6. 政策

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/policies?region=&item=` | 只返回 `published` 且在有效期内的 |
| GET | `/policies/{id}` | 详情 + 版本历史 |
| POST | `/policies/{id}/deliver` | 记录送达（push/voice/visit） |
| POST | `/policy/sync` | 同步（`resultSource: mock`，页面标"模拟同步"） |

---

## 7. 接口必须带的三样东西（缺一为缺陷）

1. 写操作：`Idempotency-Key` 支持
2. 外部相关：`resultSource` + `demo` 标识
3. 状态变更：服务端返回 `statusLogId`，前端展示时间轴

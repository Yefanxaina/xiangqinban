# 页面入口依赖清单 v2（R16.3.2.5.1/5.2）

| 类型 | 数量 |
|---|---|
| unknown | 16 |
| flow | 9 |
| param | 9 |
| role-home | 4 |
| direct | 4 |

| 页面 | 类型 | 参数表达式 | 表达式类型 | 允许角色 |
|---|---|---|---|---|
| `about` | unknown | — | — | family,doctor,nurse,village |
| `call` | flow | — | — | doctor,nurse |
| `catalog` | param | category: CATEGORY_OF_ENTRY[svc] (unknown) | — | family,village |
| `certFace` | flow | — | — | — |
| `certIdentity` | flow | — | — | — |
| `certResult` | param | replace: true (identifier) | — | — |
| `certSubmit` | param | replace: true (identifier) | — | — |
| `check` | unknown | — | — | — |
| `contact` | unknown | — | — | — |
| `family` | unknown | — | — | — |
| `familyHome` | role-home | — | — | family |
| `familyMe` | unknown | — | — | family |
| `familyOrders` | unknown | — | — | family |
| `forgot` | direct | — | — | — |
| `help` | unknown | — | — | family,doctor,nurse,village |
| `home` | role-home | — | — | elder |
| `itemDetail` | param | code: t.dataset.code (member) | — | family,village |
| `login` | flow | — | — | — |
| `me` | unknown | — | — | — |
| `orderDetail` | param | no: t.dataset.no (member) | — | family,village |
| `orders` | direct | — | — | — |
| `pick` | param | kind: svc (identifier)<br>mode: 'v2' (literal) | — | — |
| `policyDetail` | param | id: t.dataset.id (member) | — | — |
| `policyList` | flow | — | — | — |
| `profile` | unknown | — | — | — |
| `progress` | param | no: created.orderNo (member) | — | family,village |
| `register` | direct | — | — | — |
| `rescue` | flow | — | — | — |
| `services` | unknown | — | — | — |
| `settings` | unknown | — | — | — |
| `sign` | unknown | — | — | — |
| `staffHome` | role-home | — | — | doctor,nurse |
| `staffMe` | unknown | — | — | doctor,nurse,village |
| `staffTasks` | direct | — | — | doctor,nurse |
| `task` | param | id: t.dataset.id (member) | — | — |
| `taskResult` | flow | — | — | — |
| `tasks` | unknown | — | — | — |
| `tutorial` | unknown | — | — | — |
| `villageHome` | role-home | — | — | village |
| `villageOrders` | unknown | — | — | village |
| `voice` | flow | — | — | — |
| `voiceNav` | flow | — | — | — |
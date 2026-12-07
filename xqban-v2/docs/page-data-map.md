# 页面与接口/数据映射

| 页面 | 角色 | 调用接口 | 跳转 | 数据源 |
|---|---|---|---|---|
| `about` | family | — | — | static |
| `call` | doctor | — | — | static |
| `catalog` | family | — | — | static |
| `certFace` | elder | — | — | static |
| `certIdentity` | elder | — | — | static |
| `certResult` | family | — | — | static |
| `certSubmit` | elder | — | — | static |
| `check` | elder | — | — | static |
| `contact` | village | — | — | demo(D/MOCK) |
| `family` | family | — | contact | static |
| `familyHome` | family | — | certIdentity | static |
| `familyMe` | family | — | about, help | static |
| `familyOrders` | family | — | orderDetail | static |
| `forgot` | elder | — | login | static |
| `help` | family | — | — | static |
| `home` | elder | — | rescue | static |
| `itemDetail` | family | — | — | static |
| `login` | elder | — | forgot, register | demo(D/MOCK) |
| `me` | family | — | about, certIdentity, check, family, help, orders, policyList, profile, settings, tutorial | demo(D/MOCK) |
| `orderDetail` | family | — | — | static |
| `orders` | elder | — | — | static |
| `pick` | family | — | — | static |
| `policyDetail` | village | — | — | demo(D/MOCK) |
| `policyList` | elder | — | — | demo(D/MOCK) |
| `profile` | nurse | — | — | static |
| `progress` | family | — | — | static |
| `register` | elder | — | login | static |
| `rescue` | family | — | — | static |
| `services` | doctor | — | policyList | static |
| `settings` | elder | — | — | static |
| `sign` | family | — | — | static |
| `staffHome` | doctor | — | — | static |
| `staffMe` | doctor | — | about, help | static |
| `staffTasks` | doctor | — | — | static |
| `task` | village | — | certIdentity | demo(D/MOCK) |
| `taskResult` | elder | — | — | static |
| `tasks` | village | — | — | demo(D/MOCK) |
| `tutorial` | elder | — | — | static |
| `villageHome` | village | — | policyList, posts, tasks | demo(D/MOCK) |
| `villageOrders` | village | — | orderDetail | static |
| `voice` | elder | — | — | demo(D/MOCK) |
| `voiceNav` | elder | — | — | static |
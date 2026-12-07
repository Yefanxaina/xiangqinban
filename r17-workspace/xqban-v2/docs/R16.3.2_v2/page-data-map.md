# 页面 → 接口 → 数据源

| 页面 | 角色 | 接口 | 数据源 |
|---|---|---|---|
| `about` | shared(doctor,elder,family,nurse,village) | — | static |
| `call` | shared(doctor,elder,nurse) | — | static |
| `catalog` | shared(elder,family,village) | catalog, getV2Token | api |
| `certFace` | elder | call | api |
| `certIdentity` | elder | — | static |
| `certResult` | elder | — | static |
| `certSubmit` | elder | call | api |
| `check` | elder | call, catalogItem, clearToken, endCall, familyContacts, getV2Token, loginV2, probe, queueConsult, resolveContacts, setToken, startCall, submitItem, transferOrder | api+demo |
| `contact` | shared | — | demo |
| `family` | elder | — | static |
| `familyHome` | family | — | static |
| `familyMe` | family | — | static |
| `familyOrders` | family | — | static |
| `forgot` | shared | — | static |
| `help` | shared(doctor,elder,family,nurse,village) | — | static |
| `home` | elder | — | static |
| `itemDetail` | shared(elder,family,village) | catalogItem | api |
| `login` | shared | — | demo |
| `me` | elder | — | demo |
| `orderDetail` | shared(elder,family,village) | — | static |
| `orders` | elder | — | static |
| `pick` | shared | — | static |
| `policyDetail` | elder | — | demo |
| `policyList` | elder | — | demo |
| `profile` | elder | — | static |
| `progress` | shared(elder,family,village) | checklist, orderProgress | api |
| `register` | shared | — | static |
| `rescue` | shared | createEmergency, getV2Token | api |
| `services` | elder | — | static |
| `settings` | elder | — | static |
| `sign` | shared | — | static |
| `staffHome` | shared(doctor,nurse) | — | static |
| `staffMe` | shared(doctor,nurse,village) | call | api |
| `staffTasks` | shared(doctor,nurse) | — | static |
| `task` | elder | — | demo |
| `taskResult` | elder | — | static |
| `tasks` | elder | — | demo |
| `tutorial` | elder | — | static |
| `villageHome` | village | — | demo |
| `villageOrders` | village | — | static |
| `voice` | elder | call | api+demo |
| `voiceNav` | elder | — | static |
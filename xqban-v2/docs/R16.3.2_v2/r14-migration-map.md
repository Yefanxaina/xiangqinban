# R14 → 原版 移植映射

| 能力 | 原版页面 | 当前实现 | 移植方式 |
|---|---|---|---|
| 官方回执 | progress | 06 区块 | 保留页面+移植区块 |
| 人工核验 | progress | verify-receipt | 增量移植 |
| 办结 | progress | close-order | 增量移植 |
| 审计流水 | progress | 08 区块 | 增量移植 |
| CSV 导出 | progress | export-audit | 增量移植 |
| 远程问诊 | catalog/itemDetail | PAGES.consult | 保留状态机 |
| 真实工单 | orders | MOUNT.orders | 替换数据源 |
| 导航修复 | 全局 | __xqbanTab/goBack | 合并到基座 |
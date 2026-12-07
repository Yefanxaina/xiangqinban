const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('D:/123/xqban-v2/server/data/xqban.db', { readOnly: true });
const cte = `WITH pension AS (
  SELECT o.*, (SELECT actor_id FROM status_log l WHERE l.order_no=o.no AND l.to_state='pending_accept' ORDER BY l.at LIMIT 1) AS creator,
    EXISTS(SELECT 1 FROM idem_key i WHERE i.route='/api/v1/orders' AND CASE WHEN json_valid(i.response) THEN json_extract(i.response,'$.data.orderNo')=o.no ELSE 0 END) AS keyed
  FROM service_order o WHERE item_code IN ('SOCIAL_CERT','DEMO_CERT','SS_PENSION_CERT')
)`.replaceAll('\\`','`');
console.log(db.prepare(cte + " SELECT item_code,platform_state,COUNT(*) AS count,SUM(keyed) AS withReplayKey FROM pension GROUP BY item_code,platform_state").all());
console.log(db.prepare(cte + ", prev AS (SELECT *,LAG(created_at) OVER(PARTITION BY elder_id,item_code,creator,source,application_data ORDER BY created_at,no) AS last FROM pension WHERE creator IS NOT NULL) SELECT item_code,COUNT(*) AS near60Seconds FROM prev WHERE created_at-last<=60000 GROUP BY item_code").all());
console.log(db.prepare('SELECT COUNT(*) AS encrypted FROM evidence WHERE enc_alg IS NOT NULL').get());

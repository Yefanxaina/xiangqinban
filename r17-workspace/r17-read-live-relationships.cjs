'use strict';
const { DatabaseSync } = require('node:sqlite');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const db = new DatabaseSync('D:/123/xqban-v2/server/data/xqban.db',{readOnly:true});
const all = sql => db.prepare(sql).all();
const users = all('SELECT id,name,role,org,village,elder_id AS elderId,status FROM app_user ORDER BY role,id');
const elders = all('SELECT id,name,village FROM elder ORDER BY id');
const contacts = all('SELECT elder_id AS elderId,user_id AS userId,name,relation,verified FROM contact_relation ORDER BY elder_id,id');
const grants = all(`SELECT a.id,a.elder_id AS elderId,a.user_id AS userId,a.status,a.valid_from AS validFrom,a.valid_to AS validTo,
  (SELECT group_concat(scope_code) FROM family_authorization_scope s WHERE s.auth_id=a.id) AS scopes
  FROM family_authorization a ORDER BY a.elder_id,a.user_id`);
const canReadTeams = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='care_team'").get());
const teams = canReadTeams ? all('SELECT elder_id AS elderId,staff_id AS userId,service_role AS responsibility,status FROM care_team') : null;
const report = { explanation:'原演示数据库只读盘点，未纳入 R17 独立预览的新增测试账号',users,elders,contacts,grants,teams,
  elderFilesWithoutAccount:elders.filter(e=>!users.some(u=>u.elderId===e.id)).map(e=>e.id),
  verifiedContactsWithoutAccount:contacts.filter(c=>c.verified && !c.userId).map(c=>({elderId:c.elderId,relation:c.relation})),
};
writeFileSync(join(__dirname,'artifacts','R17-原演示库人员关系.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({users:users.length,elders:elders.length,contacts:contacts.length,grants:grants.length,teams:canReadTeams}));
db.close();

'use strict';
const fs = require('fs');
const path = require('path');
const demo = fs.readFileSync(path.join(__dirname, 'xqban-demo/js/app.js'), 'utf8');
const workPath = path.join(__dirname, 'xqban-v2/app.work.js');
let work = fs.readFileSync(workPath, 'utf8');

function extract(src, startRe, endRe) {
  const s = src.search(startRe);
  if (s < 0) throw new Error('start missing: ' + startRe);
  const e = src.slice(s).search(endRe);
  if (e < 0) throw new Error('end missing: ' + endRe);
  return { s, e: s + e, text: src.slice(s, s + e) };
}

const demoBlock = extract(demo, /  const villageCategories = /, /\n  \/\/ ---------------- 语音 \/ 打字 ----------------/);
const workBlock = extract(work, /  const villageCategories = /, /\n  \/\/ ---------------- 语音 \/ 打字 ----------------/);
work = work.slice(0, workBlock.s) + demoBlock.text + work.slice(workBlock.e);

work = work.replace(
  /village: \['villageHome', 'villageOrders', 'villageResidents', 'villageServices', 'villageMe', 'villageAccessibility',\n      'residentDetail', 'staffMe', 'staffSchedule', 'orderDetail', 'catalog', 'itemDetail', 'itemApply',\n      'progress', 'help', 'about', 'consultList', 'consultDetail'\],/,
  `village: ['villageHome', 'villageOrders', 'villageResidents', 'villageServices', 'villageMe', 'villageAccessibility',
      'residentDetail', 'accountSecurity', 'staffMe', 'staffSchedule', 'orderDetail', 'catalog', 'itemDetail', 'itemApply',
      'progress', 'help', 'about', 'consultList', 'consultDetail', 'villageSoon'],`
);

if (!work.includes("ROLE_PAGES.village.push('villageEmergency'")) {
  work = work.replace(
    /for \(const role of \['family','doctor','nurse','village'\]\) ROLE_PAGES\[role\]\.push\('emergencyDetail', 'workMessages'\);/,
    `for (const role of ['family','doctor','nurse','village']) ROLE_PAGES[role].push('emergencyDetail', 'workMessages');
  ROLE_PAGES.village.push('villageEmergency', 'materialReview', 'receiptRegister', 'villageAudit', 'consultReschedule');`
  );
}

work = work.replace(
  /if \(S\.role === 'village'\) parent = \(\{[\s\S]*?\}\)\[route\.name\] \|\| parent;/,
  `if (S.role === 'village') parent = ({
      catalog: 'villageServices', staffSchedule: 'villageMe', villageAccessibility: 'villageMe',
      help: 'villageMe', about: 'villageMe', accountSecurity: 'villageMe', villageSoon: 'villageServices',
      residentDetail: 'villageResidents', workMessages: 'villageMe',
      emergencyDetail: 'villageEmergency', villageEmergency: 'villageHome', materialReview: 'orderDetail',
      receiptRegister: 'orderDetail', villageAudit: 'orderDetail', consultReschedule: 'consultDetail',
    })[route.name] || parent;`
);

if (!work.includes('accountSecurity:')) {
  work = work.replace(
    /villageAudit: '办理记录', workMessages: '消息与通知', consultReschedule: '协调改约',/,
    `villageAudit: '办理记录', workMessages: '消息与通知', consultReschedule: '协调改约',
    accountSecurity: '账号与安全', villageSoon: '功能筹备中',`
  );
}

if (!work.includes('const villageSoonTitles')) {
  work = work.replace(
    /\/\/ ---------------- 页面骨架 ----------------\n  const NAV_TITLE = \{/,
    `// ---------------- 页面骨架 ----------------\n  const villageSoonTitles = { care: '重点关怀', policy: '政策通知', medicalVerify: '医保核对销号', agency: '村民代办' };\n  const NAV_TITLE = {`
  );
}

work = work.replace(
  /const title = \(route\.name === 'voice' && voiceState\.mode === 'text'\) \? '打字办事' : \(NAV_TITLE\[route\.name\] \|\| '乡亲办'\);/,
  `const title = (route.name === 'voice' && voiceState.mode === 'text') ? '打字办事'
      : (route.name === 'villageSoon' ? (villageSoonTitles[route.params.feature] || NAV_TITLE.villageSoon)
        : (NAV_TITLE[route.name] || '乡亲办'));`
);

// Copy emergency/workMessages/villageEmergency if present in demo but thin in work
const demoEmg = extract(demo, /  const emergencyStates = /, /\n  const cnDate = /);
if (work.includes('const emergencyStates =')) {
  const workEmg = extract(work, /  const emergencyStates = /, /\n  const cnDate = /);
  work = work.slice(0, workEmg.s) + demoEmg.text + work.slice(workEmg.e);
} else {
  const anchor = work.indexOf('  const cnDate = ');
  work = work.slice(0, anchor) + demoEmg.text + '\n' + work.slice(anchor);
}

fs.writeFileSync(workPath, work);
console.log('synced app.work.js bytes=', work.length);
console.log('has accountSecurity=', work.includes('PAGES.accountSecurity'));
console.log('has villageSoon=', work.includes('PAGES.villageSoon'));
console.log('has villageEmergency=', work.includes('PAGES.villageEmergency'));

'use strict';
const fs = require('fs');
const path = require('path');
const demo = fs.readFileSync(path.join(__dirname, 'xqban-demo/js/app.js'), 'utf8');
const workPath = path.join(__dirname, 'xqban-v2/app.work.js');
let work = fs.readFileSync(workPath, 'utf8');

function extract(src, startMark, endMark) {
  const s = src.indexOf(startMark);
  if (s < 0) throw new Error('start missing: ' + JSON.stringify(startMark));
  const e = src.indexOf(endMark, s + startMark.length);
  if (e < 0) throw new Error('end missing: ' + JSON.stringify(endMark));
  return { s, e, text: src.slice(s, e) };
}

function replaceBlock(startMark, endMark) {
  const from = extract(demo, startMark, endMark);
  const to = extract(work, startMark, endMark);
  work = work.slice(0, to.s) + from.text + work.slice(to.e);
}

work = work.replace(
  />\$\{\['字', '大字', '特大'\]\[S\.fs \|\| 0\]\}<\/button>/,
  ">${['字', '大', '特'][S.fs || 0]}</button>"
);
if (!work.includes('workbench-ui')) {
  work = work.replace(
    "$('#phone').classList.toggle('village-ui', S.role === 'village' && !auth);",
    "$('#phone').classList.toggle('village-ui', S.role === 'village' && !auth);\r\n    $('#phone').classList.toggle('workbench-ui', ['family', 'doctor', 'nurse'].includes(S.role) && !auth);"
  );
}
work = work.replace(
  /nurse: \[\r?\n\s*\['nurseHome', '[^']+', ICON\.[a-z]+\],\r?\n\s*\['staffMe', '我的', ICON\.me\],\r?\n\s*\],/,
  "nurse: [\r\n      ['nurseHome', '工作台', ICON.grid],\r\n      ['medication', '用药', ICON.list],\r\n      ['staffMe', '我的', ICON.me],\r\n    ],"
);

replaceBlock(
  '  // ---------------- 家属端 ----------------\r\n  PAGES.familyHome = ',
  '\r\n  const villageCategories = '
);
replaceBlock(
  '  function consultQueue(mode) {',
  '\r\n  PAGES.avatarEdit = '
);

fs.writeFileSync(workPath, work);
console.log({
  bytes: work.length,
  workbench: work.includes('workbench-ui'),
  wbShell: work.includes('function wbShell'),
  family: work.includes('家属协助办理'),
  doctor: work.includes('村医工作台'),
  nurseTab: work.includes("['medication', '用药'"),
  font: work.includes("['字', '大', '特']"),
  medWb: work.includes('来自村医登记的处方医嘱'),
});

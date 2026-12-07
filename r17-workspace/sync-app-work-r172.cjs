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

// Insert consultReschedule after consultDetail mount if missing
if (!work.includes('PAGES.consultReschedule')) {
  const block = extract(demo, /  PAGES\.consultReschedule = /, /\n  PAGES\.medication = /).text;
  const anchor = work.search(/\n  PAGES\.medication = /);
  if (anchor < 0) throw new Error('medication anchor missing');
  work = work.slice(0, anchor) + '\n' + block + work.slice(anchor);
}

// Insert village order detail stack before PAGES.progress
if (!work.includes('function villageCanHandle')) {
  const block = extract(demo, /  function villageCanHandle\(view\) \{/, /\n  PAGES\.progress = /).text;
  const anchor = work.search(/\n  PAGES\.progress = /);
  if (anchor < 0) throw new Error('progress anchor missing');
  work = work.slice(0, anchor) + '\n' + block + work.slice(anchor);
}

// Make progress use villageOrderDetail for village role when available
work = work.replace(
  /PAGES\.progress = \(\) => \{\n    if \(S\.role === 'village'\) return villageOrderDetail\(\);/,
  `PAGES.progress = () => {
    if (S.role === 'village' && typeof villageOrderDetail === 'function') return villageOrderDetail();`
);
if (!work.includes("S.role === 'village' && typeof villageOrderDetail")) {
  work = work.replace(
    /PAGES\.progress = \(\) => \{\n    const p = S\.progress;/,
    `PAGES.progress = () => {
    if (S.role === 'village' && typeof villageOrderDetail === 'function') return villageOrderDetail();
    const p = S.progress;`
  );
}

// openOrderEvidence helper
if (!work.includes('async function openOrderEvidence')) {
  const text = extract(demo, /  async function openOrderEvidence\(id, current\) \{/, /\n  const consultPhotoTypes = /).text;
  const anchor = work.search(/\n  const consultPhotoTypes = /);
  if (anchor < 0) {
    const clickAnchor = work.search(/\n  phone\.addEventListener\('click'/);
    if (clickAnchor < 0) throw new Error('openOrderEvidence insert anchor missing');
    work = work.slice(0, clickAnchor) + '\n' + text + work.slice(clickAnchor);
  } else {
    work = work.slice(0, anchor) + '\n' + text + work.slice(anchor);
  }
}

// material action handlers
if (!work.includes("case 'village-verify-material'")) {
  work = work.replace(
    /case 'emergency-ack': \{[\s\S]*?return;\n      \}/,
    (match) => match + `
      case 'open-order-evidence':
      case 'village-verify-material':
      case 'village-finish-materials':
      case 'village-close-order':
      case 'village-cancel-consult': {
        const current = route;
        const action = t.dataset.act;
        t.disabled = true;
        try {
          if (action === 'open-order-evidence') { await openOrderEvidence(t.dataset.id, current); return; }
          if (action === 'village-verify-material') {
            if (!window.confirm('确认已核对这份材料原件？')) return;
            await API.verifyEvidence(t.dataset.id);
          } else if (action === 'village-finish-materials') {
            await API.finishOrderMaterials(current.params.no);
          } else if (action === 'village-close-order') {
            if (!window.confirm('确认按照已核验的主管部门回执结束该工单？')) return;
            const receipt = S.progress.receipts.findLast(r => r.verified && ['success','failed'].includes(r.result));
            await API.completeOrder(current.params.no, { businessConclusion: receipt.result, evidenceId: receipt.evidenceId, resultSource: 'official' });
          } else {
            if (!window.confirm('确认取消这次预约？原时段将释放给其他村民。')) return;
            await API.consultCancel(current.params.no);
          }
          if (route === current) {
            if (action === 'village-cancel-consult') MOUNT.consultDetail();
            else MOUNT.progress();
            toast(action === 'village-close-order' ? '工单已办结' : action === 'village-cancel-consult' ? '预约已取消' : '已更新');
          }
        } catch (error) { if (route === current) toast(error.message); }
        finally { t.disabled = false; }
        return;
      }`
  );
}

fs.writeFileSync(workPath, work);
console.log('r172 sync done');
console.log({
  consultReschedule: work.includes('PAGES.consultReschedule'),
  materialReview: work.includes('PAGES.materialReview'),
  receiptRegister: work.includes('PAGES.receiptRegister'),
  villageAudit: work.includes('PAGES.villageAudit'),
  villageCanHandle: work.includes('function villageCanHandle'),
  openOrderEvidence: work.includes('async function openOrderEvidence'),
  verifyMaterial: work.includes("case 'village-verify-material'"),
});

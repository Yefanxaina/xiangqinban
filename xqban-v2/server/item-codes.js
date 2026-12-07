'use strict';

// Only equivalent requests share a catalog code. Consultations, applications
// and payouts retain separate identifiers even when they cover the same topic.
const ITEM_CODE_ALIASES = Object.freeze({
  SS_PENSION_CERT: 'SOCIAL_CERT',
  MI_REIMBURSE: 'MED_REIMB',
  ELDER_ALLOWANCE: 'OLD_SUBSIDY',
  IND_TECH_REQUEST: 'IND_TECH',
});

function canonicalItemCode(code) {
  return Object.hasOwn(ITEM_CODE_ALIASES, code) ? ITEM_CODE_ALIASES[code] : code;
}

function itemCodeAliases(code) {
  return Object.keys(ITEM_CODE_ALIASES).filter((alias) => ITEM_CODE_ALIASES[alias] === code);
}

module.exports = { canonicalItemCode, itemCodeAliases };

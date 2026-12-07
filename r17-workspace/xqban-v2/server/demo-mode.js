'use strict';

function demoEnabled() {
  return process.env.NODE_ENV !== 'production' && process.env.XQB_DEMO_LOGIN === '1';
}

module.exports = { demoEnabled };

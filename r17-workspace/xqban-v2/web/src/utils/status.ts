/** 三层状态与各类枚举的统一中文映射（所有页面共用，禁止各页各写一套） */

export const PLATFORM_STATE: Record<string, string> = {
  pending_accept: '待受理',
  processing: '办理中',
  need_materials: '待补材料',
  awaiting_external: '待外部确认',
  done: '已办结',
  terminated: '已终止',
};

export const BUSINESS_CONCLUSION: Record<string, string> = {
  unknown: '结果未知',
  pending: '待机构确认',
  success: '业务成功',
  failed: '未通过',
  na: '无需办理',
};

export const RESULT_SOURCE: Record<string, string> = {
  mock: '模拟',
  manual: '人工登记',
  official: '官方接口',
};

export const LEDGER_CONCLUSION: Record<string, string> = {
  verified: '已核实',
  assisted: '已协助',
  closed: '已销号',
  follow_up: '待跟进',
};

/** 医保个人结论码 */
export const INSURANCE_CONCLUSION: Record<string, string> = {
  resident_paid: '居民医保已缴费',
  resident_subsidized: '资助参保',
  employee_insured: '已参加职工医保（无需重复参保）',
  out_migrated: '已迁出 / 长期外出',
  deceased: '已死亡',
  refused: '明确不参保',
  unreachable: '无法联系',
  pending_payment: '待缴费',
};

export const INSURANCE_TYPE: Record<string, string> = {
  resident: '居民医保',
  employee: '职工医保',
  student: '学生医保',
  none: '未参保',
  unknown: '未知',
};

export const VERIFY_METHOD: Record<string, string> = {
  door: '入户核实',
  phone: '电话核实',
  family: '家属提供',
  system_list: '名单比对',
};

export const PURCHASE_STATUS: Record<string, string> = {
  quoting: '待报价',
  confirmed: '已确认报价',
  buying: '采购中',
  delivering: '配送中',
  awaiting_sign: '待签收',
  signed: '已签收',
  settled: '已结算',
  cancelled: '已取消',
};

export const LINE_TEXT: Record<string, string> = {
  social: '社保',
  medical: '医保',
  civil: '民政',
  health: '卫健',
  life: '生活',
};

export const SOURCE_TEXT: Record<string, string> = {
  voice: '语音',
  family: '家属',
  village: '村委',
  system: '系统',
  agent: '代办员',
};

export const stateText = (s?: string) => PLATFORM_STATE[s || ''] || s || '—';
export const conclusionText = (c?: string) => BUSINESS_CONCLUSION[c || ''] || c || '—';
export const insText = (c?: string) => (c ? INSURANCE_CONCLUSION[c] || c : '未核实');
export const purchaseText = (s?: string) => PURCHASE_STATUS[s || ''] || s || '—';

/** 状态 → 颜色（与原型 tokens 对齐） */
export const stateTone = (s?: string): 'muted' | 'info' | 'warn' | 'ok' | 'danger' => {
  switch (s) {
    case 'pending_accept': return 'muted';
    case 'processing': return 'info';
    case 'need_materials': return 'warn';
    case 'awaiting_external': return 'warn';
    case 'done': return 'ok';
    case 'terminated': return 'danger';
    default: return 'muted';
  }
};

/** 业务结论文案：必须区分 mock，永不把模拟写成"已办结" */
export function resultText(o: {
  platformState?: string;
  businessConclusion?: string;
  resultSource?: string;
  evidenceVerified?: boolean;
}): string {
  if (o.resultSource === 'mock') return '模拟业务结果（演示）';
  if (o.businessConclusion === 'na') return '无需办理';
  if (o.businessConclusion === 'failed') return '未通过';
  if (o.businessConclusion === 'pending') return '已提交，待机构确认';
  if (o.businessConclusion === 'success') {
    if (o.resultSource === 'official') return '业务已办结（官方回执）';
    if (o.resultSource === 'manual' && o.evidenceVerified) return '业务已办结（人工登记·凭据已核验）';
    return '人工登记·凭据待核验';
  }
  return '结果未知';
}

/** 页面里用小写别名，保持模板简洁 */
export const lineText = LINE_TEXT;
export const sourceText = SOURCE_TEXT;
export const ROLE_TEXT: Record<string, string> = {
  elder: '老人', family: '家属', village: '村委', agent: '代办员', doctor: '村医', nurse: '护理员', town: '镇级',
};
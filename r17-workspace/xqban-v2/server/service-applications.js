'use strict';

const { canonicalItemCode } = require('./item-codes');

const WORKFLOWS = {
  SOCIAL_CERT: {
    familyScope: 'SOCIAL_ASSIST',
    materials: [],
    materialsNote: '全国人社政务服务平台的本人线上认证指南列明无需提交材料。村级协助登记只核对申请人信息和办理方式。',
    policy: {
      title: '领取养老金人员待遇资格认证办事指南',
      publisher: '人力资源和社会保障部',
      url: 'https://www.12333.gov.cn/rsbggfwwt/api/itemLibrary/category/getBasicInfosKstb?basicInfosId=179f53fd37e0f4ef776d88d4199848d9',
      scope: '全国线上自助认证指南。村级协助登记与官方认证结果分别记录。',
    },
    steps: {
      processing: '身份信息及办理方式核对',
      need_materials: '等待补充协助信息',
      awaiting_external: '等待认证环节反馈',
      done: '认证协助已办结',
    },
  },
  MED_REIMB: {
    familyScope: 'MEDICAL_ASSIST',
    materials: ['就医费用票据', '费用明细'],
    materialsNote: '票据和费用明细供村级预审准备，正式报销条件及所需材料以参保地医保经办机构公布的指南为准。',
    policy: {
      title: '全国医疗保障经办政务服务事项清单',
      publisher: '国家医疗保障局',
      url: 'https://www.nhsa.gov.cn/art/2020/5/12/art_104_6484.html',
      scope: '全国经办参考，含手工（零星）报销事项。具体办理条件和审核结果由参保地医保经办机构确认。',
    },
    steps: {
      processing: '就医及费用信息预审',
      need_materials: '等待补充报销资料',
      awaiting_external: '等待报销经办反馈',
      done: '报销协助已办结',
    },
  },
  AGRI_SUBSIDY: {
    familyScope: 'ORDER_CREATE',
    materials: [],
    materialsNote: '咨询登记只需填写补贴类别和问题。后续申报材料、窗口与期限由属地主管部门确认。',
    policy: {
      title: '2026年中央财政强农惠农富农政策清单',
      publisher: '农业农村部',
      url: 'https://jcs.moa.gov.cn/gdxw/202603/t20260325_6482637.htm',
      scope: '2026年全国政策参考。咨询登记仅记录咨询诉求，具体验证和申报由属地主管部门依公开规则办理。',
    },
    steps: {
      processing: '核对补贴类别及咨询问题',
      need_materials: '等待补充咨询信息',
      awaiting_external: '等待主管部门答复',
      done: '补贴咨询已办结',
    },
  },
};

function serviceApplicationConfig(code) {
  const canonical = canonicalItemCode(code);
  return Object.hasOwn(WORKFLOWS, canonical) ? WORKFLOWS[canonical] : null;
}

function applicationMetadata(code, state) {
  const config = serviceApplicationConfig(code);
  if (!config) return {};
  const steps = { pending_accept: '等待村委受理', ...config.steps };
  return {
    workflow: Object.entries(steps)
      .filter(([key]) => key !== 'need_materials')
      .map(([key, label]) => ({ key, label })),
    policy: config.policy,
    ...(state ? { currentStep: state === 'terminated' ? '工单已终止' : steps[state] || null } : {}),
  };
}

function validateServiceApplication(code, input, bad) {
  code = canonicalItemCode(code);
  if (!serviceApplicationConfig(code)) throw bad('该事项不支持此申请表');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('申请内容格式有误');

  function text(key, label, limit) {
    const value = typeof input[key] === 'string' ? input[key].trim() : '';
    if (!value || value.length > limit) throw bad(`请填写${label}（最多${limit}字）`);
    return value;
  }

  function select(key, label, values) {
    const value = input[key];
    if (!values.includes(value)) throw bad(`请选择${label}`);
    return value;
  }

  const applicantName = text('applicantName', '申请人姓名', 40);
  const contactPhone = text('contactPhone', '联系电话', 11);
  if (!/^1[3-9]\d{9}$/.test(contactPhone)) throw bad('请输入正确的联系电话');
  const common = { applicantName, contactPhone };

  if (code === 'SOCIAL_CERT') {
    return { ...common, handlingMode: select('handlingMode', '办理方式', ['self', 'assisted']) };
  }

  if (code === 'MED_REIMB') {
    const visitPlace = text('visitPlace', '就医机构或地点', 100);
    const visitDate = text('visitDate', '就医日期', 10);
    const parsed = new Date(visitDate + 'T00:00:00Z');
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format();
    if (!/^\d{4}-\d\d-\d\d$/.test(visitDate) || !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== visitDate || visitDate > today) {
      throw bad('请填写有效的就医日期，不能晚于今天');
    }
    const expense = input.expense;
    if (!Number.isFinite(expense) || expense <= 0 || expense > 1000000 ||
      Math.abs(expense * 100 - Math.round(expense * 100)) > 1e-7) {
      throw bad('请填写大于 0 且不超过 100 万元的费用，最多保留两位小数');
    }
    return { ...common, visitPlace, visitDate, expense };
  }

  return {
    ...common,
    subsidyType: select('subsidyType', '补贴类别', ['land', 'machinery', 'other']),
    village: text('village', '所在村', 100),
    question: text('question', '咨询问题', 500),
  };
}

module.exports = { applicationMetadata, serviceApplicationConfig, validateServiceApplication };

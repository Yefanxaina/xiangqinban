/**
 * 事项注册表（R16.4 底座）
 * 只做「事项编码 → 业务配置」的静态映射，不改任何页面。
 * 后续「去办」按钮只需带 data-code，由分发器查这张表决定去哪。
 */
window.XQB_ITEMS = {
  // 01 远程问诊
  CLINIC_CONSULT:   { entry: 'clinic',   title: '村医在线咨询', page: 'clinicConsult',   steps: ['提交咨询', '村医接单', '问诊', '医生建议', '归档'], policy: null, material: [] },
  CLINIC_APPOINT:   { entry: 'clinic',   title: '远程医生预约', page: 'clinicAppoint',   steps: ['预约', '确认', '接诊', '记录'], policy: null, material: [] },
  CLINIC_FOLLOWUP:  { entry: 'clinic',   title: '慢性病随访',   page: 'clinicFollowup',  steps: ['随访登记', '村医上门', '记录'], policy: null, material: [] },
  CLINIC_REPORT:    { entry: 'clinic',   title: '检查报告咨询', page: 'clinicReport',    steps: ['上传报告', '医生解读', '建议'], policy: null, material: ['检查报告'] },

  // 02 社保服务
  SS_PENSION_CERT:  { entry: 'cert',     title: '养老待遇资格认证', page: 'ssPensionCert', steps: ['身份核验', '官方认证', '结果反馈'],
                      policy: { name: '领取养老金人员待遇资格认证办事指南', official: '人社部', entry: '国家社会保险公共服务平台 / 掌上12333', note: '官方渠道可线上办理，无需材料、即时办结、免费；村级仅协助' }, material: [] },
  SS_ENROLL:        { entry: 'cert',     title: '城乡居民养老保险参保登记', page: 'ssEnroll', steps: ['资料准备', '村委登记', '乡镇受理'], policy: null, material: ['身份证', '户口簿'] },
  SS_PAY_QUERY:     { entry: 'cert',     title: '养老保险缴费查询', page: 'ssPayQuery', steps: ['查询'], policy: null, material: [] },
  SS_CARD_APPLY:    { entry: 'cert',     title: '社会保障卡申领', page: 'ssCardApply', steps: ['申请', '制卡', '领卡'], policy: null, material: ['身份证'] },
  SS_CARD_LOSS:     { entry: 'cert',     title: '社保卡挂失/补换', page: 'ssCardLoss', steps: ['挂失', '补办', '领取'], policy: null, material: ['身份证'] },
  SS_TRANSFER:      { entry: 'cert',     title: '社保关系转移协助', page: 'ssTransfer', steps: ['申请', '转出地', '转入地'], policy: null, material: ['身份证'] },

  // 03 医保服务
  MI_PAYMENT:       { entry: 'medical',  title: '城乡居民医保缴费', page: 'miPayment', steps: ['参保核对', '缴费确认', '官方缴费', '结果核验'], policy: null, material: [] },
  MI_ENROLL:        { entry: 'medical',  title: '医保参保登记', page: 'miEnroll', steps: ['登记', '审核'], policy: null, material: ['身份证'] },
  MI_REIMBURSE:     { entry: 'medical',  title: '医保报销协助', page: 'miReimburse', steps: ['材料收集', '材料预审', '官方提交', '审核', '结果反馈'], policy: null, material: ['发票', '费用清单', '出院记录'] },
  MI_REMOTE_FILING: { entry: 'medical',  title: '跨省异地就医备案', page: 'miRemoteFiling', steps: ['确认参保地', '选择就医地', '选择备案类型', '填写信息', '官方提交', '查看结果'],
                      policy: { name: '跨省异地就医备案', official: '国家医保局', entry: '国家医保服务平台 APP', note: '陕西省内异地就医免备案；跨省需备案' }, material: ['身份证'] },
  MI_CHRONIC:       { entry: 'medical',  title: '门诊慢特病资格查询', page: 'miChronic', steps: ['查询'], policy: null, material: [] },
  MI_CHECK:         { entry: 'medical',  title: '医保参保信息核对', page: 'miCheck', steps: ['名单核对', '异常登记', '销号'], policy: null, material: [] },

  // 04 养老服务
  ELDER_ALLOWANCE:  { entry: 'subsidy',  title: '高龄补贴申请协助', page: 'elderAllowance', steps: ['资格核对', '申请提交', '部门审核', '结果反馈'],
                      policy: { name: '高龄津贴', official: '民政部门', entry: '以延安市宝塔区现行政策为准', note: '年龄门槛、金额、材料、发放周期须按当年政策核验' }, material: ['身份证', '户口簿'] },
  ELDER_ALLOWANCE_CHECK: { entry: 'subsidy', title: '高龄补贴资格核验', page: 'elderAllowanceCheck', steps: ['核验'], policy: null, material: [] },
  ELDER_MEAL:       { entry: 'subsidy',  title: '养老助餐申请', page: 'elderMeal', steps: ['申请', '审核', '开通'], policy: null, material: ['身份证'] },
  ELDER_CARE:       { entry: 'subsidy',  title: '上门照护申请', page: 'elderCare', steps: ['申请', '评估', '派单', '服务'], policy: null, material: ['身份证'] },
  ELDER_DISABILITY: { entry: 'subsidy',  title: '失能老人服务协助', page: 'elderDisability', steps: ['申请', '评估', '服务'], policy: null, material: ['身份证'] },
  ELDER_POLICY:     { entry: 'subsidy',  title: '养老服务政策咨询', page: 'elderPolicy', steps: ['咨询'], policy: null, material: [] },

  // 05 惠农服务
  AGRI_LAND_SUBSIDY:  { entry: 'agri',   title: '耕地地力保护补贴', page: 'agriLandSubsidy', steps: ['补贴对象核对', '面积核验', '公示', '审核', '发放核验'],
                        policy: { name: '2026年中央财政强农惠农富农政策清单', official: '农业农村部', entry: '以县级实施方案为准', note: '补贴对象、面积口径按当年县级方案' }, material: ['身份证', '地块信息'] },
  AGRI_MACHINE_SUBSIDY: { entry: 'agri', title: '农机购置与应用补贴', page: 'agriMachineSubsidy', steps: ['自主购机', '申请', '机具核验', '审核', '资金兑付'],
                        policy: { name: '农机购置与应用补贴', official: '农业农村部', entry: '县级农机部门', note: '自主购机、定额补贴、先购后补、县级结算、直补到卡（户）' }, material: ['购机发票', '机具铭牌照片'] },
  AGRI_INSURANCE:     { entry: 'agri',   title: '农业保险', page: 'agriInsurance', steps: ['投保', '理赔'], policy: null, material: ['身份证'] },
  AGRI_DISASTER:      { entry: 'agri',   title: '农业生产救灾补助', page: 'agriDisaster', steps: ['报灾', '核实', '补助'], policy: null, material: ['受灾照片'] },
  AGRI_GRAIN:         { entry: 'agri',   title: '粮油生产相关补助', page: 'agriGrain', steps: ['申报', '核实', '发放'], policy: null, material: [] },
  AGRI_SUBSIDY_QUERY: { entry: 'agri',   title: '惠农补贴发放查询', page: 'agriSubsidyQuery', steps: ['查询'], policy: null, material: [] },

  // 06 产业服务
  IND_TECH_REQUEST: { entry: 'industry', title: '农业技术需求登记', page: 'indTechRequest', steps: ['需求登记', '村级审核', '农技派单', '技术服务', '反馈'],
                      policy: null, material: ['现场照片'] },
  IND_PEST:         { entry: 'industry', title: '果树病虫害咨询', page: 'indPest', steps: ['选择作物', '描述问题', '上传照片', '农技接单', '技术指导'], policy: null, material: ['现场照片'] },
  IND_TECH_APPOINT: { entry: 'industry', title: '农业技术人员预约', page: 'indTechAppoint', steps: ['预约', '确认', '上门'], policy: null, material: [] },
  IND_SALES:        { entry: 'industry', title: '农产品销售对接', page: 'indSales', steps: ['登记', '对接'], policy: null, material: [] },
  IND_COOP:         { entry: 'industry', title: '合作社信息登记', page: 'indCoop', steps: ['登记', '审核'], policy: null, material: ['营业执照'] },
  IND_ENTITY:       { entry: 'industry', title: '农业经营主体需求申报', page: 'indEntity', steps: ['申报', '受理', '反馈'], policy: null, material: [] },

  // 07 亲情连线
  FAMILY_VIDEO:     { entry: 'family',   title: '家属视频通话', page: 'familyVideo', steps: ['选择联系人', '呼叫', '接听', '结束'], policy: null, material: [] },
  FAMILY_ADD:       { entry: 'family',   title: '添加家庭联系人', page: 'familyAdd', steps: ['填写', '核验'], policy: null, material: [] },
  FAMILY_EMERGENCY: { entry: 'family',   title: '修改紧急联系人', page: 'familyEmergency', steps: ['修改', '确认'], policy: null, material: [] },
  FAMILY_AUTH:      { entry: 'family',   title: '家属代办授权', page: 'familyAuth', steps: ['申请', '老人确认', '村委核验', '生效'], policy: null, material: ['身份证'] },
  FAMILY_CALL_LOG:  { entry: 'family',   title: '联系记录', page: 'familyCallLog', steps: ['查看'], policy: null, material: [] },
  FAMILY_FEEDBACK:  { entry: 'family',   title: '视频通话异常反馈', page: 'familyFeedback', steps: ['反馈'], policy: null, material: [] },

  // 08 政策播报
  POLICY_APPLY:     { entry: 'policy',   title: '政策申报', page: 'policyApply', steps: ['查看条件', '提交申请', '受理', '结果'], policy: null, material: [] },
};

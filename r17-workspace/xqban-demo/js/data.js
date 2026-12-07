/* 乡亲办 · 演示数据（全部为虚构数据，仅用于产品演示，不含任何真实公民信息） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.XQB_DATA = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ---------- 确定性随机 ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rnd = mulberry32(20261001);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pad = (n, w) => String(n).padStart(w || 2, '0');

  const SURNAME = ['张', '王', '李', '刘', '赵', '陈', '杨', '高', '马', '郭', '孙', '曹', '周', '吴', '白', '贺', '薛', '雷', '惠', '常'];
  const MALE = ['志强', '凤山', '有福', '长胜', '建国', '守业', '金贵', '玉良', '生贵', '明亮', '世忠', '广才', '来喜', '润生'];
  const FEMALE = ['桂英', '秀兰', '凤英', '玉珍', '秀珍', '兰花', '爱莲', '翠兰', '润娥', '召兄', '秀云', '桂芳', '改过', '秀英'];
  const GROUP = ['一组', '二组', '三组', '四组'];

  const ELDER_TOTAL = 134;
  const elders = [];
  for (let i = 0; i < ELDER_TOTAL; i++) {
    const male = rnd() > 0.48;
    const name = pick(SURNAME) + (male ? pick(MALE) : pick(FEMALE));
    const age = int(60, 92);
    const by = 2026 - age;
    const bm = int(1, 12);
    const bd = int(1, 28);
    const id = `610629${by}${pad(bm)}${pad(bd)}${pad(int(1, 99))}${male ? '1' : '2'}`;
    const roll = rnd();
    let cert = 'done';
    if (roll > 0.9) cert = 'overdue';
    else if (roll > 0.72) cert = 'pending';
    const bedridden = rnd() > 0.94;
    if (bedridden) cert = 'pending';
    const lastCertDay = int(0, 330);
    const d = new Date(2026, 9, 1);
    d.setDate(d.getDate() - lastCertDay);
    const next = new Date(d);
    next.setFullYear(next.getFullYear() + 1);
    const phone = '1' + pick(['3', '5', '8']) + pad(int(0, 9)) + '****' + pad(int(1000, 9999), 4);

    elders.push({
      id: 'SQ' + pad(1001 + i, 4),
      name,
      gender: male ? '男' : '女',
      age,
      idCard: id,
      maskedId: id.slice(0, 6) + '********' + id.slice(-4),
      phone,
      group: pick(GROUP),
      house: int(1, 96) + ' 号',
      address: '陕西省延安市宝塔区南泥湾镇三台庄村 ' + pick(GROUP),
      living: rnd() > 0.55 ? '独居' : (rnd() > 0.5 ? '与老伴同住' : '与子女同住'),
      literate: rnd() > 0.7 ? '文盲/半文盲' : '小学',
      dialect: pick(['延安话（重口音）', '延安话', '陕北话', '延安话（含混）']),
      device: rnd() > 0.62 ? '一键呼叫器 + 智能音箱' : (rnd() > 0.4 ? '一键呼叫器' : '智能音箱'),
      installedAt: `2026-0${int(6, 9)}-${pad(int(10, 28))}`,
      certStatus: cert,
      lastCertAt: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      nextCertAt: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`,
      bedridden,
      child: { name: pick(['张建军', '王小丽', '李海涛', '刘婷', '赵晓东', '陈燕', '杨帆', '高磊']), phone: '1' + pick(['3', '5', '8']) + '****' + pad(int(1000, 9999), 4) },
      note: bedridden ? '行动不便，需入户办理' : '',
    });
  }

  const hero = elders[0];
  hero.name = '张桂英';
  hero.gender = '女';
  hero.age = 78;
  hero.living = '独居';
  hero.literate = '文盲';
  hero.group = '二组';
  hero.house = '12 号';
  hero.address = '陕西省延安市宝塔区南泥湾镇三台庄村 二组';
  hero.certStatus = 'pending';
  hero.device = '一键呼叫器 + 智能音箱';
  hero.note = '女儿在西安，常年独居，不会用智能手机';
  hero.child = { name: '张海燕', phone: '138****6621' };

  // ---------- 村医需要的健康信息（虚构） ----------
  elders.forEach((e) => {
    e.chronic = pick(['高血压', '高血压、糖尿病', '冠心病', '慢阻肺', '高血压、冠心病', '无明显慢病']);
    e.bp = int(118, 168) + '/' + int(68, 98);
    e.lastVisit = `2026-0${int(7, 9)}-${pad(int(1, 28))}`;
    e.bedridden = e.bedridden;
  });

  // ---------- 服务 ----------
  const SERVICES = [
    { key: 'cert', name: '社保认证', sub: '养老金待遇资格认证', color: '#0e8a3e', badge: '每年一次' },
    { key: 'rescue', name: '紧急救助', sub: '直连村医 / 120', color: '#c62828', badge: '7×24' },
    { key: 'clinic', name: '远程问诊', sub: '小病不出村', color: '#1565c0', badge: '' },
    { key: 'family', name: '亲情连线', sub: '一句话视频见子女', color: '#ef6c00', badge: '' },
    { key: 'policy', name: '政策播报', sub: '惠民政策方言播报', color: '#6a1b9a', badge: '新 3' },
    { key: 'medical', name: '医保服务', sub: '参保 / 报销协助', color: '#00695c', badge: '' },
    { key: 'subsidy', name: '养老服务', sub: '高龄补贴申请', color: '#ad1457', badge: '' },
    { key: 'agri', name: '惠农服务', sub: '惠农补贴咨询', color: '#33691e', badge: '' },
    { key: 'industry', name: '产业服务', sub: '技术需求登记', color: '#4527a0', badge: '' },
  ];

  // ---------- 延安方言词库 ----------
  const DIALECT_WORDS = [
    { d: '俄', m: '我' },
    { d: '尔', m: '你' },
    { d: '咋介', m: '怎么样' },
    { d: '咋啦', m: '怎么了' },
    { d: '一满', m: '全部、都' },
    { d: '嫑', m: '不要' },
    { d: '难活', m: '身体难受、不舒服' },
    { d: '恓惶', m: '可怜、心里发慌' },
    { d: '后生', m: '年轻人' },
    { d: '婆姨', m: '媳妇、妻子' },
    { d: '老汉', m: '老年男子（自称）' },
    { d: '女子', m: '女儿' },
    { d: '娃娃', m: '孩子' },
    { d: '今儿个', m: '今天' },
    { d: '夜儿个', m: '昨天' },
    { d: '明儿个', m: '明天' },
    { d: '晌午', m: '中午' },
    { d: '黑地', m: '晚上' },
    { d: '脑', m: '头' },
    { d: '害哈', m: '知道' },
    { d: '圪蹴', m: '蹲着' },
    { d: '崖窑', m: '窑洞' },
  ];

  const VOICE_SAMPLES = [
    {
      said: '俄要办个养老认证',
      standard: '我要办理养老金待遇资格认证',
      words: [['俄', '我'], ['办个', '办理']],
      intent: '社保认证 · 养老金待遇资格认证',
      svc: 'cert',
      confidence: 0.96,
    },
    {
      said: '俄难活得很，快来人',
      standard: '我身体很不舒服，需要紧急救助',
      words: [['俄', '我'], ['难活', '难受 / 生病']],
      intent: '紧急救助 · 直连村医与 120',
      svc: 'rescue',
      confidence: 0.94,
    },
    {
      said: '俄这几日脑疼得厉害',
      standard: '我最近几天头痛，想看看医生',
      words: [['俄', '我'], ['脑', '头'], ['这几日', '这几天']],
      intent: '远程问诊 · 视频接诊',
      svc: 'clinic',
      confidence: 0.95,
    },
    {
      said: '给俄女子打个电话',
      standard: '给我女儿拨打视频电话',
      words: [['俄', '我'], ['女子', '女儿']],
      intent: '亲情连线 · 女儿 张海燕',
      svc: 'family',
      confidence: 0.97,
    },
    {
      said: '今年有啥补贴么',
      standard: '查询今年的惠民补贴政策',
      words: [['啥', '什么'], ['么', '吗']],
      intent: '政策播报 · 惠民补贴',
      svc: 'policy',
      confidence: 0.93,
    },
  ];

  // ---------- 政策（示例内容，具体标准以宝塔区相关部门公布为准） ----------
  const POLICIES = [
    {
      id: 'p1',
      tag: '养老',
      title: '城乡居民基本养老保险待遇资格认证',
      source: '宝塔区人力资源和社会保障局',
      date: '2026-09-15',
      hot: true,
      summary: '每年认证一次，认证通过待遇正常发放；逾期未认证将暂停发放，补认证后补发。',
      body: [
        '凡在南泥湾镇领取城乡居民基本养老保险待遇的人员，每年需完成一次待遇资格认证。三台庄村现有 134 位老人需要办理，目前已认证 94 人。',
        '认证方式：一是在“乡亲办”说一句“我要办养老认证”，按提示眨眼、张嘴、转头即可完成；二是行动不便的老人，联系村委代办员上门办理；三是本人带身份证到镇便民服务中心窗口办理。',
        '认证通过后，养老金按原标准继续发放到社保卡。逾期未认证的，系统将暂停发放，完成认证后次月补发，不会少发。',
      ],
      steps: ['对着手机说“我要办养老认证”', '核对姓名和身份证后四位', '按提示完成眨眼、张嘴、转头', '听到“认证完成”即办结'],
      need: ['本人身份证', '本人或家属手机'],
      phone: '村委 王会计 138****0000（示例）',
      deadline: '每年 12 月 31 日前',
    },
    {
      id: 'p2',
      tag: '补贴',
      title: '高龄老人生活保健补贴',
      source: '宝塔区民政局',
      date: '2026-09-01',
      hot: true,
      summary: '70 周岁以上本村户籍老人可按年龄段申领高龄补贴，按月随养老金一并发放。',
      body: [
        '补贴对象为户籍在南泥湾镇三台庄村、年满 70 周岁的老年人，按 70—79 岁、80—89 岁、90 岁以上分档发放，具体标准以宝塔区民政局当年公布为准。',
        '符合条件的老人由村委统一造册上报，本人不用跑腿。新增到龄老人、户籍迁入人员，由家属或代办员在每月 10 日前告知村委。',
        '补贴资金通过惠民惠农“一卡通”发放，请确保社保卡金融功能已激活。',
      ],
      steps: ['村委按户籍造册', '镇民政办审核', '区民政局审批', '按月打款到社保卡'],
      need: ['户口本', '社保卡（需激活金融功能）'],
      phone: '镇民政办 0911-2******（示例）',
      deadline: '每月 10 日前报送新增',
    },
    {
      id: 'p3',
      tag: '医保',
      title: '城乡居民基本医疗保险参保缴费',
      source: '宝塔区医疗保障局',
      date: '2026-09-20',
      hot: false,
      summary: '集中缴费期一般为每年 9 月至 12 月，特困、低保、监测对象有参保资助。',
      body: [
        '城乡居民医保按年缴费，集中缴费期一般为每年 9 月至 12 月，次年 1 月 1 日起享受待遇。具体缴费标准以当年省市文件为准。',
        '特困人员、低保对象、防止返贫监测对象等困难群体，按规定享受参保资助，个人缴费部分由医疗救助资金补助。',
        '不会用手机缴费的老人，可由村委代收代缴，也可让子女在手机上代缴，缴费后凭电子凭证到村卫生室登记。',
      ],
      steps: ['确认参保状态', '选择缴费档次', '手机缴费或村委代缴', '保存缴费凭证'],
      need: ['身份证号', '社保卡或银行卡'],
      phone: '村卫生室 李大夫 139****0000（示例）',
      deadline: '每年 12 月 31 日前',
    },
    {
      id: 'p4',
      tag: '惠农',
      title: '耕地地力保护补贴',
      source: '宝塔区农业农村局',
      date: '2026-08-28',
      hot: false,
      summary: '按确权耕地面积发放，通过“一卡通”直补到户，撂荒地块不予补贴。',
      body: [
        '补贴对象为拥有耕地承包权、且耕地用于粮食等农作物种植的农户，按农村土地承包经营权确权登记面积核定。',
        '长年撂荒、非农化非粮化的地块不予补贴。农户如对公示面积有异议，可在公示期内向村委提出复核。',
        '补贴资金通过惠民惠农“一卡通”发放，公示名单在村委会公示栏和各村民小组微信群同步公示。',
      ],
      steps: ['村组核实种植面积', '村级公示 7 天', '镇农经站复核', '一卡通打款'],
      need: ['土地承包经营权证', '一卡通账号'],
      phone: '村委 王会计 138****0000（示例）',
      deadline: '每年 9 月公示',
    },
    {
      id: 'p5',
      tag: '产业',
      title: '苹果产业提质增效奖补',
      source: '南泥湾镇人民政府',
      date: '2026-07-18',
      hot: false,
      summary: '老果园改造、防雹网、滴灌等按标准给予奖补，需提前申报、验收后兑付。',
      body: [
        '南泥湾镇对苹果老园改造、矮化密植新建园、防雹网、水肥一体化滴灌等给予奖补，具体标准按当年镇产业扶持方案执行。',
        '奖补实行“先建后补、验收兑付”，农户需在开工前向村委申报，镇产业办现场核验后纳入计划。',
        '本村以苹果、玉米种植为主，家中缺劳力的老人可将果园流转或托管给合作社，仍可享受相应带动政策。',
      ],
      steps: ['向村委提交申报', '镇产业办现场核验', '实施建设', '验收合格后兑付'],
      need: ['身份证', '一卡通账号', '建设前后照片'],
      phone: '镇产业办 0911-2******（示例）',
      deadline: '每年 5 月、9 月两批',
    },
    {
      id: 'p6',
      tag: '帮扶',
      title: '防止返贫监测对象自主申报',
      source: '宝塔区乡村振兴局',
      date: '2026-09-05',
      hot: true,
      summary: '因病、因灾、因意外等收入骤减或支出骤增的农户，可一键申报，5 个工作日内入户核查。',
      body: [
        '农户因大病、灾害、意外事故等原因，出现收入大幅减少或支出大幅增加，基本生活出现困难的，可自主申报防止返贫监测对象。',
        '在“乡亲办”说一句“我要申报困难”，或联系村委、驻村工作队，均视为有效申报。村委在 5 个工作日内组织入户核查。',
        '经认定的监测对象，可按规定享受医疗、教育、住房、就业、临时救助等帮扶措施。申报不影响原有待遇。',
      ],
      steps: ['语音或电话申报', '村委 5 个工作日内入户', '村民代表评议公示', '落实帮扶措施'],
      need: ['身份证', '相关佐证材料（病历、灾害照片等）'],
      phone: '驻村工作队 0911-2******（示例）',
      deadline: '全年受理',
    },
    {
      id: 'p7',
      tag: '预警',
      title: '寒潮降温与冬季取暖安全提示',
      source: '延安市气象局 / 南泥湾镇应急办',
      date: '2026-10-26',
      hot: true,
      summary: '未来三天降温 8—10℃，最低气温降至 0℃ 以下，注意防寒保暖和煤炉取暖安全。',
      body: [
        '受强冷空气影响，未来三天延安市有一次明显降温、大风天气过程，日平均气温下降 8—10℃，最低气温降至 0℃ 以下，请注意防寒保暖。',
        '用煤炉、炭火取暖的农户，务必保持室内通风，睡前检查炉具和烟道，谨防一氧化碳中毒；建议安装一氧化碳报警器。',
        '苹果园注意防冻，幼树可采取培土、覆盖等措施；独居老人由村委分组上门查看取暖和用电安全。',
      ],
      steps: ['关注村委广播和微信群', '检查炉具烟道', '保持室内通风', '有不适立即拨打村医电话'],
      need: [],
      phone: '村医 李大夫 139****0000（示例）',
      deadline: '即日起至降温结束',
    },
    {
      id: 'p8',
      tag: '就业',
      title: '村级公益性岗位招聘（护林员 / 保洁员）',
      source: '南泥湾镇社会保障服务站',
      date: '2026-09-12',
      hot: false,
      summary: '面向本村就业困难人员、脱贫劳动力，岗位补贴按月发放，优先安排大龄困难人员。',
      body: [
        '三台庄村现设生态护林员、村庄保洁员等公益性岗位若干名，面向本村就业困难人员、脱贫劳动力和监测对象招聘。',
        '岗位补贴按当地最低工资标准的一定比例按月发放，并按规定缴纳工伤保险。岗位实行一年一聘，考核合格可续聘。',
        '有意向的村民可到村委报名，或让家属在“乡亲办”代为登记，村委统一组织评议后公示。',
      ],
      steps: ['村委报名登记', '村级评议公示', '镇社保站审核', '签订协议上岗'],
      need: ['身份证', '社保卡'],
      phone: '村委 王会计 138****0000（示例）',
      deadline: '2026-10-31 前报名',
    },
  ];

  const NOTICES = [
    { id: 'n1', text: '10 月起高龄补贴随养老金一并发放，不用再交材料', tag: '补贴' },
    { id: 'n2', text: '寒潮预警：未来三天降温 8—10℃，注意取暖安全', tag: '预警' },
    { id: 'n3', text: '全村还有 30 位老人没做养老认证，逾期会暂停发放', tag: '提醒' },
  ];

  // ---------- 历史工单 ----------
  const orders = [];
  const today = new Date();
  for (let i = 0; i < 46; i++) {
    const e = elders[int(0, ELDER_TOTAL - 1)];
    const r = rnd();
    const t = r > 0.55 ? { type: '社保认证', svc: 'cert' } : r > 0.42 ? { type: '紧急救助', svc: 'rescue' } : r > 0.28 ? { type: '远程问诊', svc: 'clinic' } : r > 0.14 ? { type: '亲情连线', svc: 'family' } : { type: '政策播报', svc: 'policy' };
    const dayAgo = rnd() > 0.68 ? 0 : int(1, 20);
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    dt.setDate(dt.getDate() - dayAgo);
    dt.setHours(int(8, 19), int(0, 59), 0, 0);
    const dur = int(18, 260);
    const processing = dayAgo === 0 && rnd() > 0.5;
    orders.push({
      no: 'XQB' + String(20261001000 + i + 1),
      elderId: e.id,
      elderName: e.name,
      type: t.type,
      svc: t.svc,
      channel: pick(['智能音箱', '一键呼叫器', '小程序', '村委终端']),
      status: processing ? 'processing' : 'done',
      step: processing ? int(1, 3) : 4,
      createdAt: dt.getTime(),
      finishedAt: processing ? null : dt.getTime() + dur * 1000,
      duration: processing ? null : dur,
      operator: pick(['村委 · 王会计', '村医 · 李大夫', '代办员 · 刘小军']),
      result: processing ? '' : (t.type === '社保认证' ? '认证通过' : '已办结'),
      events: [],
    });
  }
  // 补齐各条线的历史工单（演示用）
  const EXTRA_TYPES = ['医保缴费', '高龄补贴', '认证记录', '报销进度', '送药上门', '困难申报', '电费代缴', '话费充值'];
  for (let i = 0; i < 20; i++) {
    const e = elders[(i * 7 + 3) % ELDER_TOTAL];
    const type = EXTRA_TYPES[i % EXTRA_TYPES.length];
    const dayAgo = i % 7;
    const dt2 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    dt2.setDate(dt2.getDate() - dayAgo);
    dt2.setHours(9 + (i % 8), (i * 13) % 60, 0, 0);
    const dur2 = 40 + (i * 17) % 180;
    orders.push({
      no: 'XQB' + String(20261002000 + i),
      elderId: e.id,
      elderName: e.name,
      type,
      svc: 'task',
      channel: ['小程序 · 办事清单', '村委终端', '语音 · 方言'][i % 3],
      status: 'done',
      step: 4,
      createdAt: dt2.getTime(),
      finishedAt: dt2.getTime() + dur2 * 1000,
      duration: dur2,
      operator: ['村委 · 王会计', '代办员 · 刘小军', '村医 · 李大夫'][i % 3],
      result: '已办结',
      events: [],
    });
  }

  // 主角本人的三条历史工单（家属端/老人端"最近办理"用）
  [['社保认证', 'cert', 1, 28], ['亲情连线', 'family', 3, 42], ['医保购药', 'task', 6, 35]].forEach((it, i) => {
    const dt3 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    dt3.setDate(dt3.getDate() - it[2]);
    dt3.setHours(10 + i, 20 + i * 7, 0, 0);
    orders.push({
      no: 'XQB' + String(20261003000 + i),
      elderId: hero.id,
      elderName: hero.name,
      type: it[0],
      svc: it[1],
      channel: ['小程序 · 办事清单', '小程序 · 语音', '村委终端'][i],
      status: 'done',
      step: 4,
      createdAt: dt3.getTime(),
      finishedAt: dt3.getTime() + it[3] * 1000,
      duration: it[3],
      operator: ['村委 · 王会计', '村医 · 李大夫', '代办员 · 刘小军'][i],
      result: '已办结',
      events: [],
    });
  });

  orders.sort((a, b) => b.createdAt - a.createdAt);
  const now0 = new Date(); now0.setHours(0, 0, 0, 0);
  let keptLive = 0;
  orders.forEach((o) => {
    if (o.status === 'processing' && (o.createdAt < now0.getTime() || keptLive >= 1)) {
      o.status = 'done'; o.step = 4;
      o.finishedAt = o.createdAt + 96 * 1000; o.duration = 96;
      o.result = o.type === '社保认证' ? '认证通过' : '已办结';
    } else if (o.status === 'processing') keptLive += 1;
  });

  // ---------- 老人办事清单（全部事项） ----------
  const TASK_GROUPS = [
    {
      key: 'pension', name: '养老社保', color: '#0e8a3e', desc: '认证、社保卡、高龄补贴',
      items: [
        { id: 'cert', name: '养老金认证', sub: '每年一次，眨眨眼就办完', type: 'cert', need: ['本人身份证', '本人或家属手机'], steps: ['核对姓名和身份证', '按提示眨眨眼、张张嘴', '听到“认证完成”就好了'] },
        { id: 'record', name: '认证记录', sub: '看看今年认没认证', type: 'query', need: ['本人身份证'], steps: ['说一句“查我的认证”', '系统查村里的认证台账', '念给您听'] },
        { id: 'card', name: '社保卡挂失', sub: '卡丢了，先挂失再补办', type: 'apply', need: ['本人身份证'], steps: ['说一句“社保卡丢了”', '村委帮您电话挂失', '带身份证到镇便民中心补办'] },
        { id: 'subsidy', name: '高龄补贴', sub: '70 岁以上可领', type: 'apply', need: ['户口本', '社保卡'], steps: ['村里按户籍造册', '镇民政办审核', '按月打到社保卡'] },
      ],
    },
    {
      key: 'medical', name: '看病医保', color: '#1565c0', desc: '缴费、报销、挂号、送药',
      items: [
        { id: 'insurance', name: '医保缴费', sub: '每年 9—12 月交一次', type: 'apply', need: ['身份证号', '社保卡'], steps: ['确认参保状态', '村里统一代缴或子女代缴', '保存缴费凭证'] },
        { id: 'reimburse', name: '报销进度', sub: '查查报销到哪一步', type: 'query', need: ['身份证'], steps: ['说一句“查报销”', '系统查医保经办进度', '念给您听'] },
        { id: 'appoint', name: '预约挂号', sub: '让村医帮您约号', type: 'apply', need: ['身份证', '就诊卡'], steps: ['说清哪里不舒服', '村医帮您约乡镇卫生院', '按约定时间去就行'] },
        { id: 'medicine', name: '送药上门', sub: '村卫生室送到家', type: 'apply', need: ['身份证'], steps: ['说清要什么药', '村医核对处方', '送到家里、当面交代'] },
      ],
    },
    {
      key: 'subsidy', name: '补贴救助', color: '#ef6c00', desc: '惠农、困难、残疾补贴',
      items: [
        { id: 'farm', name: '惠农补贴', sub: '耕地、苹果补贴查询', type: 'query', need: ['一卡通账号'], steps: ['说一句“查补贴”', '系统查一卡通到账记录', '念给您听'] },
        { id: 'poor', name: '困难申报', sub: '有难处，跟村里说', type: 'apply', need: ['身份证', '病历或灾害照片'], steps: ['说一句“我要申报困难”', '村里 5 天内上门核实', '评议公示后落实帮扶'] },
        { id: 'disabled', name: '残疾补贴', sub: '残疾证两项补贴', type: 'apply', need: ['残疾证', '身份证', '社保卡'], steps: ['村委登记', '镇残联审核', '按月发放'] },
      ],
    },
    {
      key: 'life', name: '生活服务', color: '#6a1b9a', desc: '缴费、充值、代买',
      items: [
        { id: 'power', name: '电费代缴', sub: '不会手机缴费，村里代缴', type: 'apply', need: ['户号或身份证'], steps: ['说一句“交电费”', '代办员上门收钱代缴', '给您打印缴费单'] },
        { id: 'mobile', name: '话费充值', sub: '帮充话费，不怕停机', type: 'apply', need: ['手机号'], steps: ['说一句“充话费”', '代办员帮您充值', '收到短信为准'] },
        { id: 'buy', name: '代买代送', sub: '米面油、药，送到家', type: 'apply', need: ['要买的东西'], steps: ['说清要买什么', '村委代买', '送到家里、当面点清'] },
      ],
    },
    {
      key: 'help', name: '找人帮忙', color: '#c62828', desc: '代办、村委、反映问题',
      items: [
        { id: 'proxy', name: '上门代办', sub: '行动不便，叫代办员', type: 'apply', need: ['身份证'], steps: ['说一句“我出不了门”', '村委派代办员上门', '当面办完、当面交代'] },
        { id: 'village', name: '联系村委', sub: '有事找村干部', type: 'call', need: [], steps: ['点一下或说一句', '直接接通村委', '不用记电话号码'] },
        { id: 'feedback', name: '我要反映', sub: '有意见、有困难都能说', type: 'apply', need: [], steps: ['说清是什么事', '村里登记', '3 天内给答复'] },
      ],
    },
  ];
  const TASK_LIST = [];
  TASK_GROUPS.forEach((g) => g.items.forEach((it) => { it.group = g.key; it.groupName = g.name; it.color = g.color; TASK_LIST.push(it); }));

  // 村医端演示：固定保留 3 条今日待处理呼叫
  const liveCalls = orders.filter((o) => o.createdAt >= now0.getTime() && (o.svc === 'clinic' || o.svc === 'rescue')).slice(0, 3);
  liveCalls.forEach((o) => { o.status = 'processing'; o.step = 2; o.finishedAt = null; o.duration = null; o.result = ''; });

  // ---------- 联系方式（公开号码 + 待核实的本地号码） ----------
  const contacts = {
    emergency: [
      { k: '急救', n: '120', tel: '120', note: '有生命危险，先打 120' },
      { k: '报警', n: '110', tel: '110', note: '治安、走失、被骗' },
      { k: '火警', n: '119', tel: '119', note: '着火、燃气泄漏' },
    ],
    hotline: [
      { k: '政务服务热线', n: '12345', tel: '12345', note: '政策咨询、投诉建议' },
      { k: '人社服务热线', n: '12333', tel: '12333', note: '养老金、社保认证' },
      { k: '医保服务热线', n: '12393', tel: '12393', note: '报销、购药、参保' },
    ],
    local: [
      { k: '村卫生室', n: '村医（待村委核实）', tel: '', note: '上门前先电话确认' },
      { k: '村委会', n: '村支书 / 村主任（待村委核实）', tel: '', note: '盖章、开证明、代办' },
      { k: '南泥湾镇卫生院', n: '（待核实）', tel: '', note: '乡镇就诊、转诊' },
    ],
  };

  const DEFAULT_CONFIG = {
    villageName: '三台庄村',
    greeting: '说句土话就能办事',
    voiceHint: '请说您要办的事，比如“我要办养老金认证”',
    notices: [
      '10 月起高龄补贴随养老金一并发放，不用再交材料',
      '寒潮预警：未来三天降温 8—10℃，注意取暖安全',
      '全村还有 30 位老人没做养老认证，逾期会暂停发放',
    ],
    services: { cert: true, rescue: true, clinic: true, family: true, policy: true },
    tasks: {},
    bigDefault: true,
  };

  return {
    village: {
      name: '三台庄村',
      fullName: '陕西省延安市宝塔区南泥湾镇三台庄村',
      town: '南泥湾镇',
      district: '宝塔区',
      city: '延安市',
      households: 195,
      elders: ELDER_TOTAL,
      agingRate: '68.7%',
      clinic: '三台庄村卫生室',
      doctor: { name: '李建国', title: '村医', phone: '139****0000' },
      grid: '南泥湾镇第三网格',
    },
    elders,
    hero,
    contacts,
    services: SERVICES,
    policies: POLICIES,
    notices: NOTICES,
    dialectWords: DIALECT_WORDS,
    voiceSamples: VOICE_SAMPLES,
    taskGroups: TASK_GROUPS,
    defaultConfig: DEFAULT_CONFIG,
    tasks: TASK_LIST,
    seedOrders: orders,
    demoUser: { phone: '13800138000', password: '123456', name: '张桂英', role: '老人本人', elderId: hero.id },
  };
});

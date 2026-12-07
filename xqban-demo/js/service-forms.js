(() => {
  'use strict';

  const escape = (value) => String(value ?? '').replace(/[&<>"]/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  })[char]);

  const handlingModes = { self: '本人办理', assisted: '家属协助' };
  const subsidyTypes = {
    land: '耕地地力保护补贴',
    machinery: '农机购置与应用补贴',
    other: '其他惠农补贴',
  };
  const supported = ['SOCIAL_CERT', 'MED_REIMB', 'AGRI_SUBSIDY'];
  const commonLabels = { applicantName: '申请人姓名', contactPhone: '联系电话' };
  const todayInChina = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const institutions = {
    '延大附院': '延安大学附属医院',
    '延安市医院': '延安市人民医院',
    '市中医院': '延安市中医医院',
    '村卫生室': '三台庄村卫生室',
  };

  function visitPlaceField(value, savedPlaces) {
    const choices = Object.entries(institutions).flatMap(([alias, name]) =>
      [`<option value="${name}" label="${alias}"></option>`, `<option value="${alias}" label="${name}"></option>`]
    ).concat(savedPlaces.map(name => `<option value="${escape(name)}"></option>`));
    return `<div class="care-form visit-place">
      <label>就医机构<input name="visitPlace" list="visit-places" value="${escape(value)}" maxlength="100" placeholder="例如延大附院" required></label>
      <datalist id="visit-places">${choices.join('')}</datalist>
      <div class="care-toolbar"><p class="care-hint">可按简称选择，也可填写其他机构。</p>
        <button type="button" class="mini-btn" data-act="save-visit-place">添加为常用</button>
      </div>
    </div>`;
  }

  function field(label, control) {
    return `<label class="field"><span class="f-label">${escape(label)}</span>${control}</label>`;
  }

  function input(label, name, value, attributes = '') {
    return field(label, `<input name="${name}" value="${escape(value)}" ${attributes} required>`);
  }

  function select(label, name, value, options) {
    const choices = Object.entries(options).map(([key, text]) =>
      `<option value="${key}"${value === key ? ' selected' : ''}>${escape(text)}</option>`
    );
    return field(label, `<span class="picker"><select name="${name}" required>
      <option value="">请选择</option>${choices.join('')}
    </select></span>`);
  }

  function section(title, fields, guidance) {
    return `<section class="sec">
      <div class="sec-head"><h3>${escape(title)}</h3></div>
      <div class="card pad">${fields}</div>
      <p class="tips">${escape(guidance)}</p>
    </section>`;
  }

  function render(code, draft = {}, savedPlaces = []) {
    if (!supported.includes(code)) return '';
    const contact = [
      input(commonLabels.applicantName, 'applicantName', draft.applicantName, 'autocomplete="name" maxlength="40" placeholder="填写本次申请人姓名"'),
      input(commonLabels.contactPhone, 'contactPhone', draft.contactPhone, 'type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="11" placeholder="填写可联系的手机号"'),
    ].join('');

    switch (code) {
      case 'SOCIAL_CERT':
        return section('认证协助登记', contact +
          select('办理方式', 'handlingMode', draft.handlingMode, handlingModes),
        '如由家属协助，请先征得本人同意。工作人员会按填写的电话联系，协助核对身份和办理渠道。认证结果以官方渠道为准。');
      case 'MED_REIMB':
        return section('报销协助登记', contact +
          visitPlaceField(draft.visitPlace, savedPlaces) +
          input('就医日期', 'visitDate', draft.visitDate, `type="date" max="${todayInChina()}"`) +
          input('总费用（元）', 'expense', draft.expense, 'type="number" inputmode="decimal" min="0.01" max="1000000" step="0.01" placeholder="按费用票据填写"'),
        '金额用于材料预审。请保留有效票据和费用清单，后续按参保地要求核对。报销金额和结果以医保经办机构审核为准。');
      case 'AGRI_SUBSIDY':
        return section('补贴咨询登记', contact +
          select('补贴类别', 'subsidyType', draft.subsidyType, subsidyTypes) +
          input('所在村组', 'village', draft.village, 'maxlength="100" placeholder="填写行政村及村民小组"') +
          `<label class="big-input">
            <span class="f-label">想咨询的问题</span>
            <textarea name="question" rows="3" maxlength="500" placeholder="例如：想了解本村耕地补贴的核验办法" required>${escape(draft.question)}</textarea>
          </label>`,
        '工作人员会按所在村组和补贴类别核对当前政策。咨询可填写拟核实的地块或机具信息，请勿填写银行卡号。补贴资格及发放以主管部门核验为准。');
    }
  }

  function read(code, form) {
    if (!supported.includes(code)) throw new Error('此事项没有专属申请表单');
    const data = new FormData(form);
    const value = (name) => String(data.get(name) ?? '').trim();
    const bounded = (name, label, max) => {
      const text = value(name);
      if (!text) throw new Error(`请填写${label}`);
      if (text.length > max) throw new Error(`${label}请控制在 ${max} 字以内`);
      return text;
    };
    const applicantName = bounded('applicantName', commonLabels.applicantName, 40);
    const contactPhone = value('contactPhone');
    if (!/^1[3-9]\d{9}$/.test(contactPhone)) throw new Error('请填写正确的联系电话');

    const application = { applicantName, contactPhone };
    if (code === 'SOCIAL_CERT') {
      const handlingMode = value('handlingMode');
      if (!Object.hasOwn(handlingModes, handlingMode)) throw new Error('请选择本人办理或家属协助');
      return { ...application, handlingMode };
    }

    if (code === 'MED_REIMB') {
      const suppliedPlace = bounded('visitPlace', '就医机构', 100);
      const visitPlace = Object.hasOwn(institutions, suppliedPlace) ? institutions[suppliedPlace] : suppliedPlace;
      const visitDate = value('visitDate');
      const date = new Date(visitDate + 'T00:00:00Z');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate) || !Number.isFinite(date.valueOf()) ||
          date.toISOString().slice(0, 10) !== visitDate || visitDate > todayInChina()) {
        throw new Error('请选择有效且不晚于今天的就医日期');
      }
      const amount = value('expense');
      const expense = Number(amount);
      if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(amount) || expense <= 0 || expense > 1000000) {
        throw new Error('请填写 0.01 至 1000000 元的就医总费用，最多两位小数');
      }
      return { ...application, visitPlace, visitDate, expense };
    }

    const subsidyType = value('subsidyType');
    if (!Object.hasOwn(subsidyTypes, subsidyType)) throw new Error('请选择补贴类别');
    return {
      ...application, subsidyType,
      village: bounded('village', '所在村组', 100),
      question: bounded('question', '想咨询的问题', 500),
    };
  }

  function entries(code, application) {
    if (!application || !supported.includes(code)) return [];
    const result = Object.entries(commonLabels).map(([key, label]) => [label, application[key]]);
    if (code === 'SOCIAL_CERT') result.push(['办理方式', handlingModes[application.handlingMode]]);
    if (code === 'MED_REIMB') result.push(
      ['就医机构', application.visitPlace], ['就医日期', application.visitDate],
      ['总费用', application.expense == null ? null : application.expense + ' 元']
    );
    if (code === 'AGRI_SUBSIDY') result.push(
      ['补贴类别', subsidyTypes[application.subsidyType]], ['所在村组', application.village],
      ['想咨询的问题', application.question]
    );
    return result.filter(([, value]) => value != null && value !== '');
  }

  window.XQB_SERVICE_FORMS = {
    has: (code) => supported.includes(code),
    render,
    read,
    entries,
  };
})();

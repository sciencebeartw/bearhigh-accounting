// The seven visible columns of the monthly Numbers tables. Each payee has a
// single total, including when different classes use different pay rules.
const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const known = value => value !== '' && value != null && Number.isFinite(Number(value));
const number = value => Number(value).toLocaleString('zh-TW',{maximumFractionDigits:2});
const money = value => known(value) ? '$'+number(value) : '';
const hoursText = value => known(value) ? Number(value).toLocaleString('zh-TW',{minimumFractionDigits:1,maximumFractionDigits:2})+'hr' : '';
const dateText = value => String(value || '').replace(/^\d{4}-(\d\d)-(\d\d)$/, (_,m,d)=>Number(m)+'/'+Number(d));

// Names and typography used on the original monthly Numbers tabs.
const originalSlips = {
  '周逸': {label:'周逸化學', secondaryFont:/^(高二|高三|學測|自然科學班)/, trailingGap:true},
  '粘立': {label:'粘立物理', trailingGap:true},
  '黃浩': {label:'黃浩數學', secondaryFont:/^(高二|學測)/},
  '明軒': {label:'明軒數學'},
  '小楊': {label:'小楊英文'}
};

function printTitle(title, teacher) {
  if (!Object.hasOwn(originalSlips,teacher)) return title;
  const compact = String(title || '').replace(/[(（](?:進度|複習|化鈞|補[^)）]*)[)）]/g,'').replace(teacher,'').trim();
  if (['小楊','周逸','粘立'].includes(teacher) && compact.startsWith('學測')) return '高三'+compact;
  return compact || title;
}

// Verified regular class durations in the October Numbers tables. Use these
// only for new November drafts, when the session has no recorded duration.
const octoberThreeHourClasses = new Map([
  ['周逸',['高一化學','高二化學','高三學測化學','高三學測地科','自然科學班']],
  ['粘立',['高一物理','高二物理','高三學測物理']],
  ['黃浩',['高一數學','高一竹中數學','高二數學','學測數學']],
  ['明軒',['高一數學','高二數學','高二竹中數學','學測數學']],
  ['小楊',['高一英文','高二英文','高三學測英文']]
]);

export function draftSessionHours(month, detail, block, teacherName, courseName) {
  if (known(detail.hours) && Number(detail.hours)>0) return {hours:Number(detail.hours)};
  for (const settings of [block.course,block.teacher]) {
    if (Number(settings?.hoursPerSession)>0) return {hours:Number(settings.hoursPerSession),hoursSource:'課程或老師設定'};
  }
  if (month === '2026-11') {
    const teacher = [...octoberThreeHourClasses.keys()].find(t=>teacherName===t || teacherName===originalSlips[t].label);
    const title = printTitle(detail.courseTitle || courseName || '',teacher).replace(/\d+$/,'').trim();
    if (octoberThreeHourClasses.get(teacher)?.includes(title)) return {hours:3,hoursSource:'10 月同班 Numbers 紀錄'};
  }
  return {hours:null};
}

function priceColumns(row) {
  const rule = row.payrollRule || {};
  if (row.rateHeaders) return row.rateHeaders;
  switch (rule.mode || row.methodKind) {
    case 'per_head': return ['人均堂收',known(rule.sharePercent) ? '分潤('+number(rule.sharePercent)+'%)' : '分潤'];
    case 'mingxuan': return ['保底鐘點','人數津貼'];
    case 'hourly': return ['鐘點','每堂時數'];
    case 'fixed_session': return ['固定堂薪',''];
    default: return ['計薪基準','分潤／津貼'];
  }
}

function sessionValues(row, detail) {
  const rule = row.payrollRule || {};
  const hours = detail.hours ?? rule.hoursPerSession;
  let rate = '', share = '';
  if (known(detail.baseValue) || known(detail.shareValue)) {
    rate = money(detail.baseValue);
    share = money(detail.shareValue);
  } else if (rule.mode === 'per_head') {
    rate = money(rule.headRate);
    share = money(rule.teacherPerHead);
  } else if (rule.mode === 'mingxuan') {
    rate = money(rule.baseRate);
    share = money(Math.max(0, detail.headcount-rule.threshold)*rule.extraPerStudent);
  } else if (rule.mode === 'hourly') {
    rate = money(rule.hourlyRate);
    share = hoursText(rule.hoursPerSession);
  } else if (rule.mode === 'fixed_session') {
    rate = money(rule.fixedSessionRate);
  }
  return [dateText(detail.date),detail.courseTitle || row.printCourseName || row.courseName,hoursText(hours),rate,share,
    money(detail.amount),known(detail.headcount) ? number(detail.headcount)+'人' : ''];
}

const cells = (values,tag='td') => values.map(value=>'<'+tag+'>'+html(value)+'</'+tag+'>').join('');
const headers = rate => cells(['日期','課程','時數',...rate,'授課所得','人數'],'th');

function courseOrder(course) {
  const name = course.sessionDetails?.[0]?.courseTitle || course.printCourseName || course.courseName || '';
  const grade = ['高一','高二','高三','學測','分科'].findIndex(label => name.includes(label));
  return (grade < 0 ? 5 : grade) * 2 + Number(/竹中|竹女/.test(name));
}

function payeeTable(settlement, name, total, label) {
  const original = Object.hasOwn(originalSlips,name) ? originalSlips[name] : {};
  const classes = (settlement.classes || []).filter(c=>c.teacherName === name && c.sessionCount > 0);
  if (!classes.every(course => course.methodKind === 'importedNumbers')) {
    classes.sort((a,b) => courseOrder(a) - courseOrder(b));
  }
  const first = priceColumns(classes[0] || {});
  let previous = first, hours = 0, allHoursKnown = true;
  const rows = [], notes = [], attendance = [], changes = new Set(), hourSources = new Map();
  classes.forEach((c,index)=>{
    const columns = priceColumns(c);
    if (index) rows.push('<tr class="gap">'+cells(Array(7).fill(''))+'</tr>');
    if (columns.join('|') !== previous.join('|')) rows.push('<tr>'+headers(columns)+'</tr>');
    previous = columns;
    for (const d of c.sessionDetails || []) {
      const values = sessionValues(c,d);
      const fullTitle = values[1];
      if (c.methodKind !== 'importedNumbers') values[1] = printTitle(fullTitle,name);
      const review = [];
      if (d.headcountSource === 'system_unverified' || d.isVerified === false) review.push('待核點名');
      if (d.headcountSource === 'attendance_override' || d.isOverride) {
        review.push('點名修正，原推算 '+number(d.calculatedHeadcount)+' 人');
      }
      const movements = (c.movementSummary || []).filter(m => m.date === d.date && (!m.sessionNo || !d.sessionNo || m.sessionNo === d.sessionNo));
      const joined = [...new Set([...(d.joinedNames || []),...movements.flatMap(m=>m.joinedNames || [])])];
      const withdrawn = [...new Set([...(d.withdrawnNames || []),...movements.flatMap(m=>m.withdrawnNames || [])])];
      if (joined.length) review.push('入班　'+joined.join('、'));
      if (withdrawn.length) review.push('退班　'+withdrawn.join('、')+'（本堂起不計）');
      if (joined.length || withdrawn.length) changes.add([values[0],values[1],
        joined.length && '入班　'+joined.join('、'),withdrawn.length && '退班　'+withdrawn.join('、')+'（本堂起不計）'].filter(Boolean).join('　'));
      if (d.hoursSource) hourSources.set(d.hoursSource,(hourSources.get(d.hoursSource) || 0)+1);
      if (!known(d.hours ?? c.payrollRule?.hoursPerSession)) values[2]='待核';
      rows.push('<tr'+(original.secondaryFont?.test(values[1]) ? ' class="alternate-course-font"' : '')+'>'+cells(values)+'</tr>');
      const duration = d.hours ?? c.payrollRule?.hoursPerSession;
      if (known(duration)) hours += Number(duration);
      else allHoursKnown = false;
      const annotation = [d.sessionStatus,d.verificationNote].filter(Boolean).join('、');
      if (annotation) review.push(annotation);
      if (review.length || fullTitle !== values[1]) attendance.push('<tr>'+cells([values[0],fullTitle,values[6],review.join('。')])+'</tr>');
    }
    if (!c.sessionDetails?.length) {
      allHoursKnown = false;
      rows.push('<tr>'+cells(['',c.courseName+'（僅存小計）','','','',money(c.total),''])+'</tr>');
    }
    for (const m of c.movementSummary || []) {
      if (c.sessionDetails?.some(d => d.date === m.date && (!m.sessionNo || !d.sessionNo || m.sessionNo === d.sessionNo))) continue;
      const actions = [m.joinedNames?.length && '入班 '+m.joinedNames.join('、'),m.withdrawnNames?.length && '退班 '+m.withdrawnNames.join('、')].filter(Boolean);
      if (actions.length) changes.add([dateText(m.date),c.printCourseName || c.courseName,...actions].join('　'));
    }
  });
  if (classes.length && original.trailingGap) rows.push('<tr class="gap">'+cells(Array(7).fill(''))+'</tr>');
  const classTotal = classes.reduce((sum,c)=>sum+Number(c.total || 0),0);
  if (known(total) && classTotal!==total) notes.push('原月結總計與班級小計合計相差 '+money(total-classTotal)+'，此表保留原月結總計。');
  const hoursNotes = [...hourSources].map(([source,count])=>count+' 堂時數依'+source+'暫列，請核對。');
  if (!allHoursKnown && classes.length) hoursNotes.push('部分堂次缺少時數，月合計待核。');
  if (classes.some(c=>c.verificationErrors?.length)) notes.push('堂次或點名待覆核。');
  const title = String(settlement.month || '').replace(/^(\d{4})-(\d\d)$/,(_,y,m)=>y+'年'+Number(m)+'月 堂數');
  const widths = first[0] === '保底鐘點'
    ? [45.75,76.479,35.070,47.998,47.998,47.998,39.212]
    : [53.809,84.893,35.070,56.998,52.750,52.750,61.486];
  const widthTotal = widths.reduce((sum,width) => sum+width,0);
  const subtotals = classes.map(c => '<tr>'+cells([c.printCourseName || c.courseName,c.sessionCount,money(c.total)])+'</tr>').join('');
  const supplement = '<details class="supplement"><summary>班級小計與簽核欄</summary><table><thead><tr>'+
    cells(['班級','堂數','小計'],'th')+'</tr></thead><tbody>'+subtotals+
    '</tbody></table><p>製表　＿＿＿＿　　覆核　＿＿＿＿　　老師確認　＿＿＿＿</p></details>';
  const sheet = '<section class="payee">'+(label?'<p class="example">'+html(label)+'</p>':'')+
    '<div class="salary-block" style="width:'+widthTotal.toFixed(3)+'pt"><table class="salary"><caption>'+html(title)+'</caption><colgroup>'+widths.map(w=>'<col style="width:'+w+'pt">').join('')+
    '</colgroup><thead><tr>'+headers(first)+'</tr></thead><tbody>'+rows.join('')+
    '<tr class="total">'+cells([original.label || name,'總計',classes.length && allHoursKnown ? hoursText(hours) : '待核','',previous[1]==='人數津貼'?'總計':'',money(total),''])+
    '</tr></tbody></table><footer><strong>本月進退班</strong>'+
    (changes.size ? [...changes].map(t=>'<p>'+html(t)+'</p>').join('') : '<p>本表未記錄入退班異動。</p>')+
    hoursNotes.map(t=>'<p>'+html(t)+'</p>').join('')+'</footer></div></section>';
  const audit = '<section class="audit"><h2>'+html(name)+'　點名與異動核對</h2>'+
    (attendance.length ? '<table><thead><tr>'+cells(['日期','課程','計薪人數','核對與異動'],'th')+'</tr></thead><tbody>'+attendance.join('')+'</tbody></table>' : '')+
    notes.map(t=>'<p class="note">'+html(t)+'</p>').join('')+supplement+'</section>';
  return {sheet,audit,hasNotes:Boolean(attendance.length || notes.length)};
}

export function numbersPayrollHtml(settlement, {teacherName, example=''}={}) {
  const totals = new Map();
  for (const t of settlement.teachers || []) totals.set(t.teacherName,(totals.get(t.teacherName) || 0)+Number(t.total || 0));
  const selected = [...totals].filter(([name])=>!teacherName || name===teacherName);
  if (!selected.length) return '';
  const reports = selected.map(([name,total])=>payeeTable(settlement,name,total,example));
  const sheets = reports.map(r=>r.sheet).join('');
  const audits = reports.map(r=>r.hasNotes ? r.audit : r.audit.replace('class="audit"','class="audit optional"')).join('');
  const missing = (settlement.classes || []).filter(c=>!c.sessionCount && (!teacherName || c.teacherName===teacherName));
  const summary = !teacherName && selected.length>1 ? '<section class="summary"><table><caption>本月付款總表</caption><thead><tr>'+cells(['薪資歸屬老師','應付小計'],'th')+'</tr></thead><tbody>'+
    selected.map(([name,total])=>'<tr>'+cells([name,money(total)])+'</tr>').join('')+'<tr class="total">'+cells(['總計',money(settlement.total)])+'</tr></tbody></table></section>':'';
  return '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html([settlement.month,teacherName,'薪資表'].filter(Boolean).join(' '))+'</title><style>'+
    `
    @page { size: letter portrait; margin: 53pt 72pt 54pt }
    * { box-sizing: border-box }
    body { max-width: 760px; margin: 24px auto; padding: 0 12px; color: black; font: 16px Arial,"PingFang TC",sans-serif }
    section { margin: 1.5em 0; overflow-x: auto }
    table { width: 100%; border-collapse: separate; border-spacing: 0; table-layout: fixed; border-top: .75pt solid #404040; border-left: .75pt solid #404040 }
    caption { font-size: 13pt; font-weight: normal; line-height: 19pt; text-align: center }
    td, th { font-weight: normal; text-align: center; vertical-align: middle; border-right: .75pt solid #404040; border-bottom: .75pt solid #404040; padding: .2em }
    .salary { font: 10pt Arial,"PingFang TC",sans-serif }
    .salary-block { margin-inline: auto }
    .salary-block footer { margin-top: 12pt; font: 11pt/1.45 Arial,"PingFang TC",sans-serif; overflow-wrap: anywhere; break-inside: avoid }
    .salary-block footer p { margin: 2pt 0 }
    .salary td, .salary th { height: 17pt; line-height: 1.1; padding: 0 1pt; overflow-wrap: anywhere }
    .salary .gap td { height: 13.67pt }
    .alternate-course-font td:nth-child(2) { font-family: Helvetica,"PingFang TC",sans-serif }
    .total td { background: #ddd }
    .total td:first-child { font-weight: bold }
    .audit h2 { font-size: 1.05em }
    .audit th:first-child { width: 14% }
    .audit th:nth-child(3) { width: 15% }
    .audit th:last-child { width: 46% }
    .audit td:last-child { text-align: left; overflow-wrap: anywhere }
    .example,.note { font-size: .9em }
    .supplement { margin-top: 1em }
    .supplement summary { cursor: pointer }
    .toolbar { text-align: right }
    .toolbar button { font: inherit; padding: .35em .7em }
    tr { break-inside: avoid }
    thead { display: table-header-group }
    @media print {
      body { max-width: none; margin: 0; padding: 0; font-size: 10pt }
      section { margin: 0; overflow: visible }
      section + section { break-before: page }
      .toolbar,.supplement:not([open]),.supplement summary,.optional:not(:has(details[open])) { display: none }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact }
    }`+
    '</style><body><div class="toolbar"><button onclick="window.print()">列印 / 存 PDF</button></div>'+sheets+summary+audits+
    (missing.length?'<p class="note">未列入本月付款的班級（未設定堂次）　'+missing.map(c=>html(c.courseName)).join('、')+'</p>':'')+'</body></html>';
}

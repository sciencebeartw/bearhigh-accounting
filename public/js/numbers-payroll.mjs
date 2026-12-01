// The seven visible columns of the monthly Numbers tables. Each payee has a
// single total, including when different classes use different pay rules.
const html = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const known = value => value !== '' && value != null && Number.isFinite(Number(value));
const number = value => Number(value).toLocaleString('zh-TW',{maximumFractionDigits:2});
const money = value => known(value) ? 'NT$'+number(value) : '';
const hoursText = value => known(value) ? number(value)+'hr' : '';
const dateText = value => String(value || '').replace(/^\d{4}-(\d\d)-(\d\d)$/, (_,m,d)=>Number(m)+'/'+Number(d));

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
  const classes = (settlement.classes || []).filter(c=>c.teacherName === name && c.sessionCount > 0);
  if (!classes.every(course => course.methodKind === 'importedNumbers')) {
    classes.sort((a,b) => courseOrder(a) - courseOrder(b));
  }
  const first = priceColumns(classes[0] || {});
  let previous = first, hours = 0, allHoursKnown = true;
  const rows = [], notes = [];
  classes.forEach((c,index)=>{
    const columns = priceColumns(c);
    if (index) rows.push('<tr class="gap"><td colspan="7"></td></tr>');
    if (columns.join('|') !== previous.join('|')) rows.push('<tr>'+headers(columns)+'</tr>');
    previous = columns;
    for (const d of c.sessionDetails || []) {
      const values = sessionValues(c,d);
      const review = [];
      if (d.headcountSource === 'system_unverified' || d.isVerified === false) review.push('待核點名');
      if (d.headcountSource === 'attendance_override' || d.isOverride) {
        review.push('點名修正，原推算 '+number(d.calculatedHeadcount)+' 人');
      }
      const movement = c.movementSummary?.find(m => m.date === d.date && (!m.sessionNo || !d.sessionNo || m.sessionNo === d.sessionNo));
      const joined = d.joinedNames ?? movement?.joinedNames ?? [];
      const withdrawn = d.withdrawnNames ?? movement?.withdrawnNames ?? [];
      if (joined.length) review.push('入班　'+joined.join('、'));
      if (withdrawn.length) review.push('退班　'+withdrawn.join('、')+'（本堂起不計）');
      const count = values.pop();
      const annotationHtml = review.map(note => '<small>'+html(note)+'</small>').join('');
      rows.push('<tr>'+cells(values)+'<td>'+html(count)+annotationHtml+'</td></tr>');
      const duration = d.hours ?? c.payrollRule?.hoursPerSession;
      if (known(duration)) hours += Number(duration);
      else allHoursKnown = false;
      const annotation = [d.sessionStatus,d.verificationNote].filter(Boolean).join('、');
      if (annotation) notes.push([dateText(d.date), c.printCourseName || c.courseName, annotation].join('　'));
    }
    if (!c.sessionDetails?.length) {
      allHoursKnown = false;
      rows.push('<tr>'+cells(['',c.courseName+'（僅存小計）','','','',money(c.total),''])+'</tr>');
    }
    for (const m of c.movementSummary || []) {
      const changes = [m.joinedNames?.length && '加入 '+m.joinedNames.join('、'),m.withdrawnNames?.length && '退出 '+m.withdrawnNames.join('、')].filter(Boolean);
      if (changes.length) notes.push([dateText(m.date),c.printCourseName || c.courseName,...changes].join('　'));
    }
  });
  const classTotal = classes.reduce((sum,c)=>sum+Number(c.total || 0),0);
  if (known(total) && classTotal!==total) notes.push('原月結總計與班級小計合計相差 '+money(total-classTotal)+'，此表保留原月結總計。');
  if (!allHoursKnown && classes.length) notes.push('空白時數為原紀錄未提供，合計時數留白。');
  if (classes.some(c=>c.verificationErrors?.length)) notes.push('堂次或點名待覆核。');
  const title = String(settlement.month || '').replace(/^(\d{4})-(\d\d)$/,(_,y,m)=>y+'年'+Number(m)+'月 堂數');
  const widths = first[0] === '保底鐘點' ? [46,77,35,48,48,48,39] : [54,85,35,57,53,53,61];
  const widthTotal = widths.reduce((sum,width) => sum+width,0);
  const subtotals = classes.map(c => '<tr>'+cells([c.printCourseName || c.courseName,c.sessionCount,money(c.total)])+'</tr>').join('');
  const supplement = '<details class="supplement"><summary>班級小計與簽核欄</summary><table><thead><tr>'+
    cells(['班級','堂數','小計'],'th')+'</tr></thead><tbody>'+subtotals+
    '</tbody></table><p>製表　＿＿＿＿　　覆核　＿＿＿＿　　老師確認　＿＿＿＿</p></details>';
  return '<section class="payee">'+(label?'<p class="example">'+html(label)+'</p>':'')+
    '<table><caption>'+html(title)+'</caption><colgroup>'+widths.map(w=>'<col style="width:'+(w/widthTotal*100).toFixed(2)+'%">').join('')+
    '</colgroup><thead><tr>'+headers(first)+'</tr></thead><tbody>'+rows.join('')+
    '<tr class="total">'+cells([name,'總計',classes.length && allHoursKnown ? hoursText(hours) : '','',previous[1]==='人數津貼'?'總計':'',money(total),''])+
    '</tr></tbody></table>'+notes.map(t=>'<p class="note">'+html(t)+'</p>').join('')+supplement+'</section>';
}

export function numbersPayrollHtml(settlement, {teacherName, example=''}={}) {
  const totals = new Map();
  for (const t of settlement.teachers || []) totals.set(t.teacherName,(totals.get(t.teacherName) || 0)+Number(t.total || 0));
  const selected = [...totals].filter(([name])=>!teacherName || name===teacherName);
  if (!selected.length) return '';
  const sheets = selected.map(([name,total])=>payeeTable(settlement,name,total,example)).join('');
  const missing = (settlement.classes || []).filter(c=>!c.sessionCount && (!teacherName || c.teacherName===teacherName));
  const summary = !teacherName && selected.length>1 ? '<section class="summary"><table><caption>本月付款總表</caption><thead><tr>'+cells(['薪資歸屬老師','應付小計'],'th')+'</tr></thead><tbody>'+
    selected.map(([name,total])=>'<tr>'+cells([name,money(total)])+'</tr>').join('')+'<tr class="total">'+cells(['總計',money(settlement.total)])+'</tr></tbody></table></section>':'';
  return '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html([settlement.month,teacherName,'薪資表'].filter(Boolean).join(' '))+'</title><style>'+
    '@page{size:A4 portrait;margin:16mm}*{box-sizing:border-box}body{max-width:760px;margin:24px auto;padding:0 12px;color:#111;font:16px Arial,"PingFang TC",sans-serif}table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;border-top:.65pt solid #808080;border-left:.65pt solid #808080}caption{font-size:1.3em;padding:0 0 .35em}th,td{font-weight:400;text-align:center;vertical-align:middle;border:0;border-right:.65pt solid #808080;border-bottom:.65pt solid #808080;padding:.23em .12em;overflow-wrap:anywhere}td small{display:block;font-size:.82em;line-height:1.4;color:#594521}th{background:white}.total td{background:#ddd}.total td:first-child{font-weight:bold}.gap td{height:.85em}.example,.note{font-size:.86em;color:#424242}.payee+.payee,.summary{margin-top:2em}.supplement{margin-top:1.5em}.supplement summary{cursor:pointer}.toolbar{text-align:right;margin-bottom:1em}.toolbar button{font:inherit;padding:.35em .7em}tr{break-inside:avoid}thead{display:table-header-group}@media print{body{max-width:none;margin:0;padding:0;font-size:11pt}.toolbar,.supplement:not([open]),.supplement summary{display:none}.payee+.payee,.summary{break-before:page;margin:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}'+
    '</style><body><div class="toolbar"><button onclick="window.print()">列印 / 存 PDF</button></div>'+sheets+summary+
    (missing.length?'<p class="note">未列入本月付款的班級（未設定堂次）　'+missing.map(c=>html(c.courseName)).join('、')+'</p>':'')+'</body></html>';
}

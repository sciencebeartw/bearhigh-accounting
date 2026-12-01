// Read only the high-school workbook and the selected month of its calendar.
export const workbook = '1HrLdpUdv_zDtFczsNW-v1N-nXnL1-YgygiXz4siaikA';
const calendar = 'oremh8hatqt7thklp5sfa8al1s@group.calendar.google.com';
const sheets = 'https://sheets.googleapis.com/v4/spreadsheets/' + workbook;
const norm = value => String(value ?? '').normalize('NFKC').trim();
export const rosterTabs = ['112高一', '111高二', '110高三'];
function col(n) {
  return n > 26 ? col(Math.floor((n - 1) / 26)) + col((n - 1) % 26 + 1) : String.fromCharCode(64 + n);
}
async function ranges(get, tab, refs) {
  const params = new URLSearchParams({valueRenderOption: 'UNFORMATTED_VALUE'});
  for (const r of refs) params.append('ranges', "'" + tab.replaceAll("'", "''") + "'!" + r);
  const data = await get(sheets + '/values:batchGet?' + params);
  return data.valueRanges.map(v => v.values || []);
}
export async function listBills(get) {
  const data = await get(sheets + '?fields=sheets(properties(title))');
  return data.sheets.map(s => s.properties.title).filter(t => t.startsWith('【核對】'));
}
export async function findRoster(get, tab, name) {
  if (!rosterTabs.includes(tab) || !norm(name)) throw Error('請選年級並輸入完整姓名。');
  const [headers, names] = await ranges(get, tab, ['1:1','H2:H']);
  const h = headers[0] || [];
  if (h[1] !== '學生ID' || h[6] !== '高中' || h[7] !== '姓名') throw Error('名冊欄位已變動。');
  const rows = names.flatMap(([v], i) => norm(v) === norm(name) ? [i + 2] : []);
  if (rows.length !== 1) throw Error(rows.length ? '同年級有同名學生，請人工核對。' : '該年級查無此姓名。');
  const r = rows[0];
  const [id, profile, subjects] = await ranges(get, tab, ['B'+r,'G'+r+':H'+r,'P'+r+':'+col(h.length)+r]);
  if (norm(profile[0]?.[1]) !== norm(name)) throw Error('名冊在查詢期間已變更，請重查。');
  const courses = [];
  (subjects[0] || []).forEach((value,i) => {
    const title = norm(h[i + 15]);
    if (/^(1|v)$/i.test(norm(value)) && /^\[\d{3}-\d-\d\]/.test(title) && !/老師|輔導|週[一二三四五六日]|高[一二三][上下]$|自習/.test(title)) courses.push({title,mark:norm(value)});
  });
  return {name:norm(name), school:norm(profile[0]?.[0]), id:norm(id[0]?.[0]), courses, tab};
}
function money(v) {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw Error('帳單金額空白或公式異常，請核對原表。');
  return v;
}
export function parseBill(h, row) {
  const k = h.length - 6;
  if (h[0] !== '姓名' || k <= 3 || (k-3)%7 || h[k] !== '套用合報優惠' || h[k+1] !== '合報總折扣' || h[k+3] !== '前期已繳扣抵' || h[k+5] !== '本期學費總計') throw Error('此核對表格式尚未支援。');
  const subjects = [];
  for (let i = 3; i < k; i += 7) {
    if (!/\[內容\]$/.test(h[i]) || !/\[小計\]$/.test(h[i+6])) throw Error('核對表科目欄位已變動。');
    if (row[i]) subjects.push({name:norm(row[i]), subtotal:money(row[i+6]), info:norm(row[i+1]), note:norm(row[i+5])});
  }
  const b = {subjects, combo:norm(row[k]),discount:money(row[k+1]), priorBase:money(row[k+2]), credit:money(row[k+3]),other:money(row[k+4]),total:money(row[k+5])};
  if (!subjects.length || Math.max(0,subjects.reduce((s,c)=>s+c.subtotal,0)+b.priorBase-b.discount-b.credit-b.other)!==b.total) throw Error('小計與本期學費總計不符，請核對原表。');
  return b;
}
export async function findBills(get, tab, person) {
  if (!tab.startsWith('【核對】')) throw Error('請先選擇核對表。');
  const [header,names] = await ranges(get, tab,['1:1','A2:A']);
  const h=header[0] || [];
  const rows=names.flatMap(([v],i)=>norm(v)===person.name?[i+2]:[]);
  if (!h.length || !rows.length) return [];
  const matches=await ranges(get,tab,rows.map(r=>'A'+r+':'+col(h.length)+r));
  return matches.flatMap((v,i)=>{
    const row=v[0] || [];
    if (norm(row[0])!==person.name || (person.school && norm(row[1])!==person.school)) return [];
    return [{...parseBill(h,row),tab,row:rows[i],school:norm(row[1]),grade:norm(row[2])}];
  });
}
export async function monthEvents(get, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('請選擇月份。');
  const [y,m]=month.split('-').map(Number);
  const next=new Date(Date.UTC(y,m,1)).toISOString().slice(0,10);
  const p=new URLSearchParams({timeMin:month+'-01T00:00:00+08:00',timeMax:next+'T00:00:00+08:00',timeZone:'Asia/Taipei',singleEvents:'true',orderBy:'startTime',maxResults:'250',fields:'nextPageToken,items(id,summary,start,end,status)'});
  const events=[];
  const taipeiDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' });
  do {
    const page=await get('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(calendar)+'/events?'+p);
    for (const item of page.items||[]) {
      if (item.status === 'cancelled') continue;
      const start = item.start;
      const day = start?.date ?? (start?.dateTime && taipeiDay.format(new Date(start.dateTime)));
      const hours = (Date.parse(item.end?.dateTime) - Date.parse(start?.dateTime)) / 3600000;
      if (day?.startsWith(month)) events.push({date:day,title:norm(item.summary),...(hours>0 && hours<24 ? {hours} : {})});
    }
    if (!page.nextPageToken) break;
    p.set('pageToken',page.nextPageToken);
  } while (true);
  return events;
}

export async function read115Roster(get, tab) {
  const grade = rosterTabs.indexOf(tab) + 1;
  if (!grade) throw Error('年級不在 115 名冊範圍。');
  const [header] = await ranges(get, tab, ['1:1']);
  const h = header[0] || [];
  if (h[1] !== '學生ID' || h[6] !== '高中' || h[7] !== '姓名') throw Error(tab + ' 的基本資料欄已變更。');
  const columns = [];
  h.forEach((value, i) => {
    const title = norm(value);
    if (title.startsWith('[115-' + grade + '-') && /^\[115-[123]-[12]\]/.test(title) &&
        !/老師|輔導|自習|週[一二三四五六日]|高[一二三][上下]$/.test(title)) columns.push({title, letter:col(i+1)});
  });
  if (!columns.length || new Set(columns.map(c=>c.title)).size !== columns.length) throw Error(tab+' 的課程欄位缺少或重複。');
  const [ids, profiles, ...marks] = await ranges(get, tab, ['B2:B','G2:H',...columns.map(c=>c.letter+'2:'+c.letter)]);
  const people = profiles.flatMap(([school,name],i) => norm(name) ? [{
    tab, row:i+2, id:norm(ids[i]?.[0]), name:norm(name), school:norm(school),
    courses:columns.map((c,j)=>({title:c.title,mark:norm(marks[j][i]?.[0]).toLowerCase()})).filter(c=>c.mark && c.mark !== '0')
  }] : []);
  return {tab, columns:columns.map(c=>c.title), people};
}

export function changesSince(previous, current) {
  const list = [];
  const index = rows => {
    const byId = new Map();
    for (const r of rows) {
      if (!r.id) throw Error(r.tab+' 第 '+r.row+' 列缺少學生 ID，請先核對。');
      const key = r.tab+'|'+r.id;
      if (byId.has(key)) throw Error(r.tab+' 有重複學生 ID，請先核對。');
      byId.set(key,r);
    }
    return byId;
  };
  const before=index(previous), after=index(current);
  for (const key of new Set([...before.keys(),...after.keys()])) {
    const old=before.get(key), person=after.get(key);
    if (!person) { list.push({person:old, label:'名冊移除，待查',title:''});continue; }
    if (old && (old.name!==person.name || old.school!==person.school)) list.push({person,label:'基本資料變更',title:''});
    if (!old) list.push({person,label:'名冊新增',title:''});
    const a = new Map((old?.courses || []).map(c=>[c.title,c.mark]));
    const b = new Map(person.courses.map(c=>[c.title,c.mark]));
    for (const title of new Set([...a.keys(),...b.keys()])) {
      const from=a.get(title)||'', to=b.get(title)||'';
      if (from===to) continue;
      const active = mark => ['1','v'].includes(mark);
      const label = !from && active(to) ? '可能新進／加科' : active(from) && !to ? '可能退科' : '標記變更';
      list.push({person,title,label,from,to});
    }
  }
  return list;
}

export function billMovementDate(subject, direction) {
  const text = [subject.info, subject.note].filter(Boolean).join('；');
  const verb = direction==='退' ? '(?:退班|退課|退科|退出)' : '(?:入班|進班|加科|插班)';
  const date = '(\\d{4})[-/年](\\d{1,2})[-/月](\\d{1,2})(?:日)?';
  const found=new Set();
  for(const pattern of [verb+'(?:生效)?(?:日期|日)?[ ：:]*'+date,date+'[ 起開始]*'+verb]){
    for(const m of text.matchAll(new RegExp(pattern,'g'))){
      const iso=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');
      const parsed=new Date(iso+'T00:00:00Z');
      if(Number.isFinite(+parsed) && parsed.toISOString().slice(0,10)===iso) found.add(iso);
    }
  }
  return found.size===1 ? [...found][0] : '';
}

export function calendarGrade(cohort) {
  return String(cohort).match(/高[一二三]/)?.[0] || '';
}
export function calendarCourseHint(title) {
  return (String(title).match(/高[一二三]|[上下]學期|暑期|學測|分科|竹中|竹北|竹女|明軒|黃浩|周逸|粘立|小[楊揚]|數學|物理|化學|生物|地科|英文|模考|停課|取消|休課|不收費|補課|複習|進度|調課|加課|預計/g)||[]).join(' ');
}

export function billingCourseName(value) {
  const aliases={'浩數':'黃浩數學','軒數':'明軒數學','中數':'竹中數學','小楊英文':'英文','小揚英文':'英文','學測英':'學測英文','學測浩數':'學測黃浩數學','學測黃浩':'學測黃浩數學','學測軒數':'學測明軒數學','學測明軒':'學測明軒數學','分科浩數':'分科黃浩數學','分科軒數':'分科明軒數學'};
  const name=norm(value);
  return aliases[name] || name;
}

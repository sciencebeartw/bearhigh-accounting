import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBill,findBills,findRoster,monthEvents} from '../public/js/google-accounting.mjs';
const headers=['姓名','學校','年級','英文 [內容]','英文 [資訊]','英文 [原價]','英文 [統一扣課]','英文 [個別扣課]','英文 [備註]','英文 [小計]','套用合報優惠','合報總折扣','前期課程原價','前期已繳扣抵','其他折扣','本期學費總計'];
const row=['範例','示範高中','高一','英文','24 堂',24000,0,0,'',24000,'兩科',5800,24000,21600,0,20600];
test('reads additional tuition from saved bill, preserving prior credit separately',()=>{
  const bill=parseBill(headers,row);
  assert.equal(bill.total,20600);assert.equal(bill.credit,21600);assert.equal(bill.subjects[0].subtotal,24000);
  assert.throws(()=>parseBill(headers,[...row.slice(0,-1),'#REF!']));
  assert.throws(()=>parseBill(headers,[...row.slice(0,-1),42200]));
});
test('multiple records stay separate, including a previous row and a supplement',async()=>{
  let calls=0;
  const get=async()=>({valueRanges:(calls++ ? [[row],[row]] : [[headers],[['範例'],['__SEPARATOR__'],['範例']]]).map(values=>({values}))});
  const bills=await findBills(get,'【核對】範例',{name:'範例',school:'示範高中'});
  assert.deepEqual(bills.map(r=>r.row),[2,4]);
});
test('same-name students are blocked before profile read',async()=>{
  const h=Array(18).fill('');h[1]='學生ID';h[6]='高中';h[7]='姓名';
  await assert.rejects(findRoster(async()=>({valueRanges:[{values:[h]},{values:[['範例'],['範例']]}]}),'112高一','範例'),/同名/);
});
test('calendar includes all-day classes, paginates, uses Taipei dates and skips cancellations',async()=>{
  let n=0;
  const events=await monthEvents(async url=>{
    const p=new URL(url).searchParams;
    assert.equal(p.get('timeMax'),'2027-01-01T00:00:00+08:00');
    if (n++===0) return {items:[{summary:'取消',status:'cancelled',start:{dateTime:'2026-12-01T02:00:00Z'}},{summary:'高一竹中數學',start:{date:'2026-12-01'}}],nextPageToken:'second'};
    assert.equal(p.get('pageToken'),'second');
    return {items:[{summary:' 高一物理補課 ',start:{dateTime:'2026-11-30T17:00:00Z'}}]};
  },'2026-12');
  assert.deepEqual(events,[{date:'2026-12-01',title:'高一竹中數學'},{date:'2026-12-01',title:'高一物理補課'}]);
});

import {changesSince,billMovementDate,calendarCourseHint,billingCourseName} from '../public/js/google-accounting.mjs';
import {classifyCalendar} from '../functions/calendar.mjs';

test('movement compares stable IDs and distinguishes mark change from withdrawal',()=>{
  const p={tab:'112高一',id:'s',name:'測試',school:'測試高中',courses:[{title:'[115-1-1]物理',mark:'v'}]};
  assert.equal(changesSince([p],[{...p,row:4}]).length,0);
  assert.equal(changesSince([p],[{...p,courses:[{...p.courses[0],mark:'1'}]}])[0].label,'標記變更');
  assert.equal(changesSince([p],[{...p,courses:[]}])[0].label,'可能退科');
  assert.equal(changesSince([p],[])[0].label,'名冊移除，待查');
  assert.throws(()=>changesSince([], [p,p]),/重複/);
});
test('personal dates require matching action, valid year and one unambiguous day',()=>{
  assert.equal(billMovementDate({info:'自 2026/8/3 起 共24堂',note:'繳費日 2026/7/30'},'進'),'');
  assert.equal(billMovementDate({info:'入班日期 2026/8/17'},'進'),'2026-08-17');
  assert.equal(billMovementDate({note:'2026/12/1起退班'},'退'),'2026-12-01');
  assert.equal(billMovementDate({note:'退班 2026/2/30'},'退'),'');
  assert.equal(billMovementDate({note:'進班 2026/8/17，進班 2026/8/24'},'進'),'');
});
test('calendar model receives curriculum terms and rejects invented course indices',async()=>{
  assert.equal(calendarCourseHint('高二明軒數學16(補10/23課 四樓教室)'), '高二 明軒 數學');
  assert.equal(billingCourseName('學測軒數'), billingCourseName('學測明軒'));
  const mock=async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'{"indices":[99]}'}]}]})});
  await assert.rejects(classifyCalendar({titles:['物理'],courses:['高一物理']},'test',mock),/invalid-model-result/);
});

test('行事曆用起訖計算堂課時數，全天事件保留空白',async()=>{
  const start={dateTime:'2026-11-01T15:00:00+08:00'};
  const end={dateTime:'2026-11-01T17:30:00+08:00'};
  const result=await monthEvents(async()=>({items:[{summary:'物理',start,end},{summary:'數學',start:{date:'2026-11-02'},end:{date:'2026-11-03'}}]}),'2026-11');
  assert.equal(result[0].hours,2.5);
  assert.equal(result[1].hours,undefined);
});

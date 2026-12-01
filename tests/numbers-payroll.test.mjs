import test from 'node:test';
import assert from 'node:assert/strict';
import { numbersPayrollHtml, draftSessionHours } from '../public/js/numbers-payroll.mjs';

const perHead = { mode:'per_head', headRate:670, teacherPerHead:335, sharePercent:50 };
const guarantee = { mode:'mingxuan', baseRate:4500, threshold:15, extraPerStudent:300 };

function course(name,rule,amount,headcount) {
  return { courseName:name, teacherName:'甲師', payrollRule:rule, sessionCount:1, total:amount,
    sessionDetails:[{date:'2026-11-05', hours:3, headcount, amount}] };
}

test('一位薪資歸屬老師合併多班與舊快照的不同計薪方式，普通班排在竹中前',()=>{
  const classes = [course('高一竹中數學',guarantee,4800,16),course('高一數學',perHead,3350,10)];
  const teachers = [3350,4800].map(total=>({teacherName:'甲師',total}));
  teachers.push({teacherName:'乙師', total:1300});
  const report = numbersPayrollHtml({month:'2026-11',classes,teachers,total:9450},{teacherName:'甲師'});
  assert.equal(report.match(/<section class="payee">/g).length,1);
  assert.doesNotMatch(report,/乙師/);
  assert.ok(report.indexOf('<td>高一數學') < report.indexOf('<td>高一竹中數學'));
  assert.match(report,/分潤\(50%\)/);
  assert.match(report,/保底鐘點/);
  assert.match(report,/\$300</);
  assert.match(report,/<td>6\.0hr<\/td>.*\$8,150/);
});

test('舊快照標記缺少時數、課程名稱及人工調整後的原月結總計',()=>{
  const c = course('高二數學 <補課>',{},200,10);
  delete c.sessionDetails[0].hours;
  const report = numbersPayrollHtml({month:'2026-11',classes:[c],teachers:[{teacherName:'甲師',total:300}],total:300});
  assert.match(report,/高二數學 &lt;補課&gt;/);
  assert.match(report,/月合計待核/);
  assert.match(report,/相差 \$100/);
  assert.match(report,/<td>總計<\/td><td>待核<\/td><td><\/td><td><\/td><td>\$300/);
});

test('未核點名與入退班姓名跟著該堂，舊快照也能由異動摘要補出姓名',()=>{
  const c=course('測試班',perHead,335,1);
  c.sessionDetails[0].headcountSource='system_unverified';
  c.movementSummary=[{date:'2026-11-05',joinedNames:['示例甲'],withdrawnNames:['示例乙']}];
  const out=numbersPayrollHtml({month:'2026-11',classes:[c],teachers:[{teacherName:'甲師',total:335}],total:335});
  const [slip,audit] = out.split('<section class="audit">');
  assert.match(slip,/<td>1人<\/td>/);
  assert.match(slip,/<footer>.*11\/5　測試班　入班　示例甲　退班　示例乙/);
  assert.doesNotMatch(slip.split('<footer>')[0],/示例甲|示例乙/);
  assert.match(audit,/<td>11\/5<\/td><td>測試班<\/td><td>1人<\/td><td>待核點名。入班　示例甲。退班　示例乙（本堂起不計）/);
  assert.match(out,/border-collapse: separate; border-spacing: 0/);
  assert.match(out,/font: 10pt Arial,"PingFang TC"/);
});

test('高中每堂三小時；國三自然科學班沿用其獨立時數來源',()=>{
  const resolve=(month,title,hours,block={},teacher='明軒')=>draftSessionHours(month,{courseTitle:title,hours},block,teacher,'');
  assert.deepEqual(resolve('2026-11','學測黃浩數學25',10/3),{hours:3});
  assert.deepEqual(resolve('2026-12','課程',null,{course:{cohort:'115高二'}}),{hours:3});
  assert.deepEqual(resolve('2026-11','高一明軒數學19',null,{teacher:{hoursPerSession:2}}),{hours:3});
  assert.deepEqual(resolve('2026-11','自然科學班(化鈞)',2.5,{},'周逸'),{hours:2.5});
  assert.deepEqual(resolve('2026-11','自然科學班',null,{},'周逸'),{hours:3,hoursSource:'10 月同班 Numbers 紀錄'});
  assert.deepEqual(resolve('2026-12','自然科學班',null,{},'周逸'),{hours:null});
});

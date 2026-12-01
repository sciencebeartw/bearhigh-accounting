import test from 'node:test';
import assert from 'node:assert/strict';
import { numbersPayrollHtml } from '../public/js/numbers-payroll.mjs';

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

test('舊快照保留缺少時數的空格、課程名稱及人工調整後的原月結總計',()=>{
  const c = course('高二數學 <補課>',{},200,10);
  delete c.sessionDetails[0].hours;
  const report = numbersPayrollHtml({month:'2026-11',classes:[c],teachers:[{teacherName:'甲師',total:300}],total:300});
  assert.match(report,/高二數學 &lt;補課&gt;/);
  assert.match(report,/空白時數/);
  assert.match(report,/相差 \$100/);
  assert.match(report,/<td>總計<\/td><td><\/td><td><\/td><td><\/td><td>\$300/);
});

test('未核點名與入退班姓名跟著該堂，舊快照也能由異動摘要補出姓名',()=>{
  const c=course('測試班',perHead,335,1);
  c.sessionDetails[0].headcountSource='system_unverified';
  c.movementSummary=[{date:'2026-11-05',joinedNames:['示例甲'],withdrawnNames:['示例乙']}];
  const out=numbersPayrollHtml({month:'2026-11',classes:[c],teachers:[{teacherName:'甲師',total:335}],total:335});
  const [slip,audit] = out.split('<section class="audit">');
  assert.match(slip,/<td>1人<\/td>/);
  assert.doesNotMatch(slip,/示例甲|示例乙|待核點名/);
  assert.match(audit,/<td>11\/5<\/td><td>測試班<\/td><td>1人<\/td><td>待核點名。入班　示例甲。退班　示例乙（本堂起不計）/);
  assert.match(out,/border-collapse: separate; border-spacing: 0/);
  assert.match(out,/font: 10pt Arial,"PingFang TC"/);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import { calculateTuitionAllocation } from '../public/js/pricing.mjs';
import { validateQuickEnrollmentCourseRows } from '../public/js/quick-enrollment.mjs';
import {
  applySessionAttendanceVerification,
  attendanceVerificationErrors,
  buildSessionHeadcountRows,
  effectiveSessionsForEvents,
  parseCourseSessionDates,
  sessionDatesToText,
  validateSessionDatePlan
} from '../public/js/sessions.mjs';

test('current four-subject package applies the confirmed 5000 discount', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['math_mingxuan', 'physics', 'chemistry', 'biology'],
    paidAmount: 81400
  });

  assert.equal(result.errors.length, 0);
  assert.equal(result.totals.listPrice, 86400);
  assert.equal(result.totals.base, 81400);
  assert.equal(result.totals.builtInPackageDiscount, 5000);
  assert.equal(result.rows.reduce((sum, row) => sum + row.revenueAmount, 0), 81400);
});

test('current three-subject package splits to 20600 each', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['physics', 'chemistry', 'biology'],
    paidAmount: 61800
  });

  assert.equal(result.errors.length, 0);
  assert.equal(result.totals.listPrice, 64800);
  assert.equal(result.totals.base, 61800);
  assert.equal(result.totals.builtInPackageDiscount, 3000);
  assert.deepEqual(
    Object.fromEntries(result.rows.map((row) => [row.courseId, row.revenueAmount])),
    { biology: 20600, chemistry: 20600, physics: 20600 }
  );
  assert.equal(result.rows.reduce((sum, row) => sum + row.builtInPackageDiscount, 0), 3000);
});

test('current four-course onboarding allocation splits to 20350 each', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['course-a', 'course-b', 'course-c', 'course-d']
  });

  assert.equal(result.totals.expectedRevenue, 81400);
  assert.deepEqual(result.rows.map((row) => row.revenueAmount), [20350, 20350, 20350, 20350]);
});

test('multi-course onboarding validates each tuition amount and first class date', () => {
  const result = validateQuickEnrollmentCourseRows([
    { courseId: 'math', courseName: '數學', tuitionAmount: '21,100', firstClassDate: '2026-08-01' },
    { courseId: 'english', courseName: '英文', tuitionAmount: 21100, firstClassDate: '2026-08-02' }
  ]);

  assert.deepEqual(result.errors, []);
  assert.equal(result.totalTuition, 42200);
});

test('multi-course onboarding rejects missing date and non-positive allocation', () => {
  const result = validateQuickEnrollmentCourseRows([
    { courseId: 'math', courseName: '數學', tuitionAmount: 0, firstClassDate: '' }
  ]);

  assert.match(result.errors.join('\n'), /實際收入必須大於 0/);
  assert.match(result.errors.join('\n'), /必須填學生第一堂日期/);
});

test('legacy two-subject package splits to 16300 each', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'legacy_16800_24',
    courses: ['physics', 'chemistry'],
    paidAmount: 32600
  });

  assert.equal(result.totals.base, 32600);
  assert.equal(result.totals.listPrice, 33600);
  assert.equal(result.totals.builtInPackageDiscount, 1000);
  assert.deepEqual(
    Object.fromEntries(result.rows.map((row) => [row.courseId, row.revenueAmount])),
    { chemistry: 16300, physics: 16300 }
  );
});

test('biology-earth special package matches golden sample', () => {
  const result = calculateTuitionAllocation({
    packageId: 'biology_earth_12000',
    courses: ['biology', 'earth_science'],
    paidAmount: 12000
  });

  assert.deepEqual(
    Object.fromEntries(result.rows.map((row) => [row.courseId, row.revenueAmount])),
    { biology: 5140, earth_science: 6860 }
  );
});

test('no course is an error and produces no allocation rows', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: [],
    paidAmount: 21600
  });

  assert.deepEqual(result.rows, []);
  assert.match(result.errors.join('\n'), /請至少選擇一門課/);
});

test('special package requires matching selected courses', () => {
  const result = calculateTuitionAllocation({
    packageId: 'biology_earth_12000',
    courses: ['biology'],
    paidAmount: 12000
  });

  assert.match(result.errors.join('\n'), /特殊套餐需要勾選：地科/);
});

test('invalid and negative money fields are errors', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['physics'],
    paidAmount: 'abc',
    voucher: '-100'
  });

  assert.match(result.errors.join('\n'), /學費抵用券 必須是 0 或正數/);
  assert.match(result.errors.join('\n'), /實收金額 必須是 0 或正數/);
});

test('voucher is tracked separately while revenue sums to paid amount', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['physics', 'chemistry'],
    voucher: 3000,
    paidAmount: 39200
  });

  assert.equal(result.totals.base, 42200);
  assert.equal(result.totals.voucher, 3000);
  assert.equal(result.totals.paid, 39200);
  assert.equal(result.rows.reduce((sum, row) => sum + row.voucher, 0), 3000);
  assert.equal(result.rows.reduce((sum, row) => sum + row.revenueAmount, 0), 39200);
});

test('custom paid amount keeps warning and allocates by paid total', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['physics'],
    paidAmount: 20000
  });

  assert.equal(result.rows[0].revenueAmount, 20000);
  assert.match(result.warnings.join('\n'), /實收 20000 與規則推算 21600 不同/);
});

test('explicit zero paid amount is kept as zero', () => {
  const result = calculateTuitionAllocation({
    pricingVersion: 'current_21600_24',
    courses: ['physics'],
    paidAmount: 0
  });

  assert.equal(result.totals.paid, 0);
  assert.equal(result.rows[0].revenueAmount, 0);
  assert.match(result.warnings.join('\n'), /實收 0 與規則推算 21600 不同/);
});

test('session dates infer withdrawal session from effective date', () => {
  const sessions = parseCourseSessionDates(`
    2026-05-03
    2026-05-10
    2026-05-17
    2026-05-24
  `);
  const result = effectiveSessionsForEvents(4, [
    { date: '2026-05-12', action: '退出', sessionNo: '' }
  ], sessions);

  assert.equal(result.sessions, 2);
  assert.match(result.note, /退出第 3 堂/);
  assert.match(result.note, /由日期推算/);
});

test('manual session number remains authoritative over date plan', () => {
  const sessions = parseCourseSessionDates('2026-05-03\n2026-05-10\n2026-05-17\n2026-05-24');
  const result = effectiveSessionsForEvents(4, [
    { date: '2026-05-12', action: '加入', sessionNo: '2' }
  ], sessions);

  assert.equal(result.sessions, 3);
  assert.match(result.note, /加入第 2 堂/);
});

test('session date plan rejects out-of-order dates', () => {
  const sessions = parseCourseSessionDates('2026-05-17\n2026-05-10\n2026-05-24');
  const errors = validateSessionDatePlan(sessions, 3);

  assert.match(errors.join('\n'), /第 2 堂日期必須晚於第 1 堂/);
});

test('session date plan requires expected session count when provided', () => {
  const sessions = parseCourseSessionDates('2026-05-03\n2026-05-10\n2026-05-17');
  const errors = validateSessionDatePlan(sessions, 4);

  assert.match(errors.join('\n'), /堂次日期 3 筆，與本月堂數 4 不一致/);
});

test('join date counts that session and withdrawal date excludes that session', () => {
  const sessions = parseCourseSessionDates('2026-06-01\n2026-06-08\n2026-06-15\n2026-06-22');
  const joinEvents = [{ date: '2026-06-08', action: '加入' }];
  const withdrawEvents = [{ date: '2026-06-15', action: '退出' }];
  const students = [
    { name: '新生', events: joinEvents, effective: effectiveSessionsForEvents(4, joinEvents, sessions) },
    { name: '退班生', events: withdrawEvents, effective: effectiveSessionsForEvents(4, withdrawEvents, sessions) }
  ];
  const rows = buildSessionHeadcountRows(sessions, students);

  assert.deepEqual(rows.map((row) => row.headcount), [1, 2, 1, 1]);
  assert.deepEqual(rows[1].joinedNames, ['新生']);
  assert.deepEqual(rows[2].withdrawnNames, ['退班生']);
});

test('calendar session notes round-trip without silently changing headcount', () => {
  const sessions = parseCourseSessionDates('2026-06-12\n2026-06-19 | 不收費');
  const rows = buildSessionHeadcountRows(sessions, [
    { name: '學生', events: [], effective: effectiveSessionsForEvents(2, [], sessions) }
  ]);

  assert.equal(sessions[1].status, '不收費');
  assert.equal(rows[1].status, '不收費');
  assert.equal(rows[1].headcount, 1);
  assert.match(sessionDatesToText(sessions), /2026-06-19 \| 不收費/);
});

test('attendance verification keeps calculated headcount until a checked value is entered', () => {
  const rows = applySessionAttendanceVerification([
    { sessionNo: 1, date: '2026-07-02', headcount: 41 }
  ], [{ sessionNo: 1, date: '2026-07-02', verifiedHeadcount: '' }]);

  assert.equal(rows[0].headcount, 41);
  assert.equal(rows[0].isVerified, false);
  assert.match(attendanceVerificationErrors(rows, { calendarChecked: true }).join('\n'), /尚未核對點名人數/);
});

test('attendance override requires a reason and becomes the payroll headcount', () => {
  const withoutReason = applySessionAttendanceVerification([
    { sessionNo: 1, date: '2026-07-02', headcount: 41 }
  ], [{ sessionNo: 1, date: '2026-07-02', verifiedHeadcount: 43 }]);
  assert.equal(withoutReason[0].headcount, 43);
  assert.equal(withoutReason[0].difference, 2);
  assert.match(attendanceVerificationErrors(withoutReason, { calendarChecked: true }).join('\n'), /差異原因/);

  const withReason = applySessionAttendanceVerification([
    { sessionNo: 1, date: '2026-07-02', headcount: 41 }
  ], [{ sessionNo: 1, date: '2026-07-02', verifiedHeadcount: 43, verificationNote: '點名單實到' }]);
  assert.deepEqual(attendanceVerificationErrors(withReason, { calendarChecked: true }), []);
});

test('calendar confirmation is required before payroll can be locked', () => {
  const rows = applySessionAttendanceVerification([
    { sessionNo: 1, date: '2026-07-02', headcount: 41 }
  ], [{ sessionNo: 1, date: '2026-07-02', verifiedHeadcount: 41 }]);

  assert.match(attendanceVerificationErrors(rows, { calendarChecked: false }).join('\n'), /Google 行事曆/);
});

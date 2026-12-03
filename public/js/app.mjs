import {numbersPayrollHtml,draftSessionHours} from './numbers-payroll.mjs?v=20261202_high_three_hours';
import { packageShares, planEnrollmentMoney } from './enrollment-package.mjs';
import { listBills, findBills, findRoster, monthEvents, rosterTabs, read115Roster, changesSince, billMovementDate, billingCourseName, calendarCourseHint, calendarGrade } from './google-accounting.mjs?v=20261202_payroll_hours';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth,
  getRedirectResult,
  reauthenticateWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  get,
  getDatabase,
  runTransaction,
  ref,
  set,
  update
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js';
import { firebaseConfig } from './firebase-config.mjs';
import {
  COURSE_CATALOG,
  PRICING_RULES,
  calculateTuitionAllocation,
  formatMoney
} from './pricing.mjs';
import {
  applySessionAttendanceVerification,
  attendanceVerificationErrors,
  buildSessionHeadcountRows,
  monthlyPayrollMembership,
  normalizeIsoDate,
  parseCourseSessionDates,
  sessionDatesToText,
  validateSessionDatePlan
} from './sessions.mjs?v=20261203_review_flow';
import { mergeCleanTeacherRows } from './clean-teacher-rows.mjs';
import {
  buildReceivableReallocation,
  calculateWithdrawalRefund,
  remainingWithdrawalPrice,
  distributeRemainingTuition,
  withdrawalPerSessionAmount
} from './withdrawal.mjs?v=20261202_price_family';
import {
  buildClassTransferRecords,
  transferCourseSubject,
  transferStudentIdsForCourse,
  validateClassTransfer
} from './transfers.mjs';
import {
  payrollAmountForSession,
  payrollRuleLabel,
  resolvePayrollRule
} from './payroll-rules.mjs';
import { validateQuickEnrollmentCourseRows } from './quick-enrollment.mjs';

const storageKey = 'bearhigh.accounting.v1';
const accountingRoot = 'accounting';
const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const database = getDatabase(firebaseApp);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
const state = loadState();
let clearArmedUntil = 0;
let currentUser = null;
let reviewLoadedUid = '';
let selectedStudentId = null;
let selectedMasterCourseId = '';
let selectedMasterTeacherId = '';
let selectedCleanStudentId = '';
let selectedCleanTeacherCourseId = '';
let cleanStudentSelectionTouched = false;
let masterImportPreview = null;
let payrollPreview = null;
let payrollSettlement = null;
let sessionPlanEditorKey = '';
let payrollSessionVerificationDraft = {};

state.tuitionPayments ||= [];
state.membershipEvents ||= [];
state.classTransfers ||= [];
state.payrollRuns ||= [];
state.payrollSettlements ||= [];
state.studentProfiles ||= {};
state.studentNotes ||= [];
state.courseSessionPlans ||= {};
state.manualStudents ||= [];
state.manualTerms ||= [];
state.manualTeachers ||= [];
state.manualCourses ||= [];
state.manualCourseEnrollments ||= [];
state.accountingAccounts ||= defaultAccountingAccounts();
state.receivables ||= [];
state.paymentLedger ||= [];
state.auditLogs ||= [];
state.termPrices ||= [];
state.refundCases ||= [];
state.operationVersions={};
state.importSnapshot ||= null;

function defaultAccountingAccounts() {
  return [
    { id: 'income_tuition', code: '4101', name: '學費收入', type: '收入', purpose: '學生學費、分科收入與已收款認列' },
    { id: 'discount_package', code: '4201', name: '合報優惠', type: '折扣', purpose: '兩科、三科合報造成的折扣' },
    { id: 'discount_voucher', code: '4202', name: '學費抵用券', type: '折扣', purpose: '抵用券、折抵與其他學費優惠' },
    { id: 'ar_tuition', code: '1101', name: '學費應收', type: '應收', purpose: '尚未收齊的學生學費' },
    { id: 'cash_on_hand', code: '1001', name: '現金', type: '現金', purpose: '現金收款' },
    { id: 'bank_main', code: '1002', name: '銀行帳戶', type: '銀行', purpose: '轉帳、匯款與主要銀行入帳' },
    { id: 'payroll_expense', code: '5101', name: '老師薪資費用', type: '薪資費用', purpose: '月底老師薪資與分潤成本' }
  ];
}

const elements = {
  appShell: document.querySelector('#appShell'),
  loginGate: document.querySelector('#loginGate'),
  loginGateSignIn: document.querySelector('#loginGateSignIn'),
  loginGateStatus: document.querySelector('#loginGateStatus'),
  tabs: document.querySelectorAll('.tab'),
  toolsMenu: document.querySelector('#toolsMenu'),
  panels: document.querySelectorAll('.panel'),
  monthlyWorkflowBuildFromImport: document.querySelector('#monthlyWorkflowBuildFromImport'),
  monthlyWorkflowBuildSettlement: document.querySelector('#monthlyWorkflowBuildSettlement'),
  monthlyWorkflowChecklist: document.querySelector('#monthlyWorkflowChecklist'),
  monthlyWorkflowCourseRows: document.querySelector('#monthlyWorkflowCourseRows'),
  monthlyWorkflowMonth: document.querySelector('#monthlyWorkflowMonth'),
  monthlyWorkflowOpenMovement: document.querySelector('#monthlyWorkflowOpenMovement'),
  monthlyWorkflowOpenPayroll: document.querySelector('#monthlyWorkflowOpenPayroll'),
  monthlyWorkflowPrintSettlement: document.querySelector('#monthlyWorkflowPrintSettlement'),
  monthlyWorkflowSaveSettlement: document.querySelector('#monthlyWorkflowSaveSettlement'),
  monthlyWorkflowSummary: document.querySelector('#monthlyWorkflowSummary'),
  monthlyWorkflowTeacherRows: document.querySelector('#monthlyWorkflowTeacherRows'),
  workbenchOpenAccounting: document.querySelector('#workbenchOpenAccounting'),
  workbenchOpenStudent: document.querySelector('#workbenchOpenStudent'),
  cleanMovementCourse: document.querySelector('#cleanMovementCourse'),
  cleanMovementForm: document.querySelector('#cleanMovementForm'),
  cleanMovementRows: document.querySelector('#cleanMovementRows'),
  cleanMovementStudent: document.querySelector('#cleanMovementStudent'),
  cleanMovementSummary: document.querySelector('#cleanMovementSummary'),
  classTransferForm: document.querySelector('#classTransferForm'),
  classTransferStudent: document.querySelector('#classTransferStudent'),
  classTransferFromCourse: document.querySelector('#classTransferFromCourse'),
  classTransferToCourse: document.querySelector('#classTransferToCourse'),
  classTransferSummary: document.querySelector('#classTransferSummary'),
  quickEnrollmentForm: document.querySelector('#quickEnrollmentForm'),
  quickEnrollmentStudent: document.querySelector('#quickEnrollmentStudent'),
  quickEnrollmentStudentSearch: document.querySelector('#quickEnrollmentStudentSearch'),
  quickEnrollmentCohort: document.querySelector('#quickEnrollmentCohort'),
  quickEnrollmentCourses: document.querySelector('#quickEnrollmentCourses'),
  quickEnrollmentPricingMode: document.querySelector('#quickEnrollmentPricingMode'),
  quickEnrollmentApplyPackage: document.querySelector('#quickEnrollmentApplyPackage'),
  quickEnrollmentSummary: document.querySelector('#quickEnrollmentSummary'),
  cleanPayrollMonth: document.querySelector('#cleanPayrollMonth'),
  cleanPayrollRows: document.querySelector('#cleanPayrollRows'),
  cleanPayrollSummary: document.querySelector('#cleanPayrollSummary'),
  cleanPayrollTeacher: document.querySelector('#cleanPayrollTeacher'),
  cleanStudentArchive: document.querySelector('#cleanStudentArchive'),
  cleanStudentCourseFilter: document.querySelector('#cleanStudentCourseFilter'),
  cleanStudentCourseRows: document.querySelector('#cleanStudentCourseRows'),
  cleanStudentDetail: document.querySelector('#cleanStudentDetail'),
  cleanStudentForm: document.querySelector('#cleanStudentForm'),
  cleanStudentFormCohort: document.querySelector('#cleanStudentFormCohort'),
  cleanStudentGradeFilter: document.querySelector('#cleanStudentGradeFilter'),
  cleanStudentNew: document.querySelector('#cleanStudentNew'),
  cleanStudentSearch: document.querySelector('#cleanStudentSearch'),
  cleanStudentSelect: document.querySelector('#cleanStudentSelect'),
  cleanStudentSummary: document.querySelector('#cleanStudentSummary'),
  cleanStudentTermFilter: document.querySelector('#cleanStudentTermFilter'),
  cleanTeacherArchive: document.querySelector('#cleanTeacherArchive'),
  cleanTeacherCourseDetail: document.querySelector('#cleanTeacherCourseDetail'),
  cleanTeacherCourseRows: document.querySelector('#cleanTeacherCourseRows'),
  cleanTeacherForm: document.querySelector('#cleanTeacherForm'),
  cleanTeacherNew: document.querySelector('#cleanTeacherNew'),
  cleanTeacherSearch: document.querySelector('#cleanTeacherSearch'),
  cleanTeacherSelect: document.querySelector('#cleanTeacherSelect'),
  cleanTeacherSummary: document.querySelector('#cleanTeacherSummary'),
  cleanTeacherTermFilter: document.querySelector('#cleanTeacherTermFilter'),
  tuitionForm: document.querySelector('#tuitionForm'),
  eventForm: document.querySelector('#eventForm'),
  payrollForm: document.querySelector('#payrollForm'),
  payrollCalcAdjustment: document.querySelector('#payrollCalcAdjustment'),
  payrollCalcFixedRate: document.querySelector('#payrollCalcFixedRate'),
  payrollCalcMonth: document.querySelector('#payrollCalcMonth'),
  payrollCalcNote: document.querySelector('#payrollCalcNote'),
  payrollCalcSessions: document.querySelector('#payrollCalcSessions'),
  payrollCalcShare: document.querySelector('#payrollCalcShare'),
  payrollCalcTeacher: document.querySelector('#payrollCalcTeacher'),
  payrollCloseRows: document.querySelector('#payrollCloseRows'),
  payrollCloseSummary: document.querySelector('#payrollCloseSummary'),
  payrollSettlementClassRows: document.querySelector('#payrollSettlementClassRows'),
  payrollSettlementHeadRate: document.querySelector('#payrollSettlementHeadRate'),
  payrollSettlementHourlyRate: document.querySelector('#payrollSettlementHourlyRate'),
  payrollSettlementHours: document.querySelector('#payrollSettlementHours'),
  payrollSettlementMinBase: document.querySelector('#payrollSettlementMinBase'),
  payrollSettlementMinBonus: document.querySelector('#payrollSettlementMinBonus'),
  payrollSettlementMinThreshold: document.querySelector('#payrollSettlementMinThreshold'),
  payrollSettlementMonth: document.querySelector('#payrollSettlementMonth'),
  payrollSettlementArchiveRows: document.querySelector('#payrollSettlementArchiveRows'),
  payrollSettlementScienceRate: document.querySelector('#payrollSettlementScienceRate'),
  payrollSettlementShare: document.querySelector('#payrollSettlementShare'),
  payrollSettlementSummary: document.querySelector('#payrollSettlementSummary'),
  payrollSettlementTeacherRows: document.querySelector('#payrollSettlementTeacherRows'),
  payrollEventAction: document.querySelector('#payrollEventAction'),
  payrollEventDate: document.querySelector('#payrollEventDate'),
  payrollEventList: document.querySelector('#payrollEventList'),
  payrollEventNote: document.querySelector('#payrollEventNote'),
  payrollEventSessionNo: document.querySelector('#payrollEventSessionNo'),
  payrollEventStudent: document.querySelector('#payrollEventStudent'),
  payrollEventStudentOptions: document.querySelector('#payrollEventStudentOptions'),
  payrollPreviewRows: document.querySelector('#payrollPreviewRows'),
  payrollPreviewSummary: document.querySelector('#payrollPreviewSummary'),
  payrollRosterBlock: document.querySelector('#payrollRosterBlock'),
  payrollCalendarChecked: document.querySelector('#payrollCalendarChecked'),
  payrollRuleSummary: document.querySelector('#payrollRuleSummary'),
  payrollSessionDates: document.querySelector('#payrollSessionDates'),
  payrollSessionHeadcount: document.querySelector('#payrollSessionHeadcount'),
  payrollSessionSummary: document.querySelector('#payrollSessionSummary'),
  payrollWorkflowRows: document.querySelector('#payrollWorkflowRows'),
  payrollWorkflowSummary: document.querySelector('#payrollWorkflowSummary'),
  previewPayrollRun: document.querySelector('#previewPayrollRun'),
  savePayrollEvent: document.querySelector('#savePayrollEvent'),
  savePayrollSessionPlan: document.querySelector('#savePayrollSessionPlan'),
  savePayrollPreview: document.querySelector('#savePayrollPreview'),
  exportPayrollPreviewCsv: document.querySelector('#exportPayrollPreviewCsv'),
  exportPayrollPreviewPrint: document.querySelector('#exportPayrollPreviewPrint'),
  exportPayrollPreviewXls: document.querySelector('#exportPayrollPreviewXls'),
  buildPayrollSettlement: document.querySelector('#buildPayrollSettlement'),
  buildPayrollSettlementFromImport: document.querySelector('#buildPayrollSettlementFromImport'),
  printPayrollSettlement: document.querySelector('#printPayrollSettlement'),
  savePayrollSettlement: document.querySelector('#savePayrollSettlement'),
  pricingVersion: document.querySelector('#pricingVersion'),
  packageId: document.querySelector('#packageId'),
  courseOptions: document.querySelector('#courseOptions'),
  allocationTotal: document.querySelector('#allocationTotal'),
  allocationWarnings: document.querySelector('#allocationWarnings'),
  allocationRows: document.querySelector('#allocationRows'),
  accountRows: document.querySelector('#accountRows'),
  accountingSummary: document.querySelector('#accountingSummary'),
  agingReport: document.querySelector('#agingReport'),
  auditLogRows: document.querySelector('#auditLogRows'),
  batchPaymentAssetAccount: document.querySelector('#batchPaymentAssetAccount'),
  batchPaymentForm: document.querySelector('#batchPaymentForm'),
  batchPaymentPreview: document.querySelector('#batchPaymentPreview'),
  batchPaymentReceivables: document.querySelector('#batchPaymentReceivables'),
  batchPaymentStudent: document.querySelector('#batchPaymentStudent'),
  cashFlowReport: document.querySelector('#cashFlowReport'),
  eventRows: document.querySelector('#eventRows'),
  exportAccountingReportsCsv: document.querySelector('#exportAccountingReportsCsv'),
  exportPaymentLedgerCsv: document.querySelector('#exportPaymentLedgerCsv'),
  exportReceivablesCsv: document.querySelector('#exportReceivablesCsv'),
  incomeByMonthReport: document.querySelector('#incomeByMonthReport'),
  payrollRows: document.querySelector('#payrollRows'),
  paymentAssetAccount: document.querySelector('#paymentAssetAccount'),
  paymentLedgerForm: document.querySelector('#paymentLedgerForm'),
  paymentLedgerRows: document.querySelector('#paymentLedgerRows'),
  paymentReceivable: document.querySelector('#paymentReceivable'),
  profitLossReport: document.querySelector('#profitLossReport'),
  receivableRows: document.querySelector('#receivableRows'),
  refundPreview: document.querySelector('#refundPreview'),
  refundReceivable: document.querySelector('#refundReceivable'),
  withdrawalStudent: document.querySelector('#withdrawalStudent'),
  withdrawalStudentSearch: document.querySelector('#withdrawalStudentSearch'),
  tuitionRecords: document.querySelector('#tuitionRecords'),
  withdrawalRefundForm: document.querySelector('#withdrawalRefundForm'),
  payrollRecords: document.querySelector('#payrollRecords'),
  importStatus: document.querySelector('#importStatus'),
  importSummary: document.querySelector('#importSummary'),
  importSheetRows: document.querySelector('#importSheetRows'),
  importTeacherRows: document.querySelector('#importTeacherRows'),
  importPayrollBlockRows: document.querySelector('#importPayrollBlockRows'),
  importPayrollRows: document.querySelector('#importPayrollRows'),
  importPayrollSearch: document.querySelector('#importPayrollSearch'),
  importStudentRows: document.querySelector('#importStudentRows'),
  importStudentSearch: document.querySelector('#importStudentSearch'),
  classRosterRows: document.querySelector('#classRosterRows'),
  classRosterSummary: document.querySelector('#classRosterSummary'),
  courseOverviewRows: document.querySelector('#courseOverviewRows'),
  gradeOverviewRows: document.querySelector('#gradeOverviewRows'),
  manualCourseCohort: document.querySelector('#manualCourseCohort'),
  manualCourseForm: document.querySelector('#manualCourseForm'),
  manualCourseRows: document.querySelector('#manualCourseRows'),
  manualCourseSummary: document.querySelector('#manualCourseSummary'),
  manualEnrollmentCourse: document.querySelector('#manualEnrollmentCourse'),
  manualEnrollmentForm: document.querySelector('#manualEnrollmentForm'),
  manualEnrollmentStudent: document.querySelector('#manualEnrollmentStudent'),
  manualImportCompareRows: document.querySelector('#manualImportCompareRows'),
  manualImportCompareSummary: document.querySelector('#manualImportCompareSummary'),
  manualMasterRows: document.querySelector('#manualMasterRows'),
  manualStudentCohort: document.querySelector('#manualStudentCohort'),
  manualStudentForm: document.querySelector('#manualStudentForm'),
  manualTeacherForm: document.querySelector('#manualTeacherForm'),
  manualTeacherOptions: document.querySelector('#manualTeacherOptions'),
  manualTermForm: document.querySelector('#manualTermForm'),
  manualTermOptions: document.querySelector('#manualTermOptions'),
  masterCourseArchivedOnly: document.querySelector('#masterCourseArchivedOnly'),
  masterCourseDetail: document.querySelector('#masterCourseDetail'),
  masterCourseKeyword: document.querySelector('#masterCourseKeyword'),
  masterCourseRows: document.querySelector('#masterCourseRows'),
  masterCourseSummary: document.querySelector('#masterCourseSummary'),
  masterCourseTeacherFilter: document.querySelector('#masterCourseTeacherFilter'),
  masterCourseTermFilter: document.querySelector('#masterCourseTermFilter'),
  masterImportRows: document.querySelector('#masterImportRows'),
  masterImportSummary: document.querySelector('#masterImportSummary'),
  masterTeacherArchivedOnly: document.querySelector('#masterTeacherArchivedOnly'),
  masterTeacherDetail: document.querySelector('#masterTeacherDetail'),
  masterTeacherKeyword: document.querySelector('#masterTeacherKeyword'),
  masterTeacherRows: document.querySelector('#masterTeacherRows'),
  masterTeacherSummary: document.querySelector('#masterTeacherSummary'),
  masterTeacherTermFilter: document.querySelector('#masterTeacherTermFilter'),
  previewMasterImport: document.querySelector('#previewMasterImport'),
  applyMasterImport: document.querySelector('#applyMasterImport'),
  studentMatrixHead: document.querySelector('#studentMatrixHead'),
  studentMatrixRows: document.querySelector('#studentMatrixRows'),
  studentMatrixSummary: document.querySelector('#studentMatrixSummary'),
  rosterMonth: document.querySelector('#rosterMonth'),
  studentCenterRows: document.querySelector('#studentCenterRows'),
  studentCourseFilter: document.querySelector('#studentCourseFilter'),
  studentDashboardSummary: document.querySelector('#studentDashboardSummary'),
  studentDetail: document.querySelector('#studentDetail'),
  studentDuplicateOnly: document.querySelector('#studentDuplicateOnly'),
  studentKeyword: document.querySelector('#studentKeyword'),
  studentPaymentFilter: document.querySelector('#studentPaymentFilter'),
  studentSheetFilter: document.querySelector('#studentSheetFilter'),
  tuitionStudentId: document.querySelector('#tuitionStudentId'),
  eventStudentId: document.querySelector('#eventStudentId'),
  authStatus: document.querySelector('#authStatus'),
  cloudStatus: document.querySelector('#cloudStatus'),
  signInGoogle: document.querySelector('#signInGoogle'),
  signOutGoogle: document.querySelector('#signOutGoogle'),
  loadCloudImport: document.querySelector('#loadCloudImport'),
  saveTuition: document.querySelector('#saveTuition'),
  storageStatus: document.querySelector('#storageStatus')
};

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || {
      tuitionPayments: [],
      membershipEvents: [],
      classTransfers: [],
      payrollRuns: [],
      payrollSettlements: [],
      manualStudents: [],
      manualTerms: [],
      manualTeachers: [],
      manualCourses: [],
      manualCourseEnrollments: [],
      accountingAccounts: defaultAccountingAccounts(),
      receivables: [],
      paymentLedger: [],
      auditLogs: [],
      importSnapshot: null
    };
  } catch {
    return {
      tuitionPayments: [],
      membershipEvents: [],
      classTransfers: [],
      payrollRuns: [],
      payrollSettlements: [],
      manualStudents: [],
      manualTerms: [],
      manualTeachers: [],
      manualCourses: [],
      manualCourseEnrollments: [],
      accountingAccounts: defaultAccountingAccounts(),
      receivables: [],
      paymentLedger: [],
      auditLogs: [],
      importSnapshot: null
    };
  }
}

function saveState() {
  const persistedState = {
    tuitionPayments: state.tuitionPayments,
    membershipEvents: state.membershipEvents,
    classTransfers: state.classTransfers,
    payrollRuns: state.payrollRuns,
    payrollSettlements: state.payrollSettlements,
    studentProfiles: state.studentProfiles,
    studentNotes: state.studentNotes,
    courseSessionPlans: state.courseSessionPlans,
    manualStudents: state.manualStudents,
    manualTerms: state.manualTerms,
    manualTeachers: state.manualTeachers,
    manualCourses: state.manualCourses,
    manualCourseEnrollments: state.manualCourseEnrollments,
    accountingAccounts: state.accountingAccounts,
    receivables: state.receivables,
    paymentLedger: state.paymentLedger,
    auditLogs: state.auditLogs,
    termPrices: state.termPrices, refundCases: state.refundCases,
    importSnapshot: null
  };
  const draftCount = state.tuitionPayments.length +
    state.membershipEvents.length +
    state.classTransfers.length +
    state.payrollRuns.length +
    state.payrollSettlements.length +
    state.studentNotes.length +
    state.manualStudents.length +
    state.manualTerms.length +
    state.manualTeachers.length +
    state.manualCourses.length +
    state.manualCourseEnrollments.length +
    state.receivables.length +
    state.paymentLedger.length +
    state.auditLogs.length +
    Object.keys(state.courseSessionPlans).length;
  try {
    localStorage.setItem(storageKey, JSON.stringify(persistedState));
    elements.storageStatus.textContent = `本機草稿 ${draftCount} 筆`;
  } catch (error) {
    elements.storageStatus.textContent = `雲端主檔 ${draftCount} 筆`;
    setCloudStatus(`本機暫存空間不足，資料仍以雲端主檔為準：${error.name || error.message}`);
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderOptions() {
  if (!elements.pricingVersion || !elements.packageId || !elements.courseOptions) return;
  elements.pricingVersion.innerHTML = Object.entries(PRICING_RULES.versions)
    .map(([value, rule]) => `<option value="${escapeHtml(value)}">${escapeHtml(rule.label)}</option>`)
    .join('');
  elements.pricingVersion.value = 'current_21600_24';

  elements.packageId.innerHTML = Object.entries(PRICING_RULES.specialPackages)
    .map(([value, rule]) => `<option value="${escapeHtml(value)}">${escapeHtml(rule.label)}</option>`)
    .join('');

  elements.courseOptions.innerHTML = COURSE_CATALOG.map((course) => `
    <label class="course-toggle">
      <input type="checkbox" name="courses" value="${escapeHtml(course.id)}">
      <span>${escapeHtml(course.name)}</span>
    </label>
  `).join('');
}

function getFormData(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  data.courses = Array.from(form.querySelectorAll('input[name="courses"]:checked')).map((input) => input.value);
  return data;
}

function renderAllocationPreview() {
  if (!elements.tuitionForm) return;
  const data = getFormData(elements.tuitionForm);
  const result = calculateTuitionAllocation(data);

  elements.allocationTotal.textContent = `$${formatMoney(result.totals.paid)}`;
  const messages = [
    ...result.errors.map((message) => `<div class="error">${escapeHtml(message)}</div>`),
    ...result.warnings.map((warning) => `<div>${escapeHtml(warning)}</div>`)
  ];
  elements.saveTuition.disabled = result.errors.length > 0;
  elements.allocationWarnings.innerHTML = messages.join('');
  elements.allocationRows.innerHTML = result.rows.length
    ? result.rows.map((row) => `
      <tr>
        <td>${escapeHtml(row.courseName)}</td>
        <td class="money">${formatMoney(row.listPrice)}</td>
        <td class="money">${formatMoney(row.builtInPackageDiscount)}</td>
        <td class="money">${formatMoney(row.baseAmount)}</td>
        <td class="money">${formatMoney(row.packageDiscount)}</td>
        <td class="money">${formatMoney(row.voucher)}</td>
        <td class="money">${formatMoney(row.manualDiscount)}</td>
        <td class="money">${formatMoney(row.revenueAmount)}</td>
      </tr>
    `).join('')
    : emptyRow(8);
}

function emptyRow(colspan) {
  return `<tr><td colspan="${colspan}" class="empty">尚無資料</td></tr>`;
}

function nowId(prefix) {
  return `${prefix}_${new Date().toISOString().replace(/[-:.TZ]/g, '')}_${Math.random().toString(16).slice(2, 7)}`;
}

function safeFirebaseKey(value) {
  return String(value || '').replace(/[.#$\/\[\]\u0000-\u001f\u007f]/g, '-');
}

function parseNumber(value) {
  const normalized = String(value ?? '').replace(/,/g, '').trim();
  if (!normalized) return 0;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : 0;
}

function todayIso() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function currentMonthIso() {
  return todayIso().slice(0, 7);
}

function accountById(id) {
  return (state.accountingAccounts || defaultAccountingAccounts()).find((account) => account.id === id) || null;
}

function accountName(id) {
  return accountById(id)?.name || id || '';
}

function normalizeAccountingAccounts() {
  const existing = new Map((state.accountingAccounts || []).filter((account) => account?.id).map((account) => [account.id, account]));
  state.accountingAccounts = defaultAccountingAccounts().map((account) => ({
    ...account,
    ...(existing.get(account.id) || {})
  }));
}

function isCashPayment(payment) {
  return payment.source !== 'withdrawalReallocation' && payment.source !== 'enrollmentReallocation';
}

function postedPaymentAmountForReceivable(receivableId) {
  return (state.paymentLedger || [])
    .filter((payment) => payment.receivableId === receivableId && payment.status === 'posted')
    .reduce((sum, payment) => sum + parseNumber(payment.amount), 0);
}

function receivableStatus(receivable) {
  if (receivable.status === 'void') return 'void';
  const balance = Math.max(0, parseNumber(receivable.balance));
  const amount = Math.max(0, parseNumber(receivable.amount));
  if (amount > 0 && balance <= 0) return 'paid';
  if (postedPaymentAmountForReceivable(receivable.id) > 0) return 'partial';
  if (receivable.dueDate && receivable.dueDate < todayIso()) return 'overdue';
  return 'open';
}

function receivableStatusLabel(status) {
  return {
    open: '未收',
    partial: '部分收款',
    paid: '已收齊',
    overdue: '逾期',
    void: '已作廢'
  }[status] || status || '';
}

function recomputeReceivable(receivable) {
  const paidAmount = receivable.status === 'void' ? 0 : postedPaymentAmountForReceivable(receivable.id);
  const amount = Math.max(0, parseNumber(receivable.amount));
  receivable.paidAmount = Math.max(0, paidAmount);
  receivable.balance = receivable.status === 'void' ? 0 : Math.max(0, amount - paidAmount);
  receivable.status = receivable.status === 'void' ? 'void' : receivableStatus(receivable);
  receivable.updatedAt = new Date().toISOString();
  return receivable;
}

function recomputeAllReceivables() {
  for (const receivable of state.receivables || []) {
    recomputeReceivable(receivable);
  }
}

function auditUser() {
  return currentUser?.email || currentUser?.uid || 'local';
}

function diffSummary(before, after) {
  if (!before) return '新增';
  const keys = Array.from(new Set([...Object.keys(before || {}), ...Object.keys(after || {})]));
  return keys
    .filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]))
    .slice(0, 8)
    .join('、') || '無欄位變更';
}

async function recordAudit(entityType, entityId, action, before, after, note = '') {
  const record = {
    id: nowId('audit'),
    createdAt: new Date().toISOString(),
    user: auditUser(),
    entityType,
    entityId,
    action,
    before: before || null,
    after: after || null,
    note,
    summary: diffSummary(before, after)
  };
  state.auditLogs.push(record);
  if (state.auditLogs.length > 300) {
    state.auditLogs = state.auditLogs.slice(-300);
  }
  saveState();
  try {
    await saveCloudRecord('auditLogs', record);
  } catch {
    // 審計紀錄雲端同步失敗時仍保留本機資料，避免阻斷主流程。
  }
  return record;
}

async function saveReceivable(record) {
  recomputeReceivable(record);
  await saveCloudRecord('receivables', record);
}

async function savePaymentRecord(record) {
  await saveCloudRecord('paymentLedger', record);
}

function columnIndex(column) {
  return String(column || '').toUpperCase().split('').reduce((total, char) => {
    const code = char.charCodeAt(0);
    if (code < 65 || code > 90) return total;
    return total * 26 + (code - 64);
  }, 0);
}

function canonicalSubject(value) {
  const textValue = String(value || '');
  if (/明軒|黃浩|竹中|數學/.test(textValue)) return '數學';
  if (/英文|小揚|小楊/.test(textValue)) return '英文';
  if (/物理/.test(textValue)) return '物理';
  if (/化學/.test(textValue)) return '化學';
  if (/生物/.test(textValue)) return '生物';
  if (/地科|地球/.test(textValue)) return '地科';
  if (/國文/.test(textValue)) return '國文';
  if (/社會|地理|歷史|公民/.test(textValue)) return '社會';
  if (/自然/.test(textValue)) return '自然';
  return textValue.replace(/學收|課程|班/g, '').trim();
}

function importedPayrollDateToIso(value) {
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 20000 || serial > 80000) return '';
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  return new Date(utc).toISOString().slice(0, 10);
}

function getStudents() {
  const byId = new Map();
  for (const student of state.importSnapshot?.students || []) {
    if (student?.id) byId.set(student.id, student);
  }
  for (const student of state.manualStudents || []) {
    if (student?.id) byId.set(student.id, student);
  }
  return Array.from(byId.values()).filter((student) => !student.archived);
}

function getAllStudents() {
  const byId = new Map();
  for (const student of state.importSnapshot?.students || []) {
    if (student?.id) byId.set(student.id, student);
  }
  for (const student of state.manualStudents || []) {
    if (student?.id) byId.set(student.id, student);
  }
  return Array.from(byId.values());
}

function getTuitionEntries() {
  return state.importSnapshot?.tuitionEntries || [];
}

function courseLabel(course) {
  return [course.group, course.header, course.column ? `欄 ${course.column}` : '']
    .filter(Boolean)
    .join(' / ');
}

function courseKey(course) {
  return [course.group || '', course.header || '', course.column || ''].join('|');
}

function manualCourseKey(courseId) {
  return `manual:${courseId}`;
}

function isManualCourseKey(key) {
  return String(key || '').startsWith('manual:');
}

function manualCourseIdFromKey(key) {
  return String(key || '').replace(/^manual:/, '');
}

function manualCourseLabel(course) {
  return [course.cohort, course.term, course.courseName]
    .filter(Boolean)
    .join(' / ');
}

function manualCoursesById() {
  return new Map((state.manualCourses || []).map((course) => [course.id, course]));
}

function manualTeachersByName() {
  return new Map((state.manualTeachers || []).map((teacher) => [String(teacher.name || '').trim(), teacher]));
}

function manualEnrollmentsByStudent() {
  const map = new Map();
  for (const enrollment of state.manualCourseEnrollments || []) {
    if (!enrollment?.studentId) continue;
    const rows = map.get(enrollment.studentId) || [];
    rows.push(enrollment);
    map.set(enrollment.studentId, rows);
  }
  return map;
}

function manualEnrollmentForStudentCourse(studentId, courseId) {
  return (state.manualCourseEnrollments || []).find((enrollment) => (
    enrollment.studentId === studentId && enrollment.courseId === courseId
  )) || null;
}

function normalizedCompareText(value) {
  return String(value || '').replace(/\s+/g, '').trim();
}

function studentPhones(student) {
  const profile = student?.profile || {};
  return new Set([profile.motherPhone, profile.fatherPhone, profile.phone, profile.phone1]
    .map(normalizedCompareText)
    .filter(Boolean));
}

function studentsLikelySame(left, right) {
  const leftName = normalizedCompareText(studentName(left));
  const rightName = normalizedCompareText(studentName(right));
  if (!leftName || leftName !== rightName) return false;
  const leftSchool = normalizedCompareText(studentSchool(left));
  const rightSchool = normalizedCompareText(studentSchool(right));
  if (leftSchool && rightSchool && leftSchool === rightSchool) return true;
  const rightPhones = studentPhones(right);
  return Array.from(studentPhones(left)).some((phone) => rightPhones.has(phone));
}

function studentCourseSubjects(student) {
  return new Set((student?.selectedCourses || [])
    .map((course) => canonicalSubject(courseLabel(course)))
    .filter(Boolean));
}

function manualCourseSubject(course) {
  return canonicalSubject(`${course?.courseName || ''} ${course?.teacherName || ''} ${course?.subject || ''}`);
}

function manualImportCompareRows() {
  const students = getStudents();
  const { studentsById } = buildStudentIndexes();
  const importedStudents = students.filter((student) => student.source !== 'manual');
  const rows = [];

  for (const enrollment of state.manualCourseEnrollments || []) {
    const student = studentsById.get(enrollment.studentId);
    if (!student) continue;
    const course = manualCoursesById().get(enrollment.courseId);
    const courseSubject = manualCourseSubject(course);
    const sameNameImported = importedStudents.filter((candidate) => normalizedCompareText(studentName(candidate)) === normalizedCompareText(studentName(student)));
    const samePersonImported = sameNameImported.filter((candidate) => studentsLikelySame(student, candidate));
    const courseMatches = sameNameImported.filter((candidate) => studentCourseSubjects(candidate).has(courseSubject));
    let status = '網頁新增';
    let matched = '';
    let note = '匯入資料尚未看到同名學生，可視為新網頁資料。';

    if (student.source !== 'manual') {
      status = '匯入生加網頁課';
      matched = `${student.sheet} 列 ${student.row}`;
      note = '這筆網頁課程直接掛在匯入學生上，適合日常新增科目。';
    } else if (sameNameImported.length > 1 && !samePersonImported.length) {
      status = '同名需確認';
      matched = sameNameImported.map((candidate) => `${candidate.sheet} 列 ${candidate.row}`).slice(0, 3).join('、');
      note = '匯入資料有多位同名學生，請用學校或電話確認是否同一人。';
    } else if (courseMatches.length) {
      status = '疑似重複報名';
      matched = courseMatches.map((candidate) => `${candidate.sheet} 列 ${candidate.row}`).slice(0, 3).join('、');
      note = '同名匯入學生已有相同科目，請確認是不是把 Numbers 既有報名又在網頁新增一次。';
    } else if (samePersonImported.length) {
      status = '疑似同人新科';
      matched = samePersonImported.map((candidate) => `${candidate.sheet} 列 ${candidate.row}`).slice(0, 3).join('、');
      note = '看起來是同一位學生，但這門網頁課程在匯入資料中未看到，可作為新增科目。';
    } else if (sameNameImported.length === 1) {
      status = '同名可參考';
      matched = `${sameNameImported[0].sheet} 列 ${sameNameImported[0].row}`;
      note = '匯入資料有一位同名學生，但學校/電話未完全對上，請人工確認。';
    }

    rows.push({
      status,
      studentName: studentName(student),
      manualSheet: student.sheet || '',
      manualCourse: course ? manualCourseLabel(course) : enrollment.courseName || '',
      matched,
      note
    });
  }

  const enrolledManualStudentIds = new Set((state.manualCourseEnrollments || []).map((enrollment) => enrollment.studentId));
  for (const student of state.manualStudents || []) {
    if (enrolledManualStudentIds.has(student.id)) continue;
    const sameNameImported = importedStudents.filter((candidate) => normalizedCompareText(studentName(candidate)) === normalizedCompareText(studentName(student)));
    rows.push({
      status: sameNameImported.length ? '同名未報課' : '新網頁學生',
      studentName: studentName(student),
      manualSheet: student.sheet || '',
      manualCourse: '尚未加入科目',
      matched: sameNameImported.map((candidate) => `${candidate.sheet} 列 ${candidate.row}`).slice(0, 3).join('、'),
      note: sameNameImported.length ? '只有新增學生，尚未新增科目；匯入資料有同名可對照。' : '網頁新增學生尚未加入科目。'
    });
  }

  return rows.sort((a, b) => {
    const order = {
      '疑似重複報名': 0,
      '同名需確認': 1,
      '同名可參考': 2,
      '疑似同人新科': 3,
      '匯入生加網頁課': 4,
      '網頁新增': 5,
      '新網頁學生': 6,
      '同名未報課': 7
    };
    return (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
      a.studentName.localeCompare(b.studentName, 'zh-Hant') ||
      a.manualCourse.localeCompare(b.manualCourse, 'zh-Hant');
  });
}

function normalizedCourseEntriesForStudent(student) {
  let currentGroup = '';
  return (student?.selectedCourses || []).map((course) => {
    currentGroup = course.group || currentGroup;
    return {
      ...course,
      group: course.group || currentGroup,
      normalizedGroup: currentGroup,
      term: inferTermLabel(currentGroup, student?.sheet),
      subject: canonicalSubject(course.header || ''),
      label: [currentGroup, course.header, course.column ? `欄 ${course.column}` : ''].filter(Boolean).join(' / ')
    };
  });
}

function inferTermLabel(group, fallbackSheet = '') {
  const text = String(group || fallbackSheet || '').trim();
  const yearMatch = text.match(/(\d{3})\s*學年度/);
  const match = text.match(/上學期|上期|暑期|下學期|下期/);
  const semester = match ? (match[0].startsWith('下') ? '下學期' : '上學期') : '';
  if (yearMatch && semester) return `${yearMatch[1]}學年度${semester}`;
  if (yearMatch) return `${yearMatch[1]}學年度`;
  return text || '未分學期';
}

function normalizeMasterCourseTerm(term, cohort = '') {
  const raw = String(term || '').trim();
  const cohortYear = String(cohort || '').match(/(\d{3})\s*學年度/);
  if (raw && !/(\d{3})\s*學年度/.test(raw) && cohortYear && raw.startsWith('學年度')) {
    return raw.replace(/^學年度/, `${cohortYear[1]}學年度`);
  }
  return raw || (cohortYear ? `${cohortYear[1]}學年度` : '未分學期');
}

function compactTeacherTermSummary(teacher) {
  const terms = Array.from(new Set((teacher.courses || [])
    .map((course) => course.term)
    .filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  if (!terms.length) return '';
  const shown = terms.slice(0, 2).join('、');
  return terms.length > 2 ? `${shown} 等` : shown;
}

function stableMasterId(prefix, parts) {
  return `${prefix}_${safeFirebaseKey(parts.filter(Boolean).join('_')).slice(0, 120)}`;
}

function importedTeacherNameForCourse(courseName, term, sheet) {
  const text = normalizedCompareText(`${courseName || ''} ${term || ''} ${sheet || ''}`);
  const match = getTeacherRosterBlocks().find((block) => {
    const haystack = normalizedCompareText(`${block.title || ''} ${block.sheet || ''} ${block.teacherSheet || ''}`);
    return haystack.includes(normalizedCompareText(courseName || '')) || text.includes(normalizedCompareText(block.title || ''));
  });
  return match?.teacherSheet || '';
}

function buildMasterImportPlan() {
  const plan = {
    students: [],
    terms: [],
    teachers: [],
    courses: [],
    enrollments: [],
    receivables: [],
    stats: {
      students: { added: 0, existing: 0, skipped: 0 },
      terms: { added: 0, existing: 0, skipped: 0 },
      teachers: { added: 0, existing: 0, skipped: 0 },
      courses: { added: 0, existing: 0, skipped: 0 },
      enrollments: { added: 0, existing: 0, skipped: 0 },
      receivables: { added: 0, existing: 0, skipped: 0 }
    }
  };
  const snapshot = state.importSnapshot;
  if (!snapshot?.students?.length) return plan;

  const existingStudents = new Set((state.manualStudents || []).map((student) => student.id));
  const existingTerms = new Set((state.manualTerms || []).map((term) => term.label));
  const existingTeachers = new Set((state.manualTeachers || []).map((teacher) => teacher.name));
  const existingCourses = new Set((state.manualCourses || []).map((course) => course.id));
  const existingEnrollments = new Set((state.manualCourseEnrollments || []).map((enrollment) => enrollment.id));
  const existingReceivables = new Set((state.receivables || []).map((receivable) => receivable.id));
  const generatedTerms = new Set();
  const generatedTeachers = new Set();
  const generatedCourses = new Map();
  const tuitionEntries = getTuitionEntries();

  for (const student of snapshot.students || []) {
    if (!student?.id || !studentName(student)) {
      plan.stats.students.skipped += 1;
      continue;
    }
    const studentRecord = {
      id: student.id,
      source: 'masterImport',
      sourceStudentId: student.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sheet: student.sheet || '',
      row: student.row || '',
      selectedCourses: student.selectedCourses || [],
      profile: {
        ...(student.profile || {}),
        name: studentName(student),
        highSchool: studentSchool(student),
        note: student.profile?.note || ''
      }
    };
    plan.students.push(studentRecord);
    plan.stats.students[existingStudents.has(studentRecord.id) ? 'existing' : 'added'] += 1;

    for (const courseEntry of normalizedCourseEntriesForStudent(student)) {
      if (!courseEntry.header) continue;
      const term = courseEntry.term || '未分學期';
      generatedTerms.add(term);
      const courseName = courseEntry.header;
      const courseId = stableMasterId('course', [student.sheet, term, courseEntry.normalizedGroup, courseName, courseEntry.column]);
      const teacherName = importedTeacherNameForCourse(courseName, term, student.sheet);
      if (teacherName) generatedTeachers.add(teacherName);
      if (!generatedCourses.has(courseId)) {
        generatedCourses.set(courseId, {
          id: courseId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          cohort: student.sheet || '',
          term,
          subject: courseEntry.subject,
          courseName,
          teacherName,
          defaultTuition: 21600,
          refundUnitPrice: 1000,
          sessionCount: 24,
          source: 'masterImport',
          sourceColumn: courseEntry.column || '',
          sourceGroup: courseEntry.normalizedGroup || '',
          note: courseEntry.label
        });
      }
      const tuition = courseTuitionForStudent(student, courseKey(courseEntry), tuitionEntries) || {};
      const tuitionAmount = Math.round(parseNumber(tuition.amount || 0));
      const enrollmentId = `manual_enrollment_${safeFirebaseKey(courseId)}_${safeFirebaseKey(student.id)}`;
      const enrollment = {
        id: enrollmentId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        courseId,
        courseName,
        studentId: student.id,
        studentName: studentName(student),
        tuitionAmount,
        originalAmount: tuitionAmount,
        discountAmount: 0,
        packageDiscountAmount: 0,
        voucherAmount: 0,
        dueDate: todayIso(),
        paymentDate: '',
        status: 'active',
        source: 'masterImport',
        note: tuition.label || courseEntry.label
      };
      plan.enrollments.push(enrollment);
      plan.stats.enrollments[existingEnrollments.has(enrollmentId) ? 'existing' : 'added'] += 1;
      const receivableId = receivableIdForEnrollment(enrollmentId);
      const receivable = {
        id: receivableId,
        enrollmentId,
        studentId: student.id,
        studentName: studentName(student),
        courseId,
        courseName,
        dueDate: todayIso(),
        originalAmount: tuitionAmount,
        amount: tuitionAmount,
        paidAmount: 0,
        balance: tuitionAmount,
        status: tuitionAmount > 0 ? 'open' : 'void',
        followUpStatus: tuitionAmount > 0 ? '待確認' : '免建立',
        incomeAccountId: 'income_tuition',
        note: tuition.label || '匯入主檔自動建立',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      plan.receivables.push(receivable);
      plan.stats.receivables[existingReceivables.has(receivableId) ? 'existing' : (tuitionAmount > 0 ? 'added' : 'skipped')] += 1;
    }
  }

  for (const term of generatedTerms) {
    const record = {
      id: stableMasterId('manual_term', [term]),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      label: term,
      startMonth: '',
      endMonth: '',
      note: '匯入主檔自動建立'
    };
    plan.terms.push(record);
    plan.stats.terms[existingTerms.has(term) ? 'existing' : 'added'] += 1;
  }
  for (const teacherName of generatedTeachers) {
    const record = {
      id: stableMasterId('manual_teacher', [teacherName]),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      name: teacherName,
      subject: canonicalSubject(teacherName),
      defaultShare: 50,
      defaultFixedRate: 0,
      contact: '',
      note: '匯入主檔自動建立'
    };
    plan.teachers.push(record);
    plan.stats.teachers[existingTeachers.has(teacherName) ? 'existing' : 'added'] += 1;
  }
  for (const course of generatedCourses.values()) {
    plan.courses.push(course);
    plan.stats.courses[existingCourses.has(course.id) ? 'existing' : 'added'] += 1;
  }
  return plan;
}

function mergeByIdIntoState(key, rows) {
  const existing = new Map((state[key] || []).map((row) => [row.id, row]));
  for (const row of rows || []) {
    if (!row?.id) continue;
    existing.set(row.id, {
      ...(existing.get(row.id) || {}),
      ...row,
      ...(existing.get(row.id)?.createdAt ? {createdAt:existing.get(row.id).createdAt} : {})
    });
  }
  state[key] = Array.from(existing.values());
}

function masterCourseRowsData() {
  const enrollments = state.manualCourseEnrollments || [];
  const receivableMap = new Map((state.receivables || []).map((receivable) => [receivable.enrollmentId, receivable]));
  return (state.manualCourses || []).map((course) => {
    const courseEnrollments = enrollments.filter((enrollment) => enrollment.courseId === course.id && enrollment.status !== 'archived');
    const activeEnrollments = courseEnrollments.filter((enrollment) => enrollment.status !== 'withdrawn');
    const feeTotal = courseEnrollments.reduce((sum, enrollment) => {
      const receivable = receivableMap.get(enrollment.id);
      return sum + parseNumber(receivable?.amount ?? enrollment.tuitionAmount);
    }, 0);
    return {
      ...course,
      term: normalizeMasterCourseTerm(course.term || course.termLabel, course.cohort || course.sheet),
      enrollmentCount: activeEnrollments.length,
      feeTotal,
      enrollments: courseEnrollments
    };
  });
}

function masterTeacherRowsData() {
  const courses = masterCourseRowsData();
  const rows = new Map();
  for (const teacher of state.manualTeachers || []) {
    rows.set(teacher.id, {
      ...teacher,
      courseCount: 0,
      enrollmentCount: 0,
      feeTotal: 0,
      courses: []
    });
  }
  for (const course of courses) {
    const teacherName = String(course.teacherName || '未指定老師').trim();
    const existing = Array.from(rows.values()).find((row) => row.name === teacherName);
    const id = existing?.id || stableMasterId('virtual_teacher', [teacherName]);
    const row = rows.get(id) || {
      id,
      name: teacherName,
      subject: canonicalSubject(teacherName),
      defaultShare: 50,
      defaultFixedRate: 0,
      archived: false,
      courseCount: 0,
      enrollmentCount: 0,
      feeTotal: 0,
      courses: []
    };
    row.courseCount += 1;
    row.enrollmentCount += course.enrollmentCount;
    row.feeTotal += course.feeTotal;
    row.courses.push(course);
    rows.set(id, row);
  }
  return Array.from(rows.values());
}

const cohortGradeLabels = new Map([
  ['112', '112（升高一）'],
  ['111', '111（高一）'],
  ['110', '110（高二）'],
  ['109', '109（高三）'],
  ['108', '108（已畢業）']
]);

function studentCohortCode(student) {
  const text = `${student?.sheet || ''} ${student?.profile?.grade || ''} ${student?.profile?.note || ''}`;
  const match = text.match(/\b(10[8-9]|11[0-2])\b/);
  return match?.[1] || student?.sheet || '';
}

function studentCohortLabel(student) {
  if (student?.sheet) return student.sheet;
  const code = studentCohortCode(student);
  return cohortGradeLabels.get(code) || code || '未分年級';
}

function studentCohortFilterValue(student) {
  return student?.sheet || studentCohortCode(student);
}

function cleanStudentSearchText(student) {
  const { tuitionByStudent } = buildStudentIndexes();
  return studentSearchText(student, tuitionByStudent.get(student.id) || []);
}

function cleanStudentActualCourseCount(student, tuitionEntries = [], manualEnrollments = []) {
  const activeManualEnrollments = manualEnrollments.filter((enrollment) => enrollment.status !== 'archived');
  if (student?.source === 'masterImport' && activeManualEnrollments.length) {
    return activeManualEnrollments.length;
  }
  let count = 0;
  for (const course of normalizedCourseEntriesForStudent(student)) {
    const fee = courseTuitionForStudent(student, courseKey(course), tuitionEntries);
    const amount = Math.round(parseNumber(fee?.amount));
    if (amount > 0 || studentCourseWithdrawalInfo(student, course.header || course.label)) {
      count += 1;
    }
  }
  return count + activeManualEnrollments.length;
}

function cleanFilteredStudents() {
  const grade = elements.cleanStudentGradeFilter?.value || '';
  const keyword = normalizedCompareText(elements.cleanStudentSearch?.value || '');
  const { tuitionByStudent } = buildStudentIndexes();
  const enrollmentsByStudent = manualEnrollmentsByStudent();
  return getStudents()
    .filter((student) => !grade || studentCohortFilterValue(student) === grade || studentCohortCode(student) === grade)
    .filter((student) => !keyword || normalizedCompareText(cleanStudentSearchText(student)).includes(keyword))
    .map((student) => ({
      student,
      courseCount: cleanStudentActualCourseCount(student, tuitionByStudent.get(student.id) || [], enrollmentsByStudent.get(student.id) || [])
    }))
    .sort((a, b) => (
      (b.courseCount > 0) - (a.courseCount > 0) ||
      b.courseCount - a.courseCount ||
      `${studentCohortFilterValue(a.student)} ${studentName(a.student)} ${a.student.row}`.localeCompare(`${studentCohortFilterValue(b.student)} ${studentName(b.student)} ${b.student.row}`, 'zh-Hant')
    ))
    .map((row) => row.student);
}

function receivableForEnrollment(enrollmentId) {
  return (state.receivables || []).find((receivable) => receivable.enrollmentId === enrollmentId) || null;
}

function studentCourseWithdrawalInfo(student, courseName, receivable = null) {
  if (receivable?.withdrawal) {
    const withdrawal = receivable.withdrawal;
    const tracked = state.refundCases.find(row => row.id === withdrawal.id);
    const stageLabel = {accepted:'待退款', remitted:'已退款待入帳', posted:'已入帳'}[tracked?.stage] || '退';
    return {
      label: `${withdrawal.date || ''} 第 ${withdrawal.withdrawSessionNo || ''} 堂退；已上 ${formatMoney(withdrawal.sessionsTaken)} 堂；${stageLabel} ${formatMoney(withdrawal.refundAmount)}`,
      amount: parseNumber(withdrawal.refundAmount),
      date: withdrawal.date || ''
    };
  }
  const name = studentName(student);
  const event = (state.membershipEvents || []).find((row) => (
    row.action === '退出' &&
    (row.studentId === student.id || (!row.studentId && row.studentName === name)) &&
    eventMatchesCourseName(row, courseName)
  ));
  if (!event) return null;
  return {
    label: `${event.date || ''} ${event.sessionNo ? `第 ${event.sessionNo} 堂` : ''}退出${event.note ? `；${event.note}` : ''}`,
    amount: 0,
    date: event.date || ''
  };
}

function inferStandardTuition(amount) {
  const value = Math.round(parseNumber(amount));
  if (value <= 0) return 0;
  if (value >= 18000) return 21600;
  if (value >= 14000) return 16800;
  return value;
}

const packagePricingRules = [
  { label: '新制單科早鳥 / 特價', count: 1, total: 21600, earlySingle: 21600, baseSingle: 24000 },
  { label: '新制兩科合報', count: 2, total: 42200, earlySingle: 21600, baseSingle: 24000 },
  { label: '新制三科合報', count: 3, total: 61800, earlySingle: 21600, baseSingle: 24000 },
  { label: '新制四科合報', count: 4, total: 81400, earlySingle: 21600, baseSingle: 24000 },
  { label: '舊制單科早鳥', count: 1, total: 16800, earlySingle: 16800, baseSingle: 21600 },
  { label: '舊制兩科合報', count: 2, total: 32600, earlySingle: 16800, baseSingle: 21600 },
  { label: '舊制三科合報', count: 3, total: 47400, earlySingle: 16800, baseSingle: 21600 },
  { label: '舊制四科合報', count: 4, total: 62200, earlySingle: 16800, baseSingle: 21600 },
  { label: '數自全科合報', minCount: 4, total: 77000, baseSingle: 24000 },
  { label: '自然全科合報', minCount: 4, total: 52000, baseSingle: 24000 },
  { label: '物化合報優惠', count: 2, total: 42000, baseSingle: 24000 },
  { label: '生地全報優惠', count: 2, total: 12000, baseSingle: 8000 }
];

function matchingPackageRule(count, total) {
  return packagePricingRules.find((rule) => (
    (rule.count ? rule.count === count : count >= rule.minCount) &&
    Math.abs(Math.round(parseNumber(total)) - rule.total) <= 4
  )) || null;
}

function annotatePackageRows(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!row.term || parseNumber(row.amount) <= 0) continue;
    const groupRows = groups.get(row.term) || [];
    groupRows.push(row);
    groups.set(row.term, groupRows);
  }
  for (const groupRows of groups.values()) {
    if (groupRows.length < 2) continue;
    const total = groupRows.reduce((sum, row) => sum + parseNumber(row.amount), 0);
    const rule = matchingPackageRule(groupRows.length, total);
    if (rule) {
      const average = Math.round(total / groupRows.length);
      const earlyTotal = rule.earlySingle ? rule.earlySingle * groupRows.length : 0;
      const baseTotal = rule.baseSingle ? rule.baseSingle * groupRows.length : 0;
      const discountParts = [
        earlyTotal > total ? `較單科早鳥少 ${formatMoney(earlyTotal - total)}` : '',
        baseTotal > total ? `較原價少 ${formatMoney(baseTotal - total)}` : ''
      ].filter(Boolean).join('，');
      for (const row of groupRows) {
        row.packageNote = `${rule.label}：總 ${formatMoney(total)}，平均 ${formatMoney(average)} / 科${discountParts ? `；${discountParts}` : ''}`;
      }
      continue;
    }
    const average = Math.round(total / groupRows.length);
    for (const row of groupRows) {
      row.packageNote = `同學期 ${groupRows.length} 科，已登記總額 ${formatMoney(total)}，平均 ${formatMoney(average)} / 科`;
    }
  }
}

function buildStudentCourseFinanceRows(student) {
  if (!student) return [];
  const tuitionEntries = buildStudentIndexes().tuitionByStudent.get(student.id) || [];
  const manualEnrollments = manualEnrollmentsByStudent().get(student.id) || [];
  const showImportedRows = !(student.source === 'masterImport' && manualEnrollments.some((enrollment) => enrollment.status !== 'archived'));
  const rows = [];
  if (showImportedRows) {
    for (const course of normalizedCourseEntriesForStudent(student)) {
      const fee = courseTuitionForStudent(student, courseKey(course), tuitionEntries);
      const amount = Math.round(parseNumber(fee?.amount));
      const withdrawal = studentCourseWithdrawalInfo(student, course.header || course.label);
      if (amount <= 0 && !withdrawal) continue;
      const standard = inferStandardTuition(amount);
      rows.push({
        id: `imported:${student.id}:${courseKey(course)}`,
        source: 'import',
        term: course.term || inferTermLabel(course.group, student.sheet),
        cohort: student.sheet || '',
        courseName: course.header || course.label,
        courseLabel: course.label || courseLabel(course),
        teacherName: importedTeacherNameForCourse(course.header, course.term, student.sheet),
        amount,
        originalAmount: standard,
        paidAmount: 0,
        balance: 0,
        paymentLabel: amount > 0 ? studentEffectivePaymentState(student.id, tuitionEntries).label : '未對到科目收費',
        paymentDate: fee?.paymentDate || tuitionPaymentDateLabel(tuitionEntries),
        status: '匯入底稿',
        note: fee?.label || '',
        withdrawal
      });
    }
  }

  const courses = manualCoursesById();
  for (const enrollment of manualEnrollments) {
    const course = courses.get(enrollment.courseId);
    const receivable = receivableForEnrollment(enrollment.id);
    const amount = Math.round(parseNumber(receivable?.amount ?? enrollment.tuitionAmount));
    const paymentDate = Array.from(new Set([
      enrollment.paymentDate,
      ...(state.paymentLedger || [])
        .filter((payment) => isCashPayment(payment) && (payment.sourceEnrollmentId === enrollment.id || payment.receivableId === receivable?.id))
        .map((payment) => payment.date)
    ].filter(Boolean))).join('、');
    rows.push({
      id: `manual:${enrollment.id}`,
      enrollmentId: enrollment.id,
      courseId: enrollment.courseId,
      source: 'manual',
      term: course?.term || '',
      cohort: course?.cohort || student.sheet || '',
      courseName: course?.courseName || enrollment.courseName || '',
      courseLabel: course ? manualCourseLabel(course) : enrollment.courseName || enrollment.courseId,
      teacherName: course?.teacherName || '',
      amount,
      originalAmount: Math.round(parseNumber(receivable?.originalAmount ?? enrollment.originalAmount ?? enrollment.tuitionAmount)),
      discountAmount: Math.round(parseNumber(receivable?.discountAmount ?? enrollment.discountAmount)),
      paidAmount: Math.round(parseNumber(receivable?.paidAmount)),
      balance: Math.round(parseNumber(receivable?.balance)),
      paymentDate,
      paymentLabel: receivableStatusLabel(receivable?.status) || (enrollment.paymentDate ? '有繳費日期' : '未收'),
      status: enrollment.status || receivable?.status || 'active',
      startDate: enrollment.startDate || enrollment.firstClassDate || '',
      endDate: enrollment.endDate || '',
      note: [enrollment.note, receivable?.note].filter(Boolean).join('；'),
      withdrawal: studentCourseWithdrawalInfo(student, course?.courseName || enrollment.courseName, receivable),
      receivable
    });
  }

  annotatePackageRows(rows);

  return rows.sort((a, b) => `${a.term} ${a.courseName}`.localeCompare(`${b.term} ${b.courseName}`, 'zh-Hant'));
}

function cleanCohortOptions() {
  const importedCohorts = Array.from(new Map(getStudents()
    .map((student) => [studentCohortFilterValue(student), studentCohortLabel(student)])
    .filter(([value]) => value)).entries());
  return Array.from(new Map([
    ...importedCohorts,
    ...Array.from(cohortGradeLabels.entries()),
    ...cohortOptions().map((cohort) => [cohort, cohort])
  ]).entries());
}

function syncCleanStudentForm(student) {
  if (!elements.cleanStudentForm) return;
  const current = elements.cleanStudentForm.elements.cohort.value;
  elements.cleanStudentFormCohort.innerHTML = cleanCohortOptions()
    .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join('');
  const form = elements.cleanStudentForm;
  if (!student) {
    form.reset();
    form.elements.id.value = '';
    form.elements.cohort.value = current || elements.cleanStudentGradeFilter.value || '112';
    elements.cleanStudentArchive.disabled = true;
    return;
  }
  const profile = student.profile || {};
  form.elements.id.value = student.id || '';
  form.elements.name.value = studentName(student) || '';
  form.elements.cohort.value = studentCohortFilterValue(student) || current || '112';
  form.elements.highSchool.value = profile.highSchool || '';
  form.elements.juniorHigh.value = profile.juniorHigh || '';
  form.elements.grade.value = profile.grade || '';
  form.elements.motherPhone.value = profile.motherPhone || '';
  form.elements.fatherPhone.value = profile.fatherPhone || '';
  form.elements.note.value = profile.note || '';
  elements.cleanStudentArchive.disabled = false;
}

function cleanStudentRecordFromForm() {
  const form = elements.cleanStudentForm;
  const data = Object.fromEntries(new FormData(form).entries());
  const existing = data.id ? getAllStudents().find((student) => student.id === data.id) : null;
  const existingManual = data.id ? (state.manualStudents || []).find((student) => student.id === data.id) : null;
  const id = data.id || nowId('manual_student');
  return {
    ...(existing || {}),
    ...(existingManual || {}),
    id,
    source: existing?.source === 'masterImport' ? 'masterEdit' : 'manual',
    sheet: data.cohort || existing?.sheet || '',
    row: existing?.row || existingManual?.row || '',
    selectedCourses: existing?.selectedCourses || existingManual?.selectedCourses || [],
    archived: false,
    createdAt: existingManual?.createdAt || existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    profile: {
      ...(existing?.profile || {}),
      ...(existingManual?.profile || {}),
      name: String(data.name || '').trim(),
      highSchool: String(data.highSchool || '').trim(),
      juniorHigh: String(data.juniorHigh || '').trim(),
      grade: String(data.grade || '').trim(),
      motherPhone: String(data.motherPhone || '').trim(),
      fatherPhone: String(data.fatherPhone || '').trim(),
      note: String(data.note || '').trim()
    }
  };
}

function cleanTeacherById(id) {
  return cleanTeacherRows().find((teacher) => teacher.id === id) ||
    masterTeacherRowsData().find((teacher) => teacher.id === id) ||
    (state.manualTeachers || []).find((teacher) => teacher.id === id) ||
    null;
}

function syncCleanTeacherForm(teacher) {
  if (!elements.cleanTeacherForm) return;
  const form = elements.cleanTeacherForm;
  if (!teacher) {
    form.reset();
    form.elements.id.value = '';
    elements.cleanTeacherArchive.disabled = true;
    return;
  }
  form.elements.id.value = teacher.id || '';
  form.elements.name.value = teacher.name || '';
  form.elements.subject.value = teacher.subject || '';
  form.elements.defaultShare.value = teacher.defaultShare || '';
  form.elements.defaultFixedRate.value = teacher.defaultFixedRate || '';
  form.elements.payrollMode.value = teacher.payrollMode || '';
  form.elements.headRate.value = teacher.headRate || '';
  form.elements.baseRate.value = teacher.baseRate || '';
  form.elements.threshold.value = teacher.threshold || '';
  form.elements.extraPerStudent.value = teacher.extraPerStudent || '';
  form.elements.hourlyRate.value = teacher.hourlyRate || '';
  form.elements.hoursPerSession.value = teacher.hoursPerSession || '';
  form.elements.contact.value = teacher.contact || '';
  form.elements.note.value = teacher.note || '';
  elements.cleanTeacherArchive.disabled = false;
}

function cleanTeacherRecordFromForm() {
  const form = elements.cleanTeacherForm;
  const data = Object.fromEntries(new FormData(form).entries());
  const name = String(data.name || '').trim();
  const existing = data.id ? cleanTeacherById(data.id) : null;
  const existingByName = (state.manualTeachers || []).find((teacher) => normalizedCompareText(teacher.name) === normalizedCompareText(name));
  const id = existingByName?.id || existing?.id || stableMasterId('manual_teacher', [name]);
  return {
    ...(existing || {}),
    ...(existingByName || {}),
    id,
    createdAt: existingByName?.createdAt || existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    name,
    subject: String(data.subject || '').trim(),
    defaultShare: parseNumber(data.defaultShare),
    defaultFixedRate: parseNumber(data.defaultFixedRate),
    payrollMode: String(data.payrollMode || '').trim(),
    headRate: parseNumber(data.headRate),
    baseRate: parseNumber(data.baseRate),
    threshold: parseNumber(data.threshold),
    extraPerStudent: parseNumber(data.extraPerStudent),
    hourlyRate: parseNumber(data.hourlyRate),
    hoursPerSession: parseNumber(data.hoursPerSession),
    contact: String(data.contact || '').trim(),
    note: String(data.note || '').trim(),
    archived: false
  };
}

function cleanSelectedStudent() {
  const students = getStudents();
  if (selectedCleanStudentId && students.some((student) => student.id === selectedCleanStudentId)) {
    return students.find((student) => student.id === selectedCleanStudentId);
  }
  const filtered = cleanFilteredStudents();
  selectedCleanStudentId = filtered[0]?.id || '';
  return filtered[0] || null;
}

function renderCleanStudentLedger() {
  if (!elements.cleanStudentSelect) return;
  const gradeOptions = Array.from(new Map(getStudents().map((student) => [studentCohortCode(student), studentCohortLabel(student)])).entries())
    .filter(([value]) => value)
    .sort((a, b) => a[0].localeCompare(b[0], 'zh-Hant'));
  const selectedGrade = elements.cleanStudentGradeFilter.value;
  elements.cleanStudentGradeFilter.innerHTML = '<option value="">全部</option>' +
    gradeOptions.map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
  elements.cleanStudentGradeFilter.value = gradeOptions.some(([value]) => value === selectedGrade) ? selectedGrade : '';

  const students = cleanFilteredStudents();
  if (selectedCleanStudentId && !students.some((student) => student.id === selectedCleanStudentId)) {
    selectedCleanStudentId = students[0]?.id || '';
    cleanStudentSelectionTouched = false;
  }
  if (!cleanStudentSelectionTouched && selectedCleanStudentId && students[0]?.id && selectedCleanStudentId !== students[0].id) {
    const { tuitionByStudent } = buildStudentIndexes();
    const enrollmentsByStudent = manualEnrollmentsByStudent();
    const selectedStudentForPriority = students.find((student) => student.id === selectedCleanStudentId);
    const selectedCourseCount = cleanStudentActualCourseCount(selectedStudentForPriority, tuitionByStudent.get(selectedCleanStudentId) || [], enrollmentsByStudent.get(selectedCleanStudentId) || []);
    const firstCourseCount = cleanStudentActualCourseCount(students[0], tuitionByStudent.get(students[0].id) || [], enrollmentsByStudent.get(students[0].id) || []);
    if (selectedCourseCount <= 0 && firstCourseCount > 0) {
      selectedCleanStudentId = students[0].id;
    }
  }
  const selectedStudent = cleanSelectedStudent();
  const { tuitionByStudent } = buildStudentIndexes();
  const enrollmentsByStudent = manualEnrollmentsByStudent();
  elements.cleanStudentSelect.innerHTML = students.length
    ? students.map((student) => {
      const courseCount = cleanStudentActualCourseCount(student, tuitionByStudent.get(student.id) || [], enrollmentsByStudent.get(student.id) || []);
      return `<option value="${escapeHtml(student.id)}">${escapeHtml(studentName(student))}｜${escapeHtml(studentCohortLabel(student))}｜${escapeHtml(studentSchool(student) || '未填學校')}${courseCount ? `｜${formatMoney(courseCount)} 科` : ''}</option>`;
    }).join('')
    : '<option value="">沒有符合的學生</option>';
  elements.cleanStudentSelect.value = selectedStudent?.id || '';
  elements.cleanStudentSelect.disabled = !students.length;
  syncCleanStudentForm(selectedStudent);

  const courseRows = buildStudentCourseFinanceRows(selectedStudent);
  const selectedTerm = elements.cleanStudentTermFilter.value;
  const termOptions = Array.from(new Set(courseRows.map((row) => row.term).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  elements.cleanStudentTermFilter.innerHTML = '<option value="">全部學期</option>' +
    termOptions.map((term) => `<option value="${escapeHtml(term)}">${escapeHtml(term)}</option>`).join('');
  elements.cleanStudentTermFilter.value = termOptions.includes(selectedTerm) ? selectedTerm : '';
  const termFilteredRows = courseRows.filter((row) => !elements.cleanStudentTermFilter.value || row.term === elements.cleanStudentTermFilter.value);
  const selectedCourse = elements.cleanStudentCourseFilter.value;
  const courseOptions = Array.from(new Map(termFilteredRows.map((row) => [row.courseName, row.courseName])).entries())
    .sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
  elements.cleanStudentCourseFilter.innerHTML = '<option value="">全部課程</option>' +
    courseOptions.map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('');
  elements.cleanStudentCourseFilter.value = courseOptions.some(([value]) => value === selectedCourse) ? selectedCourse : '';
  const visibleRows = termFilteredRows.filter((row) => !elements.cleanStudentCourseFilter.value || row.courseName === elements.cleanStudentCourseFilter.value);
  const amountTotal = visibleRows.reduce((sum, row) => sum + parseNumber(row.amount), 0);
  const paidTotal = visibleRows.reduce((sum, row) => sum + parseNumber(row.paidAmount), 0);
  const refundTotal = visibleRows.reduce((sum, row) => sum + parseNumber(row.withdrawal?.amount), 0);
  elements.cleanStudentSummary.innerHTML = selectedStudent
    ? [
      summaryCell('篩選學生', students.length),
      summaryCell('修課筆數', visibleRows.length),
      summaryCell('應收 / 學收', amountTotal),
      summaryCell('已收', paidTotal),
      summaryCell('退費紀錄', refundTotal)
    ].join('')
    : '<div class="record-item"><p>尚未載入學生資料。</p></div>';
  elements.cleanStudentCourseRows.innerHTML = visibleRows.length
    ? visibleRows.map((row) => {
      const discountText = [
        row.packageNote,
        row.discountAmount ? `手動優惠 ${formatMoney(row.discountAmount)}` : ''
      ].filter(Boolean).join('；') || '無';
      const paymentText = [
        row.paymentDate ? `繳費日期 ${escapeHtml(row.paymentDate)}` : '',
        row.paidAmount ? `已收 ${formatMoney(row.paidAmount)}` : '',
        row.balance ? `未收 ${formatMoney(row.balance)}` : '',
        row.withdrawal ? escapeHtml(row.withdrawal.label) : ''
      ].filter(Boolean).join('<br>') || escapeHtml(row.paymentLabel || '');
      return `
        <tr>
          <td>${escapeHtml(row.term || '未分學期')}<br><span class="muted">${escapeHtml(row.cohort || '')}</span></td>
          <td><strong>${escapeHtml([row.term, row.courseName].filter(Boolean).join(' '))}</strong><br><span class="muted">${escapeHtml(row.note || row.courseLabel || '')}</span></td>
          <td>${escapeHtml(row.teacherName || '未指定')}</td>
          <td class="money">${row.amount ? formatMoney(row.amount) : '未對到'}${row.originalAmount ? `<br><span class="muted">原 ${formatMoney(row.originalAmount)}</span>` : ''}</td>
          <td>${escapeHtml(discountText)}</td>
          <td>${paymentText}</td>
          <td>${escapeHtml(row.status || '')}</td>
        </tr>
      `;
    }).join('')
    : emptyRow(7);
  if (!selectedStudent) {
    elements.cleanStudentDetail.innerHTML = '<p class="empty">尚未載入學生資料</p>';
    return;
  }
  const profile = selectedStudent.profile || {};
  const events = (state.membershipEvents || []).filter((event) => (
    event.studentId === selectedStudent.id || (!event.studentId && event.studentName === studentName(selectedStudent))
  ));
  const paymentDateCount = new Set(courseRows.map((row) => row.paymentDate).filter(Boolean)).size;
  elements.cleanStudentDetail.innerHTML = `
    <div class="detail-header">
      <div>
        <p class="eyebrow">${escapeHtml(studentCohortLabel(selectedStudent))} · ${escapeHtml(selectedStudent.sheet || '')} 列 ${escapeHtml(selectedStudent.row || '')}</p>
        <h2>${escapeHtml(studentName(selectedStudent) || '未命名學生')}</h2>
      </div>
      <button class="ghost" type="button" data-clean-fill-student="${escapeHtml(selectedStudent.id)}">帶到異動收退費</button>
    </div>
    <div class="profile-grid">
      <div><span>高中 / 學校</span><strong>${escapeHtml(profile.highSchool || '')}</strong></div>
      <div><span>國中</span><strong>${escapeHtml(profile.juniorHigh || '')}</strong></div>
      <div><span>年級文字</span><strong>${escapeHtml(profile.grade || '')}</strong></div>
      <div><span>狀態</span><strong>${escapeHtml(studentStatusLabel(selectedStudent.id))}</strong></div>
      <div><span>母手機</span><strong>${escapeHtml(profile.motherPhone || '')}</strong></div>
      <div><span>父手機</span><strong>${escapeHtml(profile.fatherPhone || '')}</strong></div>
      <div><span>實際修課</span><strong>${formatMoney(courseRows.length)} 科</strong></div>
      <div><span>繳費日期</span><strong>${paymentDateCount ? `${formatMoney(paymentDateCount)} 組` : '未見'}</strong></div>
    </div>
    <details class="compact-fold">
      <summary>異動紀錄 ${events.length ? `(${formatMoney(events.length)})` : ''}</summary>
      <div class="mini-record-list">
        ${events.length ? events.map((event) => `<div>${escapeHtml(event.date || '')}｜${escapeHtml(event.courseName || '')}｜${escapeHtml(event.action || '')}${event.sessionNo ? ` 第 ${escapeHtml(event.sessionNo)} 堂` : ''}${event.note ? `｜${escapeHtml(event.note)}` : ''}</div>`).join('') : '<div class="muted">尚無異動。</div>'}
      </div>
    </details>
  `;
}

function cleanTeacherRows() {
  const archivedTeacherNames = new Set((state.manualTeachers || [])
    .filter((teacher) => teacher.archived)
    .map((teacher) => normalizedCompareText(teacher.name)));
  const masterRows = masterTeacherRowsData();
  const hasMasterCourses = masterRows.some((teacher) => (teacher.courses || []).length);
  return mergeCleanTeacherRows({
    masterRows,
    rosterBlocks: hasMasterCourses ? [] : getTeacherRosterBlocks(),
    archivedTeacherNames,
    normalizeText: normalizedCompareText,
    parseAmount: parseNumber,
    stableFallbackId: (teacherName) => stableMasterId('fallback_teacher', [teacherName]),
    canonicalSubject,
    inferTermLabel
  });
}

function renderCleanTeacherLedger() {
  if (!elements.cleanTeacherSelect) return;
  const keyword = normalizedCompareText(elements.cleanTeacherSearch.value || '');
  const selectedTerm = elements.cleanTeacherTermFilter.value || '';
  const allTeachers = cleanTeacherRows();
  const terms = Array.from(new Set(allTeachers.flatMap((teacher) => (teacher.courses || []).map((course) => course.term).filter(Boolean))))
    .sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  elements.cleanTeacherTermFilter.innerHTML = '<option value="">全部</option>' +
    terms.map((term) => `<option value="${escapeHtml(term)}">${escapeHtml(term)}</option>`).join('');
  elements.cleanTeacherTermFilter.value = terms.includes(selectedTerm) ? selectedTerm : '';
  const teachers = allTeachers
    .filter((teacher) => {
      const text = normalizedCompareText([teacher.name, teacher.subject, ...(teacher.courses || []).map((course) => course.courseName)].join(' '));
      return !keyword || text.includes(keyword);
    })
    .filter((teacher) => !elements.cleanTeacherTermFilter.value || (teacher.courses || []).some((course) => course.term === elements.cleanTeacherTermFilter.value))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
  if (selectedMasterTeacherId && !teachers.some((teacher) => teacher.id === selectedMasterTeacherId)) {
    selectedMasterTeacherId = '';
  }
  const selectedTeacher = teachers.find((teacher) => teacher.id === selectedMasterTeacherId) || teachers[0] || null;
  selectedMasterTeacherId = selectedTeacher?.id || '';
  elements.cleanTeacherSelect.innerHTML = teachers.length
    ? teachers.map((teacher) => {
      const termSummary = compactTeacherTermSummary(teacher);
      return `<option value="${escapeHtml(teacher.id)}">${escapeHtml(teacher.name)}｜${formatMoney(teacher.courseCount)} 門課${termSummary ? `｜${escapeHtml(termSummary)}` : ''}</option>`;
    }).join('')
    : '<option value="">沒有符合的老師</option>';
  elements.cleanTeacherSelect.value = selectedMasterTeacherId;
  elements.cleanTeacherSelect.disabled = !teachers.length;
  syncCleanTeacherForm(selectedTeacher);
  const courses = (selectedTeacher?.courses || [])
    .filter((course) => !elements.cleanTeacherTermFilter.value || course.term === elements.cleanTeacherTermFilter.value)
    .sort((a, b) => `${a.term} ${a.courseName}`.localeCompare(`${b.term} ${b.courseName}`, 'zh-Hant'));
  const selectedCourse = courses.find((course) => course.id === selectedCleanTeacherCourseId) || courses[0] || null;
  selectedCleanTeacherCourseId = selectedCourse?.id || '';
  const feeTotal = courses.reduce((sum, course) => sum + parseNumber(course.feeTotal), 0);
  elements.cleanTeacherSummary.innerHTML = selectedTeacher
    ? [
      summaryCell('老師課程', courses.length),
      summaryCell('學生人次', courses.reduce((sum, course) => sum + parseNumber(course.enrollmentCount), 0)),
      summaryCell('收費合計', feeTotal),
      summaryCell('平均每課', courses.length ? Math.round(feeTotal / courses.length) : 0)
    ].join('')
    : '<div class="record-item"><p>尚未載入老師或課程資料。</p></div>';
  elements.cleanTeacherCourseRows.innerHTML = courses.length
    ? courses.map((course) => {
      const averagePerSession = course.sessionCount && course.enrollmentCount
        ? Math.round(parseNumber(course.feeTotal) / parseNumber(course.sessionCount) / parseNumber(course.enrollmentCount))
        : 0;
      return `
        <tr class="${course.id === selectedCleanTeacherCourseId ? 'is-selected' : ''}">
          <td>${escapeHtml(course.term || '未分學期')}</td>
          <td><strong>${escapeHtml(course.courseName || '')}</strong><br><span class="muted">${escapeHtml(course.cohort || '')}</span></td>
          <td class="money">${formatMoney(course.enrollmentCount)}</td>
          <td class="money">${formatMoney(parseNumber(course.sessionCount) || 24)}</td>
          <td class="money">${averagePerSession ? formatMoney(averagePerSession) : ''}</td>
          <td class="money">${formatMoney(course.feeTotal)}</td>
          <td><button class="ghost small" type="button" data-clean-view-teacher-course="${escapeHtml(course.id)}">名單</button></td>
        </tr>
      `;
    }).join('')
    : emptyRow(7);
  renderCleanTeacherCourseDetail(selectedCourse);
}

function renderCleanTeacherCourseDetail(course) {
  if (!elements.cleanTeacherCourseDetail) return;
  if (!course) {
    elements.cleanTeacherCourseDetail.innerHTML = '<p class="empty">選一門課查看名單</p>';
    return;
  }
  const { studentsById } = buildStudentIndexes();
  const receivableMap = new Map((state.receivables || []).map((receivable) => [receivable.enrollmentId, receivable]));
  const studentRows = (course.enrollments || []).map((enrollment) => {
    const student = studentsById.get(enrollment.studentId);
    const receivable = receivableMap.get(enrollment.id);
    const amount = parseNumber(receivable?.amount ?? enrollment.tuitionAmount);
    const withdrawal = student ? studentCourseWithdrawalInfo(student, course.courseName, receivable) : null;
    const isWithdrawn = enrollment.status === 'withdrawn' || Boolean(receivable?.withdrawal);
    const perSessionAmount = withdrawalPerSessionAmount({
      status: isWithdrawn ? 'withdrawn' : enrollment.status,
      amount,
      sessionCount: parseNumber(course.sessionCount) || 24,
      sessionsTaken: receivable?.withdrawal?.sessionsTaken,
      unitPrice: receivable?.withdrawal?.listPricePerSession
    });
    return `
      <tr class="${isWithdrawn ? 'is-withdrawn' : ''}">
        <td><strong>${escapeHtml(enrollment.studentName || studentName(student) || '')}</strong></td>
        <td>${escapeHtml(studentSchool(student))}</td>
        <td class="money">${formatMoney(amount)}</td>
        <td class="money">${formatMoney(perSessionAmount)}</td>
        <td>${isWithdrawn ? '<span class="status-badge withdrawn">已退班</span><br>' : ''}${escapeHtml(withdrawal?.label || receivableStatusLabel(receivable?.status) || enrollment.status || '')}</td>
      </tr>
    `;
  }).join('');
  elements.cleanTeacherCourseDetail.innerHTML = `
    <h3>${escapeHtml(course.courseName || '')}</h3>
    <p class="muted">${escapeHtml([course.term, course.cohort, course.teacherName].filter(Boolean).join(' / '))}</p>
    <div class="profile-grid">
      <div><strong>${formatMoney(course.enrollmentCount)}</strong><span>目前名單</span></div>
      <div><strong>${formatMoney(course.feeTotal)}</strong><span>收費合計</span></div>
      <div><strong>${formatMoney(parseNumber(course.sessionCount) || 24)}</strong><span>總堂數</span></div>
      <div><strong>${formatMoney(parseNumber(course.refundUnitPrice) || 1000)}</strong><span>退班單堂</span></div>
    </div>
    <h4>學生名單 / 每堂收入參考</h4>
    <div class="table-wrap embedded-table">
      <table>
        <thead><tr><th>學生</th><th>學校</th><th>科目收入</th><th>每堂平均</th><th>狀態</th></tr></thead>
        <tbody>${studentRows || emptyRow(5)}</tbody>
      </table>
    </div>
  `;
}

function renderCleanMovementLedger() {
  if (!elements.cleanMovementRows) return;
  const students = getStudents().slice().sort((a, b) => `${studentName(a)} ${a.sheet}`.localeCompare(`${studentName(b)} ${b.sheet}`, 'zh-Hant'));
  syncQuickEnrollmentFormOptions(students);
  syncClassTransferFormOptions(students);
  const selectedStudent = elements.cleanMovementStudent.value;
  elements.cleanMovementStudent.innerHTML = students.length
    ? students.map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(studentName(student))}｜${escapeHtml(studentCohortLabel(student))}｜${escapeHtml(studentSchool(student) || '')}</option>`).join('')
    : '<option value="">尚無學生</option>';
  elements.cleanMovementStudent.value = students.some((student) => student.id === selectedStudent) ? selectedStudent : (selectedCleanStudentId || students[0]?.id || '');
  const student = students.find((row) => row.id === elements.cleanMovementStudent.value) || null;
  if (student) syncWithdrawalFormOptions(student.id);
  const courseRows = buildStudentCourseFinanceRows(student);
  const courseOptions = courseRows.map((row) => `<option value="${escapeHtml(row.courseName)}" data-course-id="${escapeHtml(row.courseId || '')}" data-enrollment-id="${escapeHtml(row.enrollmentId || '')}">${escapeHtml(row.term || '未分學期')}｜${escapeHtml(row.courseName)}</option>`).join('');
  elements.cleanMovementCourse.innerHTML = courseOptions || '<option value="">這位學生尚無課程</option>';

  const visiblePaymentLedger = (state.paymentLedger || []).filter(isCashPayment);
  const moneyRows = visiblePaymentLedger.map((payment) => ({
    date: payment.date || payment.createdAt?.slice(0, 10) || '',
    studentName: payment.studentName || '',
    studentId: payment.studentId || '',
    courseName: payment.courseName || '',
    type: payment.amount < 0 ? '退費' : '收款',
    sessionNo: '',
    amountText: formatMoney(payment.amount),
    note: payment.note || ''
  }));
  const eventRows = (state.membershipEvents || []).map((event) => ({
    date: event.date || event.createdAt?.slice(0, 10) || '',
    studentName: event.studentName || '',
    studentId: event.studentId || '',
    courseName: event.courseName || '',
    type: event.action || '異動',
    sessionNo: event.sessionNo || '',
    amountText: '',
    note: event.note || ''
  }));
  const rows = [...eventRows, ...moneyRows]
    .sort((a, b) => `${b.date} ${b.type}`.localeCompare(`${a.date} ${a.type}`, 'zh-Hant'));
  elements.cleanMovementSummary.innerHTML = [
    summaryCell('異動紀錄', state.membershipEvents.length),
    summaryCell('換班紀錄', state.classTransfers.length),
    summaryCell('收款 / 退費流水', visiblePaymentLedger.length),
    summaryCell('退費筆數', visiblePaymentLedger.filter((payment) => parseNumber(payment.amount) < 0).length),
    summaryCell('退出紀錄', state.membershipEvents.filter((event) => event.action === '退出').length)
  ].join('');
  elements.cleanMovementRows.innerHTML = rows.length
    ? rows.slice(0, 180).map((row) => `
      <tr>
        <td>${escapeHtml(row.date)}</td>
        <td><strong>${escapeHtml(row.studentName)}</strong></td>
        <td>${escapeHtml(row.courseName)}</td>
        <td>${escapeHtml(row.type)}</td>
        <td>${escapeHtml(row.sessionNo ? `第 ${row.sessionNo} 堂` : '')}</td>
        <td class="money">${escapeHtml(row.amountText)}</td>
        <td>${escapeHtml(row.note)}</td>
      </tr>
    `).join('')
    : emptyRow(7);
}

function quickEnrollmentCourseDraft() {
  const draft = new Map();
  for (const card of elements.quickEnrollmentCourses?.querySelectorAll('[data-quick-course-id]') || []) {
    const courseId = card.dataset.quickCourseId || '';
    draft.set(courseId, {
      selected: Boolean(card.querySelector('input[name="courseIds"]')?.checked),
      tuitionAmount: card.querySelector('[data-quick-tuition]')?.value || '',
      billableSessions: card.querySelector('[data-entry-count]').value,
      entryUnitPrice: card.querySelector('[data-entry-rate]').value,
      firstClassDate: card.querySelector('[data-quick-first-class]')?.value || ''
    });
  }
  return draft;
}

function quickEnrollmentTeacherText(course) {
  const instructor = course.instructorName || course.teacherName || '未指定授課老師';
  const payee = course.payrollPayeeName || course.teacherName || instructor;
  return instructor === payee ? `授課／薪資 ${instructor}` : `授課 ${instructor}／薪資 ${payee}`;
}

function renderQuickEnrollmentCourseCards(courses, draft = new Map()) {
  if (!elements.quickEnrollmentCourses) return;
  const studentId = elements.quickEnrollmentStudent?.value || '';
  const activeCourseIds = new Set((state.manualCourseEnrollments || [])
    .filter((row) => row.studentId === studentId && !['archived', 'withdrawn'].includes(row.status))
    .map((row) => row.courseId));
  elements.quickEnrollmentCourses.innerHTML = courses.length ? courses.map((course) => {
    const saved = draft.get(course.id) || {};
    const alreadyEnrolled = activeCourseIds.has(course.id);
    const selected = Boolean(saved.selected) && !alreadyEnrolled;
    const tuitionAmount = saved.tuitionAmount ?? (examPricingCourse(course) ? '' : course.defaultTuition || 21600);
    const firstClassDate = saved.firstClassDate || '';
    return `
      <article class="quick-enrollment-course-card${selected ? ' is-selected' : ''}${alreadyEnrolled ? ' is-disabled' : ''}" data-quick-course-id="${escapeHtml(course.id)}">
        <label class="quick-enrollment-course-check">
          <input type="checkbox" name="courseIds" value="${escapeHtml(course.id)}"${selected ? ' checked' : ''}${alreadyEnrolled ? ' disabled' : ''}>
          <span>
            <strong>${escapeHtml([course.term, course.courseName].filter(Boolean).join('｜'))}</strong>
            <span class="quick-enrollment-course-meta">${escapeHtml(quickEnrollmentTeacherText(course))}｜${formatMoney(course.sessionCount || 24)} 堂${alreadyEnrolled ? '｜已在名單' : ''}</span>
          </span>
        </label>
        <div class="quick-enrollment-course-fields">
          <label data-full-price><span>這科分攤學費</span><output data-computed-price></output><input data-quick-tuition inputmode="numeric" value="${escapeHtml(tuitionAmount)}"${alreadyEnrolled ? ' disabled' : ''}></label>
          <label data-session-price hidden><span>剩餘收費堂數</span><input data-entry-count type="number" min="1" step="1" value="${escapeHtml(saved.billableSessions || '')}"></label>
          <label data-session-price hidden><span>每堂收費（可改例外）</span><input data-entry-rate type="number" min="1" step="1" value="${escapeHtml(saved.entryUnitPrice ?? 1000)}"></label>
          <label><span>學生實際進班日（當堂起計薪）</span><input data-quick-first-class type="date" value="${escapeHtml(firstClassDate)}"${alreadyEnrolled ? ' disabled' : ''}></label>
        </div>
      </article>`;
  }).join('') : '<div class="notice-line warning">這個年級尚無課程主檔，請先到「課程與名單」建立課程。</div>';
}

function quickEnrollmentCourseRowsFromForm() {
  const courses = manualCoursesById();
  return Array.from(elements.quickEnrollmentCourses?.querySelectorAll('input[name="courseIds"]:checked') || []).map((input) => {
    const card = input.closest('[data-quick-course-id]');
    const course = courses.get(input.value);
    const perSession = elements.quickEnrollmentPricingMode.value === 'per_session';
    const billableSessions = Number(card.querySelector('[data-entry-count]').value);
    const entryUnitPrice = Number(card.querySelector('[data-entry-rate]').value);
    return {
      ...(perSession ? {billableSessions, entryUnitPrice} : {}),
      courseId: input.value,
      courseName: course?.courseName || input.value,
      course,
      tuitionAmount: perSession ? billableSessions * entryUnitPrice : card.querySelector('[data-quick-tuition]').value,
      firstClassDate: card?.querySelector('[data-quick-first-class]')?.value || ''
    };
  });
}

function applyQuickEnrollmentGeneralPackage() {
  renderQuickEnrollmentPreview();
}

function examPricingCourse(course) {
  return /學測|分科/.test([course?.courseName, course?.term, course?.sourceGroup].filter(Boolean).join(' '));
}

function sameCourseSet(left, right) {
  return left.length === right.length && left.every(id => right.includes(id));
}

function renderTermPrices() {
  const form = document.querySelector('#termPriceForm');
  const select = document.querySelector('#priceTerm');
  const courses = state.manualCourses.filter(c => !c.archived && c.term);
  const terms = [...new Set(courses.map(c => c.term))].sort().reverse();
  const selected = select.value;
  select.replaceChildren(...terms.map(term => new Option(term,term)));
  if (terms.includes(selected)) select.value = selected;
  const list = document.querySelector('#priceCourses');
  const checked = new Set([...list.querySelectorAll(':checked')].map(c => c.value));
  const drafts = new Map([...list.querySelectorAll('[data-price-share]')].map(input => [input.dataset.priceShare, input.value]));
  list.innerHTML = courses.filter(c => c.term === select.value).map(c =>
    '<label><input type="checkbox" value="'+escapeHtml(c.id)+'" '+(checked.has(c.id)?'checked':'')+'>'+escapeHtml([c.cohort,c.courseName].join('｜'))+'<input type="number" min="1" step="1" value="'+escapeHtml(drafts.get(c.id) || '')+'" data-price-share="'+escapeHtml(c.id)+'" aria-label="'+escapeHtml(c.courseName)+'的分攤金額" placeholder="留空平均分攤"></label>').join('');
  const matching = state.termPrices.filter(p => p.term === select.value);
  document.querySelector('#priceList').innerHTML = matching.map(p =>
    '<button type="button" data-edit-price="'+escapeHtml(p.id)+'">'+escapeHtml(p.label)+'｜'+formatMoney(p.total)+' 元・編輯</button>').join(' ');
  const mode = elements.quickEnrollmentPricingMode;
  const current = mode.value;
  for (const opt of [...mode.options]) if (opt.value.startsWith('price:')) opt.remove();
  for (const price of state.termPrices) mode.add(new Option(price.term+'｜'+price.label+' '+formatMoney(price.total),'price:'+price.id));
  if ([...mode.options].some(o => o.value===current)) mode.value=current;
}

function enrollmentPricing(rows) {
  const mode = elements.quickEnrollmentPricingMode.value;
  const studentId = elements.quickEnrollmentStudent.value;
  const terms = new Set(rows.map(r => r.course?.term));
  const live = state.receivables.filter(r => studentId && r.studentId === studentId && !r.withdrawal && r.status !== 'void' && !r.archived);
  if (rows.some(row => live.some(r => r.courseId === row.courseId))) throw Error('本次科目已有應收；請先查原收款與首堂，避免重複收費。');
  const rule = state.termPrices.find(p => 'price:'+p.id === mode);
  if (mode === 'general_current' && rows.some(r => examPricingCourse(r.course))) {
    throw Error('學測、分科依當期定價。請在「學費分攤方式」選這期方案；沒有合報優惠時選「按各科定價／人工確認」。');
  }
  if (mode === 'per_session' && rows.some(r => !Number.isSafeInteger(r.billableSessions) || r.billableSessions < 1 ||
      !Number.isSafeInteger(r.entryUnitPrice) || r.entryUnitPrice < 1)) throw Error('請逐科填剩餘收費堂數與每堂金額。');
  const prior = ['manual','per_session'].includes(mode) ? [] : live.filter(r => {
    const c = manualCoursesById().get(r.courseId);
    const enrollment = state.manualCourseEnrollments.find(e => e.id === r.enrollmentId);
    return c && !c.archived && r.pricingMode !== 'per_session' && (rule || (!r.termPriceId && r.pricingMode !== 'manual' && !examPricingCourse(c))) && terms.has(c.term) && !['archived','withdrawn'].includes(enrollment?.status) &&
      (rule ? rule.courseIds.includes(c.id) : rows.some(row => row.course.cohort===c.cohort && /暑期/.test(c.sourceGroup||'')===/暑期/.test(row.course.sourceGroup||'')));
  });
  const groups = new Set(prior.map(r => r.enrollmentPackageId).filter(Boolean));
  if (live.some(r => groups.has(r.enrollmentPackageId) && !prior.includes(r))) {
    throw Error('此組合只涵蓋原套餐的一部分，請先核對全組課程與金額。');
  }
  const ids = [...prior.map(r => r.courseId), ...rows.map(r => r.courseId)];
  const targets = new Map(rows.map(r => [r.courseId, Number(r.tuitionAmount)]));
  let total;
  if (rule) {
    if (terms.size!==1 || !terms.has(rule.term) || !sameCourseSet(ids,rule.courseIds)) throw Error('已報與新選的課程必須符合這個學期的套餐組合。');
    total=rule.total;
  } else if (mode==='general_current') {
    const firstCourse = rows[0]?.course;
    const sameGroup = rows.every(({course}) => course.cohort === firstCourse.cohort && /暑期/.test(course.sourceGroup || '') === /暑期/.test(firstCourse.sourceGroup || ''));
    if (!sameGroup || terms.size !== 1 || ids.length > 4) throw Error('一般合報請選同屆、同一期的一至四科；其他組合請選對應套餐。');
    const totals=PRICING_RULES.versions.current_21600_24.packages;
    if (prior.length && prior.reduce((s,r)=>s+Number(r.amount),0)!==totals[prior.length]) throw Error('原科含特殊折扣；請核對原單並設定對應課程的套餐總價。');
    total=totals[ids.length];
  }
  if (total!==undefined) {
    const shares=packageShares(total,ids.length);
    ids.forEach((id,i)=>targets.set(id,rule?.allocations?.[id] ?? shares[i]));
  }
  const money=planEnrollmentMoney(prior,rows.map(r=>({courseId:r.courseId})),targets,!!elements.quickEnrollmentForm.elements.paymentDate.value);
  if (prior.length && state.refundCases.some(r=>r.studentId===studentId && r.stage!=='posted')) throw Error('請先核對這位學生待處理的退款，再調整原款分攤。');
  return {prior,targets,money,rule};
}

function renderPackageImpact(rows) {
  const box=document.querySelector('#packageImpact');
  const submit=elements.quickEnrollmentForm.querySelector('[type=submit]');
  box.textContent='';submit.disabled=false;
  const mode = elements.quickEnrollmentPricingMode.value;
  for (const label of elements.quickEnrollmentCourses.querySelectorAll('[data-session-price]')) label.hidden = mode !== 'per_session';
  for (const input of elements.quickEnrollmentCourses.querySelectorAll('[data-quick-tuition]')) {
    input.closest('label').hidden = mode === 'per_session';
    input.hidden = mode !== 'manual';
    const computed = input.parentElement.querySelector('output');
    computed.hidden = mode === 'manual';
    computed.textContent = '—';
  }
  if (!rows.length) return null;
  try {
    const plan=enrollmentPricing(rows);
    if (plan.prior.length || plan.rule || elements.quickEnrollmentPricingMode.value === 'general_current') {
      for (const row of rows) {
        const target=plan.targets.get(row.courseId);
        const amountInput=elements.quickEnrollmentCourses.querySelector('[data-quick-course-id="'+CSS.escape(row.courseId)+'"] [data-quick-tuition]');
        amountInput.parentElement.querySelector('output').textContent=formatMoney(target)+' 元';
        row.tuitionAmount=target;
      }
      const names=manualCoursesById();
      box.textContent=plan.money.rows.map(r=>names.get(r.courseId)?.courseName+' '+formatMoney(r.target)+' 元').join('、')+
        '｜原已收 '+formatMoney(plan.prior.reduce((s,r)=>s+r.paidAmount,0))+' 元｜本次應補 '+formatMoney(plan.money.due)+' 元'+
        plan.money.transfers.map(t=>'｜原款由'+names.get(t.from)?.courseName+'轉至'+names.get(t.to)?.courseName+' '+formatMoney(t.amount)+' 元').join('');
      box.className='wide notice-line';
    }
    return plan;
  } catch(error) {box.textContent=error.message;box.className='wide notice-line warning';submit.disabled=true;return null;}
}

document.querySelector('#priceTerm').addEventListener('change',()=>{document.querySelector('#termPriceForm').removeAttribute('data-edit');document.querySelector('#priceCourses').replaceChildren();renderTermPrices();});
document.querySelector('#priceList').addEventListener('click',event=>{
  const price=state.termPrices.find(p=>p.id===event.target.closest('[data-edit-price]')?.dataset.editPrice);
  if (!price) return;
  const form=document.querySelector('#termPriceForm');
  form.dataset.edit=price.id;form.elements.label.value=price.label;form.elements.total.value=price.total;
  for (const input of form.querySelectorAll('input[type=checkbox]')) input.checked=price.courseIds.includes(input.value);
  for (const input of form.querySelectorAll('[data-price-share]')) input.value=price.allocations?.[input.dataset.priceShare] ?? '';
});
document.querySelector('#termPriceForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget, result=document.querySelector('#priceResult');
  const courseIds=[...form.querySelectorAll('input:checked')].map(c=>c.value).sort();
  const term=document.querySelector('#priceTerm').value,label=form.elements.label.value.trim(),total=Number(form.elements.total.value);
  if (!courseIds.length || !label || !Number.isSafeInteger(total) || total<courseIds.length) {result.textContent='請選適用課程，並確認名稱與總價。';return;}
  const existing=state.termPrices.find(p=>p.term===term && p.label===label);
  const price={id:form.dataset.edit || existing?.id || nowId('price'),term,label,total,courseIds,updatedAt:new Date().toISOString()};
  const shares=courseIds.map(id=>form.querySelector('[data-price-share="'+CSS.escape(id)+'"]').value.trim());
  if (shares.some(Boolean)) {
    if (shares.some(v=>!v || !Number.isSafeInteger(Number(v)) || Number(v)<=0) || shares.reduce((s,v)=>s+Number(v),0)!==total) {result.textContent='請逐科填寫分攤，合計須等於套餐總價。';return;}
    price.allocations=Object.fromEntries(courseIds.map((id,i)=>[id,Number(shares[i])]));
  } else price.allocations=Object.fromEntries(courseIds.map((id,i)=>[id,packageShares(total,courseIds.length)[i]]));
  if (existing && existing.id!==price.id) {result.textContent='同學期已有這個方案名稱。';return;}
  if (!currentUser) {result.textContent='請先登入高中帳務。';return;}
  const save=form.querySelector('[type=submit]');save.disabled=true;
  try {await saveCloudRecordsBatch({termPrices:[price]});mergeByIdIntoState('termPrices',[price]);form.reset();delete form.dataset.edit;renderAll();result.textContent='已儲存 '+label+'，歷史應收保留原價。';}
  catch(error){result.textContent='儲存失敗：'+error.message;}finally{save.disabled=false;}
});

function renderQuickEnrollmentPreview() {
  if (!elements.quickEnrollmentSummary) return;
  const selectedRows = quickEnrollmentCourseRowsFromForm();
  const packagePlan=renderPackageImpact(selectedRows);
  if (selectedRows.length && !packagePlan) { elements.quickEnrollmentSummary.replaceChildren(); return; }
  if (!selectedRows.length) {
    elements.quickEnrollmentSummary.innerHTML = '<div class="notice-line">先勾選本次報名科目；系統會在這裡預覽各科收入、老師名單與計薪起算日。</div>';
    return;
  }
  const validation = validateQuickEnrollmentCourseRows(selectedRows);
  const teacherRows = validation.rows.map((row) => {
    const course = row.course;
    return `${course?.courseName || row.courseName}：${formatMoney(row.tuitionAmount)}｜${row.firstClassDate || '未填第一堂'}｜${quickEnrollmentTeacherText(course || {})}`;
  });
  const issues = validation.errors.length
    ? `<div class="notice-line warning">${validation.errors.map(escapeHtml).join('<br>')}</div>`
    : '';
  elements.quickEnrollmentSummary.innerHTML = `
    <div class="notice-line"><strong>新進班 ${validation.rows.length} 科，分攤 ${formatMoney(validation.totalTuition)}</strong><br>${teacherRows.map(escapeHtml).join('<br>')}<br>送出後會一次更新各科名單、應收、收款與計薪異動。</div>
    ${issues}`;
}

function syncQuickEnrollmentStudentOptions(students = getStudents()) {
  const selectedStudentId = elements.quickEnrollmentStudent.value;
  const keyword = normalizedCompareText(elements.quickEnrollmentStudentSearch?.value || '');
  const visibleStudents = students
    .filter((student) => !keyword || normalizedCompareText([
      studentName(student), studentCohortLabel(student), studentSchool(student),
      student.profile?.motherPhone, student.profile?.fatherPhone
    ].filter(Boolean).join(' ')).includes(keyword))
    .slice()
    .sort((a, b) => studentName(a).localeCompare(studentName(b), 'zh-Hant'));
  const selectedStudent = students.find((student) => student.id === selectedStudentId);
  if (selectedStudent && !visibleStudents.some((student) => student.id === selectedStudent.id)) visibleStudents.unshift(selectedStudent);
  elements.quickEnrollmentStudent.innerHTML = '<option value="">＋ 新增學生</option>' + visibleStudents
    .map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(studentName(student))}｜${escapeHtml(studentCohortLabel(student))}｜${escapeHtml(studentSchool(student) || '未填學校')}</option>`)
    .join('');
  elements.quickEnrollmentStudent.value = visibleStudents.some((student) => student.id === selectedStudentId) ? selectedStudentId : '';
}

function syncQuickEnrollmentFormOptions(students = getStudents(), { preserveCourses = true } = {}) {
  if (!elements.quickEnrollmentForm) return;
  const selectedCohort = elements.quickEnrollmentCohort.value;
  const courseDraft = preserveCourses ? quickEnrollmentCourseDraft() : new Map();
  syncQuickEnrollmentStudentOptions(students);
  elements.quickEnrollmentCohort.innerHTML = cleanCohortOptions()
    .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join('');
  elements.quickEnrollmentCohort.value = Array.from(elements.quickEnrollmentCohort.options).some((option) => option.value === selectedCohort)
    ? selectedCohort
    : (elements.cleanStudentGradeFilter?.value || '112');
  const allCourses = (state.manualCourses || [])
    .filter((course) => !course.archived)
    .slice()
    .sort((a, b) => `${a.term} ${a.courseName}`.localeCompare(`${b.term} ${b.courseName}`, 'zh-Hant'));
  const cohortKey = normalizedCompareText(elements.quickEnrollmentCohort.value);
  const cohortCourses = allCourses.filter((course) => (
    !cohortKey || normalizedCompareText(course.cohort) === cohortKey
  ));
  const courses = cohortCourses.length ? cohortCourses : allCourses;
  renderQuickEnrollmentCourseCards(courses, courseDraft);
  renderQuickEnrollmentPreview();
}

function classTransferCourseLabel(course) {
  const instructor = course.instructorName || course.teacherName || '未指定授課老師';
  const payee = course.payrollPayeeName || course.teacherName || instructor;
  const teacherText = instructor === payee ? instructor : `授課 ${instructor}／薪資 ${payee}`;
  return [course.term, course.courseName, teacherText].filter(Boolean).join('｜');
}

function classTransferFromCourseIds(studentId) {
  const ids = new Set((state.manualCourseEnrollments || [])
    .filter((enrollment) => enrollment.studentId === studentId)
    .map((enrollment) => enrollment.courseId));
  for (const transfer of state.classTransfers || []) {
    if (transfer.studentId !== studentId) continue;
    if (transfer.fromCourseId) ids.add(transfer.fromCourseId);
    if (transfer.toCourseId) ids.add(transfer.toCourseId);
  }
  return ids;
}

function syncClassTransferFormOptions(students = getStudents()) {
  if (!elements.classTransferForm) return;
  const selectedStudentId = elements.classTransferStudent.value;
  const selectedFromCourseId = elements.classTransferFromCourse.value;
  const selectedToCourseId = elements.classTransferToCourse.value;
  elements.classTransferStudent.innerHTML = students.length
    ? '<option value="">請選學生</option>' + students
      .slice()
      .sort((a, b) => studentName(a).localeCompare(studentName(b), 'zh-Hant'))
      .map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(studentName(student))}｜${escapeHtml(studentCohortLabel(student))}｜${escapeHtml(studentSchool(student) || '未填學校')}</option>`)
      .join('')
    : '<option value="">尚無學生</option>';
  elements.classTransferStudent.value = students.some((student) => student.id === selectedStudentId)
    ? selectedStudentId
    : '';

  const allCourses = (state.manualCourses || []).filter((course) => !course.archived);
  const fromIds = classTransferFromCourseIds(elements.classTransferStudent.value);
  const fromCourses = allCourses.filter((course) => fromIds.has(course.id));
  elements.classTransferFromCourse.innerHTML = fromCourses.length
    ? '<option value="">請選原班</option>' + fromCourses.map((course) => `<option value="${escapeHtml(course.id)}">${escapeHtml(classTransferCourseLabel(course))}</option>`).join('')
    : '<option value="">這位學生尚無可換班的網頁課程</option>';
  elements.classTransferFromCourse.value = fromCourses.some((course) => course.id === selectedFromCourseId)
    ? selectedFromCourseId
    : '';

  const fromCourse = allCourses.find((course) => course.id === elements.classTransferFromCourse.value);
  const targetCourses = fromCourse
    ? allCourses.filter((course) => (
      course.id !== fromCourse.id &&
      transferCourseSubject(course) === transferCourseSubject(fromCourse) &&
      (!fromCourse.term || !course.term || normalizedCompareText(course.term) === normalizedCompareText(fromCourse.term))
    ))
    : [];
  elements.classTransferToCourse.innerHTML = targetCourses.length
    ? '<option value="">請選新班</option>' + targetCourses.map((course) => `<option value="${escapeHtml(course.id)}">${escapeHtml(classTransferCourseLabel(course))}</option>`).join('')
    : '<option value="">請先選原班，或尚無同科同學期新班</option>';
  elements.classTransferToCourse.value = targetCourses.some((course) => course.id === selectedToCourseId)
    ? selectedToCourseId
    : '';

  if (fromCourse && targetCourses.length) {
    elements.classTransferSummary.innerHTML = '<div class="notice-line">換班不會建立新學費、不改合報優惠；生效日當堂起，原班 -1、新班 +1。</div>';
  } else if (fromCourses.length) {
    elements.classTransferSummary.innerHTML = '<div class="notice-line">請先選原班，系統會自動篩出同科、同學期的新班。</div>';
  } else if (elements.classTransferStudent.value) {
    elements.classTransferSummary.innerHTML = '<div class="notice-line warning">需先在課程主檔建立同科、同學期的兩個班別。</div>';
  } else {
    elements.classTransferSummary.innerHTML = '';
  }
}

function fillQuickEnrollmentStudent(studentId) {
  const form = elements.quickEnrollmentForm;
  if (!form) return;
  const student = buildStudentIndexes().studentsById.get(studentId);
  if (!student) {
    form.elements.studentName.value = '';
    form.elements.highSchool.value = '';
    form.elements.grade.value = '';
    form.elements.parentPhone.value = '';
    return;
  }
  form.elements.studentName.value = studentName(student);
  form.elements.cohort.value = student.sheet || studentCohortCode(student) || form.elements.cohort.value;
  form.elements.highSchool.value = student.profile?.highSchool || '';
  form.elements.grade.value = student.profile?.grade || '';
  form.elements.parentPhone.value = student.profile?.motherPhone || student.profile?.fatherPhone || '';
}

function renderCleanPayrollLedger() {
  if (!elements.cleanPayrollRows) return;
  const month = elements.cleanPayrollMonth.value || elements.payrollSettlementMonth.value || currentMonthIso();
  const settlement = activeMonthlySettlement(month);
  const settings = { ...payrollSettlementSettings(), month };
  const rows = settlement
    ? (settlement.classes || []).filter((row) => parseNumber(row.sessionCount || row.hours) > 0)
    : getTeacherRosterBlocks()
      .filter((block) => state.courseSessionPlans[payrollSessionPlanKey(block.key, month)]?.sessions?.length)
      .map((block) => buildPayrollSettlementClass(block, settings));
  const isSnapshot = settlement && settlement !== payrollSettlement;
  const teachers = [...new Set(rows.map((row) => row.teacherName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  const selected = elements.cleanPayrollTeacher.value;
  elements.cleanPayrollTeacher.innerHTML = '<option value="">全部老師</option>' +
    teachers.map((teacher) => `<option value="${escapeHtml(teacher)}">${escapeHtml(teacher)}</option>`).join('');
  elements.cleanPayrollTeacher.value = teachers.includes(selected) ? selected : '';
  document.querySelector('#openLegacyPayroll').hidden = Boolean(elements.cleanPayrollTeacher.value);
  const visibleRows = rows.filter((row) => !elements.cleanPayrollTeacher.value || row.teacherName === elements.cleanPayrollTeacher.value);
  const visibleTeacherCount = new Set(visibleRows.map((row) => row.teacherName).filter(Boolean)).size;
  elements.cleanPayrollSummary.innerHTML = [
    summaryCell(`${month} 老師數`, visibleTeacherCount),
    summaryCell('課程列', visibleRows.length),
    summaryCell('堂數', visibleRows.reduce((sum, row) => sum + parseNumber(row.sessionCount || row.hours), 0)),
    summaryCell('薪資小計', visibleRows.reduce((sum, row) => sum + parseNumber(row.total), 0))
  ].join('') + (!rows.length ? '<div class="notice-line">這個月還沒有已排堂次的班級。可從「全部老師的詳細工具」新增本月上課日期。</div>' : '');
  elements.cleanPayrollRows.innerHTML = visibleRows.length
    ? visibleRows.map((row) => `
      <tr>
        <td><strong>${escapeHtml(row.teacherName || '')}</strong></td>
        <td><div class="payroll-class-action">
          <strong>${escapeHtml(row.printCourseName || row.courseName || row.className || '')}</strong>
          ${!isSnapshot && row.rosterKey && state.courseSessionPlans[payrollSessionPlanKey(row.rosterKey, month)]?.sessions?.length
            ? `<button type="button" class="primary" data-pending="${row.calendarChecked && row.verifiedSessionCount === row.sessionCount ? 'false' : 'true'}" data-review-ledger-class="${escapeHtml(row.rosterKey)}">${row.calendarChecked && row.verifiedSessionCount === row.sessionCount ? '已核對・查看' : '處理核對'}</button>` : ''}
        </div></td>
        <td class="money">${formatMoney(row.sessionCount || row.hours || 0)}</td>
        <td>${escapeHtml(row.headcountText || row.peopleText || row.studentCount || '')}</td>
        <td>${escapeHtml(row.methodLabel || row.ruleLabel || row.calcMethod || row.status || '')}</td>
        <td class="money">${formatMoney(row.total)}</td>
      </tr>
    `).join('')
    : emptyRow(6);
}

function masterCourseMatchesFilters(course) {
  const keyword = normalizedCompareText(elements.masterCourseKeyword?.value || '');
  const term = elements.masterCourseTermFilter?.value || '';
  const teacher = elements.masterCourseTeacherFilter?.value || '';
  const archivedOnly = !!elements.masterCourseArchivedOnly?.checked;
  const text = normalizedCompareText([
    course.courseName,
    course.term,
    course.cohort,
    course.teacherName,
    ...(course.enrollments || []).map((enrollment) => enrollment.studentName)
  ].join(' '));
  return (!keyword || text.includes(keyword)) &&
    (!term || course.term === term) &&
    (!teacher || course.teacherName === teacher) &&
    (archivedOnly ? course.archived : !course.archived);
}

function masterTeacherMatchesFilters(teacher) {
  const keyword = normalizedCompareText(elements.masterTeacherKeyword?.value || '');
  const term = elements.masterTeacherTermFilter?.value || '';
  const archivedOnly = !!elements.masterTeacherArchivedOnly?.checked;
  const text = normalizedCompareText([
    teacher.name,
    teacher.subject,
    ...(teacher.courses || []).map((course) => `${course.courseName} ${course.term}`)
  ].join(' '));
  return (!keyword || text.includes(keyword)) &&
    (!term || (teacher.courses || []).some((course) => course.term === term)) &&
    (archivedOnly ? teacher.archived : !teacher.archived);
}

function renderManualImportCompare() {
  const rows = manualImportCompareRows();
  const issueCount = rows.filter((row) => ['疑似重複報名', '同名需確認', '同名可參考'].includes(row.status)).length;
  elements.manualImportCompareSummary.innerHTML = [
    summaryCell('匯入學生', (state.importSnapshot?.students || []).length),
    summaryCell('網頁學生', state.manualStudents.length),
    summaryCell('網頁報名', state.manualCourseEnrollments.length),
    summaryCell('需確認', issueCount)
  ].join('');
  elements.manualImportCompareRows.innerHTML = rows.length
    ? rows.slice(0, 120).map((row) => `
      <tr>
        <td><span class="status-tag ${row.status === '疑似重複報名' || row.status.includes('確認') ? 'status-warn' : 'status-ok'}">${escapeHtml(row.status)}</span></td>
        <td>${escapeHtml(row.studentName)}</td>
        <td>${escapeHtml(row.manualSheet)}</td>
        <td>${escapeHtml(row.manualCourse)}</td>
        <td>${escapeHtml(row.matched || '無')}</td>
        <td>${escapeHtml(row.note)}</td>
      </tr>
    `).join('')
    : emptyRow(6);
  if (rows.length > 120) {
    elements.manualImportCompareRows.insertAdjacentHTML('beforeend', `
      <tr><td colspan="6" class="empty">另有 ${formatMoney(rows.length - 120)} 筆，先顯示最需要確認的前 120 筆。</td></tr>
    `);
  }
}

function receivableIdForEnrollment(enrollmentId) {
  return `receivable_${safeFirebaseKey(enrollmentId)}`;
}

function paymentIdForEnrollment(enrollmentId) {
  return `payment_from_${safeFirebaseKey(enrollmentId)}`;
}

function receivableById(id) {
  return (state.receivables || []).find((receivable) => receivable.id === id) || null;
}

function sourcePaymentForEnrollment(enrollmentId) {
  return (state.paymentLedger || []).find((payment) => payment.sourceEnrollmentId === enrollmentId && payment.source === 'manualEnrollmentInitial') || null;
}

async function upsertReceivableFromEnrollment(enrollment, course, student) {
  const id = receivableIdForEnrollment(enrollment.id);
  const existingIndex = state.receivables.findIndex((item) => item.id === id);
  const before = existingIndex >= 0 ? { ...state.receivables[existingIndex] } : null;
  const amount = Math.max(0, Math.round(parseNumber(enrollment.tuitionAmount || course?.defaultTuition)));
  const base = before || {};
  const record = {
    ...base,
    id,
    source: 'manualEnrollment',
    sourceEnrollmentId: enrollment.id,
    enrollmentId: enrollment.id,
    studentId: enrollment.studentId,
    studentName: enrollment.studentName || studentName(student),
    courseId: enrollment.courseId,
    courseName: enrollment.courseName || course?.courseName || '',
    accountId: 'ar_tuition',
    incomeAccountId: 'income_tuition',
    originalAmount: amount,
    discountAmount: 0,
    amount,
    issuedDate: enrollment.createdAt?.slice(0, 10) || todayIso(),
    dueDate: enrollment.dueDate || enrollment.paymentDate || base.dueDate || todayIso(),
    followUpStatus: base.followUpStatus || '未追蹤',
    note: enrollment.note || base.note || '',
    createdAt: base.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (base.status === 'void') {
    record.status = 'void';
    record.voidedAt = base.voidedAt || '';
    record.voidReason = base.voidReason || '';
  }
  recomputeReceivable(record);
  if (existingIndex >= 0) {
    state.receivables[existingIndex] = record;
  } else {
    state.receivables.push(record);
  }
  await recordAudit('receivable', id, before ? 'update' : 'create', before, record, '由網頁報名同步應收');
  try {
    await saveReceivable(record);
  } catch (error) {
    setCloudStatus(`應收雲端寫入失敗：${error.code || error.message}`);
  }

  const existingPayment = sourcePaymentForEnrollment(enrollment.id);
  if (enrollment.paymentDate && amount > 0) {
    const paymentBefore = existingPayment ? { ...existingPayment } : null;
    const payment = {
      ...(existingPayment || {}),
      id: existingPayment?.id || paymentIdForEnrollment(enrollment.id),
      receivableId: id,
      source: 'manualEnrollmentInitial',
      sourceEnrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      studentName: record.studentName,
      courseName: record.courseName,
      date: enrollment.paymentDate,
      amount,
      method: existingPayment?.method || '轉帳',
      assetAccountId: existingPayment?.assetAccountId || 'bank_main',
      incomeAccountId: 'income_tuition',
      note: existingPayment?.note || '報名表填繳費日期，自動建立收款',
      status: existingPayment?.status || 'posted',
      createdAt: existingPayment?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    if (existingPayment) {
      Object.assign(existingPayment, payment);
    } else {
      state.paymentLedger.push(payment);
    }
    recomputeReceivable(record);
    await recordAudit('payment', payment.id, paymentBefore ? 'update' : 'create', paymentBefore, payment, '由網頁報名繳費日期同步收款');
    try {
      await savePaymentRecord(payment);
      await saveReceivable(record);
    } catch (error) {
      setCloudStatus(`收款雲端寫入失敗：${error.code || error.message}`);
    }
  }
  return record;
}

function studentName(student) {
  return student?.profile?.name || '';
}

function studentSchool(student) {
  const profile = student?.profile || {};
  return profile.highSchool || profile.juniorHigh || '';
}

function buildStudentIndexes() {
  const tuitionByStudent = new Map();
  for (const entry of getTuitionEntries()) {
    const entries = tuitionByStudent.get(entry.studentId) || [];
    entries.push(entry);
    tuitionByStudent.set(entry.studentId, entries);
  }

  const studentsById = new Map();
  const nameCounts = new Map();
  for (const student of getStudents()) {
    studentsById.set(student.id, student);
    const name = studentName(student);
    if (name) nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }

  return { nameCounts, studentsById, tuitionByStudent };
}

function paymentState(entries) {
  if (!entries.length) return { key: 'no_tuition', label: '無學費資料' };
  if (entries.some((entry) => entry.kind === 'refund')) return { key: 'refund', label: '有退費' };
  if (entries.some((entry) => entry.kind === 'payment_date')) return { key: 'paid', label: '有繳費日期' };
  if (entries.some((entry) => entry.kind === 'tuition')) return { key: 'tuition_no_payment', label: '未見繳費日期' };
  return { key: 'no_tuition', label: '無學費資料' };
}

function studentManualTuitionTotal(studentId) {
  return (manualEnrollmentsByStudent().get(studentId) || [])
    .reduce((sum, enrollment) => sum + Math.round(parseNumber(enrollment.tuitionAmount)), 0);
}

function studentEffectivePaymentState(studentId, entries) {
  const base = paymentState(entries);
  const manualEnrollments = manualEnrollmentsByStudent().get(studentId) || [];
  if (manualEnrollments.some((enrollment) => enrollment.paymentDate)) return { key: 'paid', label: '有繳費日期' };
  if (manualEnrollments.some((enrollment) => parseNumber(enrollment.tuitionAmount) > 0)) return { key: 'tuition_no_payment', label: '有學費但未見繳費日期' };
  return base;
}

function studentProfileOverride(studentId) {
  return state.studentProfiles[studentId] || {};
}

function studentStatusLabel(studentId) {
  const status = studentProfileOverride(studentId).status || 'active';
  return {
    active: '在讀',
    watching: '觀望',
    paused: '暫停',
    withdrawn: '已退班',
    graduated: '畢業'
  }[status] || status;
}

function studentCourseLabelForKey(key) {
  if (isManualCourseKey(key)) {
    const course = manualCoursesById().get(manualCourseIdFromKey(key));
    return course ? manualCourseLabel(course) : '';
  }
  for (const student of getStudents()) {
    for (const course of student.selectedCourses || []) {
      if (courseKey(course) === key) return courseLabel(course);
    }
  }
  return '';
}

function eventMatchesCourse(event, courseKeyValue) {
  if (!courseKeyValue) return true;
  const label = studentCourseLabelForKey(courseKeyValue);
  const [, header] = courseKeyValue.split('|');
  const eventCourse = String(event.courseName || '');
  return Boolean(
    eventCourse &&
    ((label && label.includes(eventCourse)) ||
      (label && eventCourse.includes(label)) ||
      (header && eventCourse.includes(header)))
  );
}

function eventMatchesCourseName(event, courseName) {
  const eventCourse = String(event.courseName || '').replace(/\s+/g, '');
  const target = String(courseName || '').replace(/\s+/g, '');
  if (!eventCourse || !target) return false;
  return eventCourse.includes(target) || target.includes(eventCourse);
}

function eventMatchesRosterBlock(event, block) {
  if (event?.rosterKey && block?.key) return event.rosterKey === block.key;
  if (event?.courseId && block?.courseId) return event.courseId === block.courseId;
  return eventMatchesCourseName(event, block?.title || '');
}

function studentMatchesCourseName(student, courseName) {
  const target = String(courseName || '').replace(/\s+/g, '');
  if (!target) return false;
  return (student.selectedCourses || []).some((course) => {
    const label = courseLabel(course).replace(/\s+/g, '');
    const header = String(course.header || '').replace(/\s+/g, '');
    return (label && (label.includes(target) || target.includes(label))) ||
      (header && (header.includes(target) || target.includes(header)));
  });
}

function payrollStudentCandidates(studentNameValue, courseName) {
  const sameNameStudents = getStudents().filter((student) => studentName(student) === studentNameValue);
  const sameCourseStudents = sameNameStudents.filter((student) => studentMatchesCourseName(student, courseName));
  return sameCourseStudents.length ? sameCourseStudents : sameNameStudents;
}

function studentMatchesFilters(student, tuitionEntries, nameCounts) {
  const keyword = elements.studentKeyword.value.trim().toLowerCase();
  const sheet = elements.studentSheetFilter.value;
  const course = elements.studentCourseFilter.value;
  const paymentFilter = elements.studentPaymentFilter.value;
  const duplicateOnly = elements.studentDuplicateOnly.checked;
  const manualEnrollments = manualEnrollmentsByStudent().get(student.id) || [];

  if (keyword && !studentSearchText(student, tuitionEntries).includes(keyword)) return false;
  if (sheet && student.sheet !== sheet) return false;
  if (course && isManualCourseKey(course) && !manualEnrollments.some((enrollment) => manualCourseKey(enrollment.courseId) === course)) return false;
  if (course && !isManualCourseKey(course) && !(student.selectedCourses || []).some((studentCourse) => courseKey(studentCourse) === course)) return false;
  if (paymentFilter && studentEffectivePaymentState(student.id, tuitionEntries).key !== paymentFilter) return false;
  if (duplicateOnly && nameCounts.get(studentName(student)) <= 1) return false;
  return true;
}

function studentSearchText(student, tuitionEntries = []) {
  const profile = student.profile || {};
  const manualCourses = manualCoursesById();
  const manualEnrollments = manualEnrollmentsByStudent().get(student.id) || [];
  return [
    profile.name,
    profile.highSchool,
    profile.juniorHigh,
    profile.motherPhone,
    profile.fatherPhone,
    profile.note,
    student.sheet,
    student.row,
    ...(student.selectedCourses || []).flatMap((course) => [course.group, course.header, course.column]),
    ...manualEnrollments.flatMap((enrollment) => {
      const course = manualCourses.get(enrollment.courseId);
      return [
        course?.cohort,
        course?.term,
        course?.courseName,
        course?.teacherName,
        enrollment.tuitionAmount,
        enrollment.paymentDate,
        enrollment.note
      ];
    }),
    ...tuitionEntries.flatMap((entry) => [entry.header, entry.group, entry.value])
  ].filter(Boolean).join(' ').toLowerCase();
}

function inferCohort(student) {
  const text = `${student?.sheet || ''} ${student?.profile?.grade || ''}`;
  if (text.includes('111高一') || text.includes('高一')) return '高一升高二';
  if (text.includes('110高二') || text.includes('高二')) return '高二升高三';
  if (text.includes('國三')) return '國三升高一';
  if (text.includes('109高三') || text.includes('高三')) return '高三既有資料';
  return '';
}

function inferCourseIds(student) {
  const text = (student?.selectedCourses || [])
    .map((course) => `${course.group || ''} ${course.header || ''}`)
    .join(' ');
  const matches = [
    ['math_mingxuan', /明軒數學|明軒/],
    ['math_huanghao', /黃浩數學|黃浩/],
    ['physics', /物理/],
    ['chemistry', /化學/],
    ['biology', /生物/],
    ['earth_science', /地科|地球科學/],
    ['english', /英文/],
    ['chinese', /國文/],
    ['social', /社會/]
  ];
  return matches.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
}

function syncStudentSelectOptions() {
  const students = getStudents();
  const options = ['<option value="">未綁定匯入資料</option>'].concat(students.map((student) => {
    const label = `${studentName(student)}｜${student.sheet}｜列 ${student.row}${studentSchool(student) ? `｜${studentSchool(student)}` : ''}`;
    return `<option value="${escapeHtml(student.id)}">${escapeHtml(label)}</option>`;
  }));
  const html = options.join('');
  if (elements.tuitionStudentId && elements.tuitionStudentId.innerHTML !== html) elements.tuitionStudentId.innerHTML = html;
  if (elements.eventStudentId.innerHTML !== html) elements.eventStudentId.innerHTML = html;
}

function cohortOptions() {
  const builtIns = ['國三升高一', '高一升高二', '高二升高三', '高三既有資料'];
  const sheets = getStudents().map((student) => student.sheet).filter(Boolean);
  const courseCohorts = (state.manualCourses || []).map((course) => course.cohort).filter(Boolean);
  return Array.from(new Set([...builtIns, ...sheets, ...courseCohorts])).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
}

function syncManualForms() {
  const cohortHtml = cohortOptions()
    .map((cohort) => `<option value="${escapeHtml(cohort)}">${escapeHtml(cohort)}</option>`)
    .join('');
  if (elements.manualCourseCohort.innerHTML !== cohortHtml) elements.manualCourseCohort.innerHTML = cohortHtml;
  if (elements.manualStudentCohort.innerHTML !== cohortHtml) elements.manualStudentCohort.innerHTML = cohortHtml;

  elements.manualTermOptions.innerHTML = (state.manualTerms || [])
    .slice()
    .sort((a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'zh-Hant'))
    .map((term) => `<option value="${escapeHtml(term.label)}"></option>`)
    .join('');

  elements.manualTeacherOptions.innerHTML = (state.manualTeachers || [])
    .slice()
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'zh-Hant'))
    .map((teacher) => `<option value="${escapeHtml(teacher.name)}"></option>`)
    .join('');

  const courseOptions = (state.manualCourses || [])
    .slice()
    .sort((a, b) => manualCourseLabel(a).localeCompare(manualCourseLabel(b), 'zh-Hant'))
    .map((course) => `<option value="${escapeHtml(course.id)}">${escapeHtml(manualCourseLabel(course))}</option>`)
    .join('');
  elements.manualEnrollmentCourse.innerHTML = courseOptions || '<option value="">請先新增科目</option>';
  elements.manualEnrollmentCourse.disabled = !state.manualCourses.length;

  const studentOptions = getStudents()
    .slice()
    .sort((a, b) => `${a.sheet} ${studentName(a)} ${a.row}`.localeCompare(`${b.sheet} ${studentName(b)} ${b.row}`, 'zh-Hant'))
    .map((student) => {
      const source = student.source === 'manual' ? '網頁新增' : `列 ${student.row}`;
      return `<option value="${escapeHtml(student.id)}">${escapeHtml(studentName(student))}｜${escapeHtml(student.sheet)}｜${escapeHtml(source)}</option>`;
    })
    .join('');
  elements.manualEnrollmentStudent.innerHTML = studentOptions || '<option value="">請先匯入或新增學生</option>';
  elements.manualEnrollmentStudent.disabled = !getStudents().length;
}

function syncStudentFilters() {
  const selectedSheet = elements.studentSheetFilter.value;
  const selectedCourse = elements.studentCourseFilter.value;
  const sheets = Array.from(new Set(getStudents().map((student) => student.sheet).filter(Boolean))).sort();
  elements.studentSheetFilter.innerHTML = '<option value="">全部</option>' + sheets
    .map((sheet) => `<option value="${escapeHtml(sheet)}">${escapeHtml(sheet)}</option>`)
    .join('');
  elements.studentSheetFilter.value = sheets.includes(selectedSheet) ? selectedSheet : '';

  const courses = new Map();
  for (const student of getStudents()) {
    for (const course of student.selectedCourses || []) {
      courses.set(courseKey(course), courseLabel(course));
    }
  }
  for (const course of state.manualCourses || []) {
    courses.set(manualCourseKey(course.id), manualCourseLabel(course));
  }
  const courseOptions = Array.from(courses.entries()).sort((a, b) => a[1].localeCompare(b[1], 'zh-Hant'));
  elements.studentCourseFilter.innerHTML = '<option value="">全部</option>' + courseOptions
    .map(([value, label]) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join('');
  elements.studentCourseFilter.value = courses.has(selectedCourse) ? selectedCourse : '';
}

function getManualRecordsForStudent(student) {
  const name = studentName(student);
  return {
    tuitionPayments: state.tuitionPayments.filter((payment) => (
      payment.studentId === student.id || (!payment.studentId && payment.studentName === name)
    )),
    membershipEvents: state.membershipEvents.filter((event) => (
      event.studentId === student.id || (!event.studentId && event.studentName === name)
    )),
    courseEnrollments: manualEnrollmentsByStudent().get(student.id) || [],
    notes: state.studentNotes.filter((note) => (
      note.studentId === student.id || (!note.studentId && note.studentName === name)
    )),
    profile: studentProfileOverride(student.id)
  };
}

function tuitionAmount(entry) {
  return Math.round(parseNumber(entry?.value));
}

function isTuitionEntry(entry) {
  return entry?.kind === 'tuition' && tuitionAmount(entry) > 0;
}

function isTotalTuitionEntry(entry) {
  return isTuitionEntry(entry) && /總學收|進度總學收/.test(String(entry.header || ''));
}

function tuitionTotal(entries) {
  const totalEntries = (entries || []).filter(isTotalTuitionEntry);
  const sourceRows = totalEntries.length ? totalEntries : (entries || []).filter(isTuitionEntry);
  return sourceRows.reduce((sum, entry) => sum + tuitionAmount(entry), 0);
}

function tuitionSummaryText(entries, maxItems = 3) {
  const tuitionEntries = (entries || []).filter(isTuitionEntry);
  if (!tuitionEntries.length) return '無收費欄位';
  const total = tuitionTotal(tuitionEntries);
  const labels = tuitionEntries
    .filter((entry) => !isTotalTuitionEntry(entry))
    .slice(0, maxItems)
    .map((entry) => `${entry.header} ${formatMoney(tuitionAmount(entry))}`);
  return [`總 ${formatMoney(total)}`, ...labels].join('；');
}

function tuitionEntryDisplayValue(entry) {
  if (!entry) return '';
  if (entry.kind === 'payment_date') return excelSerialDateToIso(entry.value) || String(entry.value || '');
  if (['tuition', 'discount_or_voucher', 'refund'].includes(entry.kind)) return formatMoney(tuitionAmount(entry));
  return String(entry.value ?? '');
}

function tuitionPaymentDateLabel(entries, anchorColumn = null) {
  const dates = (entries || [])
    .filter((entry) => entry.kind === 'payment_date')
    .map((entry) => ({
      date: tuitionEntryDisplayValue(entry),
      distance: anchorColumn === null ? 0 : columnIndex(entry.column) - anchorColumn
    }))
    .filter((entry) => entry.date)
    .filter((entry) => anchorColumn === null || (entry.distance >= -2 && entry.distance <= 10));
  const source = dates.length ? dates : (entries || [])
    .filter((entry) => entry.kind === 'payment_date')
    .map((entry) => ({ date: tuitionEntryDisplayValue(entry), distance: 0 }))
    .filter((entry) => entry.date);
  const uniqueDates = Array.from(new Set(source
    .sort((a, b) => Math.abs(a.distance) - Math.abs(b.distance))
    .map((entry) => entry.date)));
  if (!uniqueDates.length) return '';
  return uniqueDates.slice(0, 2).join('、') + (uniqueDates.length > 2 ? ` 等 ${formatMoney(uniqueDates.length)} 筆` : '');
}

function courseTuitionForStudent(student, courseKeyValue, tuitionEntries) {
  const course = (student.selectedCourses || []).find((item) => courseKey(item) === courseKeyValue);
  if (!course) return null;
  const courseColumn = columnIndex(course.column);
  const subject = canonicalSubject(course.header);
  const nearby = (tuitionEntries || [])
    .filter((entry) => isTuitionEntry(entry) && !isTotalTuitionEntry(entry))
    .map((entry) => ({
      ...entry,
      distance: columnIndex(entry.column) - courseColumn,
      subject: canonicalSubject(entry.header)
    }))
    .filter((entry) => entry.distance >= 0 && entry.distance <= 8)
    .sort((a, b) => a.distance - b.distance);

  const exact = nearby.find((entry) => entry.subject === subject);
  const naturalBundle = nearby.find((entry) => ['物理', '化學', '生物', '地科'].includes(subject) && entry.subject === '自然');
  const fallback = nearby[0];
  const match = exact || naturalBundle || fallback;
  if (!match) return null;
  return {
    amount: tuitionAmount(match),
    label: `${match.header} ${formatMoney(tuitionAmount(match))}`,
    column: match.column,
    paymentDate: tuitionPaymentDateLabel(tuitionEntries, columnIndex(match.column))
  };
}

function renderTimelineItem(item) {
  return `
    <div class="timeline-item">
      <strong>${escapeHtml(item.date || '未填日期')}</strong>
      <span>${escapeHtml(item.type)}</span>
      <p>${escapeHtml(item.text)}</p>
    </div>
  `;
}

function buildStudentTimeline(student, manual) {
  const items = [];
  for (const payment of manual.tuitionPayments) {
    items.push({
      date: payment.createdAt?.slice(0, 10) || '',
      type: '學費',
      text: `${(payment.courseNames || []).join('、')}，實收 $${formatMoney(payment.allocation?.totals?.paid || 0)}`
    });
  }
  for (const event of manual.membershipEvents) {
    items.push({
      date: event.date || '',
      type: '異動',
      text: `${event.courseName || ''} ${event.action || ''}${event.sessionNo ? `，第 ${event.sessionNo} 堂` : ''}${event.note ? `；${event.note}` : ''}`
    });
  }
  const manualCourses = manualCoursesById();
  for (const enrollment of manual.courseEnrollments || []) {
    const course = manualCourses.get(enrollment.courseId);
    items.push({
      date: enrollment.paymentDate || enrollment.createdAt?.slice(0, 10) || '',
      type: '報名',
      text: `${course ? manualCourseLabel(course) : enrollment.courseId}，收費 $${formatMoney(parseNumber(enrollment.tuitionAmount))}${enrollment.note ? `；${enrollment.note}` : ''}`
    });
  }
  for (const note of manual.notes) {
    items.push({
      date: note.createdAt?.slice(0, 10) || '',
      type: note.kind || '備註',
      text: note.note || ''
    });
  }
  if (manual.profile.followUpDate) {
    items.push({
      date: manual.profile.followUpDate,
      type: '追蹤',
      text: `${studentStatusLabel(student.id)}${manual.profile.owner ? `；負責 ${manual.profile.owner}` : ''}${manual.profile.note ? `；${manual.profile.note}` : ''}`
    });
  }
  return items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function summaryCell(label, value) {
  return `
    <div class="summary-cell">
      <strong>${formatMoney(value)}</strong>
      <span>${escapeHtml(label)}</span>
    </div>
  `;
}

function renderStudentDetail(student, tuitionEntries, duplicateCount) {
  if (!student) {
    elements.studentDetail.innerHTML = '<p class="empty">選一位學生查看課程、學費與異動紀錄</p>';
    return;
  }

  const manual = getManualRecordsForStudent(student);
  const manualCourseMap = manualCoursesById();
  const profile = student.profile || {};
  const profileOverride = manual.profile;
  const courses = student.selectedCourses || [];
  const manualCourseTags = manual.courseEnrollments
    .map((enrollment) => manualCourseMap.get(enrollment.courseId))
    .filter(Boolean);
  const payment = studentEffectivePaymentState(student.id, tuitionEntries);
  const visibleTuitionEntries = tuitionEntries.slice(0, 40);
  const timeline = buildStudentTimeline(student, manual).slice(0, 30);

  elements.studentDetail.innerHTML = `
    <div class="detail-header">
      <div>
        <p class="eyebrow">${escapeHtml(student.sheet)} · 列 ${escapeHtml(student.row)}</p>
        <h2>${escapeHtml(studentName(student) || '未命名學生')}</h2>
      </div>
      <button class="ghost" type="button" data-fill-student="${escapeHtml(student.id)}">帶入異動表單</button>
    </div>
    <div class="detail-meta">
      <span>${escapeHtml(studentSchool(student) || '未填學校')}</span>
      <span>${escapeHtml(payment.label)}</span>
      <span>${escapeHtml(studentStatusLabel(student.id))}</span>
      ${duplicateCount > 1 ? `<span class="risk">同名 ${duplicateCount} 筆，請用分頁與列號確認</span>` : ''}
    </div>

    <section class="detail-section">
      <h3>基本資料</h3>
      <div class="profile-grid">
        <div><span>年級</span><strong>${escapeHtml(profile.grade || '')}</strong></div>
        <div><span>國中</span><strong>${escapeHtml(profile.juniorHigh || '')}</strong></div>
        <div><span>高中</span><strong>${escapeHtml(profile.highSchool || '')}</strong></div>
        <div><span>會考</span><strong>${escapeHtml(profile.examScore || '')}</strong></div>
        <div><span>母手機</span><strong>${escapeHtml(profile.motherPhone || '')}</strong></div>
        <div><span>父手機</span><strong>${escapeHtml(profile.fatherPhone || '')}</strong></div>
      </div>
    </section>

    <section class="detail-section">
      <h3>CRM 狀態</h3>
      <div class="detail-form">
        <label>
          <span>狀態</span>
          <select class="student-profile-status">
            <option value="active" ${profileOverride.status === 'active' || !profileOverride.status ? 'selected' : ''}>在讀</option>
            <option value="watching" ${profileOverride.status === 'watching' ? 'selected' : ''}>觀望</option>
            <option value="paused" ${profileOverride.status === 'paused' ? 'selected' : ''}>暫停</option>
            <option value="withdrawn" ${profileOverride.status === 'withdrawn' ? 'selected' : ''}>已退班</option>
            <option value="graduated" ${profileOverride.status === 'graduated' ? 'selected' : ''}>畢業</option>
          </select>
        </label>
        <label>
          <span>下次追蹤</span>
          <input class="student-profile-followup" type="date" value="${escapeHtml(profileOverride.followUpDate || '')}">
        </label>
        <label>
          <span>負責人</span>
          <input class="student-profile-owner" autocomplete="off" value="${escapeHtml(profileOverride.owner || '')}">
        </label>
        <label class="wide">
          <span>檔案備註</span>
          <textarea class="student-profile-note" rows="2">${escapeHtml(profileOverride.note || '')}</textarea>
        </label>
        <button class="primary" type="button" data-save-student-profile="${escapeHtml(student.id)}">儲存學生檔案</button>
      </div>
    </section>

    <section class="detail-section">
      <h3>新增追蹤備註</h3>
      <div class="detail-form">
        <label>
          <span>類型</span>
          <select class="student-note-kind">
            <option value="備註">備註</option>
            <option value="電話">電話</option>
            <option value="收款">收款</option>
            <option value="追蹤">追蹤</option>
          </select>
        </label>
        <label class="wide">
          <span>內容</span>
          <textarea class="student-note-text" rows="2"></textarea>
        </label>
        <button class="ghost" type="button" data-add-student-note="${escapeHtml(student.id)}">新增備註</button>
      </div>
    </section>

    <section class="detail-section">
      <h3>時間軸</h3>
      <div class="timeline-list">
        ${timeline.length ? timeline.map(renderTimelineItem).join('') : '<p class="empty">尚無手動紀錄</p>'}
      </div>
    </section>

    <section class="detail-section">
      <h3>班級 / 課程</h3>
      <div class="tag-list">
        ${courses.length || manualCourseTags.length
          ? [
            ...courses.map((course) => `<span class="tag">${escapeHtml(courseLabel(course))}</span>`),
            ...manualCourseTags.map((course) => `<span class="tag">${escapeHtml(manualCourseLabel(course))}</span>`)
          ].join('')
          : '<span class="empty">尚無課程勾選</span>'}
      </div>
    </section>

    <section class="detail-section">
      <h3>Numbers 學費欄位</h3>
      <div class="mini-list">
        ${visibleTuitionEntries.length ? visibleTuitionEntries.map((entry) => `
          <div class="mini-row">
            <strong>${escapeHtml(entry.kind)}</strong>
            <span>${escapeHtml([entry.group, entry.header].filter(Boolean).join(' / '))}</span>
            <span>${escapeHtml(entry.value)}</span>
          </div>
        `).join('') : '<p class="empty">尚無學費欄位</p>'}
        ${tuitionEntries.length > visibleTuitionEntries.length ? `<p class="muted">另有 ${formatMoney(tuitionEntries.length - visibleTuitionEntries.length)} 筆未顯示，可用 CSV 匯出查看。</p>` : ''}
      </div>
    </section>

    <section class="detail-section">
      <h3>網頁報名 / 收費</h3>
      <div class="mini-list">
        ${manual.courseEnrollments.length ? manual.courseEnrollments.map((enrollment) => {
          const course = manualCourseMap.get(enrollment.courseId);
          return `
            <div class="mini-row">
              <strong>${escapeHtml(course ? manualCourseLabel(course) : enrollment.courseId)}</strong>
              <span>${escapeHtml(enrollment.paymentDate || '未填繳費日期')}</span>
              <span>$${formatMoney(parseNumber(enrollment.tuitionAmount))}</span>
            </div>
          `;
        }).join('') : '<p class="empty">尚無網頁新增報名</p>'}
      </div>
    </section>

    <section class="detail-section">
      <h3>本機進退班異動</h3>
      <div class="mini-list">
        ${manual.membershipEvents.length ? manual.membershipEvents.map((eventRecord) => `
          <div class="mini-row">
            <strong>${escapeHtml(eventRecord.date || '')}</strong>
            <span>${escapeHtml(eventRecord.courseName || '')}</span>
            <span>${escapeHtml(eventRecord.action || '')} ${escapeHtml(eventRecord.sessionNo ? `第 ${eventRecord.sessionNo} 堂` : '')}</span>
          </div>
        `).join('') : '<p class="empty">尚無進退班異動</p>'}
      </div>
    </section>
  `;
}

function renderStudentCenter() {
  const students = getStudents();
  if (!students.length) {
    selectedStudentId = null;
    elements.studentDashboardSummary.innerHTML = '<div class="record-item"><p>尚未載入匯入快照，也尚未新增網頁學生</p></div>';
    elements.studentCenterRows.innerHTML = emptyRow(8);
    elements.studentDetail.innerHTML = '<p class="empty">選一位學生查看課程、學費與異動紀錄</p>';
    syncStudentSelectOptions();
    syncStudentFilters();
    syncManualForms();
    return;
  }

  syncStudentSelectOptions();
  syncStudentFilters();
  syncManualForms();

  const { nameCounts, studentsById, tuitionByStudent } = buildStudentIndexes();
  const duplicateRows = students.filter((student) => nameCounts.get(studentName(student)) > 1).length;
  const paymentCounts = students.reduce((counts, student) => {
    const stateKey = studentEffectivePaymentState(student.id, tuitionByStudent.get(student.id) || []).key;
    counts[stateKey] = (counts[stateKey] || 0) + 1;
    return counts;
  }, {});

  const filteredStudents = students.filter((student) => {
    const tuitionEntries = tuitionByStudent.get(student.id) || [];
    return studentMatchesFilters(student, tuitionEntries, nameCounts);
  });

  if (selectedStudentId && !studentsById.has(selectedStudentId)) selectedStudentId = null;

  elements.studentDashboardSummary.innerHTML = [
    summaryCell('學生總筆數', students.length),
    summaryCell('目前篩選', filteredStudents.length),
    summaryCell('有繳費日期', paymentCounts.paid || 0),
    summaryCell('有學費未見繳費日期', paymentCounts.tuition_no_payment || 0),
    summaryCell('同名風險列', duplicateRows),
    summaryCell('有退費欄位', paymentCounts.refund || 0)
  ].join('');

  const visibleStudents = filteredStudents.slice(0, 220);
  elements.studentCenterRows.innerHTML = visibleStudents.length
    ? visibleStudents.map((student) => {
      const tuitionEntries = tuitionByStudent.get(student.id) || [];
      const duplicateCount = nameCounts.get(studentName(student)) || 0;
      const payment = studentEffectivePaymentState(student.id, tuitionEntries);
      const manualCourseCount = (manualEnrollmentsByStudent().get(student.id) || []).length;
      return `
        <tr class="${selectedStudentId === student.id ? 'is-selected' : ''}">
          <td>
            <strong>${escapeHtml(studentName(student) || '未命名')}</strong>
            ${duplicateCount > 1 ? '<span class="risk inline-risk">同名</span>' : ''}
          </td>
          <td>${escapeHtml(student.sheet)}</td>
          <td class="money">${escapeHtml(student.row)}</td>
          <td>${escapeHtml(studentSchool(student))}</td>
          <td class="money">${formatMoney((student.selectedCourses || []).length + manualCourseCount)}</td>
          <td class="money">${formatMoney(tuitionEntries.length)}</td>
          <td>${escapeHtml(payment.label)}</td>
          <td><button class="ghost small" type="button" data-view-student="${escapeHtml(student.id)}">查看</button></td>
        </tr>
      `;
    }).join('')
    : emptyRow(8);

  if (filteredStudents.length > visibleStudents.length) {
    elements.studentCenterRows.insertAdjacentHTML('beforeend', `
      <tr><td colspan="8" class="empty">另有 ${formatMoney(filteredStudents.length - visibleStudents.length)} 筆，請縮小篩選條件。</td></tr>
    `);
  }

  const selectedStudent = selectedStudentId ? studentsById.get(selectedStudentId) : null;
  renderStudentDetail(
    selectedStudent,
    selectedStudent ? (tuitionByStudent.get(selectedStudent.id) || []) : [],
    selectedStudent ? (nameCounts.get(studentName(selectedStudent)) || 0) : 0
  );
}

function renderManualCourses() {
  syncManualForms();
  const enrollmentsByCourse = new Map();
  for (const enrollment of state.manualCourseEnrollments || []) {
    enrollmentsByCourse.set(enrollment.courseId, (enrollmentsByCourse.get(enrollment.courseId) || 0) + 1);
  }
  elements.manualCourseSummary.textContent = `學期 ${formatMoney(state.manualTerms.length)} 個，老師 ${formatMoney(state.manualTeachers.length)} 位，網頁學生 ${formatMoney(state.manualStudents.length)} 位，網頁科目 ${formatMoney(state.manualCourses.length)} 個，網頁報名 ${formatMoney(state.manualCourseEnrollments.length)} 筆`;
  const termRows = (state.manualTerms || []).map((term) => ({
    type: '學期',
    name: term.label || '',
    detail: [term.startMonth, term.endMonth].filter(Boolean).join(' 到 '),
    defaults: term.note || ''
  }));
  const teacherRows = (state.manualTeachers || []).map((teacher) => ({
    type: '老師',
    name: teacher.name || '',
    detail: [teacher.subject, teacher.contact].filter(Boolean).join(' / '),
    defaults: [
      payrollRuleLabel(resolvePayrollRule({ teacher })),
      teacher.defaultShare ? `分潤 ${formatMoney(teacher.defaultShare)}%` : '',
      teacher.defaultFixedRate ? `鐘點 ${formatMoney(teacher.defaultFixedRate)}` : ''
    ].filter(Boolean).join('；') || teacher.note || ''
  }));
  const masterRows = [...termRows, ...teacherRows]
    .sort((a, b) => `${a.type} ${a.name}`.localeCompare(`${b.type} ${b.name}`, 'zh-Hant'));
  elements.manualMasterRows.innerHTML = masterRows.length
    ? masterRows.map((row) => `
      <tr>
        <td>${escapeHtml(row.type)}</td>
        <td><strong>${escapeHtml(row.name)}</strong></td>
        <td>${escapeHtml(row.detail)}</td>
        <td>${escapeHtml(row.defaults)}</td>
      </tr>
    `).join('')
    : emptyRow(4);

  elements.manualCourseRows.innerHTML = state.manualCourses.length
    ? state.manualCourses
      .slice()
      .sort((a, b) => manualCourseLabel(a).localeCompare(manualCourseLabel(b), 'zh-Hant'))
      .map((course) => `
        <tr>
          <td><strong>${escapeHtml(course.courseName)}</strong>${course.term ? `<br><span class="muted">${escapeHtml(course.term)}</span>` : ''}</td>
          <td>${escapeHtml(course.cohort || '')}</td>
          <td>${escapeHtml(classTransferCourseLabel(course).split('｜').slice(2).join('｜'))}</td>
          <td class="money">${formatMoney(parseNumber(course.defaultTuition))}</td>
          <td class="money">${formatMoney(enrollmentsByCourse.get(course.id) || 0)}</td>
        </tr>
      `).join('')
    : emptyRow(5);
}

function renderMasterFilterOptions() {
  const courses = masterCourseRowsData();
  const terms = Array.from(new Set([
    ...courses.map((course) => course.term).filter(Boolean),
    ...(state.manualTerms || []).map((term) => term.label).filter(Boolean)
  ])).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  const teachers = Array.from(new Set([
    ...courses.map((course) => course.teacherName).filter(Boolean),
    ...(state.manualTeachers || []).map((teacher) => teacher.name).filter(Boolean)
  ])).sort((a, b) => a.localeCompare(b, 'zh-Hant'));

  const currentCourseTerm = elements.masterCourseTermFilter?.value || '';
  const currentTeacherTerm = elements.masterTeacherTermFilter?.value || '';
  const currentCourseTeacher = elements.masterCourseTeacherFilter?.value || '';
  if (elements.masterCourseTermFilter) {
    elements.masterCourseTermFilter.innerHTML = '<option value="">全部</option>' +
      terms.map((term) => `<option value="${escapeHtml(term)}">${escapeHtml(term)}</option>`).join('');
    elements.masterCourseTermFilter.value = terms.includes(currentCourseTerm) ? currentCourseTerm : '';
  }
  if (elements.masterTeacherTermFilter) {
    elements.masterTeacherTermFilter.innerHTML = '<option value="">全部</option>' +
      terms.map((term) => `<option value="${escapeHtml(term)}">${escapeHtml(term)}</option>`).join('');
    elements.masterTeacherTermFilter.value = terms.includes(currentTeacherTerm) ? currentTeacherTerm : '';
  }
  if (elements.masterCourseTeacherFilter) {
    elements.masterCourseTeacherFilter.innerHTML = '<option value="">全部</option>' +
      teachers.map((teacher) => `<option value="${escapeHtml(teacher)}">${escapeHtml(teacher)}</option>`).join('');
    elements.masterCourseTeacherFilter.value = teachers.includes(currentCourseTeacher) ? currentCourseTeacher : '';
  }
}

function renderMasterCourses() {
  if (!elements.masterCourseRows) return;
  renderMasterFilterOptions();
  const courses = masterCourseRowsData();
  const visibleCourses = courses.filter(masterCourseMatchesFilters)
    .sort((a, b) => `${a.term} ${a.cohort} ${a.courseName}`.localeCompare(`${b.term} ${b.cohort} ${b.courseName}`, 'zh-Hant'));
  elements.masterCourseSummary.innerHTML = `
    <div class="record-item">
      <strong>課程 ${formatMoney(courses.filter((course) => !course.archived).length)} 門</strong>
      <p>目前顯示 ${formatMoney(visibleCourses.length)} 門，選課 ${formatMoney(courses.reduce((sum, course) => sum + course.enrollmentCount, 0))} 筆，應收 ${formatMoney(courses.reduce((sum, course) => sum + course.feeTotal, 0))}。</p>
    </div>
  `;
  elements.masterCourseRows.innerHTML = visibleCourses.length
    ? visibleCourses.map((course) => `
      <tr class="${selectedMasterCourseId === course.id ? 'is-selected' : ''}">
        <td><strong>${escapeHtml(course.courseName || '')}</strong><br><span class="muted">${escapeHtml(course.cohort || '')}</span></td>
        <td>${escapeHtml(course.term || '未分學期')}</td>
        <td>${escapeHtml(course.teacherName || '未指定')}</td>
        <td class="money">${formatMoney(parseNumber(course.sessionCount) || 24)}</td>
        <td class="money">${formatMoney(course.enrollmentCount)}</td>
        <td class="money">${formatMoney(course.feeTotal)}</td>
        <td>
          <button class="ghost tiny-button" data-view-master-course="${escapeHtml(course.id)}" type="button">查看</button>
          <button class="ghost tiny-button" data-archive-master-course="${escapeHtml(course.id)}" type="button">${course.archived ? '復原' : '封存'}</button>
        </td>
      </tr>
    `).join('')
    : emptyRow(7);
  renderMasterCourseDetail();
}

function renderMasterCourseDetail() {
  if (!elements.masterCourseDetail) return;
  const course = masterCourseRowsData().find((row) => row.id === selectedMasterCourseId);
  if (!course) {
    elements.masterCourseDetail.innerHTML = '<p class="empty">選一門課查看學生名單、收款與堂次</p>';
    return;
  }
  const { studentsById } = buildStudentIndexes();
  const receivableMap = new Map((state.receivables || []).map((receivable) => [receivable.enrollmentId, receivable]));
  const sessionPlans = Object.values(state.courseSessionPlans || {}).filter((plan) => (
    String(plan.rosterKey || '').includes(course.id) || String(plan.id || '').includes(course.id) || plan.courseName === manualCourseLabel(course)
  ));
  const events = (state.membershipEvents || []).filter((event) => event.courseName === course.courseName || event.courseName === manualCourseLabel(course));
  const studentRows = (course.enrollments || []).map((enrollment) => {
    const student = studentsById.get(enrollment.studentId);
    const receivable = receivableMap.get(enrollment.id);
    const isWithdrawn = enrollment.status === 'withdrawn' || Boolean(receivable?.withdrawal);
    return `
      <tr class="${isWithdrawn ? 'is-withdrawn' : ''}">
        <td><strong>${escapeHtml(enrollment.studentName || studentName(student) || '')}</strong><br><span class="muted">${escapeHtml(studentSchool(student))}</span></td>
        <td class="money">${formatMoney(parseNumber(receivable?.amount ?? enrollment.tuitionAmount))}</td>
        <td class="money">${formatMoney(parseNumber(receivable?.paidAmount))}</td>
        <td>${isWithdrawn ? '<span class="status-badge withdrawn">已退班</span><br>' : ''}${escapeHtml((student ? studentCourseWithdrawalInfo(student, course.courseName, receivable)?.label : '') || receivableStatusLabel(receivable?.status || enrollment.status || 'open'))}</td>
        <td>${escapeHtml(enrollment.note || '')}</td>
      </tr>
    `;
  }).join('');
  elements.masterCourseDetail.innerHTML = `
    <h3>${escapeHtml(course.courseName)}</h3>
    <p class="muted">${escapeHtml([course.term, course.cohort, course.teacherName].filter(Boolean).join(' / '))}</p>
    <div class="profile-grid">
      <div><strong>${formatMoney(course.enrollmentCount)}</strong><span>學生</span></div>
      <div><strong>${formatMoney(course.feeTotal)}</strong><span>收費合計</span></div>
      <div><strong>${formatMoney(parseNumber(course.sessionCount) || 24)}</strong><span>總堂數</span></div>
      <div><strong>${formatMoney(parseNumber(course.refundUnitPrice) || 1000)}</strong><span>退費單堂</span></div>
    </div>
    <h4>學生名單 / 收款</h4>
    <div class="table-wrap embedded-table">
      <table>
        <thead><tr><th>學生</th><th>應收</th><th>已收</th><th>狀態</th><th>備註</th></tr></thead>
        <tbody>${studentRows || emptyRow(5)}</tbody>
      </table>
    </div>
    <h4>堂次日期</h4>
    <div class="mini-record-list">
      ${sessionPlans.length ? sessionPlans.map((plan) => `<div>${escapeHtml(plan.month || '')}：${escapeHtml((plan.sessions || []).map((row) => `第${row.sessionNo}堂 ${row.date}`).join('、'))}</div>`).join('') : '<div class="muted">尚未設定堂次；到薪資頁處理堂次日期。</div>'}
    </div>
    <h4>進退班異動</h4>
    <div class="mini-record-list">
      ${events.length ? events.map((event) => `<div>${escapeHtml(event.date || '')} ${escapeHtml(event.studentName || '')} ${escapeHtml(event.action || '')}${event.sessionNo ? ` 第 ${escapeHtml(event.sessionNo)} 堂` : ''}</div>`).join('') : '<div class="muted">尚無異動。</div>'}
    </div>
  `;
}

function renderMasterTeachers() {
  if (!elements.masterTeacherRows) return;
  renderMasterFilterOptions();
  const teachers = masterTeacherRowsData();
  const visibleTeachers = teachers.filter(masterTeacherMatchesFilters)
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
  elements.masterTeacherSummary.innerHTML = `
    <div class="record-item">
      <strong>老師 ${formatMoney(teachers.filter((teacher) => !teacher.archived).length)} 位</strong>
      <p>目前顯示 ${formatMoney(visibleTeachers.length)} 位，課程 ${formatMoney(teachers.reduce((sum, teacher) => sum + teacher.courseCount, 0))} 門，學生人次 ${formatMoney(teachers.reduce((sum, teacher) => sum + teacher.enrollmentCount, 0))}。</p>
    </div>
  `;
  elements.masterTeacherRows.innerHTML = visibleTeachers.length
    ? visibleTeachers.map((teacher) => `
      <tr class="${selectedMasterTeacherId === teacher.id ? 'is-selected' : ''}">
        <td><strong>${escapeHtml(teacher.name || '')}</strong></td>
        <td>${escapeHtml(teacher.subject || '')}</td>
        <td class="money">${formatMoney(teacher.courseCount)}</td>
        <td class="money">${formatMoney(teacher.enrollmentCount)}</td>
        <td class="money">${formatMoney(teacher.feeTotal)}</td>
        <td>${escapeHtml(teacher.defaultFixedRate ? `鐘點 ${formatMoney(teacher.defaultFixedRate)}` : `分潤 ${formatMoney(teacher.defaultShare || 50)}%`)}</td>
        <td>
          <button class="ghost tiny-button" data-view-master-teacher="${escapeHtml(teacher.id)}" type="button">查看</button>
          ${teacher.id.startsWith('virtual_teacher') ? '' : `<button class="ghost tiny-button" data-archive-master-teacher="${escapeHtml(teacher.id)}" type="button">${teacher.archived ? '復原' : '封存'}</button>`}
        </td>
      </tr>
    `).join('')
    : emptyRow(7);
  renderMasterTeacherDetail();
}

function renderMasterTeacherDetail() {
  if (!elements.masterTeacherDetail) return;
  const teacher = masterTeacherRowsData().find((row) => row.id === selectedMasterTeacherId);
  if (!teacher) {
    elements.masterTeacherDetail.innerHTML = '<p class="empty">選一位老師查看課程與薪資來源</p>';
    return;
  }
  const courseRows = (teacher.courses || [])
    .filter((course) => !elements.masterTeacherTermFilter?.value || course.term === elements.masterTeacherTermFilter.value)
    .sort((a, b) => `${a.term} ${a.courseName}`.localeCompare(`${b.term} ${b.courseName}`, 'zh-Hant'))
    .map((course) => `
      <tr>
        <td><strong>${escapeHtml(course.courseName)}</strong><br><span class="muted">${escapeHtml(course.cohort || '')}</span></td>
        <td>${escapeHtml(course.term || '')}</td>
        <td class="money">${formatMoney(course.enrollmentCount)}</td>
        <td class="money">${formatMoney(course.feeTotal)}</td>
        <td><button class="ghost tiny-button" data-view-master-course="${escapeHtml(course.id)}" type="button">看課程</button></td>
      </tr>
    `).join('');
  elements.masterTeacherDetail.innerHTML = `
    <h3>${escapeHtml(teacher.name)}</h3>
    <p class="muted">${escapeHtml([teacher.subject, teacher.contact].filter(Boolean).join(' / '))}</p>
    <div class="profile-grid">
      <div><strong>${formatMoney(teacher.courseCount)}</strong><span>課程</span></div>
      <div><strong>${formatMoney(teacher.enrollmentCount)}</strong><span>學生人次</span></div>
      <div><strong>${formatMoney(teacher.feeTotal)}</strong><span>收費合計</span></div>
      <div><strong>${escapeHtml(teacher.defaultFixedRate ? `鐘點 ${formatMoney(teacher.defaultFixedRate)}` : `分潤 ${formatMoney(teacher.defaultShare || 50)}%`)}</strong><span>預設薪資</span></div>
    </div>
    <h4>開設課程</h4>
    <div class="table-wrap embedded-table">
      <table>
        <thead><tr><th>課程</th><th>學期</th><th>學生</th><th>收費</th><th>操作</th></tr></thead>
        <tbody>${courseRows || emptyRow(5)}</tbody>
      </table>
    </div>
  `;
}

function renderMasterImportPreview() {
  if (!elements.masterImportRows) return;
  const plan = masterImportPreview || {
    stats: {
      students: { added: 0, existing: 0, skipped: 0 },
      terms: { added: 0, existing: 0, skipped: 0 },
      teachers: { added: 0, existing: 0, skipped: 0 },
      courses: { added: 0, existing: 0, skipped: 0 },
      enrollments: { added: 0, existing: 0, skipped: 0 },
      receivables: { added: 0, existing: 0, skipped: 0 }
    }
  };
  const labels = {
    students: '學生',
    terms: '學期',
    teachers: '老師',
    courses: '課程',
    enrollments: '選課',
    receivables: '應收'
  };
  elements.masterImportSummary.innerHTML = state.importSnapshot
    ? `<div class="record-item"><strong>目前快照可轉主檔</strong><p>學生 ${formatMoney(state.importSnapshot.students?.length || 0)} 位；按 Dry-run 後才會計算新增 / 已存在數量，轉換後會保留原始匯入快照供核對。</p></div>`
    : '<div class="record-item"><strong>尚未載入匯入快照</strong><p>請先載入雲端資料或 Numbers 快照。</p></div>';
  elements.masterImportRows.innerHTML = Object.entries(labels).map(([key, label]) => {
    const stat = plan.stats[key] || { added: 0, existing: 0, skipped: 0 };
    return `
      <tr>
        <td>${escapeHtml(label)}</td>
        <td class="money">${formatMoney(stat.added)}</td>
        <td class="money">${formatMoney(stat.existing)}</td>
        <td class="money">${formatMoney(stat.skipped)}</td>
        <td>${escapeHtml(key === 'receivables' ? '0 元選課不建立有效應收' : '用穩定 id 去重，可重複 dry-run')}</td>
      </tr>
    `;
  }).join('');
}

function renderStudentOverviews() {
  if (!getStudents().length) {
    elements.gradeOverviewRows.innerHTML = emptyRow(6);
    elements.courseOverviewRows.innerHTML = emptyRow(5);
    return;
  }

  const { tuitionByStudent } = buildStudentIndexes();
  const enrollmentMap = manualEnrollmentsByStudent();
  const manualCourseMap = manualCoursesById();
  const gradeRows = new Map();
  const courseRows = new Map();

  for (const student of getStudents()) {
    const tuitionEntries = tuitionByStudent.get(student.id) || [];
    const grade = gradeRows.get(student.sheet) || {
      sheet: student.sheet,
      studentCount: 0,
      courseCount: 0,
      tuitionEntryCount: 0,
      tuitionTotal: 0,
      paidCount: 0
    };
    grade.studentCount += 1;
    const manualEnrollments = enrollmentMap.get(student.id) || [];
    grade.courseCount += (student.selectedCourses || []).length + manualEnrollments.length;
    grade.tuitionEntryCount += tuitionEntries.filter(isTuitionEntry).length;
    grade.tuitionTotal += tuitionTotal(tuitionEntries) + studentManualTuitionTotal(student.id);
    if (studentEffectivePaymentState(student.id, tuitionEntries).key === 'paid') grade.paidCount += 1;
    gradeRows.set(student.sheet, grade);

    for (const course of student.selectedCourses || []) {
      const key = courseKey(course);
      const courseFee = courseTuitionForStudent(student, key, tuitionEntries);
      const row = courseRows.get(key) || {
        key,
        label: courseLabel(course),
        sheet: student.sheet,
        count: 0,
        chargedCount: 0,
        feeTotal: 0
      };
      row.count += 1;
      if (courseFee) {
        row.chargedCount += 1;
        row.feeTotal += courseFee.amount;
      }
      courseRows.set(key, row);
    }

    for (const enrollment of manualEnrollments) {
      const course = manualCourseMap.get(enrollment.courseId);
      if (!course) continue;
      const key = manualCourseKey(course.id);
      const amount = Math.round(parseNumber(enrollment.tuitionAmount));
      const row = courseRows.get(key) || {
        key,
        label: manualCourseLabel(course),
        sheet: course.cohort || student.sheet,
        count: 0,
        chargedCount: 0,
        feeTotal: 0
      };
      row.count += 1;
      if (amount > 0) {
        row.chargedCount += 1;
        row.feeTotal += amount;
      }
      courseRows.set(key, row);
    }
  }

  for (const course of state.manualCourses || []) {
    const key = manualCourseKey(course.id);
    if (!courseRows.has(key)) {
      courseRows.set(key, {
        key,
        label: manualCourseLabel(course),
        sheet: course.cohort || '',
        count: 0,
        chargedCount: 0,
        feeTotal: 0
      });
    }
  }

  elements.gradeOverviewRows.innerHTML = Array.from(gradeRows.values()).length
    ? Array.from(gradeRows.values()).map((row) => `
      <tr>
        <td>${escapeHtml(row.sheet)}</td>
        <td class="money">${formatMoney(row.studentCount)}</td>
        <td class="money">${formatMoney(row.courseCount)}</td>
        <td class="money">${formatMoney(row.tuitionEntryCount)}</td>
        <td class="money">${formatMoney(row.tuitionTotal)}</td>
        <td class="money">${formatMoney(row.paidCount)}</td>
      </tr>
    `).join('')
    : emptyRow(6);

  const selectedSheet = elements.studentSheetFilter.value;
  const visibleCourseRows = Array.from(courseRows.values())
    .filter((row) => !selectedSheet || row.sheet === selectedSheet)
    .sort((a, b) => `${a.sheet} ${a.label}`.localeCompare(`${b.sheet} ${b.label}`, 'zh-Hant'));
  elements.courseOverviewRows.innerHTML = visibleCourseRows.length
    ? visibleCourseRows.map((row) => `
      <tr>
        <td>${escapeHtml(row.label)}</td>
        <td>${escapeHtml(row.sheet)}</td>
        <td class="money">${formatMoney(row.count)}</td>
        <td class="money">${formatMoney(row.chargedCount)}</td>
        <td class="money">${formatMoney(row.feeTotal)}</td>
      </tr>
    `).join('')
    : emptyRow(5);
}

function filteredStudentMatrixData() {
  if (!getStudents().length) {
    return { rows: [], courseColumns: [], feeColumns: [], tuitionByStudent: new Map() };
  }
  const { nameCounts, tuitionByStudent } = buildStudentIndexes();
  const rows = getStudents().filter((student) => (
    studentMatchesFilters(student, tuitionByStudent.get(student.id) || [], nameCounts)
  ));
  const courseColumns = new Map();
  const feeColumns = new Map();
  const selectedSheet = elements.studentSheetFilter.value;
  const selectedCourse = elements.studentCourseFilter.value;
  const enrollmentMap = manualEnrollmentsByStudent();
  const manualCourseIdsInRows = new Set(rows.flatMap((student) => (
    (enrollmentMap.get(student.id) || []).map((enrollment) => enrollment.courseId)
  )));

  for (const student of rows) {
    for (const course of student.selectedCourses || []) {
      const key = courseKey(course);
      if (!courseColumns.has(key)) {
        courseColumns.set(key, {
          key,
          label: courseLabel(course),
          sort: columnIndex(course.column)
        });
      }
    }
    for (const entry of tuitionByStudent.get(student.id) || []) {
      const key = `${entry.column}|${entry.header}|${entry.kind}`;
      if (!feeColumns.has(key)) {
        feeColumns.set(key, {
          key,
          label: `${entry.header} / 欄 ${entry.column}`,
          sort: columnIndex(entry.column),
          kind: entry.kind
        });
      }
    }
  }

  for (const course of state.manualCourses || []) {
    const key = manualCourseKey(course.id);
    if (selectedCourse && selectedCourse !== key) continue;
    if (selectedSheet && course.cohort !== selectedSheet && !manualCourseIdsInRows.has(course.id)) continue;
    const label = manualCourseLabel(course);
    if (!courseColumns.has(key)) {
      courseColumns.set(key, {
        key,
        label,
        sort: 100000 + label.localeCompare(label, 'zh-Hant')
      });
    }
    feeColumns.set(`manualFee:${course.id}`, {
      key: `manualFee:${course.id}`,
      label: `${label} / 網頁收費`,
      sort: 100000 + (state.manualCourses || []).findIndex((item) => item.id === course.id),
      kind: 'manual'
    });
  }

  return {
    rows,
    courseColumns: Array.from(courseColumns.values()).sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'zh-Hant')),
    feeColumns: Array.from(feeColumns.values()).sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'zh-Hant')),
    tuitionByStudent
  };
}

function renderStudentMatrix() {
  if (!getStudents().length) {
    elements.studentMatrixSummary.textContent = '尚未載入匯入快照，也尚未新增網頁學生';
    elements.studentMatrixHead.innerHTML = '<tr><th>尚無資料</th></tr>';
    elements.studentMatrixRows.innerHTML = emptyRow(1);
    return;
  }

  const { rows, courseColumns, feeColumns, tuitionByStudent } = filteredStudentMatrixData();
  const visibleRows = rows.slice(0, 500);
  const baseHeaders = ['分頁', '列', '姓名', '高中/學校', '國中', '年級', '繳費狀態', '總學收'];
  elements.studentMatrixSummary.textContent = `目前篩選 ${formatMoney(rows.length)} 位學生，顯示 ${formatMoney(visibleRows.length)} 位；課程欄 ${formatMoney(courseColumns.length)} 欄，收費欄 ${formatMoney(feeColumns.length)} 欄。`;
  elements.studentMatrixHead.innerHTML = `
    <tr>
      ${baseHeaders.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}
      ${courseColumns.map((column) => `<th class="matrix-course">課程｜${escapeHtml(column.label)}</th>`).join('')}
      ${feeColumns.map((column) => `<th class="matrix-fee">收費｜${escapeHtml(column.label)}</th>`).join('')}
    </tr>
  `;

  elements.studentMatrixRows.innerHTML = visibleRows.length
    ? visibleRows.map((student) => {
      const tuitionEntries = tuitionByStudent.get(student.id) || [];
      const courseSet = new Set((student.selectedCourses || []).map(courseKey));
      for (const enrollment of manualEnrollmentsByStudent().get(student.id) || []) {
        courseSet.add(manualCourseKey(enrollment.courseId));
      }
      const feeByKey = new Map(tuitionEntries.map((entry) => [`${entry.column}|${entry.header}|${entry.kind}`, entry]));
      for (const enrollment of manualEnrollmentsByStudent().get(student.id) || []) {
        const value = [
          formatMoney(parseNumber(enrollment.tuitionAmount)),
          enrollment.paymentDate || ''
        ].filter(Boolean).join(' / ');
        feeByKey.set(`manualFee:${enrollment.courseId}`, { kind: 'manual', value });
      }
      return `
        <tr>
          <td>${escapeHtml(student.sheet)}</td>
          <td class="money">${escapeHtml(student.row)}</td>
          <td><strong>${escapeHtml(studentName(student) || '')}</strong></td>
          <td>${escapeHtml(studentSchool(student))}</td>
          <td>${escapeHtml(student.profile?.juniorHigh || '')}</td>
          <td>${escapeHtml(student.profile?.grade || '')}</td>
          <td>${escapeHtml(studentEffectivePaymentState(student.id, tuitionEntries).label)}</td>
          <td class="money">${formatMoney(tuitionTotal(tuitionEntries) + studentManualTuitionTotal(student.id))}</td>
          ${courseColumns.map((column) => `<td class="matrix-check">${courseSet.has(column.key) ? '✓' : ''}</td>`).join('')}
          ${feeColumns.map((column) => `<td class="money">${escapeHtml(tuitionEntryDisplayValue(feeByKey.get(column.key)))}</td>`).join('')}
        </tr>
      `;
    }).join('')
    : emptyRow(baseHeaders.length + courseColumns.length + feeColumns.length);

  if (rows.length > visibleRows.length) {
    elements.studentMatrixRows.insertAdjacentHTML('beforeend', `
      <tr><td colspan="${baseHeaders.length + courseColumns.length + feeColumns.length}" class="empty">另有 ${formatMoney(rows.length - visibleRows.length)} 位學生未顯示，請縮小篩選條件。</td></tr>
    `);
  }
}

function rosterRowsForCurrentCourse() {
  const course = elements.studentCourseFilter.value;
  if (!getStudents().length || !course) return [];
  const { tuitionByStudent } = buildStudentIndexes();
  if (isManualCourseKey(course)) {
    const courseId = manualCourseIdFromKey(course);
    return getStudents()
      .filter((student) => manualEnrollmentForStudentCourse(student.id, courseId))
      .map((student) => ({
        student,
        tuitionEntries: tuitionByStudent.get(student.id) || []
      }));
  }
  return getStudents()
    .filter((student) => (student.selectedCourses || []).some((studentCourse) => courseKey(studentCourse) === course))
    .map((student) => ({
      student,
      tuitionEntries: tuitionByStudent.get(student.id) || []
    }));
}

function renderClassRoster() {
  if (!getStudents().length) {
    elements.classRosterSummary.textContent = '尚未載入匯入快照，也尚未新增網頁學生';
    elements.classRosterRows.innerHTML = emptyRow(6);
    return;
  }

  const course = elements.studentCourseFilter.value;
  if (!course) {
    elements.classRosterSummary.textContent = '選擇班級 / 課程後查看名單';
    elements.classRosterRows.innerHTML = emptyRow(6);
    return;
  }

  const month = elements.rosterMonth.value;
  const rows = rosterRowsForCurrentCourse();
  const courseName = studentCourseLabelForKey(course);
  const monthEvents = state.membershipEvents.filter((event) => (
    (!month || String(event.date || '').startsWith(month)) && eventMatchesCourse(event, course)
  ));

  elements.classRosterSummary.textContent = `${courseName || '目前課程'}：${formatMoney(rows.length)} 人${month ? `，${month} 異動 ${formatMoney(monthEvents.length)} 筆` : ''}`;
  elements.classRosterRows.innerHTML = rows.length
    ? rows.slice(0, 260).map(({ student, tuitionEntries }) => {
      const name = studentName(student);
      const studentEvents = monthEvents.filter((event) => event.studentId === student.id || (!event.studentId && event.studentName === name));
      const manualEnrollment = isManualCourseKey(course) ? manualEnrollmentForStudentCourse(student.id, manualCourseIdFromKey(course)) : null;
      const courseFee = manualEnrollment
        ? {
          label: `${formatMoney(parseNumber(manualEnrollment.tuitionAmount))}${manualEnrollment.paymentDate ? ` / ${manualEnrollment.paymentDate}` : ''}`,
          amount: parseNumber(manualEnrollment.tuitionAmount)
        }
        : courseTuitionForStudent(student, course, tuitionEntries);
      return `
        <tr>
          <td><strong>${escapeHtml(name || '未命名')}</strong></td>
          <td>${escapeHtml(student.sheet)} · 列 ${escapeHtml(student.row)}</td>
          <td>${escapeHtml(studentSchool(student))}</td>
          <td>${escapeHtml(courseFee?.label || tuitionSummaryText(tuitionEntries, 1))}</td>
          <td>${escapeHtml(studentEffectivePaymentState(student.id, tuitionEntries).label)}</td>
          <td>${studentEvents.length ? studentEvents.map((event) => `${escapeHtml(event.date || '')} ${escapeHtml(event.action || '')}${event.sessionNo ? ` 第 ${escapeHtml(event.sessionNo)} 堂` : ''}`).join('<br>') : '<span class="muted">無</span>'}</td>
        </tr>
      `;
    }).join('')
    : emptyRow(6);
}

function getTeacherRosterBlocks() {
  const importedBlocks = (state.importSnapshot?.teacherSheets || []).flatMap((sheet) => (
    (sheet.rosterBlocks || []).map((block, index) => ({
      ...block,
      key: `${sheet.summary?.sheet || block.sheet}::${block.title}::${block.startColumn || index}`,
      teacherSheet: sheet.summary?.sheet || block.sheet
    }))
  ));
  const { studentsById } = buildStudentIndexes();
  const manualBlocks = (state.manualCourses || []).map((course) => {
    const enrollments = (state.manualCourseEnrollments || []).filter((enrollment) => enrollment.courseId === course.id);
    const enrollmentByStudentId = new Map(enrollments.map((enrollment) => [enrollment.studentId, enrollment]));
    const rosterStudentIds = Array.from(new Set([
      ...enrollments.map((enrollment) => enrollment.studentId),
      ...transferStudentIdsForCourse(state.classTransfers, course.id)
    ].filter(Boolean)));
    const sessionCount = Math.max(1, Math.round(parseNumber(course.sessionCount)) || 24);
    const instructorName = course.instructorName || course.teacherName || '';
    const payrollPayeeName = course.payrollPayeeName || course.teacherName || instructorName;
    const teacher = manualTeachersByName().get(String(payrollPayeeName || '').trim()) ||
      manualTeachersByName().get(String(instructorName || '').trim());
    return {
      key: `manualCourse::${course.id}`,
      courseId: course.id,
      source: 'manualCourse',
      teacherSheet: payrollPayeeName || '網頁新增老師',
      teacherName: payrollPayeeName || '網頁新增老師',
      instructorName,
      payrollPayeeName,
      course,
      teacher,
      title: manualCourseLabel(course),
      sheet: course.cohort || '',
      defaultShare: teacher?.defaultShare || '',
      defaultFixedRate: teacher?.defaultFixedRate || '',
      rowCount: rosterStudentIds.length,
      rows: rosterStudentIds.map((studentId, index) => {
        const enrollment = enrollmentByStudentId.get(studentId);
        const student = studentsById.get(studentId);
        const revenue = Math.round(parseNumber(enrollment?.tuitionAmount));
        return {
          row: index + 1,
          initiallyActive: !!enrollment,
          firstClassDate: enrollment?.firstClassDate || enrollment?.startDate || '',
          endDate: enrollment?.endDate || '',
          fields: {
            '學生ID': studentId,
            '姓名': studentName(student) || enrollment?.studentName || '',
            '學校': studentSchool(student),
            '單堂': Math.round(revenue / sessionCount),
            '初始在班': !!enrollment
          }
        };
      })
    };
  });
  return [...importedBlocks, ...manualBlocks].filter(block => {
    const period = block.course?.term || block.title || '';
    const payee = block.payrollPayeeName || block.teacherSheet || '';
    return !( /115(?:學年度)?[上下]/.test(period) && /國文|蔣明|社會/.test(payee));
  });
}

function syncPayrollRosterOptions() {
  const selected = elements.payrollRosterBlock.value;
  const blocks = getTeacherRosterBlocks();
  const placeholder = blocks.length
    ? '請選擇老師名單區塊'
    : (currentUser ? '雲端資料尚無老師名單區塊' : '請先登入並載入雲端資料');
  elements.payrollRosterBlock.innerHTML = `<option value="">${escapeHtml(placeholder)}</option>` + blocks
    .map((block) => `<option value="${escapeHtml(block.key)}">${escapeHtml(block.teacherSheet)}｜${escapeHtml(block.title)}｜${formatMoney(block.rowCount)} 人</option>`)
    .join('');
  elements.payrollRosterBlock.value = blocks.some((block) => block.key === selected) ? selected : '';
  elements.payrollRosterBlock.disabled = blocks.length === 0;
}

function selectedPayrollRosterBlock() {
  const key = elements.payrollRosterBlock.value;
  return getTeacherRosterBlocks().find((block) => block.key === key) || null;
}

function syncPayrollStudentOptions() {
  const block = selectedPayrollRosterBlock();
  const names = Array.from(new Set((block?.rows || [])
    .map((row) => row.fields?.['姓名'] || '')
    .filter(Boolean)));
  elements.payrollEventStudentOptions.innerHTML = names
    .map((name) => `<option value="${escapeHtml(name)}"></option>`)
    .join('');
  elements.savePayrollEvent.disabled = !block;
}

function currentPayrollEvents() {
  const block = selectedPayrollRosterBlock();
  if (!block) return [];
  const month = elements.payrollCalcMonth.value;
  return state.membershipEvents
    .filter((event) => (
      (!month || String(event.date || event.month || '').startsWith(month)) &&
      eventMatchesRosterBlock(event, block)
    ))
    .sort((a, b) => `${a.date || ''}-${a.sessionNo || ''}`.localeCompare(`${b.date || ''}-${b.sessionNo || ''}`));
}

function renderPayrollQuickEvents() {
  syncPayrollStudentOptions();
  const events = currentPayrollEvents();
  elements.payrollEventList.innerHTML = events.length
    ? events.map((event) => `
      <div>
        <strong>${escapeHtml(event.studentName)}</strong>
        ${escapeHtml(event.action)}
        ${escapeHtml(event.date || '')}
        ${event.sessionNo ? `第 ${escapeHtml(event.sessionNo)} 堂` : ''}
        ${event.note ? `｜${escapeHtml(event.note)}` : ''}
      </div>
    `).join('')
    : '<div>本班本月尚無進退班異動。</div>';
}

function payrollSessionPlanKey(rosterKey, month) {
  if (!rosterKey || !month) return '';
  return `${month}::${rosterKey}`;
}

function selectedPayrollSessionPlanKey() {
  return payrollSessionPlanKey(elements.payrollRosterBlock.value, elements.payrollCalcMonth.value);
}

function payrollSessionDraftKey(session) {
  return `${Number(session.sessionNo || 0)}::${normalizeIsoDate(session.date)}`;
}

function currentPayrollSessionRows() {
  return parseCourseSessionDates(elements.payrollSessionDates.value).map((session) => ({
    ...session,
    ...(payrollSessionVerificationDraft[payrollSessionDraftKey(session)] || {})
  }));
}

function payrollSessionPlanErrors() {
  return validateSessionDatePlan(currentPayrollSessionRows(), elements.payrollCalcSessions.value);
}

function updatePayrollSessionSummary(editedRow = null) {
  const key = selectedPayrollSessionPlanKey();
  const sessions = currentPayrollSessionRows();
  const expectedSessions = Math.max(0, Math.round(parseNumber(elements.payrollCalcSessions.value)));
  const errors = payrollSessionPlanErrors();
  const hasBlockingSessionPlanError = sessions.length > 0 && errors.length > 0;
  elements.savePayrollSessionPlan.disabled = !key || sessions.length === 0 || hasBlockingSessionPlanError;
  elements.previewPayrollRun.disabled = !selectedPayrollRosterBlock() || hasBlockingSessionPlanError;
  if (!key) {
    elements.payrollSessionSummary.textContent = getTeacherRosterBlocks().length
      ? '選擇老師名單區塊與月份後，可儲存本月堂次日期。'
      : '尚未載入老師名單區塊，請先登入並載入雲端資料。';
    renderPayrollSessionHeadcountPreview();
    return;
  }
  if (!sessions.length) {
    elements.payrollSessionSummary.textContent = '尚未設定堂次日期；異動仍可用手填第幾堂計算。';
    renderPayrollSessionHeadcountPreview();
    return;
  }
  const firstDate = sessions[0]?.date || '';
  const lastDate = sessions[sessions.length - 1]?.date || '';
  if (errors.length) {
    elements.payrollSessionSummary.textContent = errors.join(' ');
    renderPayrollSessionHeadcountPreview();
    return;
  }
  const block = selectedPayrollRosterBlock();
  const reviewRows = block ? payrollAttendanceReviewRows(block, sessions) : [];
  const verifiedCount = reviewRows.filter((row) => row.isVerified && !row.verificationError).length;
  const countWarning = expectedSessions && sessions.length !== expectedSessions ? `，與本月堂數 ${expectedSessions} 不同` : '';
  const calendarStatus = elements.payrollCalendarChecked?.checked ? '行事曆已核對' : '行事曆待核對';
  elements.payrollSessionSummary.textContent = `已輸入 ${formatMoney(sessions.length)} 堂：${firstDate} 到 ${lastDate}${countWarning}；點名 ${formatMoney(verifiedCount)}/${formatMoney(sessions.length)} 堂完成；${calendarStatus}`;
  if (editedRow) {
    const row = reviewRows.find((item) => item.sessionNo === Number(editedRow.dataset.sessionNo));
    if (row) {
      editedRow.classList.toggle('attendance-row-error', Boolean(row.verificationError));
      const difference = editedRow.querySelector('.attendance-difference');
      difference.classList.toggle('has-difference', row.isOverride);
      difference.textContent = attendanceDifferenceText(row);
      editedRow.querySelector('.attendance-note-input').placeholder = row.isOverride ? '請填差異原因' : '一致可留空';
    }
  } else {
    renderPayrollSessionHeadcountPreview();
  }
}

function syncPayrollSessionPlanEditor(force = false) {
  const key = selectedPayrollSessionPlanKey();
  if (!force && key === sessionPlanEditorKey) {
    updatePayrollSessionSummary();
    return;
  }
  sessionPlanEditorKey = key;
  const plan = key ? state.courseSessionPlans[key] : null;
  payrollSessionVerificationDraft = Object.fromEntries((plan?.sessions || []).map((session) => [
    payrollSessionDraftKey(session),
    {
      ...(session.termSessionNo ? {termSessionNo:session.termSessionNo} : {}),
      courseTitle: session.courseTitle || '',
      hours: session.hours ?? null,
      verifiedHeadcount: session.verifiedHeadcount ?? '',
      verificationNote: session.verificationNote || ''
    }
  ]));
  elements.payrollSessionDates.value = plan ? sessionDatesToText(plan.sessions || []) : '';
  if (elements.payrollCalendarChecked) elements.payrollCalendarChecked.checked = plan?.calendarChecked === true;
  updatePayrollSessionSummary();
}

function buildPayrollPreview() {
  const block = selectedPayrollRosterBlock();
  if (!block) return null;

  const month = elements.payrollCalcMonth.value;
  const sessionCount = Math.max(0, Math.round(parseNumber(elements.payrollCalcSessions.value)));
  const sessionRows = currentPayrollSessionRows();
  const sessionErrors = payrollSessionPlanErrors();
  if (sessionRows.length && sessionErrors.length) return null;
  const adjustment = parseNumber(elements.payrollCalcAdjustment.value);
  const note = elements.payrollCalcNote.value.trim();
  const courseName = block.title || '';
  const rows = payrollRosterRows(block).map((row) => {
    const fields = row.fields || {};
    const name = fields['姓名'] || '';
    const singleRevenue = parseNumber(fields['單堂']);
    const membership = payrollSettlementStudentState(row, block, month, sessionRows, sessionCount);
    const { effective, note: eventNote, events: movementEvents } = membership;
    const revenue = Math.round(singleRevenue * effective.sessions);
    return {
      studentName: name,
      school: fields['學校'] || '',
      singleRevenue,
      sessionCount: effective.sessions,
      eventNote,
      revenue,
      effective,
      events: movementEvents
    };
  }).filter((row) => row.studentName);

  const calculatedHeadcounts = buildSessionHeadcountRows(sessionRows, rows.map((row) => ({
    name: row.studentName,
    effective: row.effective,
    events: row.events
  })));
  const sessionHeadcounts = applySessionAttendanceVerification(calculatedHeadcounts, sessionRows).map(row => ({
    ...row,...draftSessionHours(month,row,block,payrollSettlementTeacherName(block),payrollPrintCourseName(block))
  }));
  const movementSummary = sessionHeadcounts
    .filter((detail) => detail.joinedNames.length || detail.withdrawnNames.length)
    .map((detail) => ({
      date: detail.date,
      sessionNo: detail.sessionNo,
      joinedNames: detail.joinedNames,
      withdrawnNames: detail.withdrawnNames
    }));

  const revenueTotal = rows.reduce((sum, row) => sum + row.revenue, 0);
  const method = payrollSettlementMethod(block, payrollSettlementSettings());
  const teacherBase = sessionHeadcounts.reduce((sum, session) => (
    sum + payrollAmountForSession(method.rule, session.headcount)
  ), 0);
  const total = teacherBase + adjustment;
  const verificationErrors = attendanceVerificationErrors(sessionHeadcounts, {
    calendarChecked: elements.payrollCalendarChecked?.checked === true
  });
  if (!sessionRows.length) verificationErrors.unshift('尚未輸入本月上課日期。');
  if (adjustment && !note) verificationErrors.push('有人工調整時必須填寫原因。');

  return {
    id: nowId('payroll_calc'),
    month,
    teacherName: elements.payrollCalcTeacher.value.trim() || block.teacherSheet,
    courseName,
    rosterKey: block.key,
    rosterSheet: block.teacherSheet,
    sessionCount,
    sessionDates: sessionRows,
    sharePercent: method.rule.sharePercent || 0,
    fixedRate: method.rule.fixedSessionRate || 0,
    payrollRule: method.rule,
    methodLabel: method.label,
    adjustment,
    revenueTotal,
    teacherBase,
    total,
    note,
    verificationErrors,
    readyToSave: verificationErrors.length === 0,
    sessionHeadcounts,
    movementSummary,
    rows
  };
}

function renderPayrollPreview() {
  syncPayrollRosterOptions();
  syncPayrollSessionPlanEditor();
  renderPayrollQuickEvents();
  if (!payrollPreview) {
    elements.payrollPreviewSummary.innerHTML = '<div class="record-item"><p>尚未產生薪資試算</p></div>';
    elements.payrollPreviewRows.innerHTML = emptyRow(6);
    elements.savePayrollPreview.disabled = true;
    elements.exportPayrollPreviewCsv.disabled = true;
    elements.exportPayrollPreviewPrint.disabled = true;
    elements.exportPayrollPreviewXls.disabled = true;
    return;
  }

  elements.payrollPreviewSummary.innerHTML = [
    summaryCell('學生人數', payrollPreview.rows.length),
    summaryCell('本月堂數', payrollPreview.sessionCount),
    summaryCell('學生收入合計', payrollPreview.revenueTotal),
    summaryCell('老師基礎薪資', payrollPreview.teacherBase),
    summaryCell('調整', payrollPreview.adjustment),
    summaryCell('老師小計', payrollPreview.total)
  ].join('') + `<div class="notice-line ${payrollPreview.readyToSave ? 'success' : 'warning'}">${payrollPreview.readyToSave ? `正式計薪規則：${escapeHtml(payrollPreview.methodLabel)}` : escapeHtml(payrollPreview.verificationErrors.join(' '))}</div>`;

  elements.payrollPreviewRows.innerHTML = payrollPreview.rows.length
    ? payrollPreview.rows.map((row) => `
      <tr>
        <td>${escapeHtml(row.studentName)}</td>
        <td>${escapeHtml(row.school)}</td>
        <td class="money">${formatMoney(row.singleRevenue)}</td>
        <td class="money">${formatMoney(row.sessionCount)}</td>
        <td>${escapeHtml(row.eventNote || '無')}</td>
        <td class="money">${formatMoney(row.revenue)}</td>
      </tr>
    `).join('')
    : emptyRow(6);

  elements.savePayrollPreview.disabled = !payrollPreview.readyToSave;
  elements.exportPayrollPreviewCsv.disabled = false;
  elements.exportPayrollPreviewPrint.disabled = false;
  elements.exportPayrollPreviewXls.disabled = false;
}

function payrollMethodLabel(preview) {
  if (preview.methodLabel) return preview.methodLabel;
  if (preview.fixedRate > 0) return `固定鐘點 $${formatMoney(preview.fixedRate)} / 堂`;
  return `分潤 ${formatMoney(preview.sharePercent)}%`;
}

function payrollBlockEvents(block, month) {
  return (state.membershipEvents || [])
    .filter((event) => (
      (!month || String(event.date || event.month || '').startsWith(month)) &&
      eventMatchesCourseName(event, block.title || '')
    ))
    .sort((a, b) => `${a.date || ''}-${a.sessionNo || ''}`.localeCompare(`${b.date || ''}-${b.sessionNo || ''}`));
}

function payrollCloseRows(month) {
  const blocks = getTeacherRosterBlocks();
  const rows = blocks.map((block) => {
    const sessions = payrollSettlementSessionRows(block, month);
    const plan = state.courseSessionPlans[payrollSessionPlanKey(block.key, month)] || null;
    const reviewRows = sessions.length
      ? applySessionAttendanceVerification(payrollHeadcountRowsForBlock(block, month, sessions), sessions)
      : [];
    const reviewErrors = sessions.length
      ? attendanceVerificationErrors(reviewRows, { calendarChecked: plan?.calendarChecked === true })
      : [];
    const events = payrollBlockEvents(block, month);
    const status = !sessions.length ? '缺堂次' : (reviewErrors.length ? '待核對' : '可結算');
    const rowCount = block.rowCount ?? (block.rows || []).length;
    return {
      status,
      source: block.source === 'manualCourse' ? '網頁' : '匯入',
      rosterKey: block.key,
      teacherName: payrollSettlementTeacherName(block),
      courseName: block.title || '',
      rowCount,
      sessionCount: sessions.length,
      eventCount: events.length,
      note: sessions.length
        ? (reviewErrors.length
          ? `${formatMoney(reviewErrors.length)} 項未完成：${reviewErrors[0]}`
          : (events.length ? `${formatMoney(events.length)} 筆進退班，結算時會套用。` : '行事曆與點名人數均已核對。'))
        : '尚未儲存本月上課日期，不會進薪資總表。'
    };
  });

  const importedPayrollTitle = monthToImportedPayrollTitle(month);
  const payrollOnlySheets = (state.importSnapshot?.teacherSheets || [])
    .filter((sheet) => (sheet.payrollBlocks || []).length && !(sheet.rosterBlocks || []).length)
    .filter((sheet) => !importedPayrollTitle || (sheet.payrollBlocks || [])
      .some((block) => String(block.title || '').includes(importedPayrollTitle)))
    .map((sheet) => ({
      status: '需手動',
      source: '匯入薪資歷史',
      rosterKey: '',
      teacherName: sheet.summary?.sheet || sheet.sheet || '未命名分頁',
      courseName: '有薪資歷史，但沒有匯入老師名單',
      rowCount: 0,
      sessionCount: 0,
      eventCount: 0,
      note: '需用網頁新增課程 / 鐘點制處理，無法從匯入 roster 自動算人數。'
    }));

  return [...rows, ...payrollOnlySheets].sort((a, b) => {
    const order = { '需手動': 0, '缺堂次': 1, '待核對': 2, '可結算': 3 };
    return (order[a.status] ?? 9) - (order[b.status] ?? 9) ||
      a.teacherName.localeCompare(b.teacherName, 'zh-Hant') ||
      a.courseName.localeCompare(b.courseName, 'zh-Hant');
  });
}

function renderPayrollCloseCheck() {
  const month = elements.payrollSettlementMonth.value || elements.payrollCalcMonth.value || currentMonthIso();
  const rows = payrollCloseRows(month);
  const readyCount = rows.filter((row) => row.status === '可結算').length;
  const missingCount = rows.filter((row) => row.status === '缺堂次').length;
  const reviewCount = rows.filter((row) => row.status === '待核對').length;
  const manualCount = rows.filter((row) => row.status === '需手動').length;
  const eventCount = rows.reduce((sum, row) => sum + row.eventCount, 0);
  elements.payrollCloseSummary.innerHTML = [
    `<div class="summary-cell"><strong>${escapeHtml(month)}</strong><span>月份</span></div>`,
    summaryCell('可結算班級', readyCount),
    summaryCell('缺堂次班級', missingCount),
    summaryCell('待核對班級', reviewCount),
    summaryCell('需手動處理', manualCount),
    summaryCell('本月異動', eventCount)
  ].join('');
  elements.payrollCloseRows.innerHTML = rows.length
    ? rows.map((row) => `
      <tr ${row.rosterKey ? `data-open-payroll-block="${escapeHtml(row.rosterKey)}"` : ''}>
        <td><span class="status-tag ${row.status === '可結算' ? 'status-ok' : 'status-warn'}">${escapeHtml(row.status)}</span></td>
        <td>${escapeHtml(row.source)}</td>
        <td>${escapeHtml(row.teacherName)}</td>
        <td>${escapeHtml(row.courseName)}</td>
        <td class="money">${formatMoney(row.rowCount)}</td>
        <td class="money">${formatMoney(row.sessionCount)}</td>
        <td class="money">${formatMoney(row.eventCount)}</td>
        <td>${escapeHtml(row.note)}</td>
        <td>${row.rosterKey ? `<button class="ghost small" type="button" data-open-payroll-block="${escapeHtml(row.rosterKey)}">${row.status === '可結算' ? '查看' : '處理核對'}</button>` : ''}</td>
      </tr>
    `).join('')
    : emptyRow(9);
}

function latestPayrollSettlementSnapshot(month) {
  return (state.payrollSettlements || [])
    .filter((row) => row.month === month)
    .slice()
    .sort((a, b) => String(b.savedAt || b.generatedAt || '').localeCompare(String(a.savedAt || a.generatedAt || '')))[0] || null;
}

function payrollWorkflowRows(month) {
  const closeRows = payrollCloseRows(month);
  const rosterCount = getTeacherRosterBlocks().length;
  const importStudentCount = (state.importSnapshot?.students || []).length;
  const manualCount = closeRows.filter((row) => row.status === '需手動').length;
  const missingCount = closeRows.filter((row) => row.status === '缺堂次').length;
  const reviewCount = closeRows.filter((row) => row.status === '待核對').length;
  const readyCount = closeRows.filter((row) => row.status === '可結算').length;
  const eventCount = closeRows.reduce((sum, row) => sum + row.eventCount, 0);
  const activeSettlement = payrollSettlement?.month === month ? payrollSettlement : null;
  const savedSnapshot = latestPayrollSettlementSnapshot(month);
  return [
    {
      status: rosterCount ? '完成' : '待處理',
      step: '載入名單資料',
      metric: rosterCount ? `${formatMoney(importStudentCount)} 位學生 / ${formatMoney(rosterCount)} 個老師名單區塊` : '尚未載入',
      next: rosterCount ? '已可檢查堂次與月結。' : '先登入並載入雲端資料，或本機載入 Numbers 快照。'
    },
    {
      status: !rosterCount ? '待處理' : (manualCount ? '需確認' : '完成'),
      step: '處理需手動項目',
      metric: rosterCount ? `${formatMoney(manualCount)} 項` : '尚未載入',
      next: !rosterCount ? '先載入名單資料。' : (manualCount ? '先處理月結檢查最上方的需手動項目。' : '沒有 payroll-only 項目。')
    },
    {
      status: !rosterCount ? '待處理' : (missingCount ? '待處理' : '完成'),
      step: '補齊堂次日期',
      metric: rosterCount ? `${formatMoney(readyCount)} 可結算 / ${formatMoney(missingCount)} 缺堂次` : '尚未載入',
      next: !rosterCount ? '先載入名單資料。' : (missingCount ? '選缺堂次班級，填本月上課日期並儲存。' : '所有可自動計算的班級都有堂次日期。')
    },
    {
      status: !rosterCount ? '待處理' : (reviewCount ? '待處理' : '完成'),
      step: '核對行事曆與逐堂點名',
      metric: rosterCount ? `${formatMoney(readyCount)} 已核對 / ${formatMoney(reviewCount)} 待核對` : '尚未載入',
      next: !rosterCount ? '先載入名單資料。' : (reviewCount ? '進入待核對班級，確認行事曆並逐堂填入點名人數；差異需寫原因。' : '所有已設定堂次的班級均完成點名核對。')
    },
    {
      status: rosterCount ? '完成' : '待處理',
      step: '確認本月進退班',
      metric: rosterCount ? `${formatMoney(eventCount)} 筆本月異動` : '尚未載入',
      next: !rosterCount ? '先載入名單資料。' : (eventCount ? '月結會套用這些進退班；請確認第幾堂或日期正確。' : '若本月有人加入或退出，先在本班本月進退班補上。')
    },
    {
      status: activeSettlement?.readyToLock ? '完成' : '待處理',
      step: '產生月底結算',
      metric: activeSettlement ? `$${formatMoney(activeSettlement.total)} / ${formatMoney(activeSettlement.teachers.length)} 位老師` : '尚未產生',
      next: activeSettlement?.readyToLock ? '檢查老師付款小計與班級明細。' : (activeSettlement ? '仍有行事曆或點名核對未完成，先回班級處理。' : '堂次與點名核對完成後按「產生月底結算」。')
    },
    {
      status: savedSnapshot ? '完成' : '待處理',
      step: '儲存月結快照',
      metric: savedSnapshot ? `$${formatMoney(savedSnapshot.total)} / ${String(savedSnapshot.savedAt || savedSnapshot.generatedAt || '').slice(0, 10)}` : '尚未儲存',
      next: savedSnapshot ? '已保留送審版本，可列印 / 存 PDF。' : '確認總額後按「儲存月結快照」。'
    }
  ];
}

function renderPayrollWorkflow() {
  const month = elements.payrollSettlementMonth.value || elements.payrollCalcMonth.value || currentMonthIso();
  const rows = payrollWorkflowRows(month);
  const completeCount = rows.filter((row) => row.status === '完成').length;
  const waitingCount = rows.length - completeCount;
  const savedSnapshot = latestPayrollSettlementSnapshot(month);
  elements.payrollWorkflowSummary.innerHTML = [
    `<div class="summary-cell"><strong>${escapeHtml(month)}</strong><span>月份</span></div>`,
    summaryCell('完成步驟', completeCount),
    summaryCell('待處理步驟', waitingCount),
    summaryCell('已存快照總額', savedSnapshot?.total || 0)
  ].join('');
  elements.payrollWorkflowRows.innerHTML = rows.map((row) => `
    <tr>
      <td><span class="status-tag ${row.status === '完成' ? 'status-ok' : 'status-warn'}">${escapeHtml(row.status)}</span></td>
      <td>${escapeHtml(row.step)}</td>
      <td>${escapeHtml(row.metric)}</td>
      <td>${escapeHtml(row.next)}</td>
    </tr>
  `).join('');
}

function selectedMonthlyWorkflowMonth() {
  return elements.monthlyWorkflowMonth?.value ||
    elements.payrollSettlementMonth.value ||
    elements.payrollCalcMonth.value ||
    currentMonthIso();
}

function syncPayrollMonthFields(month) {
  if (!month) return;
  if (elements.monthlyWorkflowMonth) elements.monthlyWorkflowMonth.value = month;
  elements.payrollSettlementMonth.value = month;
  elements.payrollCalcMonth.value = month;
  if (elements.cleanPayrollMonth) elements.cleanPayrollMonth.value = month;
}

function activeMonthlySettlement(month) {
  return payrollSettlement?.month === month ? payrollSettlement : latestPayrollSettlementSnapshot(month);
}

function renderMonthlyWorkflow() {
  if (!elements.monthlyWorkflowSummary) return;
  const month = selectedMonthlyWorkflowMonth();
  syncPayrollMonthFields(month);
  const closeRows = payrollCloseRows(month);
  const workflowRows = payrollWorkflowRows(month);
  const settlement = activeMonthlySettlement(month);
  const readyCount = closeRows.filter((row) => row.status === '可結算').length;
  const missingCount = closeRows.filter((row) => row.status === '缺堂次').length;
  const reviewCount = closeRows.filter((row) => row.status === '待核對').length;
  const manualCount = closeRows.filter((row) => row.status === '需手動').length;
  const eventCount = closeRows.reduce((sum, row) => sum + row.eventCount, 0);
  const savedSnapshot = latestPayrollSettlementSnapshot(month);

  elements.monthlyWorkflowSummary.innerHTML = [
    `<div class="summary-cell"><strong>${escapeHtml(month)}</strong><span>結算月份</span></div>`,
    summaryCell('可結算班級', readyCount),
    summaryCell('缺堂次班級', missingCount),
    summaryCell('待核對班級', reviewCount),
    summaryCell('需手動處理', manualCount),
    summaryCell('本月異動', eventCount),
    summaryCell('目前應付總額', settlement?.total || 0),
    summaryCell('已存快照', savedSnapshot ? 1 : 0)
  ].join('');

  elements.monthlyWorkflowChecklist.innerHTML = workflowRows.map((row) => `
    <tr>
      <td><span class="status-tag ${row.status === '完成' ? 'status-ok' : 'status-warn'}">${escapeHtml(row.status)}</span></td>
      <td>${escapeHtml(row.step)}</td>
      <td>${escapeHtml(row.metric)}</td>
      <td>${escapeHtml(row.next)}</td>
    </tr>
  `).join('');

  elements.monthlyWorkflowCourseRows.innerHTML = closeRows.length
    ? closeRows.map((row) => `
      <tr ${row.rosterKey ? `data-monthly-open-payroll-block="${escapeHtml(row.rosterKey)}"` : ''}>
        <td><span class="status-tag ${row.status === '可結算' ? 'status-ok' : 'status-warn'}">${escapeHtml(row.status)}</span></td>
        <td>${escapeHtml(row.teacherName)}</td>
        <td>${escapeHtml(row.courseName)}</td>
        <td class="money">${formatMoney(row.rowCount)}</td>
        <td class="money">${formatMoney(row.sessionCount)}</td>
        <td class="money">${formatMoney(row.eventCount)}</td>
        <td>${escapeHtml(row.note)}</td>
        <td>${row.rosterKey ? `<button class="ghost small" type="button" data-monthly-open-payroll-block="${escapeHtml(row.rosterKey)}">${row.status === '可結算' ? '查看' : '處理核對'}</button>` : ''}</td>
      </tr>
    `).join('')
    : emptyRow(8);

  const classRows = settlement?.classes?.filter((row) => row.sessionCount > 0) || [];
  elements.monthlyWorkflowTeacherRows.innerHTML = classRows.length
    ? classRows.map((row) => `
      <tr>
        <td><strong>${escapeHtml(row.teacherName)}</strong></td>
        <td>${escapeHtml(row.courseName)}</td>
        <td class="money">${formatMoney(row.sessionCount)}</td>
        <td>${escapeHtml(row.headcountText || '')}</td>
        <td class="money">${formatMoney(row.total)}</td>
        <td>${escapeHtml(row.status || row.methodLabel || '')}</td>
      </tr>
    `).join('')
    : `<tr><td colspan="6" class="empty">尚未產生 ${escapeHtml(month)} 月結；先補堂次，再按「產生月底結算」。</td></tr>`;

  const hasSettlement = !!(payrollSettlement?.month === month && payrollSettlement.teachers?.length);
  elements.monthlyWorkflowPrintSettlement.disabled = !hasSettlement;
  elements.monthlyWorkflowSaveSettlement.disabled = !hasSettlement || payrollSettlement.readyToLock !== true;
}

function payrollSettlementSettings() {
  return {
    month: elements.payrollSettlementMonth.value || elements.payrollCalcMonth.value || currentMonthIso(),
    headRate: Math.max(0, parseNumber(elements.payrollSettlementHeadRate.value || 670)),
    sharePercent: Math.max(0, parseNumber(elements.payrollSettlementShare.value || 50)),
    scienceRate: Math.max(0, parseNumber(elements.payrollSettlementScienceRate.value || 900)),
    minBase: Math.max(0, parseNumber(elements.payrollSettlementMinBase.value || 4500)),
    minThreshold: Math.max(0, parseNumber(elements.payrollSettlementMinThreshold.value || 15)),
    minBonus: Math.max(0, parseNumber(elements.payrollSettlementMinBonus.value || 300)),
    hourlyRate: Math.max(0, parseNumber(elements.payrollSettlementHourlyRate.value || 800)),
    hourlyHours: Math.max(0, parseNumber(elements.payrollSettlementHours.value || 3))
  };
}

function payrollSettlementTeacherName(block) {
  if (block.payrollPayeeName) return block.payrollPayeeName;
  const sheet = block.teacherSheet || '';
  const mapped = {
    '化學師資': '化學師資',
    '物理師資-Nick': '物理師資-Nick',
    '英文師資': '英文師資',
    '數學師資-明軒': '明軒數學',
    '數學師資-黃浩': '黃浩數學',
    '社會師資-蔣明': '蔣明社會',
    '國文師資': '國文師資-黃道'
  }[sheet];
  return block.teacherName || mapped || sheet || '未命名老師';
}

function payrollSettlementMethod(block, settings) {
  const title = block.title || '';
  const perHeadRate = title.includes('自然科學班') ? settings.scienceRate : settings.headRate;
  const rule = resolvePayrollRule({
    course: block.course || {
      courseName: title,
      payrollPayeeName: block.payrollPayeeName,
      teacherName: block.teacherName,
      defaultFixedRate: block.defaultFixedRate
    },
    teacher: block.teacher || {
      name: block.payrollPayeeName || block.teacherName || block.teacherSheet,
      defaultShare: block.defaultShare,
      defaultFixedRate: block.defaultFixedRate
    },
    defaults: {
      headRate: perHeadRate,
      sharePercent: settings.sharePercent,
      minBase: settings.minBase,
      minThreshold: settings.minThreshold,
      minBonus: settings.minBonus,
      hourlyRate: settings.hourlyRate,
      hourlyHours: settings.hourlyHours
    }
  });
  return {
    kind: rule.mode,
    rule,
    label: payrollRuleLabel(rule)
  };
}

function payrollSettlementSessionRows(block, month) {
  const key = payrollSessionPlanKey(block.key, month);
  const plan = key ? state.courseSessionPlans[key] : null;
  return (plan?.sessions || []).slice().sort((a, b) => Number(a.sessionNo || 0) - Number(b.sessionNo || 0));
}

function payrollRosterRows(block) {
  const rows = [...(block.rows || [])];
  for (const event of state.membershipEvents) {
    if (event.action !== '加入' || !event.studentName ||
        !(event.rosterKey ? event.rosterKey === block.key : event.courseId && event.courseId === block.courseId)) continue;
    if (rows.some(({fields}) => (event.studentId && fields?.['學生ID'])
      ? event.studentId === fields['學生ID'] : fields?.['姓名'] === event.studentName)) continue;
    if (!event.studentId && payrollStudentCandidates(event.studentName, block.title).length > 1) continue;
    rows.push({initiallyActive:false, fields:{'姓名':event.studentName, '學生ID':event.studentId || ''}});
  }
  return rows;
}

function payrollSettlementStudentState(row, block, month, sessions, count = sessions.length) {
  const fields = row.fields || {};
  const name = fields['姓名'] || '';
  const explicitId = fields['學生ID'] || '';
  const candidates = explicitId ? [] : payrollStudentCandidates(name, block.title || '');
  const isAmbiguousStudent = !explicitId && candidates.length > 1;
  const id = explicitId || candidates[0]?.id;
  const rawEvents = state.membershipEvents.filter((event) => {
    const studentMatches = id && event.studentId && !isAmbiguousStudent
      ? event.studentId === id : event.studentName === name;
    return studentMatches && eventMatchesRosterBlock(event, block);
  });
  const history = isAmbiguousStudent ? [] : rawEvents.slice();
  for (const [date, action] of [[row.firstClassDate, '加入'], [row.endDate, '退出']]) {
    if (date && !history.some((event) => event.action === action && event.date === date)) {
      history.push({ date, action });
    }
  }
  const { effective, events: movementEvents } = monthlyPayrollMembership(history, month, sessions, count,
    row.initiallyActive !== false && fields['初始在班'] !== false);
  return {
    name,
    school: fields['學校'] || '',
    effective,
    events: movementEvents,
    eventCount: rawEvents.length,
    skippedEventCount: isAmbiguousStudent ? rawEvents.length : 0,
    note: [
      effective.note,
      isAmbiguousStudent && rawEvents.length ? '同名風險，異動未自動套用' : ''
    ].filter(Boolean).join('；')
  };
}

function payrollHeadcountRowsForBlock(block, month, sessions) {
  if (!block || !sessions.length) return [];
  const students = payrollRosterRows(block)
    .map((row) => payrollSettlementStudentState(row, block, month, sessions))
    .filter((student) => student.name);
  return buildSessionHeadcountRows(sessions, students);
}

function payrollAttendanceReviewRows(block, sessions = currentPayrollSessionRows()) {
  const calculatedRows = payrollHeadcountRowsForBlock(block, elements.payrollCalcMonth.value, sessions);
  return applySessionAttendanceVerification(calculatedRows, sessions);
}

function updatePayrollRuleSummary() {
  if (!elements.payrollRuleSummary) return;
  const block = selectedPayrollRosterBlock();
  if (!block) {
    elements.payrollRuleSummary.textContent = '選擇老師名單後，這裡會顯示正式計薪規則。';
    return;
  }
  const method = payrollSettlementMethod(block, payrollSettlementSettings());
  elements.payrollRuleSummary.innerHTML = `<strong>${escapeHtml(payrollSettlementTeacherName(block))}</strong>｜${escapeHtml(method.label)}。單班試算與月底結算使用同一套規則。`;
}

function attendanceDifferenceText(row) {
  if (row.difference === null) return '待核對';
  if (row.difference === 0) return '一致';
  return (row.difference > 0 ? '+' : '') + formatMoney(row.difference);
}

function renderPayrollSessionHeadcountPreview() {
  if (!elements.payrollSessionHeadcount) return;
  updatePayrollRuleSummary();
  const block = selectedPayrollRosterBlock();
  const sessions = currentPayrollSessionRows();
  if (!block || !sessions.length || payrollSessionPlanErrors().length) {
    elements.payrollSessionHeadcount.innerHTML = '<p class="muted">輸入本月上課日期後，這裡會逐堂顯示計薪人數與進退班。</p>';
    return;
  }
  const rows = payrollAttendanceReviewRows(block, sessions);
  elements.payrollSessionHeadcount.innerHTML = `
    <div class="attendance-review-toolbar">
      <p class="muted">逐堂填紙本點名人數。和系統人數不同時，請在同一列寫原因。</p>
      <button class="ghost small" id="payrollApplyCalculatedHeadcounts" type="button">空白堂次皆與紙本相符，帶入人數</button>
    </div>
    <div class="table-wrap embedded-table">
      <table>
        <thead><tr><th>堂次</th><th>日期</th><th>時數</th><th>行事曆備註</th><th>系統推算</th><th>紙本點名</th><th>差異</th><th>差異原因</th><th>本堂加入</th><th>本堂退出（本堂不計）</th></tr></thead>
        <tbody>${rows.map((row) => `
          <tr data-session-no="${row.sessionNo}" class="${row.verificationError ? 'attendance-row-error' : ''}">
            <td data-label="堂次">第 ${formatMoney(row.sessionNo)} 堂</td>
            <td data-label="上課日期">${escapeHtml(row.date)}</td>
            <td data-label="時數">${draftSessionHours(elements.payrollCalcMonth.value, row, block, payrollSettlementTeacherName(block), payrollPrintCourseName(block)).hours ?? '待核'}</td>
            <td data-label="行事曆備註">${escapeHtml(row.status || '一般上課')}</td>
            <td data-label="系統推算" class="money">${formatMoney(row.calculatedHeadcount)} <button type="button" class="ghost small" data-lookup-session="${row.sessionNo}">查名單與異動</button></td>
            <td data-label="紙本點名"><input class="attendance-headcount-input" data-payroll-verified-headcount="${escapeHtml(row.sessionNo)}" type="number" min="0" step="1" inputmode="numeric" value="${row.verifiedHeadcount === null ? '' : escapeHtml(row.verifiedHeadcount)}" aria-label="第 ${escapeHtml(row.sessionNo)} 堂點名確認人數"></td>
            <td data-label="差異" class="attendance-difference ${row.isOverride ? 'has-difference' : ''}">${attendanceDifferenceText(row)}</td>
            <td data-label="差異原因"><input class="attendance-note-input" data-payroll-verification-note="${escapeHtml(row.sessionNo)}" autocomplete="off" value="${escapeHtml(row.verificationNote)}" placeholder="${row.isOverride ? '必填：例如點名單實到' : '一致可留空'}" aria-label="第 ${escapeHtml(row.sessionNo)} 堂人數差異原因"></td>
            <td data-label="本堂加入">${escapeHtml(row.joinedNames.join('、') || '—')}</td>
            <td data-label="本堂退出">${escapeHtml(row.withdrawnNames.join('、') || '—')}</td>
          </tr>
        `).join('')}</tbody>
      </table>
    </div>`;
}

elements.payrollSessionHeadcount.addEventListener('click', event => {
  const button = event.target.closest('[data-lookup-session]');
  if (!button) return;
  const block = selectedPayrollRosterBlock();
  const row = payrollAttendanceReviewRows(block).find(item => item.sessionNo === Number(button.dataset.lookupSession));
  if (!row) return;
  const dialog = document.querySelector('#payrollLookup');
  document.querySelector('#lookupTitle').textContent = payrollPrintCourseName(block) + '｜' + row.date + ' 第 ' + row.sessionNo + ' 堂';
  document.querySelector('#lookupRoster').textContent = '帳上 ' + row.calculatedHeadcount + ' 人　' + row.activeNames.join('、');
  const input = document.querySelector('#payrollLookupStudent');
  input.value = '';
  const result = document.querySelector('#lookupResult');
  result.replaceChildren();
  input.oninput = () => {
    const name = input.value.trim();
    result.replaceChildren();
    if (!name) return;
    const lines = [row.activeNames.includes(name) ? '本堂帳上名單有此姓名。' : '本堂帳上名單未列此姓名。'];
    const events = state.membershipEvents.filter(e => e.studentName === name);
    const enrollments = state.manualCourseEnrollments.filter(e => e.studentName === name);
    if (new Set([...events, ...enrollments].map(e => e.studentId).filter(Boolean)).size > 1) lines.push('帳上有同名學生，請核對班級與身分。');
    for (const e of enrollments) lines.push([e.courseName, '入班', e.firstClassDate || e.startDate || '未填日期', e.endDate && ('退班 ' + e.endDate)].filter(Boolean).join(' '));
    for (const e of events.slice().sort((a,b) => String(b.date || b.month || '').localeCompare(String(a.date || a.month || '')))) {
      lines.push([e.date || e.month, !e.date && e.sessionNo ? '第 ' + e.sessionNo + ' 堂' : '', e.courseName, e.action, e.note].filter(Boolean).join(' '));
    }
    if (!events.length && !enrollments.length) lines.push('帳上查無此姓名的選課、進班或退班紀錄。');
    for (const line of lines) { const p = document.createElement('p'); p.textContent = line; result.append(p); }
  };
  dialog.showModal();
  input.focus();
});
document.querySelector('#lookupClose').addEventListener('click', () => document.querySelector('#payrollLookup').close());

function compactHeadcountText(details) {
  const counts = details.map((detail) => detail.headcount);
  if (!counts.length) return '未設定';
  const first = counts[0];
  const last = counts[counts.length - 1];
  const min = Math.min(...counts);
  const max = Math.max(...counts);
  if (min === max) return `${formatMoney(first)} 人固定`;
  if (counts.length <= 6) return counts.map((count) => formatMoney(count)).join(' / ');
  return `${formatMoney(first)} -> ${formatMoney(last)} 人（${formatMoney(min)}-${formatMoney(max)}）`;
}

function payrollPrintCourseName(block) {
  return block.course ? [calendarGrade(block.course.cohort), block.course.courseName]
      .filter((part, index) => part && (index || !block.course.courseName?.includes(part))).join('') : block.title;
}

function buildPayrollSettlementClass(block, settings) {
  const sessions = payrollSettlementSessionRows(block, settings.month);
  const planKey = payrollSessionPlanKey(block.key, settings.month);
  const plan = planKey ? state.courseSessionPlans[planKey] : null;
  const teacherName = payrollSettlementTeacherName(block);
  const method = payrollSettlementMethod(block, settings);
  const base = {
    rosterKey: block.key,
    teacherName,
    courseName: block.title || '',
    printCourseName: payrollPrintCourseName(block),
    payrollRule: method.rule,
    methodKind: method.kind,
    methodLabel: method.label,
    sessionCount: sessions.length,
    personSessions: 0,
    total: 0,
    headcountText: '未設定',
    status: '未設定堂次日期',
    sessionDetails: [],
    skippedEventCount: 0,
    calendarChecked: false,
    verificationErrors: ['未設定堂次日期。'],
    verifiedSessionCount: 0,
    overrideSessionCount: 0
  };
  if (!sessions.length) return base;

  const students = payrollRosterRows(block)
    .map((row) => payrollSettlementStudentState(row, block, settings.month, sessions))
    .filter((student) => student.name);
  const skippedEventCount = students.reduce((sum, student) => sum + student.skippedEventCount, 0);
  const eventCount = students.reduce((sum, student) => sum + student.eventCount, 0);

  const verifiedRows = applySessionAttendanceVerification(buildSessionHeadcountRows(sessions, students), sessions);
  const verificationErrors = attendanceVerificationErrors(verifiedRows, { calendarChecked: plan?.calendarChecked === true });
  const sessionDetails = verifiedRows.map((session) => {
    const sessionNo = Number(session.sessionNo || 0);
    const headcount = session.headcount;
    const amount = payrollAmountForSession(method.rule, headcount);
    return {
      sessionNo,
      date: session.date || '',
      sessionStatus: session.status || '',
      ...(session.termSessionNo ? {termSessionNo:session.termSessionNo} : {}),
      courseTitle: session.courseTitle || '',
      ...draftSessionHours(settings.month,session,block,teacherName,base.printCourseName),
      headcount,
      calculatedHeadcount: session.calculatedHeadcount,
      verifiedHeadcount: session.verifiedHeadcount,
      headcountDifference: session.difference,
      headcountSource: !session.isVerified ? 'system_unverified' : (session.isOverride ? 'attendance_override' : 'attendance_verified'),
      verificationNote: session.verificationNote,
      joinedNames: session.joinedNames,
      withdrawnNames: session.withdrawnNames,
      amount
    };
  });

  const personSessions = sessionDetails.reduce((sum, detail) => sum + detail.headcount, 0);
  const total = sessionDetails.reduce((sum, detail) => sum + detail.amount, 0);
  return {
    ...base,
    sessionCount: sessions.length,
    personSessions,
    total,
    headcountText: compactHeadcountText(sessionDetails),
    status: [
      verificationErrors.length ? '待完成核對' : '已核對',
      eventCount ? `${formatMoney(eventCount)} 筆異動` : '',
      sessionDetails.some((detail) => detail.sessionStatus) ? '有特殊堂次備註，請覆核' : '',
      skippedEventCount ? `${formatMoney(skippedEventCount)} 筆同名待確認` : ''
    ].filter(Boolean).join('，'),
    sessionDetails,
    movementSummary: sessionDetails
      .filter((detail) => detail.joinedNames.length || detail.withdrawnNames.length)
      .map((detail) => ({
        date: detail.date,
        sessionNo: detail.sessionNo,
        joinedNames: detail.joinedNames,
        withdrawnNames: detail.withdrawnNames
      })),
    skippedEventCount,
    calendarChecked: plan?.calendarChecked === true,
    verificationErrors,
    verifiedSessionCount: verifiedRows.filter((row) => row.isVerified && !row.verificationError).length,
    overrideSessionCount: verifiedRows.filter((row) => row.isOverride).length
  };
}

function buildPayrollSettlementData() {
  const settings = payrollSettlementSettings();
  elements.payrollSettlementMonth.value = settings.month;
  const blocks = getTeacherRosterBlocks();
  const classes = blocks
    .map((block) => buildPayrollSettlementClass(block, settings))
    .sort((a, b) => {
      const aMissing = a.sessionCount ? 0 : 1;
      const bMissing = b.sessionCount ? 0 : 1;
      return aMissing - bMissing ||
        a.teacherName.localeCompare(b.teacherName, 'zh-Hant') ||
        a.courseName.localeCompare(b.courseName, 'zh-Hant');
    });

  const teacherMap = new Map();
  for (const row of classes.filter((item) => item.sessionCount > 0)) {
    const key = row.teacherName;
    const current = teacherMap.get(key) || {
      key,
      teacherName: row.teacherName,
      methodLabel: row.methodLabel,
      classCount: 0,
      sessionCount: 0,
      personSessions: 0,
      total: 0
    };
    if (current.methodLabel !== row.methodLabel) current.methodLabel = '依各班計薪規則';
    current.classCount += 1;
    current.sessionCount += row.sessionCount;
    current.personSessions += row.personSessions;
    current.total += row.total;
    teacherMap.set(key, current);
  }

  const teachers = Array.from(teacherMap.values())
    .sort((a, b) => b.total - a.total || a.teacherName.localeCompare(b.teacherName, 'zh-Hant'));
  const total = teachers.reduce((sum, teacher) => sum + teacher.total, 0);
  const calculatedClasses = classes.filter((row) => row.sessionCount > 0);
  const verificationErrors = calculatedClasses.flatMap((row) => row.verificationErrors || []);
  return {
    id: nowId('payroll_settlement'),
    generatedAt: new Date().toISOString(),
    month: settings.month,
    settings,
    teachers,
    classes,
    calculatedClassCount: classes.filter((row) => row.sessionCount > 0).length,
    missingClassCount: classes.filter((row) => row.sessionCount === 0).length,
    verifiedSessionCount: calculatedClasses.reduce((sum, row) => sum + Number(row.verifiedSessionCount || 0), 0),
    sessionCount: calculatedClasses.reduce((sum, row) => sum + Number(row.sessionCount || 0), 0),
    overrideSessionCount: calculatedClasses.reduce((sum, row) => sum + Number(row.overrideSessionCount || 0), 0),
    verificationErrorCount: verificationErrors.length,
    readyToLock: calculatedClasses.length > 0 && verificationErrors.length === 0,
    total
  };
}

function monthToImportedPayrollTitle(month) {
  const match = String(month || '').match(/^(\d{4})-(\d{1,2})$/);
  if (!match) return '';
  return `${match[1]}年${Number(match[2])}月 堂數`;
}

function excelSerialDateToIso(value) {
  const serial = Number(String(value ?? '').trim());
  if (!Number.isFinite(serial) || serial <= 0) return String(value || '');
  const date = new Date(Math.round((serial - 25569) * 86400 * 1000));
  if (Number.isNaN(date.getTime())) return String(value || '');
  return date.toISOString().slice(0, 10);
}

function importedPayrollCourseBase(courseName) {
  return String(courseName || '').replace(/\d+\s*$/, '').trim() || String(courseName || '').trim();
}

function importedPayrollHeadcount(row, headers) {
  if (row.K != null && /^\d+(?:人)?$/.test(String(row.K).trim())) return Number(String(row.K).replace('人',''));
  const total = parseNumber(row.J);
  const shareAmount = parseNumber(row.I);
  if (headers.I?.includes('人數津貼')) {
    return Math.max(0, Math.round(15 + (shareAmount / 300)));
  }
  if (shareAmount > 0) return Math.max(0, Math.round(total / shareAmount));
  return 0;
}

function importedPayrollRowsForMonth(month) {
  const title = monthToImportedPayrollTitle(month);
  if (!title) return [];
  return (state.importSnapshot?.teacherSheets || [])
    .flatMap((sheet) => (sheet.payrollBlocks || []).map((block) => ({
      teacherSheet: sheet.summary?.sheet || block.sheet || '',
      block
    })))
    .filter(({ block }) => String(block.title || '').includes(title));
}

function buildPayrollSettlementFromImportedPayroll() {
  const month = elements.payrollSettlementMonth.value || elements.payrollCalcMonth.value || currentMonthIso();
  const importedBlocks = importedPayrollRowsForMonth(month);
  const classes = [];
  const teachers = [];

  for (const { teacherSheet, block } of importedBlocks) {
    const parsedRows = (block.rows || []).map((row) => (
      Object.fromEntries((row.cells || []).map((cell) => [cell.column, cell.value]))
    ));
    const headers = parsedRows[0] || {};
    const totalRow = parsedRows.find((row) => row.B === '總計');
    const teacherName = totalRow?.A || payrollSettlementTeacherName({ teacherSheet });
    const teacher = {
      key: `${teacherName}::Numbers 匯入薪資表`,
      teacherName,
      methodLabel: 'Numbers 匯入薪資表',
      classCount: 0,
      sessionCount: 0,
      personSessions: 0,
      total: 0
    };
    const classMap = new Map();

    for (const row of parsedRows.slice(1)) {
      const courseName = String(row.B || '').trim();
      const amount = Math.round(parseNumber(row.J));
      if (!courseName || courseName === '總計' || !amount) continue;
      const courseBase = importedPayrollCourseBase(courseName);
      const current = classMap.get(courseBase) || {
        rosterKey: '',
        teacherName,
        courseName: courseBase,
        rateHeaders: [headers.G || '計薪基準',headers.I || '分潤／津貼'],
        methodKind: 'importedNumbers',
        methodLabel: 'Numbers 匯入薪資表',
        sessionCount: 0,
        personSessions: 0,
        total: 0,
        headcountText: '',
        status: '由 Numbers 薪資表匯入',
        sessionDetails: [],
        skippedEventCount: 0
      };
      const headcount = importedPayrollHeadcount(row, headers);
      current.sessionDetails.push({
        sessionNo: current.sessionDetails.length + 1,
        date: normalizeIsoDate(row.A) || importedPayrollDateToIso(row.A),
        courseTitle: courseName, hours: row.C ?? null, baseValue: row.G ?? null, shareValue: row.I ?? null,
        headcount,
        amount
      });
      current.sessionCount += 1;
      current.personSessions += headcount;
      current.total += amount;
      classMap.set(courseBase, current);
    }

    const teacherClasses = Array.from(classMap.values()).map((row) => ({
      ...row,
      headcountText: compactHeadcountText(row.sessionDetails)
    }));
    for (const row of teacherClasses) {
      teacher.classCount += 1;
      teacher.sessionCount += row.sessionCount;
      teacher.personSessions += row.personSessions;
      teacher.total += row.total;
    }
    if (totalRow?.J) teacher.total = Math.round(parseNumber(totalRow.J));
    if (teacher.sessionCount > 0) {
      teachers.push(teacher);
      classes.push(...teacherClasses);
    }
  }

  const total = teachers.reduce((sum, teacher) => sum + teacher.total, 0);
  return {
    id: nowId('payroll_settlement_imported'),
    generatedAt: new Date().toISOString(),
    month,
    settings: { source: 'importedNumbersPayroll' },
    teachers: teachers.sort((a, b) => b.total - a.total || a.teacherName.localeCompare(b.teacherName, 'zh-Hant')),
    classes: classes.sort((a, b) => a.teacherName.localeCompare(b.teacherName, 'zh-Hant') || a.courseName.localeCompare(b.courseName, 'zh-Hant')),
    calculatedClassCount: classes.length,
    missingClassCount: 0,
    verifiedSessionCount: classes.reduce((sum, row) => sum + Number(row.sessionCount || 0), 0),
    sessionCount: classes.reduce((sum, row) => sum + Number(row.sessionCount || 0), 0),
    overrideSessionCount: 0,
    verificationErrorCount: 0,
    readyToLock: teachers.length > 0,
    total
  };
}

function renderPayrollSettlement() {
  if (!payrollSettlement) {
    elements.payrollSettlementSummary.innerHTML = '<div class="record-item"><p>尚未產生月底結算。先儲存各班堂次日期，再按「產生月底結算」。</p></div>';
    elements.payrollSettlementTeacherRows.innerHTML = emptyRow(7);
    elements.payrollSettlementClassRows.innerHTML = emptyRow(7);
    elements.printPayrollSettlement.disabled = true;
    elements.savePayrollSettlement.disabled = true;
    return;
  }

  elements.payrollSettlementSummary.innerHTML = [
    `<div class="summary-cell"><strong>${escapeHtml(payrollSettlement.month)}</strong><span>月份</span></div>`,
    summaryCell('已計算課程', payrollSettlement.calculatedClassCount),
    summaryCell('未設定堂次', payrollSettlement.missingClassCount),
    `<div class="summary-cell"><strong>${formatMoney(payrollSettlement.verifiedSessionCount || 0)} / ${formatMoney(payrollSettlement.sessionCount || 0)}</strong><span>已核對堂次</span></div>`,
    summaryCell('人數差異堂次', payrollSettlement.overrideSessionCount || 0),
    summaryCell('待處理核對', payrollSettlement.verificationErrorCount || 0),
    summaryCell('老師數', payrollSettlement.teachers.length),
    summaryCell('應付總額', payrollSettlement.total)
  ].join('') + (payrollSettlement.readyToLock
    ? '<div class="notice-line success">行事曆與逐堂點名均已核對，可以儲存月結快照。</div>'
    : '<div class="notice-line warning">仍有班級尚未核對行事曆或逐堂點名；可先預覽，但不能鎖定月結快照。</div>');

  elements.payrollSettlementTeacherRows.innerHTML = payrollSettlement.teachers.length
    ? payrollSettlement.teachers.map((teacher) => `
      <tr>
        <td>${escapeHtml(teacher.teacherName)}</td>
        <td>${escapeHtml(teacher.methodLabel)}</td>
        <td class="money">${formatMoney(teacher.classCount)}</td>
        <td class="money">${formatMoney(teacher.sessionCount)}</td>
        <td class="money">${formatMoney(teacher.personSessions)}</td>
        <td class="money">${formatMoney(teacher.total)}</td>
        <td><button class="ghost small" type="button" data-print-payroll-teacher="${escapeHtml(teacher.key || `${teacher.teacherName}::${teacher.methodLabel}`)}">列印這位</button></td>
      </tr>
    `).join('')
    : emptyRow(7);

  elements.payrollSettlementClassRows.innerHTML = payrollSettlement.classes.length
    ? payrollSettlement.classes.map((row) => `
      <tr>
        <td>${escapeHtml(row.teacherName)}</td>
        <td>${escapeHtml(row.courseName)}</td>
        <td class="money">${formatMoney(row.sessionCount)}</td>
        <td>${escapeHtml(row.headcountText)}</td>
        <td>${escapeHtml(row.methodLabel)}</td>
        <td class="money">${formatMoney(row.total)}</td>
        <td>${escapeHtml(row.status)}</td>
      </tr>
    `).join('')
    : emptyRow(7);

  elements.printPayrollSettlement.disabled = payrollSettlement.teachers.length === 0;
  elements.savePayrollSettlement.disabled = payrollSettlement.teachers.length === 0 || payrollSettlement.readyToLock !== true;
}

function renderPayrollSettlementArchive() {
  const rows = (state.payrollSettlements || [])
    .slice()
    .sort((a, b) => String(b.savedAt || b.generatedAt || '').localeCompare(String(a.savedAt || a.generatedAt || '')));
  elements.payrollSettlementArchiveRows.innerHTML = rows.length
    ? rows.map((row) => `
      <tr>
        <td>${escapeHtml(row.month || '')}</td>
        <td>${escapeHtml((row.savedAt || row.generatedAt || '').slice(0, 19).replace('T', ' '))}</td>
        <td class="money">${formatMoney((row.teachers || []).length)}</td>
        <td class="money">${formatMoney(row.calculatedClassCount)}</td>
        <td class="money">${formatMoney(row.missingClassCount)}</td>
        <td class="money">${formatMoney(row.total)}</td>
        <td><button class="ghost small" type="button" data-print-payroll-settlement="${escapeHtml(row.id)}">列印 / 存 PDF</button></td>
      </tr>
    `).join('')
    : emptyRow(7);
}

function buildPayrollSettlementPrintHtml(settlement) {
  return numbersPayrollHtml(settlement);
}

function settlementTeacherKey(teacher) {
  return teacher?.key || `${teacher?.teacherName || ''}::${teacher?.methodLabel || ''}`;
}

function openPayrollSettlementTeacherPrint(settlement, teacherKey) {
  const teacher = (settlement.teachers || []).find(row => settlementTeacherKey(row) === teacherKey);
  if (!teacher) return;
  const html = numbersPayrollHtml(settlement, {teacherName:teacher.teacherName});
  const popup = window.open('', '_blank');
  if (!popup) {
    downloadFile(`bearhigh-payroll-${filenameSafe(settlement.month)}-${filenameSafe(teacher?.teacherName || 'teacher')}.html`, html, 'text/html;charset=utf-8');
    setCloudStatus('瀏覽器封鎖列印視窗，已改下載單一老師 HTML，可開啟後列印成 PDF');
    return;
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => popup.print(), 350);
}

function buildPayrollXls(preview) {
  const generatedAt = new Date().toLocaleString('zh-TW', { hour12: false });
  const sessionDateText = (preview.sessionDates || [])
    .map((session) => `第 ${session.sessionNo} 堂 ${session.date}${session.status ? ` [${session.status}]` : ''}`)
    .join(' / ');
  const detailRows = preview.rows.map((row, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${escapeHtml(row.studentName)}</td>
      <td>${escapeHtml(row.school)}</td>
      <td class="money">${formatMoney(row.singleRevenue)}</td>
      <td class="money">${formatMoney(row.sessionCount)}</td>
      <td>${escapeHtml(row.eventNote || '')}</td>
      <td class="money">${formatMoney(row.revenue)}</td>
    </tr>
  `).join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: "Microsoft JhengHei", Arial, sans-serif; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #999; padding: 6px 8px; vertical-align: top; }
    th { background: #e9f2ec; font-weight: 700; }
    .title { font-size: 20px; font-weight: 700; text-align: center; }
    .meta th { width: 140px; }
    .money { text-align: right; mso-number-format: "#,##0"; }
    .sign td { height: 48px; }
  </style>
</head>
<body>
  <table>
    <tr><td class="title" colspan="7">山熊升大老師薪資表</td></tr>
    <tr><td colspan="7"></td></tr>
    <tr class="meta"><th>月份</th><td>${escapeHtml(preview.month || '')}</td><th>老師</th><td>${escapeHtml(preview.teacherName)}</td><th>班級 / 課程</th><td colspan="2">${escapeHtml(preview.courseName)}</td></tr>
    <tr class="meta"><th>計算方式</th><td>${escapeHtml(payrollMethodLabel(preview))}</td><th>本月堂數</th><td class="money">${formatMoney(preview.sessionCount)}</td><th>名單來源</th><td colspan="2">${escapeHtml(preview.rosterSheet || '')}</td></tr>
    <tr class="meta"><th>堂次日期</th><td colspan="6">${escapeHtml(sessionDateText || '未設定')}</td></tr>
    <tr class="meta"><th>學生收入合計</th><td class="money">${formatMoney(preview.revenueTotal)}</td><th>老師基礎薪資</th><td class="money">${formatMoney(preview.teacherBase)}</td><th>調整</th><td class="money">${formatMoney(preview.adjustment)}</td><td></td></tr>
    <tr class="meta"><th>老師小計</th><td class="money">${formatMoney(preview.total)}</td><th>備註</th><td colspan="4">${escapeHtml(preview.note || '')}</td></tr>
    <tr><td colspan="7">產生時間：${escapeHtml(generatedAt)}</td></tr>
    <tr><td colspan="7"></td></tr>
    <tr>
      <th>#</th>
      <th>學生</th>
      <th>學校</th>
      <th>單堂收入</th>
      <th>有效堂數</th>
      <th>異動</th>
      <th>收入小計</th>
    </tr>
    ${detailRows}
    <tr><th colspan="6">收入合計</th><td class="money">${formatMoney(preview.revenueTotal)}</td></tr>
    <tr><th colspan="6">老師小計</th><td class="money">${formatMoney(preview.total)}</td></tr>
    <tr><td colspan="7"></td></tr>
    <tr class="sign"><th>製表</th><td colspan="2"></td><th>覆核</th><td></td><th>老師確認</th><td></td></tr>
  </table>
</body>
</html>`;
}

function numbersPreviewHtml(preview) {
  const sessionDetails = preview.sessionHeadcounts.map(d => ({...d,sessionStatus:d.status,
    amount:payrollAmountForSession(preview.payrollRule, d.headcount)}));
  const course = {...preview,sessionDetails,total:preview.teacherBase};
  const teacher = {teacherName:preview.teacherName,total:preview.total};
  const settlement = {month:preview.month,classes:[course],teachers:[teacher],total:preview.total};
  const example = preview.adjustment ? `本班試算　人工調整 ${formatMoney(preview.adjustment)} 元　${preview.note || ''}` : '本班試算';
  return numbersPayrollHtml(settlement,{teacherName:preview.teacherName,example});
}

function accountingRef(path = '') {
  return ref(database, path ? `${accountingRoot}/${path}` : accountingRoot);
}

function setCloudStatus(message) {
  elements.cloudStatus.textContent = message;
}

function authErrorMessage(error) {
  const code = error?.code || '';
  if (code === 'auth/unauthorized-domain') return '這個網址尚未加入 Firebase Auth 授權網域';
  if (code === 'auth/operation-not-allowed') return 'Firebase 尚未開啟 Google 登入';
  if (code === 'auth/popup-blocked') return '瀏覽器封鎖彈出登入，改用跳轉登入';
  if (code === 'auth/popup-closed-by-user') return '你關閉了 Google 登入視窗';
  if (code === 'auth/network-request-failed') return '網路連線失敗，請重新整理後再登入';
  return `登入失敗：${code || error?.message || '未知錯誤'}`;
}

function showAuthError(error) {
  const message = authErrorMessage(error);
  setCloudStatus(message);
  elements.loginGateStatus.textContent = message;
}

function renderAuth(user) {
  currentUser = user;
  const email = user?.email || '';
  elements.loginGate.hidden = !!user;
  elements.appShell.hidden = !user;
  elements.loginGateStatus.textContent = email || '尚未登入';
  elements.loginGateSignIn.textContent = 'Google 登入';
  elements.authStatus.textContent = email || '尚未登入';
  elements.signInGoogle.hidden = !!user;
  elements.signOutGoogle.hidden = !user;
  elements.loadCloudImport.disabled = !user;
  setCloudStatus(user ? '雲端已連線' : '雲端未連線');
}

async function loadCloudImportSnapshot({ afterLoadTab = 'import' } = {}) {
  if (!currentUser) {
    setCloudStatus('請先登入');
    return;
  }
  setCloudStatus('讀取雲端中');
  const currentBatch = await get(accountingRef('currentImportBatchId'));
  const batchId = currentBatch.val();
  if (!batchId) {
    setCloudStatus('尚無雲端匯入');
    return;
  }
  const snapshot = await get(accountingRef(`importBatches/${batchId}`));
  if (!snapshot.exists()) {
    setCloudStatus('找不到雲端批次');
    return;
  }
  state.importSnapshot = snapshot.val();
  const loadingUid = currentUser.uid;
  await loadCloudManualRecords();
  if (currentUser?.uid !== loadingUid) return;
  reviewLoadedUid = loadingUid;
  renderAll();
  if (afterLoadTab) setActiveTab(afterLoadTab);
  setCloudStatus(`已載入 ${batchId}`);
}

function mergeRecordsById(localRows, remoteRows) {
  const rowsById = new Map();
  for (const row of localRows || []) {
    if (row?.id) rowsById.set(row.id, row);
  }
  for (const row of remoteRows || []) {
    if (row?.id) rowsById.set(row.id, row);
  }
  return Array.from(rowsById.values());
}

async function loadCloudManualRecords() {
  if (!currentUser) return;
  await recoverInterruptedStudentBatches();
  const snapshot = await get(accountingRef('manual'));
  const manual = snapshot.val() || {};
  state.operationVersions=manual.operationVersions || {};
  state.termPrices=Object.values(manual.termPrices || {});
  state.refundCases=Object.values(manual.refundCases || {});
  state.tuitionPayments = mergeRecordsById(state.tuitionPayments, Object.values(manual.tuitionPayments || {}));
  state.membershipEvents = mergeRecordsById(state.membershipEvents, Object.values(manual.membershipEvents || {}));
  state.classTransfers = mergeRecordsById(state.classTransfers, Object.values(manual.classTransfers || {}));
  state.payrollRuns = mergeRecordsById(state.payrollRuns, Object.values(manual.payrollRuns || {}));
  state.payrollSettlements = mergeRecordsById(state.payrollSettlements, Object.values(manual.payrollSettlements || {}));
  state.studentNotes = mergeRecordsById(state.studentNotes, Object.values(manual.studentNotes || {}));
  state.manualStudents = mergeRecordsById(state.manualStudents, Object.values(manual.manualStudents || {}));
  state.manualTerms = mergeRecordsById(state.manualTerms, Object.values(manual.manualTerms || {}));
  state.manualTeachers = mergeRecordsById(state.manualTeachers, Object.values(manual.manualTeachers || {}));
  state.manualCourses = mergeRecordsById(state.manualCourses, Object.values(manual.manualCourses || {}));
  state.manualCourseEnrollments = mergeRecordsById(state.manualCourseEnrollments, Object.values(manual.manualCourseEnrollments || {}));
  state.accountingAccounts = mergeRecordsById(defaultAccountingAccounts(), Object.values(manual.accountingAccounts || {}));
  state.receivables = mergeRecordsById(state.receivables, Object.values(manual.receivables || {}));
  state.paymentLedger = mergeRecordsById(state.paymentLedger, Object.values(manual.paymentLedger || {}));
  state.auditLogs = mergeRecordsById(state.auditLogs, Object.values(manual.auditLogs || {}));
  recomputeAllReceivables();
  const remoteSessionPlans = {};
  for (const plan of Object.values(manual.courseSessionPlans || {})) {
    if (plan?.id) remoteSessionPlans[plan.id] = plan;
  }
  state.courseSessionPlans = {
    ...state.courseSessionPlans,
    ...remoteSessionPlans
  };

  const remoteProfiles = {};
  for (const profile of Object.values(manual.studentProfiles || {})) {
    if (profile?.studentId) remoteProfiles[profile.studentId] = profile;
  }
  state.studentProfiles = {
    ...state.studentProfiles,
    ...remoteProfiles
  };
}

async function saveCloudRecord(kind, record, key = record.id) {
  if (!currentUser) return;
  const payload = {
    ...record,
    syncedAt: new Date().toISOString(),
    syncedBy: currentUser.email || currentUser.uid
  };
  await set(accountingRef(`manual/${kind}/${safeFirebaseKey(key)}`), payload);
  setCloudStatus('雲端已同步');
}

async function saveCloudRecordsBatch(recordsByKind) {
  if (!currentUser) return;
  const syncedAt = new Date().toISOString();
  const syncedBy = currentUser.email || currentUser.uid;
  const updates = {};
  for (const [kind, rows] of Object.entries(recordsByKind || {})) {
    for (const row of rows || []) {
      if (!row?.id) continue;
      updates[`manual/${kind}/${safeFirebaseKey(row.id)}`] = {
        ...row,
        syncedAt,
        syncedBy
      };
    }
  }
  if (!Object.keys(updates).length) return;
  await update(accountingRef(''), updates);
  setCloudStatus('雲端已批次同步');
}

async function addMembershipEvent(data) {
  const record = {
    id: nowId('event'),
    createdAt: new Date().toISOString(),
    ...data
  };
  try {
    await saveCloudRecord('membershipEvents', record);
    state.membershipEvents.push(record);
    renderAll();
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
    return null;
  }
  return record;
}

function renderEvents() {
  elements.eventRows.innerHTML = state.membershipEvents.length
    ? state.membershipEvents
      .slice()
      .sort((a, b) => `${a.date}-${a.sessionNo}`.localeCompare(`${b.date}-${b.sessionNo}`))
      .map((event) => `
        <tr>
          <td>${escapeHtml(event.date)}</td>
          <td>${escapeHtml(event.courseName)}</td>
          <td>${escapeHtml(event.sessionNo)}</td>
          <td>${escapeHtml(event.studentName)}</td>
          <td>${escapeHtml(event.action)}</td>
          <td>${escapeHtml(event.note || '')}</td>
        </tr>
      `).join('')
    : emptyRow(6);
}

function renderPayroll() {
  elements.payrollRows.innerHTML = state.payrollRuns.length
    ? state.payrollRuns.map((row) => `
      <tr>
        <td>${escapeHtml(row.month)}</td>
        <td>${escapeHtml(row.teacherName)}</td>
        <td>${escapeHtml(row.courseName)}</td>
        <td class="money">${row.sessionCount}</td>
        <td class="money">${escapeHtml(row.source === 'roster_preview' && !row.fixedRate ? `分潤 ${row.sharePercent}%` : formatMoney(row.rate))}</td>
        <td class="money">${formatMoney(row.adjustment)}</td>
        <td class="money">${formatMoney(row.total)}</td>
      </tr>
    `).join('')
    : emptyRow(7);
}

function accountingSummary() {
  recomputeAllReceivables();
  const activeReceivables = (state.receivables || []).filter((row) => row.status !== 'void');
  const postedPayments = (state.paymentLedger || []).filter((row) => row.status === 'posted' && isCashPayment(row));
  const receivableTotal = activeReceivables.reduce((sum, row) => sum + parseNumber(row.amount), 0);
  const paidTotal = postedPayments.reduce((sum, row) => sum + parseNumber(row.amount), 0);
  const balanceTotal = activeReceivables.reduce((sum, row) => sum + parseNumber(row.balance), 0);
  const overdueTotal = activeReceivables
    .filter((row) => row.status === 'overdue')
    .reduce((sum, row) => sum + parseNumber(row.balance), 0);
  const currentMonth = currentMonthIso();
  const monthIncome = postedPayments.filter(p=>p.incomeAccountId!=='excess_clearing')
    .filter((row) => String(row.date || '').startsWith(currentMonth))
    .reduce((sum, row) => sum + parseNumber(row.amount), 0);
  return { activeReceivables, postedPayments, receivableTotal, paidTotal, balanceTotal, overdueTotal, monthIncome };
}

function renderMiniReport(rows) {
  if (!rows.length) return '<p class="empty">尚無資料</p>';
  return rows.map(([label, value]) => `
    <div class="mini-report-row">
      <span>${escapeHtml(label)}</span>
      <strong>${formatMoney(value)}</strong>
    </div>
  `).join('');
}

function buildAccountingReports() {
  const { activeReceivables, postedPayments } = accountingSummary();
  const income = postedPayments.filter(p=>p.incomeAccountId!=='excess_clearing').reduce((sum, payment) => sum + parseNumber(payment.amount), 0);
  const salaryExpense = (state.payrollRuns || []).reduce((sum, row) => sum + parseNumber(row.total), 0);
  const profitLoss = [
    ['學費收入', income],
    ['老師薪資費用', -salaryExpense],
    ['帳務淨額', income - salaryExpense]
  ];

  const cashByAccount = new Map();
  for (const payment of postedPayments) {
    const key = accountName(payment.assetAccountId);
    cashByAccount.set(key, (cashByAccount.get(key) || 0) + parseNumber(payment.amount));
  }
  const cashFlow = Array.from(cashByAccount.entries()).sort((a, b) => a[0].localeCompare(b[0], 'zh-Hant'));

  const today = new Date(`${todayIso()}T00:00:00`);
  const agingBuckets = new Map([
    ['未到期 / 當期', 0],
    ['逾期 1-30 天', 0],
    ['逾期 31-60 天', 0],
    ['逾期 61 天以上', 0]
  ]);
  for (const receivable of activeReceivables) {
    const balance = parseNumber(receivable.balance);
    if (balance <= 0) continue;
    const due = receivable.dueDate ? new Date(`${receivable.dueDate}T00:00:00`) : today;
    const days = Math.floor((today - due) / 86400000);
    const bucket = days <= 0 ? '未到期 / 當期' : days <= 30 ? '逾期 1-30 天' : days <= 60 ? '逾期 31-60 天' : '逾期 61 天以上';
    agingBuckets.set(bucket, (agingBuckets.get(bucket) || 0) + balance);
  }
  const aging = Array.from(agingBuckets.entries());

  const incomeByMonth = new Map();
  for (const payment of postedPayments.filter(p=>p.incomeAccountId!=='excess_clearing')) {
    const key = `${String(payment.date || '').slice(0, 7) || '未填月份'}｜${accountName(payment.incomeAccountId || 'income_tuition')}`;
    incomeByMonth.set(key, (incomeByMonth.get(key) || 0) + parseNumber(payment.amount));
  }

  return {
    profitLoss,
    cashFlow,
    aging,
    incomeByMonth: Array.from(incomeByMonth.entries()).sort((a, b) => a[0].localeCompare(b[0], 'zh-Hant'))
  };
}

function withdrawalEligibleReceivables() {
  const enrollmentById = new Map((state.manualCourseEnrollments || []).map((row) => [row.id, row]));
  return (state.receivables || [])
    .filter((receivable) => {
      if (receivable.status === 'void' || receivable.withdrawal) return false;
      if (parseNumber(receivable.amount) <= 0 && parseNumber(receivable.paidAmount) <= 0) return false;
      const enrollment = enrollmentById.get(receivable.enrollmentId);
      return !enrollment || !['archived', 'withdrawn'].includes(enrollment.status);
    })
    .sort((a, b) => `${a.studentName || ''} ${a.courseName || ''}`.localeCompare(`${b.studentName || ''} ${b.courseName || ''}`, 'zh-Hant'));
}

function withdrawalStudentKey(receivable) {
  return receivable.studentId || `name:${receivable.studentName || ''}`;
}

function syncWithdrawalFormOptions(preferredStudentId = '') {
  if (!elements.withdrawalStudent || !elements.refundReceivable) return;
  const refundable = withdrawalEligibleReceivables();
  const { studentsById } = buildStudentIndexes();
  const studentRows = Array.from(new Map(refundable.map((receivable) => {
    const key = withdrawalStudentKey(receivable);
    const student = receivable.studentId ? studentsById.get(receivable.studentId) : null;
    return [key, {
      key,
      id: receivable.studentId || '',
      name: receivable.studentName || studentName(student),
      school: studentSchool(student),
      cohort: student ? studentCohortLabel(student) : '',
      searchText: normalizedCompareText([
        receivable.studentName,
        studentSchool(student),
        student ? studentCohortLabel(student) : '',
        receivable.courseName
      ].filter(Boolean).join(' '))
    }];
  })).values()).sort((a, b) => `${a.name} ${a.school}`.localeCompare(`${b.name} ${b.school}`, 'zh-Hant'));
  const keyword = normalizedCompareText(elements.withdrawalStudentSearch?.value || '');
  const visibleStudents = studentRows.filter((row) => !keyword || row.searchText.includes(keyword));
  const currentStudentKey = elements.withdrawalStudent.value;
  const preferredKey = visibleStudents.find((row) => row.id && row.id === preferredStudentId)?.key || '';
  const selectedStudentKey = visibleStudents.some((row) => row.key === currentStudentKey)
    ? currentStudentKey
    : (preferredKey || visibleStudents[0]?.key || '');
  elements.withdrawalStudent.innerHTML = visibleStudents.length
    ? visibleStudents.map((row) => `<option value="${escapeHtml(row.key)}">${escapeHtml(row.name)}｜${escapeHtml(row.cohort || '未分年級')}｜${escapeHtml(row.school || '未填學校')}</option>`).join('')
    : '<option value="">找不到可退班的學生</option>';
  elements.withdrawalStudent.value = selectedStudentKey;
  elements.withdrawalStudent.disabled = !visibleStudents.length;

  const currentReceivableId = elements.refundReceivable.value;
  const studentReceivables = refundable.filter((row) => withdrawalStudentKey(row) === selectedStudentKey);
  elements.refundReceivable.innerHTML = studentReceivables.length
    ? studentReceivables.map((receivable) => `<option value="${escapeHtml(receivable.id)}">${escapeHtml(receivable.courseName)}｜應收 ${formatMoney(receivable.amount)}｜已收 ${formatMoney(receivable.paidAmount)}</option>`).join('')
    : '<option value="">這位學生沒有可退班課程</option>';
  elements.refundReceivable.value = studentReceivables.some((receivable) => receivable.id === currentReceivableId)
    ? currentReceivableId
    : (studentReceivables[0]?.id || '');
  elements.refundReceivable.disabled = !studentReceivables.length;
  renderRefundPreview();
}

function syncAccountingForms() {
  const openReceivables = (state.receivables || [])
    .filter((receivable) => receivable.status !== 'void' && parseNumber(receivable.balance) > 0)
    .sort((a, b) => `${a.dueDate || ''} ${a.studentName || ''}`.localeCompare(`${b.dueDate || ''} ${b.studentName || ''}`, 'zh-Hant'));
  elements.paymentReceivable.innerHTML = openReceivables.length
    ? openReceivables.map((receivable) => `
      <option value="${escapeHtml(receivable.id)}">${escapeHtml(receivable.studentName)}｜${escapeHtml(receivable.courseName)}｜未收 ${formatMoney(receivable.balance)}</option>
    `).join('')
    : '<option value="">尚無未收應收</option>';
  elements.paymentReceivable.disabled = !openReceivables.length;

  const assetAccounts = (state.accountingAccounts || []).filter((account) => ['現金', '銀行'].includes(account.type));
  elements.paymentAssetAccount.innerHTML = assetAccounts
    .map((account) => `<option value="${escapeHtml(account.id)}">${escapeHtml(account.name)}</option>`)
    .join('');
  elements.batchPaymentAssetAccount.innerHTML = elements.paymentAssetAccount.innerHTML;

  const studentsWithReceivables = Array.from(new Map((state.receivables || [])
    .filter((receivable) => receivable.status !== 'void')
    .map((receivable) => [receivable.studentId || receivable.studentName, receivable])).values())
    .sort((a, b) => String(a.studentName || '').localeCompare(String(b.studentName || ''), 'zh-Hant'));
  const selectedStudent = elements.batchPaymentStudent.value;
  elements.batchPaymentStudent.innerHTML = studentsWithReceivables.length
    ? studentsWithReceivables.map((receivable) => `<option value="${escapeHtml(receivable.studentId || receivable.studentName)}">${escapeHtml(receivable.studentName)}</option>`).join('')
    : '<option value="">尚無學生應收</option>';
  elements.batchPaymentStudent.value = studentsWithReceivables.some((receivable) => (receivable.studentId || receivable.studentName) === selectedStudent)
    ? selectedStudent
    : (studentsWithReceivables[0]?.studentId || studentsWithReceivables[0]?.studentName || '');
  elements.batchPaymentStudent.disabled = !studentsWithReceivables.length;

  syncWithdrawalFormOptions(selectedCleanStudentId || elements.cleanMovementStudent?.value || '');
  renderBatchPaymentChoices();
}

function receivablesForBatchStudent() {
  const studentKey = elements.batchPaymentStudent.value;
  if (!studentKey) return [];
  return (state.receivables || [])
    .filter((receivable) => (
      receivable.status !== 'void' &&
      (receivable.studentId === studentKey || (!receivable.studentId && receivable.studentName === studentKey))
    ))
    .sort((a, b) => String(a.courseName || '').localeCompare(String(b.courseName || ''), 'zh-Hant'));
}

function selectedBatchReceivables() {
  const selectedIds = Array.from(elements.batchPaymentReceivables.querySelectorAll('input[name="batchReceivable"]:checked'))
    .map((input) => input.value);
  return receivablesForBatchStudent().filter((receivable) => selectedIds.includes(receivable.id));
}

function distributeAmount(total, weights) {
  const roundedTotal = Math.round(parseNumber(total));
  const sum = weights.reduce((value, item) => value + Math.max(0, parseNumber(item.weight)), 0);
  if (!sum || roundedTotal === 0) return weights.map((item) => ({ ...item, amount: 0 }));
  let used = 0;
  return weights.map((item, index) => {
    const amount = index === weights.length - 1
      ? roundedTotal - used
      : Math.round(roundedTotal * (Math.max(0, parseNumber(item.weight)) / sum));
    used += amount;
    return { ...item, amount };
  });
}

function distributeAmountEven(total, items) {
  const roundedTotal = Math.round(parseNumber(total));
  if (!items.length || roundedTotal === 0) return items.map((item) => ({ ...item, amount: 0 }));
  const base = Math.trunc(roundedTotal / items.length);
  let used = 0;
  return items.map((item, index) => {
    const amount = index === items.length - 1 ? roundedTotal - used : base;
    used += amount;
    return { ...item, amount };
  });
}

function appendUniqueNotes(...parts) {
  const seen = new Set();
  return parts
    .flatMap((part) => String(part || '').split('；'))
    .map((part) => part.trim())
    .filter((part) => {
      if (!part || seen.has(part)) return false;
      seen.add(part);
      return true;
    })
    .join('；');
}

function batchPaymentPlan() {
  const receivables = selectedBatchReceivables();
  const data = Object.fromEntries(new FormData(elements.batchPaymentForm).entries());
  const packageDiscount = Math.max(0, parseNumber(data.packageDiscount));
  const voucherAmount = Math.max(0, parseNumber(data.voucherAmount));
  const paidAmount = Math.max(0, parseNumber(data.paidAmount));
  const discountInputTotal = packageDiscount + voucherAmount;
  const discountShares = discountInputTotal
    ? distributeAmountEven(discountInputTotal, receivables.map((receivable) => ({ receivable })))
    : receivables.map((receivable) => ({
      receivable,
      amount: Math.max(0, parseNumber(receivable.discountAmount) || (parseNumber(receivable.originalAmount) - parseNumber(receivable.amount)))
    }));
  const netRows = receivables.map((receivable, index) => {
    const discount = discountShares[index]?.amount || 0;
    const originalAmount = Math.max(parseNumber(receivable.originalAmount), parseNumber(receivable.amount), parseNumber(receivable.balance));
    const netAmount = Math.max(0, originalAmount - discount);
    const alreadyPaid = postedPaymentAmountForReceivable(receivable.id);
    const remaining = Math.max(0, netAmount - alreadyPaid);
    return { receivable, discount, originalAmount, netAmount, alreadyPaid, remaining };
  });
  const remainingTotal = netRows.reduce((sum, row) => sum + row.remaining, 0);
  const paidToApply = Math.min(paidAmount, remainingTotal);
  const paymentShares = distributeAmount(paidToApply, netRows.map((row) => ({ row, weight: row.remaining })));
  return {
    date: data.date || todayIso(),
    method: data.method || '轉帳',
    assetAccountId: data.assetAccountId || 'bank_main',
    installmentNote: String(data.installmentNote || '').trim(),
    packageDiscount,
    voucherAmount,
    discountInputTotal,
    paidAmount,
    unappliedAmount: Math.max(0, paidAmount - paidToApply),
    rows: netRows.map((row, index) => ({
      ...row,
      paymentAmount: Math.min(row.remaining, Math.max(0, paymentShares[index]?.amount || 0))
    }))
  };
}

function renderBatchPaymentChoices() {
  if (!elements.batchPaymentReceivables) return;
  const rows = receivablesForBatchStudent();
  elements.batchPaymentReceivables.innerHTML = rows.length
    ? rows.map((receivable) => `
      <label class="check-card">
        <input type="checkbox" name="batchReceivable" value="${escapeHtml(receivable.id)}" ${parseNumber(receivable.balance) > 0 ? 'checked' : ''}>
        <span>
          <strong>${escapeHtml(receivable.courseName)}</strong>
          應收 ${formatMoney(receivable.amount)}，已收 ${formatMoney(receivable.paidAmount)}，未收 ${formatMoney(receivable.balance)}
        </span>
      </label>
    `).join('')
    : '<p class="empty">這位學生目前沒有科目應收。</p>';
  renderBatchPaymentPreview();
}

function renderBatchPaymentPreview() {
  if (!elements.batchPaymentPreview) return;
  const plan = batchPaymentPlan();
  if (!plan.rows.length) {
    elements.batchPaymentPreview.innerHTML = '<div class="notice-line">請先選學生與本次收款科目。</div>';
    return;
  }
  const netTotal = plan.rows.reduce((sum, row) => sum + row.netAmount, 0);
  const alreadyPaidTotal = plan.rows.reduce((sum, row) => sum + row.alreadyPaid, 0);
  const remainingTotal = plan.rows.reduce((sum, row) => sum + row.remaining, 0);
  const paymentTotal = plan.rows.reduce((sum, row) => sum + row.paymentAmount, 0);
  elements.batchPaymentPreview.innerHTML = `
    <div class="notice-line">
      淨應收 ${formatMoney(netTotal)}，已收 ${formatMoney(alreadyPaidTotal)}，剩餘未收 ${formatMoney(remainingTotal)}；本次分攤收款 ${formatMoney(paymentTotal)}${paymentTotal < remainingTotal ? '，會保留未收餘額作分期/尾款。' : '。'}${plan.unappliedAmount ? ` 本次實收超過未收 ${formatMoney(plan.unappliedAmount)}，不會分配到科目。` : ''}
    </div>
    <div class="mini-list">
      ${plan.rows.map((row) => `
        <div class="mini-row">
          <strong>${escapeHtml(row.receivable.courseName)}</strong>
          <span>優惠 ${formatMoney(row.discount)}，科目淨額 ${formatMoney(row.netAmount)}</span>
          <span>本次收 ${formatMoney(row.paymentAmount)}</span>
        </div>
      `).join('')}
    </div>
    ${(plan.packageDiscount || plan.voucherAmount) ? '<p class="muted compact-note">合報優惠與抵用券採 Numbers 口徑，平均分到本次勾選的每一科。</p>' : ''}
  `;
}

function withdrawalCourseGroup(receivable) {
  const targetEnrollment = (state.manualCourseEnrollments || []).find((row) => row.id === receivable?.enrollmentId);
  const targetCourse = manualCoursesById().get(receivable?.courseId || targetEnrollment?.courseId);
  if (!receivable || !targetEnrollment || !targetCourse) {
    return {
      targetEnrollment,
      targetCourse,
      receivables: receivable ? [receivable] : [],
      remainingReceivables: [],
      packageRule: null,
      remainingRule: null
    };
  }
  const term = normalizeMasterCourseTerm(targetCourse.term || targetCourse.termLabel, targetCourse.cohort || targetCourse.sheet);
  const enrollments = (state.manualCourseEnrollments || []).filter((enrollment) => {
    if (enrollment.studentId !== receivable.studentId || ['archived', 'withdrawn'].includes(enrollment.status)) return false;
    if (!term) return enrollment.id === targetEnrollment.id;
    const course = manualCoursesById().get(enrollment.courseId);
    return normalizeMasterCourseTerm(course?.term || course?.termLabel, course?.cohort || course?.sheet) === term;
  });
  const receivables = enrollments
    .map((enrollment) => receivableForEnrollment(enrollment.id))
    .filter((row) => row && row.status !== 'void' &&
      (receivable.enrollmentPackageId ? row.enrollmentPackageId === receivable.enrollmentPackageId : !row.enrollmentPackageId));
  if (!receivables.some((row) => row.id === receivable.id)) receivables.push(receivable);
  const remainingReceivables = receivables.filter((row) => row.id !== receivable.id);
  const recordedTotal = receivables.reduce((sum, row) => sum + parseNumber(row.amount), 0);
  const hasExamCourse = receivables.some(r => examPricingCourse(manualCoursesById().get(r.courseId) || r));
  const packageRule = hasExamCourse || receivable.termPriceId ? null : matchingPackageRule(receivables.length, recordedTotal);
  const priceFamily = packageRule?.label.startsWith('新制')
    ? '新制'
    : (packageRule?.label.startsWith('舊制') ? '舊制' : '');
  let remainingRule = remainingReceivables.length === 0
    ? { label: '無剩餘科目', total: 0 }
    : packagePricingRules.find((rule) => rule.count === remainingReceivables.length && priceFamily && rule.label.startsWith(priceFamily));
  const configured=state.termPrices.filter(p=>p.term===targetCourse.term && sameCourseSet(p.courseIds,remainingReceivables.map(r=>r.courseId)));
  if (remainingReceivables.length) remainingRule = remainingWithdrawalPrice(remainingRule, configured, receivable.termPriceId);
  return { targetEnrollment, targetCourse, receivables, remainingReceivables, packageRule, remainingRule };
}

function refundPlan() {
  const data = Object.fromEntries(new FormData(elements.withdrawalRefundForm).entries());
  const receivable = receivableById(data.receivableId);
  if (!receivable) return null;
  const group = withdrawalCourseGroup(receivable);
  const totalSessions = Math.max(1, Math.round(parseNumber(data.totalSessions)) || Math.round(parseNumber(group.targetCourse?.sessionCount)) || 24);
  const manualWithdrawSessionNo = Math.max(0, Math.round(parseNumber(data.withdrawSessionNo)));
  const sessionsTakenInputProvided = String(data.sessionsTaken || '').trim() !== '';
  const manualSessionsTaken = sessionsTakenInputProvided ? Math.max(0, Math.round(parseNumber(data.sessionsTaken))) : 0;
  const sessionPlan = data.date && group.targetCourse?.id
    ? state.courseSessionPlans[payrollSessionPlanKey(`manualCourse::${group.targetCourse.id}`, String(data.date).slice(0, 7))]
    : null;
  const matchedSession = data.date
    ? (sessionPlan?.sessions || []).find((session) => normalizeIsoDate(session.date) >= normalizeIsoDate(data.date))
    : null;
  // Payroll sessionNo restarts each month. Only a term-wide ordinal may determine tuition.
  const matchedSessionNo = Math.max(0, Math.round(parseNumber(matchedSession?.termSessionNo)));
  const firstClass = group.targetEnrollment?.firstClassDate || group.targetEnrollment?.startDate;
  const laterEntry = receivable.pricingMode === 'per_session' || (firstClass && firstClass !== group.targetCourse?.firstSessionDate);
  const withdrawSessionNo = manualWithdrawSessionNo || matchedSessionNo || (sessionsTakenInputProvided && !laterEntry ? manualSessionsTaken + 1 : 0);
  const sessionsTaken = sessionsTakenInputProvided ? manualSessionsTaken : Math.max(0, withdrawSessionNo - 1);
  const listPricePerSession = Math.max(0, parseNumber(data.listPricePerSession)) || Math.round(parseNumber(group.targetCourse?.refundUnitPrice)) || 1000;
  const remainingInputProvided = String(data.remainingTuitionAmount || '').trim() !== '';
  const remainingTuition = remainingInputProvided
    ? Math.max(0, Math.round(parseNumber(data.remainingTuitionAmount)))
    : (group.remainingRule?.total ?? 0);
  const needsManualRemainingTuition = group.remainingReceivables.length > 0 && !remainingInputProvided && !group.remainingRule;
  const paidTotal = group.receivables.reduce((sum, row) => sum + parseNumber(row.paidAmount), 0);
  const calculation = calculateWithdrawalRefund({
    paidTotal,
    sessionsTaken,
    unitPrice: listPricePerSession,
    remainingTuition,
    refundAmount: String(data.refundAmount || '').trim()
  });
  const earnedAmount = calculation.attendedCharge;
  const retainedCourseRevenue = Math.min(
    Math.max(0, parseNumber(receivable.originalAmount || receivable.amount)),
    earnedAmount
  );
  const remainingAllocations = !remainingInputProvided && group.remainingRule?.allocations ? group.remainingReceivables.map(row=>({row,amount:group.remainingRule.allocations[row.courseId]})) : distributeRemainingTuition(remainingTuition, group.remainingReceivables);
  const missingDate = !data.date;
  const needsSessionCount = !sessionsTakenInputProvided && (!withdrawSessionNo || laterEntry);
  const sessionCountMismatch = !laterEntry && sessionsTakenInputProvided && manualWithdrawSessionNo > 0 && manualSessionsTaken !== manualWithdrawSessionNo - 1;
  const sessionPlanMismatch = manualWithdrawSessionNo > 0 && matchedSessionNo > 0 && manualWithdrawSessionNo !== matchedSessionNo;
  const exceedsCourseSessions = sessionsTaken > Math.min(totalSessions, receivable.billableSessions || totalSessions) || withdrawSessionNo > totalSessions + 1;
  const needsRefundMethodReview = calculation.refundAmount > 0 && data.method === '無退費';
  const accepted = data.refundStage === 'accepted';
  const invalidTracking = calculation.refundAmount>0 && (!data.receivedDate || data.receivedDate>todayIso() || (!accepted && (!data.remittedDate || data.remittedDate<data.receivedDate || data.remittedDate>todayIso())));
  const hasPendingRefund = state.refundCases.some(r=>r.studentId===receivable.studentId && r.stage!=='posted');
  const availableForRefund = parseNumber(receivable.paidAmount) + remainingAllocations.reduce(
    (sum, item) => sum + Math.max(0, parseNumber(item.row.paidAmount) - item.amount), 0);
  const exceedsPaid = calculation.refundAmount > availableForRefund;
  const canSubmit = !exceedsPaid && !invalidTracking && !hasPendingRefund && !missingDate && !needsSessionCount && !sessionCountMismatch && !sessionPlanMismatch && !exceedsCourseSessions && !needsManualRemainingTuition && !needsRefundMethodReview;
  return {
    receivable,
    ...group, accepted, exceedsPaid, invalidTracking, hasPendingRefund, receivedDate:data.receivedDate, remittedDate:data.remittedDate, reference:data.reference || '',
    date: data.date || '',
    method: data.method || '轉帳退費',
    withdrawSessionNo,
    sessionsTaken,
    sessionsTakenInputProvided,
    totalSessions,
    listPricePerSession,
    paidTotal,
    remainingTuition,
    remainingInputProvided,
    needsManualRemainingTuition,
    earnedAmount,
    retainedCourseRevenue,
    remainingAllocations,
    matchedSession,
    matchedSessionNo,
    missingDate,
    needsSessionCount,
    sessionCountMismatch,
    sessionPlanMismatch,
    exceedsCourseSessions,
    needsRefundMethodReview,
    canSubmit,
    computedRefund: calculation.computedRefund,
    refundAmount: calculation.refundAmount,
    refundOverrideProvided: calculation.refundOverrideProvided,
    refundDifference: calculation.refundDifference,
    note: String(data.note || '').trim()
  };
}

// A browser lock keeps two tabs on this device from replaying the same journal.
// The server revision excludes a second device until the atomic update completes.
function studentJournalPrefix(uid) {
  return 'bearhigh.pendingStudent.' + uid + '.';
}

async function recoverInterruptedStudentBatches() {
  const user = currentUser;
  if (!user) return;
  const prefix = studentJournalPrefix(user.uid);
  const keys = Object.keys(localStorage).filter(key => key.startsWith(prefix));
  for (const key of keys) {
    await navigator.locks.request(key, async () => {
      const journal = JSON.parse(localStorage.getItem(key));
      if (!journal || user.uid !== currentUser?.uid) return;
      const {id, token, next, records} = journal;
      const server = (await get(accountingRef('manual/operationVersions/' + id))).val();
      if (server?.token === token) {
        if (user.uid !== currentUser?.uid) throw Error('請用原帳號恢復未完成的帳務。');
        await saveCloudRecordsBatch({...records, operationVersions:[next]});
      }
      localStorage.removeItem(key);
    });
  }
}

async function enrollmentStudentId(cohort, name) {
  // The intake form already requires one record per normalized name and cohort.
  const input = JSON.stringify([cohort, name].map(normalizedCompareText));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return 'manual_student_' + [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2,'0')).join('');
}

async function commitStudentBatch(studentId, records) {
  const uid = currentUser?.uid;
  if (!uid) throw Error('請先登入高中帳務。');
  if (!navigator.locks) throw Error('請在支援帳務同步的新版 Safari 或 Chrome 開啟本頁。');
  const id = safeFirebaseKey(studentId);
  const key = studentJournalPrefix(uid) + id;
  const expected = state.operationVersions[id]?.revision || 0;
  await navigator.locks.request(key, async () => {
    if (localStorage.getItem(key)) throw Error('請重新載入，恢復上次未完成的同步。');
    const pointer = accountingRef('manual/operationVersions/' + id);
    const token = nowId('operation');
    const next = {id, revision:expected+1, completedToken:token};
    localStorage.setItem(key, JSON.stringify({id, token, next, records}));
    const lock = await runTransaction(pointer, current => {
      if (current && (current.token || current.revision !== expected)) return;
      return {id, revision:expected, token};
    }, {applyLocally:false});
    if (!lock.committed) {
      localStorage.removeItem(key);
      throw Error('此學生帳務已變更或正在同步，請重新載入後核對。');
    }
    if (uid !== currentUser?.uid) throw Error('請用原帳號恢復未完成的帳務。');
    await saveCloudRecordsBatch({...records, operationVersions:[next]});
    state.operationVersions[id] = next;
    localStorage.removeItem(key);
  });
}

function refundControlledPayment(payment) {
  return ['enrollmentReallocation','withdrawalReallocation','withdrawalRefund','excessRefund','excessDeposit'].includes(payment.source);
}

function renderRefundTracking() {
  const select=document.querySelector('#refundCase'), selected=select.value;
  const stages={accepted:'已受理，待退款',remitted:'已退款，待入帳',posted:'已入帳'};
  const rows=[...state.refundCases].sort((a,b)=>Number(a.stage==='posted')-Number(b.stage==='posted') || b.receivedDate.localeCompare(a.receivedDate));
  select.replaceChildren(...rows.map(r=>new Option([r.studentName,r.courseName,formatMoney(r.amount)+' 元',stages[r.stage]].join('｜'),r.id)));
  if (rows.some(r=>r.id===selected)) select.value=selected;
  const r=rows.find(row=>row.id===select.value);
  const form=document.querySelector('#refundTracking');
  form.elements.date.value=r?.remittedDate || '';
  form.elements.date.disabled=!r || r.stage!=='accepted';
  document.querySelector('#refundRemit').disabled=r?.stage!=='accepted';
  document.querySelector('#refundPost').disabled=r?.stage!=='remitted';
  document.querySelector('#refundStatus').textContent=r?
    ['受理 '+r.receivedDate,r.effectiveDate?'退班 '+r.effectiveDate:'保留在班',r.remittedDate?'退款 '+r.remittedDate:'',r.postedDate?'登帳 '+r.postedDate:'',r.reference].filter(Boolean).join('｜'):'目前沒有退款案件。';
}

async function advanceRefund(stage) {
  const r=state.refundCases.find(r=>r.id===document.querySelector('#refundCase').value);
  const date=document.querySelector('#refundTracking').elements.date.value;
  const status=document.querySelector('#refundStatus');
  if (!r || (stage==='remitted'?r.stage!=='accepted':r.stage!=='remitted')) return;
  if (stage==='remitted' && (!date || date<r.receivedDate || date>todayIso())) {status.textContent='請填實際退款日，核對受理日與今日日期。';return;}
  document.querySelector('#refundRemit').disabled=true;document.querySelector('#refundPost').disabled=true;
  const revised={...r,stage,...(stage==='remitted'?{remittedDate:date}:{postedDate:todayIso()})};
  const batch={refundCases:[revised]};
  if (stage==='posted') {
    const ar=receivableById(r.receivableId);
    if ((!ar && r.kind!=='standaloneExcess') || state.paymentLedger.some(p=>p.id===r.payment.id)) {renderRefundTracking();status.textContent='請重新核對原應收及退款流水。';return;}
    batch.paymentLedger=[{...r.payment,date:r.remittedDate}];
    if (ar) {
    const paid=postedPaymentAmountForReceivable(ar.id)-r.amount;
    if (paid<0) {renderRefundTracking(); status.textContent='退款超過目前該科已收，請先核對原收款。';return;}
    const balance=Math.max(0,ar.amount-paid);
    batch.receivables=[{...ar,paidAmount:paid,balance,status:balance===0?'paid':paid?'partial':'open',updatedAt:new Date().toISOString()}];
    }
  }
  try {
    await commitStudentBatch(r.studentId,batch);
    for (const [kind,rows] of Object.entries(batch)) mergeByIdIntoState(kind,rows);
    renderAll();
  } catch(error){renderRefundTracking();status.textContent='退款進度未確認：'+error.message;}
}
document.querySelector('#excessForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const form=event.currentTarget,data=Object.fromEntries(new FormData(form)),out=document.querySelector('#excessResult');
  const found=getStudents().filter(s=>studentName(s)===data.name.trim());
  if (found.length!==1) {out.textContent='請核對完整姓名；同名需先確認學生身分。';return;}
  const student=found[0],amount=Number(data.amount),reference=data.reference.trim();
  if (!Number.isSafeInteger(amount) || amount<=0 || !reference || data.depositDate>data.received || data.received>todayIso()) {out.textContent='請核對原款、受理日期、金額與來源參照。';return;}
  if (state.refundCases.some(r=>r.studentId===student.id && r.reference===reference)) {out.textContent='這筆參照已有受理紀錄，請查退款追蹤。';return;}
  const existing=state.receivables.filter(r=>r.studentId===student.id && r.status!=='void' && !r.withdrawal && postedPaymentAmountForReceivable(r.id)-r.amount>=amount);
  const linked=data.source==='ledger';
  const pending=state.refundCases.some(r=>r.studentId===student.id && r.stage!=='posted');
  if ((linked && (existing.length!==1 || pending)) || (!linked && existing.length)) {out.textContent='請先核對原款：已有溢收時需唯一對應到 App 應收，並先處理待退款案件。';return;}
  const id=nowId('excess'),ar=linked?existing[0]:null,now=new Date().toISOString();
  const base={studentId:student.id,studentName:studentName(student),courseName:ar?.courseName || '溢繳暫收',receivableId:ar?.id || '',status:'posted',assetAccountId:'bank_main',incomeAccountId:linked?'income_tuition':'excess_clearing',note:reference,createdAt:now};
  const r={id,kind:linked?'linkedExcess':'standaloneExcess',studentId:student.id,studentName:base.studentName,courseName:base.courseName,receivableId:base.receivableId,amount,reference,receivedDate:data.received,stage:'accepted',payment:{...base,id:id+'_refund',amount:-amount,method:'溢繳退回',source:'excessRefund'}};
  const batch={refundCases:[r]};
  if (!linked) batch.paymentLedger=[{...base,id:id+'_deposit',amount,date:data.depositDate,method:'轉帳',source:'excessDeposit'}];
  const btn=form.querySelector('button');btn.disabled=true;
  try {await commitStudentBatch(student.id,batch);for(const [kind,rows] of Object.entries(batch))mergeByIdIntoState(kind,rows);form.reset();renderAll();document.querySelector('#refundCase').value=id;renderRefundTracking();out.textContent='已受理，學生繼續在班。';}
  catch(error){out.textContent=error.message;}finally{btn.disabled=false;}
});
document.querySelector('#refundCase').addEventListener('change',renderRefundTracking);
document.querySelector('#refundRemit').addEventListener('click',()=>advanceRefund('remitted'));
document.querySelector('#refundPost').addEventListener('click',()=>advanceRefund('posted'));

function renderRefundPreview() {
  if (!elements.refundPreview) return;
  const form=elements.withdrawalRefundForm;
  if (!form.elements.receivedDate.value) form.elements.receivedDate.value=todayIso();
  form.elements.remittedDate.disabled=form.elements.refundStage.value==='accepted';
  const plan = refundPlan();
  const submitButton = elements.withdrawalRefundForm.querySelector('button[type="submit"]');
  if (!plan) {
    elements.refundPreview.innerHTML = '<div class="notice-line">請先選可退費科目。</div>';
    if (submitButton) submitButton.disabled = true;
    return;
  }
  if (submitButton) submitButton.disabled = !plan.canSubmit;
  const teacherText = plan.targetCourse ? quickEnrollmentTeacherText(plan.targetCourse) : '尚未連到課程主檔';
  const affectedSessionText = plan.matchedSession
    ? `${plan.matchedSession.date} 第 ${plan.matchedSession.sessionNo} 堂`
    : (plan.withdrawSessionNo ? `第 ${plan.withdrawSessionNo} 堂` : '尚未確認');
  elements.refundPreview.innerHTML = `
    <div class="withdrawal-impact-grid">
      <div><span>本學期已收</span><strong>${formatMoney(plan.paidTotal)}</strong></div>
      <div><span>退掉科目保留收入</span><strong>${formatMoney(plan.retainedCourseRevenue)}</strong></div>
      <div><span>剩餘科目重算</span><strong>${formatMoney(plan.remainingTuition)}</strong></div>
      <div><span>${plan.refundOverrideProvided ? '實際退費（人工覆寫）' : '預計退費'}</span><strong>${formatMoney(plan.refundAmount)}</strong></div>
    </div>
    <div class="withdrawal-impact-list">
      <div><strong>學生／課程</strong><span>${escapeHtml(plan.receivable.studentName)}｜${escapeHtml(plan.receivable.courseName)}</span></div>
      <div><strong>老師名單</strong><span>${escapeHtml(teacherText)}；保留歷史列並標成已退班</span></div>
      <div><strong>退班生效</strong><span>${escapeHtml(plan.date || '尚未填日期')}；${escapeHtml(affectedSessionText)}起不計老師薪資人數</span></div>
      <div><strong>已上堂數</strong><span>${formatMoney(plan.sessionsTaken)} 堂 × ${formatMoney(plan.listPricePerSession)} = ${formatMoney(plan.earnedAmount)}</span></div>
      <div><strong>帳務結果</strong><span>退班科目收入改為 ${formatMoney(plan.retainedCourseRevenue)}；${plan.refundAmount > 0 ? `${plan.accepted?'建立待退款案件':'建立已退款流水'} ${formatMoney(plan.refundAmount)} 元` : '不建立退費流水，只記退班'}</span></div>
    </div>
    ${plan.packageRule ? `<p class="muted compact-note">原合報：${escapeHtml(plan.packageRule.label)}；退班後：${escapeHtml(plan.remainingRule?.label || '需人工確認學費')}。</p>` : ''}
    ${plan.remainingAllocations.length ? `<div class="mini-list">${plan.remainingAllocations.map(({ row, amount }) => `<div class="mini-row"><strong>${escapeHtml(row.courseName || '')}</strong><span>退班後應收 ${formatMoney(amount)}</span></div>`).join('')}</div>` : ''}
    ${plan.exceedsPaid ? '<div class="notice-line warning">退款高於本退款科目與可轉分攤的已收金額，請先核對原款及剩餘科目學費。</div>' : ''}
    ${plan.invalidTracking ? '<div class="notice-line warning">請確認受理日；已退款案件需填實際退款日。</div>' : ''}
    ${plan.hasPendingRefund ? '<div class="notice-line warning">此學生已有待處理退款，請先核對退款追蹤。</div>' : ''}
    ${plan.missingDate ? '<div class="notice-line warning">請填退班生效日；這一天是第一堂不再計入老師薪資人數的日期。</div>' : ''}
    ${plan.needsSessionCount ? '<div class="notice-line warning">請依該生實際進班日與點名單，填寫退班前的「已上堂數」。</div>' : ''}
    ${plan.sessionCountMismatch ? '<div class="notice-line warning">「已上堂數」應等於「退班堂次 − 1」，請核對兩個欄位。</div>' : ''}
    ${plan.sessionPlanMismatch ? `<div class="notice-line warning">這個日期在已存堂次中對應第 ${formatMoney(plan.matchedSessionNo)} 堂，和手填的第 ${formatMoney(plan.withdrawSessionNo)} 堂不同，請核對。</div>` : ''}
    ${plan.exceedsCourseSessions ? '<div class="notice-line warning">退班堂次或已上堂數超過課程總堂數，請核對。</div>' : ''}
    ${plan.needsManualRemainingTuition ? '<div class="notice-line warning">這組可能是學測／分科特殊套餐，APP 不會猜剩餘科目學費。請先填「退班後剩餘科目學費」。</div>' : ''}
    ${plan.needsRefundMethodReview ? '<div class="notice-line warning">目前仍有退費金額，退費方式不能選「無退費」。</div>' : ''}
    ${plan.refundOverrideProvided && plan.refundDifference !== 0 ? `<div class="notice-line warning">人工退費和系統試算相差 ${formatMoney(plan.refundDifference)}，送出後會保留這個人工覆寫。</div>` : ''}
    ${plan.canSubmit ? '<div class="notice-line success">可送出：同一次操作會更新選課狀態、應收／退費、老師名單歷史、退班事件與稽核紀錄；已完成的薪資快照不會重算。</div>' : ''}
  `;
}

function renderAccounting() {
  normalizeAccountingAccounts();
  recomputeAllReceivables();
  syncAccountingForms();
  const summary = accountingSummary();
  elements.accountingSummary.innerHTML = [
    summaryCell('應收總額', summary.receivableTotal),
    summaryCell('已收款', summary.paidTotal),
    summaryCell('未收款', summary.balanceTotal),
    summaryCell('逾期未收', summary.overdueTotal),
    summaryCell('本月收入', summary.monthIncome)
  ].join('');

  elements.accountRows.innerHTML = (state.accountingAccounts || []).map((account) => `
    <tr>
      <td>${escapeHtml(account.code)}</td>
      <td><strong>${escapeHtml(account.name)}</strong></td>
      <td>${escapeHtml(account.type)}</td>
      <td>${escapeHtml(account.purpose)}</td>
    </tr>
  `).join('');

  elements.receivableRows.innerHTML = state.receivables.length
    ? state.receivables
      .slice()
      .sort((a, b) => `${a.status === 'void' ? 'z' : 'a'} ${a.dueDate || ''} ${a.studentName || ''}`.localeCompare(`${b.status === 'void' ? 'z' : 'a'} ${b.dueDate || ''} ${b.studentName || ''}`, 'zh-Hant'))
      .map((receivable) => `
        <tr class="${receivable.status === 'void' ? 'is-void' : ''}">
          <td><strong>${escapeHtml(receivable.studentName)}</strong></td>
          <td>${escapeHtml(receivable.courseName)}</td>
          <td>${escapeHtml(receivable.dueDate || '')}</td>
          <td class="money">${formatMoney(receivable.amount)}</td>
          <td class="money">${formatMoney(receivable.paidAmount)}</td>
          <td class="money">${formatMoney(receivable.balance)}</td>
          <td>${escapeHtml(receivableStatusLabel(receivable.status))}</td>
          <td>
            <select class="inline-select" data-receivable-followup="${escapeHtml(receivable.id)}" ${receivable.status === 'void' ? 'disabled' : ''}>
              ${['未追蹤', '已提醒', '待確認', '不用追'].map((status) => `<option value="${status}" ${receivable.followUpStatus === status ? 'selected' : ''}>${status}</option>`).join('')}
            </select>
          </td>
          <td>
            <button class="ghost small" type="button" data-fill-payment="${escapeHtml(receivable.id)}" ${receivable.status === 'void' || parseNumber(receivable.balance) <= 0 ? 'disabled' : ''}>收款</button>
            <button class="danger small" type="button" data-void-receivable="${escapeHtml(receivable.id)}" ${receivable.status === 'void' || parseNumber(receivable.paidAmount) > 0 ? 'disabled' : ''}>作廢</button>
          </td>
        </tr>
      `).join('')
    : emptyRow(9);

  const visiblePaymentLedger = (state.paymentLedger || []).filter(isCashPayment);
  elements.paymentLedgerRows.innerHTML = visiblePaymentLedger.length
    ? visiblePaymentLedger
      .slice()
      .sort((a, b) => `${b.date || ''} ${b.createdAt || ''}`.localeCompare(`${a.date || ''} ${a.createdAt || ''}`))
      .map((payment) => `
        <tr class="${payment.voidedAt ? 'is-void' : payment.amount < 0 ? 'is-reversal' : ''}">
          <td>${escapeHtml(payment.date || '')}</td>
          <td><strong>${escapeHtml(payment.studentName || '')}</strong></td>
          <td>${escapeHtml(payment.courseName || '')}</td>
          <td>${escapeHtml(payment.method || '')}</td>
          <td>${escapeHtml(accountName(payment.assetAccountId))}</td>
          <td class="money">${formatMoney(payment.amount)}</td>
          <td>${escapeHtml(payment.voidedAt ? '已沖銷' : payment.reversalOf ? '沖銷' : '入帳')}</td>
          <td><button class="danger small" type="button" data-void-payment="${escapeHtml(payment.id)}" ${payment.status !== 'posted' || payment.reversalOf || payment.voidedAt || refundControlledPayment(payment) ? 'disabled' : ''}>作廢收款</button></td>
        </tr>
      `).join('')
    : emptyRow(8);

  const reports = buildAccountingReports();
  elements.profitLossReport.innerHTML = renderMiniReport(reports.profitLoss);
  elements.cashFlowReport.innerHTML = renderMiniReport(reports.cashFlow);
  elements.agingReport.innerHTML = renderMiniReport(reports.aging);
  elements.incomeByMonthReport.innerHTML = renderMiniReport(reports.incomeByMonth);

  elements.auditLogRows.innerHTML = state.auditLogs.length
    ? state.auditLogs
      .slice()
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 100)
      .map((log) => `
        <tr>
          <td>${escapeHtml(log.createdAt || '')}</td>
          <td>${escapeHtml(log.user || '')}</td>
          <td>${escapeHtml(log.action || '')}</td>
          <td>${escapeHtml(`${log.entityType || ''} ${log.entityId || ''}`)}</td>
          <td>${escapeHtml(log.note || log.summary || '')}</td>
        </tr>
      `).join('')
    : emptyRow(5);
}

function renderRecords() {
  elements.payrollRecords.innerHTML = state.payrollRuns.length
    ? state.payrollRuns.slice().reverse().map((row) => `
      <article class="record-item">
        <strong>${escapeHtml(row.month)} · ${escapeHtml(row.teacherName)} · $${formatMoney(row.total)}</strong>
        <p>${escapeHtml(row.courseName)}｜${row.sessionCount} 堂｜${escapeHtml(row.note || '無備註')}</p>
      </article>
    `).join('')
    : '<div class="record-item"><p>尚無薪資草表</p></div>';
}

function renderImport() {
  const snapshot = state.importSnapshot;
  if (!snapshot) {
    elements.importStatus.textContent = '尚未載入';
    elements.importSummary.innerHTML = '<div class="record-item"><p>尚無匯入快照</p></div>';
    elements.importSheetRows.innerHTML = emptyRow(6);
    elements.importTeacherRows.innerHTML = emptyRow(5);
    elements.importPayrollBlockRows.innerHTML = emptyRow(4);
    elements.importPayrollRows.innerHTML = emptyRow(5);
    elements.importStudentRows.innerHTML = emptyRow(6);
    return;
  }

  const summary = snapshot.summary || {};
  elements.importStatus.textContent = `已載入 ${summary.studentCount || 0} 筆`;
  elements.importSummary.innerHTML = [
    ['學生列', summary.studentCount || 0],
    ['學費欄位', summary.tuitionEntryCount || 0],
    ['老師名單列', summary.teacherRosterRowCount || 0],
    ['薪資列', summary.teacherPayrollRowCount || 0],
    ['學生分頁', summary.studentSheetCount || 0],
    ['老師分頁', summary.teacherSheetCount || 0]
  ].map(([label, value]) => `
    <div class="summary-cell">
      <strong>${formatMoney(value)}</strong>
      <span>${escapeHtml(label)}</span>
    </div>
  `).join('');

  elements.importSheetRows.innerHTML = (summary.sheets || []).length
    ? summary.sheets.map((sheet) => `
      <tr>
        <td>${escapeHtml(sheet.sheet)}</td>
        <td class="money">${formatMoney(sheet.studentCount)}</td>
        <td class="money">${formatMoney(sheet.selectedCourseCount)}</td>
        <td class="money">${formatMoney(sheet.tuitionEntryCount)}</td>
        <td class="money">${formatMoney(sheet.rowsWithTuitionEntries)}</td>
        <td>${escapeHtml(Object.entries(sheet.tuitionEntryKinds || {}).map(([key, value]) => `${key}:${value}`).join('、'))}</td>
      </tr>
    `).join('')
    : emptyRow(6);

  elements.importTeacherRows.innerHTML = (summary.teacherSheets || []).length
    ? summary.teacherSheets.map((sheet) => `
      <tr>
        <td>${escapeHtml(sheet.sheet)}</td>
        <td class="money">${formatMoney(sheet.rosterBlockCount)}</td>
        <td class="money">${formatMoney(sheet.rosterRowCount)}</td>
        <td class="money">${formatMoney(sheet.payrollBlockCount)}</td>
        <td class="money">${formatMoney(sheet.payrollRowCount)}</td>
      </tr>
    `).join('')
    : emptyRow(5);

  const payrollBlocks = (snapshot.teacherSheets || []).flatMap((sheet) => sheet.payrollBlocks || []);
  elements.importPayrollBlockRows.innerHTML = payrollBlocks.length
    ? payrollBlocks.slice(0, 120).map((block) => `
      <tr>
        <td>${escapeHtml(block.sheet)}</td>
        <td>${escapeHtml(block.title)}</td>
        <td>${escapeHtml(block.startColumn)}</td>
        <td class="money">${formatMoney(block.rowCount)}</td>
      </tr>
    `).join('')
    : emptyRow(4);

  const payrollQuery = elements.importPayrollSearch.value.trim().toLowerCase();
  const payrollDetailRows = payrollBlocks.flatMap((block) => (block.rows || []).map((row) => {
    const values = (row.cells || []).map((cell) => `${cell.column}:${cell.value}`).join(' / ');
    const summaryText = (row.cells || []).map((cell) => cell.value).filter(Boolean).slice(0, 4).join(' / ');
    return {
      sheet: block.sheet,
      title: block.title,
      row: row.row,
      summary: summaryText,
      values,
      searchText: [block.sheet, block.title, row.row, summaryText, values].filter(Boolean).join(' ').toLowerCase()
    };
  })).filter((row) => !payrollQuery || row.searchText.includes(payrollQuery));

  elements.importPayrollRows.innerHTML = payrollDetailRows.length
    ? payrollDetailRows.slice(0, 160).map((row) => `
      <tr>
        <td>${escapeHtml(row.sheet)}</td>
        <td>${escapeHtml(row.title)}</td>
        <td class="money">${escapeHtml(row.row)}</td>
        <td>${escapeHtml(row.summary)}</td>
        <td>${escapeHtml(row.values)}</td>
      </tr>
    `).join('')
    : emptyRow(5);

  if (payrollDetailRows.length > 160) {
    elements.importPayrollRows.insertAdjacentHTML('beforeend', `
      <tr><td colspan="5" class="empty">另有 ${formatMoney(payrollDetailRows.length - 160)} 筆，請縮小薪資搜尋條件。</td></tr>
    `);
  }

  const tuitionByStudent = new Map();
  for (const entry of snapshot.tuitionEntries || []) {
    const entries = tuitionByStudent.get(entry.studentId) || [];
    entries.push(entry);
    tuitionByStudent.set(entry.studentId, entries);
  }

  const query = elements.importStudentSearch.value.trim().toLowerCase();
  const students = (snapshot.students || []).filter((student) => {
    if (!query) return true;
    return studentSearchText(student, tuitionByStudent.get(student.id) || []).includes(query);
  }).slice(0, 80);

  elements.importStudentRows.innerHTML = students.length
    ? students.map((student) => {
      const profile = student.profile || {};
      return `
        <tr>
          <td>${escapeHtml(profile.name || '')}</td>
          <td>${escapeHtml(student.sheet)}</td>
          <td class="money">${student.row}</td>
          <td>${escapeHtml(profile.highSchool || profile.juniorHigh || '')}</td>
          <td class="money">${formatMoney((student.selectedCourses || []).length)}</td>
          <td class="money">${formatMoney((tuitionByStudent.get(student.id) || []).length)}</td>
        </tr>
      `;
    }).join('')
    : emptyRow(6);
}

function renderAll() {
  renderTermPrices();
  renderRefundTracking();
  renderCleanStudentLedger();
  renderCleanTeacherLedger();
  renderCleanMovementLedger();
  if (elements.cleanPayrollRows.closest('.panel').classList.contains('is-active')) renderCleanPayrollLedger();
  renderAllocationPreview();
  renderEvents();
  renderPayroll();
  renderPayrollPreview();
  renderPayrollSettlement();
  renderPayrollSettlementArchive();
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  renderMonthlyWorkflow();
  renderAccounting();
  renderRecords();
  renderManualCourses();
  renderMasterCourses();
  renderMasterTeachers();
  renderMasterImportPreview();
  renderManualImportCompare();
  renderStudentCenter();
  renderStudentMatrix();
  renderStudentOverviews();
  renderClassRoster();
  renderImport();
  saveState();
}

function setActiveTab(tabName) {
  document.querySelector('[data-panel="payroll"]').classList.remove('single-class-review');
  document.querySelector('#reviewDateEditor').open = tabName === 'payroll';
  if (tabName === 'teacher-payroll-ledger') renderCleanPayrollLedger();
  elements.tabs.forEach((tab) => tab.classList.toggle('is-active', tab.dataset.tab === tabName));
  elements.panels.forEach((panel) => panel.classList.toggle('is-active', panel.dataset.panel === tabName));
  const primaryTabs = new Set(['monthly-workflow', 'student-ledger', 'teacher-course-ledger', 'teacher-payroll-ledger']);
  elements.toolsMenu?.classList.toggle('has-active', !primaryTabs.has(tabName));
  if (elements.toolsMenu) elements.toolsMenu.open = false;
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function filenameSafe(value) {
  return String(value || '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '')
    .slice(0, 60) || 'export';
}

function toCsv(rows) {
  return rows.map((row) => row.map((cell) => {
    const text = String(cell ?? '');
    const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  }).join(',')).join('\n');
}

elements.tabs.forEach((tab) => {
  tab.addEventListener('click', () => setActiveTab(tab.dataset.tab));
});

elements.workbenchOpenStudent?.addEventListener('click', () => {
  setActiveTab('student-ledger');
});

elements.workbenchOpenAccounting?.addEventListener('click', () => {
  const studentId = selectedCleanStudentId || elements.cleanStudentSelect?.value;
  if (studentId) fillStudentIntoForms(studentId);
  setActiveTab('accounting');
});

elements.monthlyWorkflowMonth.addEventListener('change', () => {
  syncPayrollMonthFields(elements.monthlyWorkflowMonth.value || currentMonthIso());
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  renderCleanPayrollLedger();
  renderMonthlyWorkflow();
});

elements.monthlyWorkflowBuildSettlement.addEventListener('click', () => {
  syncPayrollMonthFields(selectedMonthlyWorkflowMonth());
  payrollSettlement = buildPayrollSettlementData();
  renderPayrollSettlement();
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  renderCleanPayrollLedger();
  renderMonthlyWorkflow();
});

elements.monthlyWorkflowBuildFromImport.addEventListener('click', () => {
  syncPayrollMonthFields(selectedMonthlyWorkflowMonth());
  payrollSettlement = buildPayrollSettlementFromImportedPayroll();
  if (payrollSettlement.teachers.length) {
    setCloudStatus(`已從 Numbers 薪資表建立 ${payrollSettlement.month} 月結`);
  } else {
    setCloudStatus('匯入快照中找不到這個月份的 Numbers 薪資表');
  }
  renderPayrollSettlement();
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  renderCleanPayrollLedger();
  renderMonthlyWorkflow();
});

elements.monthlyWorkflowPrintSettlement.addEventListener('click', () => {
  syncPayrollMonthFields(selectedMonthlyWorkflowMonth());
  elements.printPayrollSettlement.click();
});

elements.monthlyWorkflowSaveSettlement.addEventListener('click', () => {
  syncPayrollMonthFields(selectedMonthlyWorkflowMonth());
  elements.savePayrollSettlement.click();
});

elements.monthlyWorkflowOpenPayroll.addEventListener('click', () => {
  syncPayrollMonthFields(selectedMonthlyWorkflowMonth());
  setActiveTab('payroll');
  document.querySelector('[data-panel="payroll"]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
});

elements.monthlyWorkflowOpenMovement.addEventListener('click', () => {
  setActiveTab('movement-ledger');
});

elements.monthlyWorkflowCourseRows.addEventListener('click', (event) => {
  const target = event.target.closest('[data-monthly-open-payroll-block]');
  if (!target) return;
  syncPayrollMonthFields(selectedMonthlyWorkflowMonth());
  setActiveTab('payroll');
  openPayrollRosterBlock(target.dataset.monthlyOpenPayrollBlock);
});

[
  elements.cleanStudentGradeFilter,
  elements.cleanStudentSearch
].forEach((element) => {
  const refreshStudents = () => {
    selectedCleanStudentId = '';
    cleanStudentSelectionTouched = false;
    if (elements.cleanStudentTermFilter) elements.cleanStudentTermFilter.value = '';
    if (elements.cleanStudentCourseFilter) elements.cleanStudentCourseFilter.value = '';
    renderCleanStudentLedger();
  };
  element?.addEventListener('input', refreshStudents);
  element?.addEventListener('change', refreshStudents);
});

[
  elements.cleanStudentTermFilter
].forEach((element) => {
  const refreshCourses = () => {
    if (elements.cleanStudentCourseFilter) elements.cleanStudentCourseFilter.value = '';
    renderCleanStudentLedger();
  };
  element?.addEventListener('input', refreshCourses);
  element?.addEventListener('change', refreshCourses);
});

elements.cleanStudentCourseFilter?.addEventListener('input', renderCleanStudentLedger);
elements.cleanStudentCourseFilter?.addEventListener('change', renderCleanStudentLedger);

elements.cleanStudentSelect?.addEventListener('change', () => {
  selectedCleanStudentId = elements.cleanStudentSelect.value;
  cleanStudentSelectionTouched = true;
  renderCleanStudentLedger();
});

elements.cleanStudentForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const record = cleanStudentRecordFromForm();
  if (!studentName(record)) return;
  const before = getAllStudents().find((student) => student.id === record.id) || null;
  mergeByIdIntoState('manualStudents', [record]);
  selectedCleanStudentId = record.id;
  renderAll();
  await recordAudit('student', record.id, before ? 'update' : 'create', before, record, '學生資料表儲存學生');
  try {
    await saveCloudRecord('manualStudents', record);
  } catch (error) {
    setCloudStatus(`學生雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.cleanStudentNew?.addEventListener('click', () => {
  selectedCleanStudentId = '';
  elements.cleanStudentForm?.reset();
  syncCleanStudentForm(null);
});

elements.cleanStudentArchive?.addEventListener('click', async () => {
  const id = elements.cleanStudentForm?.elements.id.value || selectedCleanStudentId;
  const existing = id ? getAllStudents().find((student) => student.id === id) : null;
  if (!existing) return;
  const before = { ...existing, profile: { ...(existing.profile || {}) } };
  const record = {
    ...existing,
    archived: true,
    updatedAt: new Date().toISOString()
  };
  mergeByIdIntoState('manualStudents', [record]);
  selectedCleanStudentId = '';
  renderAll();
  await recordAudit('student', record.id, 'archive', before, record, '學生資料表封存學生');
  try {
    await saveCloudRecord('manualStudents', record);
  } catch (error) {
    setCloudStatus(`學生封存雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.cleanStudentDetail?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-clean-fill-student]');
  if (!button) return;
  selectedCleanStudentId = button.dataset.cleanFillStudent;
  renderCleanMovementLedger();
  setActiveTab('movement-ledger');
});

document.querySelector('#cleanStudentOpenMovement')?.addEventListener('click', () => {
  selectedCleanStudentId = selectedCleanStudentId || elements.cleanStudentSelect?.value || '';
  renderCleanMovementLedger();
  setActiveTab('movement-ledger');
});

document.querySelector('#cleanStudentOpenAccounting')?.addEventListener('click', () => {
  const studentId = selectedCleanStudentId || elements.cleanStudentSelect?.value;
  if (studentId) fillStudentIntoForms(studentId);
  setActiveTab('accounting');
});

[
  elements.cleanTeacherTermFilter,
  elements.cleanTeacherSearch
].forEach((element) => {
  element?.addEventListener('input', renderCleanTeacherLedger);
  element?.addEventListener('change', renderCleanTeacherLedger);
});

elements.cleanTeacherSelect?.addEventListener('change', () => {
  selectedMasterTeacherId = elements.cleanTeacherSelect.value;
  selectedCleanTeacherCourseId = '';
  renderCleanTeacherLedger();
});

elements.cleanTeacherForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const record = cleanTeacherRecordFromForm();
  if (!record.name) return;
  const before = cleanTeacherById(record.id);
  mergeByIdIntoState('manualTeachers', [record]);
  selectedMasterTeacherId = record.id;
  renderAll();
  await recordAudit('teacher', record.id, before ? 'update' : 'create', before, record, '老師課程表儲存老師');
  try {
    await saveCloudRecord('manualTeachers', record);
  } catch (error) {
    setCloudStatus(`老師雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.cleanTeacherNew?.addEventListener('click', () => {
  selectedMasterTeacherId = '';
  selectedCleanTeacherCourseId = '';
  elements.cleanTeacherForm?.reset();
  syncCleanTeacherForm(null);
});

elements.cleanTeacherArchive?.addEventListener('click', async () => {
  const form = elements.cleanTeacherForm;
  const id = form?.elements.id.value || selectedMasterTeacherId;
  const existing = id ? cleanTeacherById(id) : null;
  if (!existing?.name) return;
  const before = { ...existing };
  const record = {
    ...existing,
    id: String(existing.id || '').startsWith('manual_teacher') ? existing.id : stableMasterId('manual_teacher', [existing.name]),
    archived: true,
    updatedAt: new Date().toISOString()
  };
  mergeByIdIntoState('manualTeachers', [record]);
  selectedMasterTeacherId = '';
  selectedCleanTeacherCourseId = '';
  renderAll();
  await recordAudit('teacher', record.id, 'archive', before, record, '老師課程表封存老師');
  try {
    await saveCloudRecord('manualTeachers', record);
  } catch (error) {
    setCloudStatus(`老師封存雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.cleanTeacherCourseRows?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-clean-view-teacher-course]');
  if (!button) return;
  selectedCleanTeacherCourseId = button.dataset.cleanViewTeacherCourse;
  renderCleanTeacherLedger();
});

elements.cleanMovementStudent?.addEventListener('change', () => {
  selectedCleanStudentId = elements.cleanMovementStudent.value || '';
  syncWithdrawalFormOptions(selectedCleanStudentId);
  renderCleanMovementLedger();
});

elements.classTransferStudent?.addEventListener('change', () => syncClassTransferFormOptions());
elements.classTransferFromCourse?.addEventListener('change', () => syncClassTransferFormOptions());

elements.classTransferForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.classTransferForm).entries());
  const student = buildStudentIndexes().studentsById.get(data.studentId);
  const coursesById = manualCoursesById();
  const fromCourse = coursesById.get(data.fromCourseId);
  const toCourse = coursesById.get(data.toCourseId);
  const validationErrors = validateClassTransfer({
    ...data,
    fromCourse,
    toCourse
  });
  if (!student || validationErrors.length) {
    elements.classTransferSummary.innerHTML = `<div class="notice-line warning">${escapeHtml((!student ? ['請選學生。'] : []).concat(validationErrors).join(' '))}</div>`;
    return;
  }

  const built = buildClassTransferRecords({
    ...data,
    id: nowId('class_transfer'),
    studentId: student.id,
    studentName: studentName(student),
    fromCourse,
    toCourse
  });
  if (built.errors.length) {
    elements.classTransferSummary.innerHTML = `<div class="notice-line warning">${escapeHtml(built.errors.join(' '))}</div>`;
    return;
  }
  const audit = {
    id: nowId('audit'),
    createdAt: new Date().toISOString(),
    user: auditUser(),
    entityType: 'classTransfer',
    entityId: built.transfer.id,
    action: 'create',
    before: null,
    after: built.transfer,
    note: '同科換班：不改學費與合報，只同步兩班名單與計薪人數',
    summary: '新增換班事件'
  };
  state.classTransfers.push(built.transfer);
  state.membershipEvents.push(...built.membershipEvents);
  state.auditLogs.push(audit);
  if (state.auditLogs.length > 300) state.auditLogs = state.auditLogs.slice(-300);
  elements.classTransferForm.reset();
  renderAll();
  elements.classTransferSummary.innerHTML = `<div class="notice-line">已記錄 ${escapeHtml(studentName(student))}：${escapeHtml(fromCourse.courseName)} → ${escapeHtml(toCourse.courseName)}；學費不變。</div>`;
  try {
    await saveCloudRecordsBatch({
      classTransfers: [built.transfer],
      membershipEvents: built.membershipEvents,
      auditLogs: [audit]
    });
  } catch (error) {
    setCloudStatus(`換班雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.quickEnrollmentStudent?.addEventListener('change', () => {
  fillQuickEnrollmentStudent(elements.quickEnrollmentStudent.value);
  syncQuickEnrollmentFormOptions(getStudents(), { preserveCourses: false });
});

elements.quickEnrollmentStudentSearch?.addEventListener('input', () => syncQuickEnrollmentStudentOptions());

elements.quickEnrollmentCohort?.addEventListener('change', () => syncQuickEnrollmentFormOptions(getStudents(), { preserveCourses: false }));

elements.quickEnrollmentCourses?.addEventListener('change', (event) => {
  if (event.target.matches('input[name="courseIds"]')) {
    event.target.closest('.quick-enrollment-course-card')?.classList.toggle('is-selected', event.target.checked);
    if (elements.quickEnrollmentPricingMode?.value === 'general_current') {
      applyQuickEnrollmentGeneralPackage();
      return;
    }
  }
  renderQuickEnrollmentPreview();
});

elements.quickEnrollmentCourses?.addEventListener('input', renderQuickEnrollmentPreview);

elements.quickEnrollmentPricingMode?.addEventListener('change', () => {
  if (elements.quickEnrollmentPricingMode.value === 'general_current') applyQuickEnrollmentGeneralPackage();
  else renderQuickEnrollmentPreview();
});

elements.quickEnrollmentApplyPackage?.addEventListener('click', () => {
  elements.quickEnrollmentPricingMode.value = 'general_current';
  applyQuickEnrollmentGeneralPackage();
});

elements.quickEnrollmentForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (elements.quickEnrollmentForm.dataset.saving) return;
  const data = Object.fromEntries(new FormData(elements.quickEnrollmentForm).entries());
  const inputRows=quickEnrollmentCourseRowsFromForm();
  const plan=renderPackageImpact(inputRows);
  if (!plan) return;
  const validation=validateQuickEnrollmentCourseRows(inputRows);
  if (validation.errors.length) {
    elements.quickEnrollmentSummary.innerHTML = `<div class="notice-line warning">${validation.errors.map(escapeHtml).join('<br>')}</div>`;
    return;
  }
  const courses = manualCoursesById();
  const selectedCourses = validation.rows.map((row) => ({ ...row, course: courses.get(row.courseId) })).filter((row) => row.course);
  if (selectedCourses.length !== validation.rows.length) {
    elements.quickEnrollmentSummary.innerHTML = '<div class="notice-line warning">有課程主檔已不存在，請重新勾選科目。</div>';
    return;
  }
  if (data.pricingMode === 'general_current' && selectedCourses.length > 4) {
    elements.quickEnrollmentSummary.innerHTML = '<div class="notice-line warning">一般合報目前只確認到四科；五科以上請改用「特殊套餐／逐科人工確認」。</div>';
    return;
  }

  const now = new Date().toISOString();
  let student = data.studentId ? buildStudentIndexes().studentsById.get(data.studentId) : null;
  const recordsByKind = {};
  if (student) {
    const duplicateCourses = selectedCourses.filter(({ course }) => (state.manualCourseEnrollments || []).some((row) => (
      row.studentId === student.id && row.courseId === course.id && !['archived', 'withdrawn'].includes(row.status)
    )));
    if (duplicateCourses.length) {
      elements.quickEnrollmentSummary.innerHTML = `<div class="notice-line warning">${escapeHtml(studentName(student))} 已在 ${duplicateCourses.map((row) => escapeHtml(row.course.courseName)).join('、')} 名單中；本次未寫入任何科目，請重新勾選。</div>`;
      return;
    }
  }
  if (!student) {
    const duplicate = getStudents().find((row) => (
      normalizedCompareText(studentName(row)) === normalizedCompareText(data.studentName) &&
      normalizedCompareText(row.sheet) === normalizedCompareText(data.cohort)
    ));
    if (duplicate) {
      elements.quickEnrollmentSummary.innerHTML = `<div class="notice-line warning">已有同名、同年級學生：${escapeHtml(studentName(duplicate))}。請先在「已有學生」選取，避免重複建檔。</div>`;
      return;
    }
    student = {
      id: await enrollmentStudentId(data.cohort, data.studentName),
      source: 'manual',
      createdAt: now,
      updatedAt: now,
      sheet: String(data.cohort || '').trim(),
      row: '網頁新增',
      selectedCourses: [],
      profile: {
        name: String(data.studentName || '').trim(),
        highSchool: String(data.highSchool || '').trim(),
        grade: String(data.grade || '').trim(),
        motherPhone: String(data.parentPhone || '').trim(),
        note: String(data.note || '').trim()
      }
    };
    if (!student.profile.name) return;
    recordsByKind.manualStudents = [student];
  } else {
    student = {
      ...student,
      updatedAt: now,
      sheet: String(data.cohort || student.sheet || '').trim(),
      profile: {
        ...(student.profile || {}),
        name: String(data.studentName || studentName(student)).trim(),
        highSchool: String(data.highSchool || student.profile?.highSchool || '').trim(),
        grade: String(data.grade || student.profile?.grade || '').trim(),
        motherPhone: String(data.parentPhone || student.profile?.motherPhone || '').trim()
      }
    };
    recordsByKind.manualStudents = [student];
  }

  const packageNote = plan.rule?.label || (data.pricingMode === 'general_current' && selectedCourses.length > 1
    ? `一般合報 ${selectedCourses.length} 科`
    : data.pricingMode === 'manual' ? '逐科人工確認' : '');
  const enrollments = [];
  const receivables = [];
  const membershipEvents = [];
  const payments = [];
  const audits = [];
  for (const row of selectedCourses) {
    const { course, tuitionAmount, firstClassDate } = row;
    const enrollmentId = `manual_enrollment_${safeFirebaseKey(course.id)}_${safeFirebaseKey(student.id)}_${Date.now()}`;
    const independentPrice = data.pricingMode === 'per_session' || examPricingCourse(course);
    const originalAmount = independentPrice ? tuitionAmount : Math.max(tuitionAmount, Math.round(parseNumber(course.defaultTuition)) || 21600);
    const note = [packageNote, data.note].filter(Boolean).join('；');
    const enrollment = {
      id: enrollmentId, source: 'dailyEnrollment', createdAt: now, updatedAt: now,
      courseId: course.id, courseName: course.courseName, studentId: student.id, studentName: studentName(student),
      tuitionAmount, originalAmount, startDate: firstClassDate, firstClassDate,
      dueDate: data.paymentDate || firstClassDate, paymentDate: data.paymentDate || '', status: 'active', note
    };
    const receivable = {
      id: receivableIdForEnrollment(enrollment.id), source: 'dailyEnrollment', sourceEnrollmentId: enrollment.id, enrollmentId: enrollment.id,
      studentId: student.id, studentName: studentName(student), courseId: course.id, courseName: course.courseName,
      accountId: 'ar_tuition', incomeAccountId: 'income_tuition', originalAmount,
      discountAmount: Math.max(0, originalAmount - tuitionAmount), amount: tuitionAmount, paidAmount: 0, balance: tuitionAmount,
      issuedDate: firstClassDate, dueDate: data.paymentDate || firstClassDate,
      followUpStatus: data.paymentDate ? '已繳費' : '未追蹤', status: data.paymentDate ? 'paid' : 'open', note, createdAt: now, updatedAt: now
    };
    const membershipEvent = {
      id: nowId('event'), source: 'dailyEnrollment', createdAt: now, updatedAt: now,
      courseId: course.id, rosterKey: `manualCourse::${course.id}`, courseName: course.courseName,
      month: firstClassDate.slice(0, 7), date: firstClassDate, sessionNo: '',
      studentName: studentName(student), studentId: student.id, action: '加入', note: ['新生／加科入班', note].filter(Boolean).join('；')
    };
    const cash=plan.money.rows.find(item=>item.courseId===course.id).cash;
    const payment = cash > 0 ? {
      id: paymentIdForEnrollment(enrollment.id), receivableId: receivable.id, source: 'dailyEnrollmentInitial', sourceEnrollmentId: enrollment.id,
      studentId: student.id, studentName: studentName(student), courseName: course.courseName,
      date: data.paymentDate, amount: cash, method: data.paymentMethod || '轉帳',
      assetAccountId: data.paymentMethod === '現金' ? 'cash_on_hand' : 'bank_main', incomeAccountId: 'income_tuition',
      note: ['入班同步收款', note].filter(Boolean).join('；'), status: 'posted', createdAt: now, updatedAt: now
    } : null;
    const audit = {
      id: nowId('audit'), entityType: 'dailyEnrollment', entityId: enrollment.id, action: 'create',
      summary: `入班 ${course.courseName}，${firstClassDate} 起計人數`, studentId: student.id, createdAt: now, user: auditUser()
    };
    if (data.pricingMode === 'per_session') {
      for (const target of [enrollment, receivable]) Object.assign(target, {billableSessions: row.billableSessions, entryUnitPrice: row.entryUnitPrice});
    }
    enrollments.push(enrollment);
    receivables.push(receivable);
    membershipEvents.push(membershipEvent);
    audits.push(audit);
    if (payment) payments.push(payment);
  }

  const packageId = nowId('package');
  const packageFields = {enrollmentPackageId:packageId, termPriceId:plan.rule?.id || '', pricingMode:data.pricingMode};
  for (const row of receivables) Object.assign(row,packageFields, ['per_session','manual'].includes(data.pricingMode) ? {enrollmentPackageId:row.enrollmentId} : {});
  const accounts=new Map(receivables.map(r=>[r.courseId,r]));
  for (const original of plan.prior) {
    const target=plan.targets.get(original.courseId);
    const revised={...original,...packageFields,amount:target,discountAmount:Math.max(0,parseNumber(original.originalAmount || original.amount)-target),updatedAt:now};
    accounts.set(revised.courseId,revised);receivables.push(revised);
    const old=state.manualCourseEnrollments.find(e=>e.id===original.enrollmentId);
    if (old) enrollments.push({...old,tuitionAmount:target,updatedAt:now});
    const oldCash=plan.money.rows.find(r=>r.courseId===revised.courseId).cash;
    if (oldCash) payments.push({id:nowId('payment'),receivableId:revised.id,studentId:student.id,studentName:studentName(student),courseName:revised.courseName,date:data.paymentDate,amount:oldCash,method:data.paymentMethod,assetAccountId:data.paymentMethod==='現金'?'cash_on_hand':'bank_main',incomeAccountId:'income_tuition',source:'enrollmentBalance',status:'posted',createdAt:now});
  }
  for (const transfer of plan.money.transfers) {
    for (const [courseId,amount] of [[transfer.from,-transfer.amount],[transfer.to,transfer.amount]]) {
      const r=accounts.get(courseId);
      payments.push({id:nowId('allocation'),receivableId:r.id,studentId:student.id,studentName:studentName(student),courseName:r.courseName,
        date:data.paymentDate || selectedCourses[0].firstClassDate,amount,method:'加科合報內部重分攤',assetAccountId:'ar_tuition',incomeAccountId:'income_tuition',source:'enrollmentReallocation',status:'posted',createdAt:now});
    }
  }
  for (const r of receivables) {
    const line=plan.money.rows.find(row=>row.courseId===r.courseId);
    r.paidAmount=line.paid;r.balance=r.amount-line.paid;r.status=r.balance===0?'paid':line.paid?'partial':'open';
  }
  Object.assign(recordsByKind,{manualCourseEnrollments:enrollments,receivables,membershipEvents,auditLogs:audits,paymentLedger:payments});
  const button=elements.quickEnrollmentForm.querySelector('[type=submit]');button.disabled=true;
  elements.quickEnrollmentForm.dataset.saving = 'true';
  try {await commitStudentBatch(student.id, recordsByKind);}
  catch(error){elements.quickEnrollmentSummary.textContent='入班未確認：'+error.message;button.disabled=false;return;}
  finally { delete elements.quickEnrollmentForm.dataset.saving; }
  for (const [kind,rows] of Object.entries(recordsByKind)) mergeByIdIntoState(kind,rows);
  selectedCleanStudentId = student.id;
  const successText = `${studentName(student)} 已一次加入 ${selectedCourses.length} 科（${selectedCourses.map((row) => row.course.courseName).join('、')}），各科已同步老師名單與計薪起算日${data.paymentDate ? `；${data.paymentDate} 已記總收款 ${formatMoney(plan.money.due)}` : ''}。`;
  el('enrollmentSourceBill').replaceChildren();
  elements.quickEnrollmentForm.reset();
  renderAll();
  elements.quickEnrollmentSummary.innerHTML = `<div class="notice-line success">${escapeHtml(successText)}</div>`;
});

elements.cleanMovementForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.cleanMovementForm).entries());
  const student = buildStudentIndexes().studentsById.get(data.studentId);
  if (!student || !data.courseId || !data.date) return;
  const selectedOption = elements.cleanMovementCourse.selectedOptions[0];
  const masterCourseId = selectedOption?.dataset.courseId || '';
  const enrollmentId = selectedOption?.dataset.enrollmentId || '';
  const enrollment = enrollmentId
    ? state.manualCourseEnrollments.find((row) => row.id === enrollmentId)
    : null;
  const now = new Date().toISOString();
  const membershipEvent = {
    id: nowId('event'),
    createdAt: now,
    updatedAt: now,
    source: 'dailyMovement',
    courseId: masterCourseId,
    rosterKey: masterCourseId ? `manualCourse::${masterCourseId}` : '',
    courseName: data.courseId,
    month: String(data.date).slice(0, 7),
    date: data.date,
    sessionNo: String(data.sessionNo || ''),
    studentName: studentName(student),
    studentId: student.id,
    action: data.action || '加入',
    note: [data.eventType, data.note].filter(Boolean).join('；')
  };
  state.membershipEvents.push(membershipEvent);
  const recordsByKind = { membershipEvents: [membershipEvent] };
  if (enrollment) {
    enrollment.updatedAt = now;
    if (membershipEvent.action === '退出') {
      enrollment.status = 'withdrawn';
      enrollment.endDate = data.date;
    } else {
      enrollment.status = 'active';
      enrollment.startDate = data.date;
      enrollment.firstClassDate ||= data.date;
      enrollment.endDate = '';
    }
    recordsByKind.manualCourseEnrollments = [enrollment];
  }
  selectedCleanStudentId = student.id;
  elements.cleanMovementForm.reset();
  renderAll();
  try {
    await saveCloudRecordsBatch(recordsByKind);
  } catch (error) {
    setCloudStatus(`進退班雲端寫入失敗：${error.code || error.message}`);
  }
});

document.querySelector('#openLegacyAccounting')?.addEventListener('click', () => {
  const studentId = elements.cleanMovementStudent?.value || selectedCleanStudentId;
  if (studentId) fillStudentIntoForms(studentId);
  setActiveTab('accounting');
});

document.querySelector('#movementBackToStudent')?.addEventListener('click', () => {
  setActiveTab('student-ledger');
});

document.querySelector('#openLegacyPayroll')?.addEventListener('click', () => {
  setActiveTab('payroll');
});

function refreshLedgerMonth() {
  const month = elements.cleanPayrollMonth.value;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month === elements.payrollSettlementMonth.value) return;
  syncPayrollMonthFields(month);
  renderCleanPayrollLedger();
  renderMonthlyWorkflow();
}
elements.cleanPayrollMonth.addEventListener('input', refreshLedgerMonth);
elements.cleanPayrollMonth.addEventListener('change', () => {
  if (!elements.cleanPayrollMonth.value) elements.cleanPayrollMonth.value = currentMonthIso();
  refreshLedgerMonth();
});
elements.cleanPayrollTeacher.addEventListener('change', () => {
  renderCleanPayrollLedger();
  if (elements.cleanPayrollTeacher.value) elements.cleanPayrollRows.querySelector('[data-pending="true"]')?.click();
});

elements.cleanPayrollRows.addEventListener('click', (event) => {
  const button = event.target.closest('[data-review-ledger-class]');
  if (!button) return;
  const teacher = button.closest('tr').cells[0].textContent.trim();
  elements.cleanPayrollTeacher.value = teacher;
  const classes = [...elements.cleanPayrollRows.querySelectorAll('[data-review-ledger-class]')]
    .filter((item) => item.closest('tr').cells[0].textContent.trim() === teacher);
  const remaining = classes.filter((item) => item !== button && item.dataset.pending === 'true').length;
  document.querySelector('#payrollClassReviewPosition').textContent =
    `第 ${classes.indexOf(button) + 1} / ${classes.length} 班・請依紙本點名單逐堂核對`;
  document.querySelector('#finishPayrollClass').textContent = remaining ? '核對完成，下一班' : '核對完成，回老師月表';
  document.querySelector('#reviewSaveFeedback').textContent = '';
  syncPayrollMonthFields(elements.cleanPayrollMonth.value);
  setActiveTab('payroll');
  document.querySelector('[data-panel="payroll"]').classList.add('single-class-review');
  document.querySelector('#payrollClassReviewTitle').textContent = [
    elements.cleanPayrollMonth.value, button.closest('tr').cells[0].textContent.trim(),
    button.parentElement.querySelector('strong').textContent
  ].join(' ｜ ');
  const plan = state.courseSessionPlans[payrollSessionPlanKey(button.dataset.reviewLedgerClass, elements.cleanPayrollMonth.value)];
  if (!plan?.sessions?.length) return;
  elements.payrollCalcSessions.value = plan.sessions.length;
  document.querySelector('#reviewMovementEditor').open = false;
  openPayrollRosterBlock(button.dataset.reviewLedgerClass);
  document.querySelector('#reviewDateEditor').open = Boolean(payrollSessionPlanErrors().length);
  window.scrollTo(0, 0);
});

document.querySelector('#returnToPayrollLedger').addEventListener('click', () => {
  setActiveTab('teacher-payroll-ledger');
  window.scrollTo(0, 0);
});

elements.tuitionForm?.addEventListener('input', renderAllocationPreview);
elements.tuitionForm?.addEventListener('change', renderAllocationPreview);

function fillStudentIntoForms(studentId) {
  const student = buildStudentIndexes().studentsById.get(studentId);
  if (!student) return;
  const name = studentName(student);
  const school = studentSchool(student);
  const cohort = inferCohort(student);
  const courseIds = new Set(inferCourseIds(student));
  if (elements.tuitionStudentId) elements.tuitionStudentId.value = student.id;
  elements.eventStudentId.value = student.id;
  elements.eventForm.elements.studentName.value = name;
  if (elements.tuitionForm) {
    elements.tuitionForm.elements.studentName.value = name;
    elements.tuitionForm.elements.school.value = school;
    if (cohort) elements.tuitionForm.elements.cohort.value = cohort;
    elements.tuitionForm.querySelectorAll('input[name="courses"]').forEach((input) => {
      input.checked = courseIds.has(input.value);
    });
  }
  renderAllocationPreview();
}

elements.tuitionStudentId?.addEventListener('change', () => {
  if (elements.tuitionStudentId.value) fillStudentIntoForms(elements.tuitionStudentId.value);
});

elements.eventStudentId.addEventListener('change', () => {
  if (elements.eventStudentId.value) fillStudentIntoForms(elements.eventStudentId.value);
});

elements.tuitionForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = getFormData(elements.tuitionForm);
  const allocation = calculateTuitionAllocation(data);
  if (allocation.errors.length) {
    renderAllocationPreview();
    return;
  }

  const record = {
    id: nowId('tuition'),
    createdAt: new Date().toISOString(),
    ...data,
    courseNames: allocation.rows.map((row) => row.courseName),
    allocation
  };
  state.tuitionPayments.push(record);

  elements.tuitionForm.reset();
  elements.pricingVersion.value = 'current_21600_24';
  renderAll();
  try {
    await saveCloudRecord('tuitionPayments', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

document.querySelector('#clearTuitionForm')?.addEventListener('click', () => {
  elements.tuitionForm.reset();
  elements.pricingVersion.value = 'current_21600_24';
  renderAllocationPreview();
});

elements.eventForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.eventForm).entries());
  if (await addMembershipEvent(data)) elements.eventForm.reset();
});

elements.manualTermForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.manualTermForm).entries());
  const label = String(data.label || '').trim();
  if (!label) return;
  const existing = (state.manualTerms || []).find((term) => term.label === label);
  const record = {
    id: existing?.id || nowId('manual_term'),
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    label,
    startMonth: data.startMonth || '',
    endMonth: data.endMonth || '',
    note: String(data.note || '').trim()
  };
  if (existing) {
    Object.assign(existing, record);
  } else {
    state.manualTerms.push(record);
  }
  elements.manualTermForm.reset();
  renderAll();
  try {
    await saveCloudRecord('manualTerms', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.manualTeacherForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.manualTeacherForm).entries());
  const name = String(data.name || '').trim();
  if (!name) return;
  const existing = (state.manualTeachers || []).find((teacher) => teacher.name === name);
  const record = {
    id: existing?.id || nowId('manual_teacher'),
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    name,
    subject: String(data.subject || '').trim(),
    defaultShare: parseNumber(data.defaultShare),
    defaultFixedRate: parseNumber(data.defaultFixedRate),
    payrollMode: String(data.payrollMode || '').trim(),
    headRate: parseNumber(data.headRate),
    baseRate: parseNumber(data.baseRate),
    threshold: parseNumber(data.threshold),
    extraPerStudent: parseNumber(data.extraPerStudent),
    hourlyRate: parseNumber(data.hourlyRate),
    hoursPerSession: parseNumber(data.hoursPerSession),
    contact: String(data.contact || '').trim(),
    note: String(data.note || '').trim()
  };
  if (existing) {
    Object.assign(existing, record);
  } else {
    state.manualTeachers.push(record);
  }
  elements.manualTeacherForm.reset();
  renderAll();
  try {
    await saveCloudRecord('manualTeachers', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.manualStudentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.manualStudentForm).entries());
  const name = String(data.name || '').trim();
  const cohort = String(data.cohort || '').trim();
  const existingIndex = (state.manualStudents || []).findIndex((student) => (
    normalizedCompareText(studentName(student)) === normalizedCompareText(name) &&
    normalizedCompareText(student.sheet) === normalizedCompareText(cohort)
  ));
  const record = {
    id: existingIndex >= 0 ? state.manualStudents[existingIndex].id : nowId('manual_student'),
    source: 'manual',
    createdAt: existingIndex >= 0 ? state.manualStudents[existingIndex].createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sheet: cohort,
    row: existingIndex >= 0 ? state.manualStudents[existingIndex].row : '網頁新增',
    selectedCourses: existingIndex >= 0 ? (state.manualStudents[existingIndex].selectedCourses || []) : [],
    profile: {
      ...(existingIndex >= 0 ? state.manualStudents[existingIndex].profile || {} : {}),
      name,
      highSchool: String(data.highSchool || '').trim(),
      juniorHigh: String(data.juniorHigh || '').trim(),
      grade: String(data.grade || '').trim(),
      motherPhone: String(data.motherPhone || '').trim(),
      fatherPhone: String(data.fatherPhone || '').trim(),
      note: String(data.note || '').trim()
    }
  };
  if (!record.profile.name) return;
  if (existingIndex >= 0) {
    state.manualStudents[existingIndex] = record;
  } else {
    state.manualStudents.push(record);
  }
  elements.manualStudentForm.reset();
  renderAll();
  try {
    await saveCloudRecord('manualStudents', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.manualCourseForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.manualCourseForm).entries());
  const cohort = String(data.cohort || '').trim();
  const term = String(data.term || '').trim();
  const courseName = String(data.courseName || '').trim();
  const instructorName = String(data.instructorName || '').trim();
  const payrollPayeeName = String(data.payrollPayeeName || '').trim() || instructorName;
  const existingIndex = (state.manualCourses || []).findIndex((course) => (
    normalizedCompareText(course.cohort) === normalizedCompareText(cohort) &&
    normalizedCompareText(course.term) === normalizedCompareText(term) &&
    normalizedCompareText(course.courseName) === normalizedCompareText(courseName)
  ));
  const record = {
    id: existingIndex >= 0 ? state.manualCourses[existingIndex].id : nowId('manual_course'),
    createdAt: existingIndex >= 0 ? state.manualCourses[existingIndex].createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cohort,
    term,
    courseName,
    teacherName: payrollPayeeName,
    instructorName,
    payrollPayeeName,
    payrollMode: String(data.payrollMode || '').trim(),
    defaultTuition: Math.round(parseNumber(data.defaultTuition)),
    refundUnitPrice: Math.round(parseNumber(data.refundUnitPrice)) || 1000,
    sessionCount: Math.round(parseNumber(data.sessionCount)),
    firstSessionDate: data.firstSessionDate || '',
    note: String(data.note || '').trim()
  };
  if (!record.courseName) return;
  if (existingIndex >= 0) {
    state.manualCourses[existingIndex] = record;
  } else {
    state.manualCourses.push(record);
  }
  elements.manualCourseForm.reset();
  renderAll();
  try {
    await saveCloudRecord('manualCourses', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.manualEnrollmentCourse.addEventListener('change', () => {
  const course = manualCoursesById().get(elements.manualEnrollmentCourse.value);
  const input = elements.manualEnrollmentForm.elements.tuitionAmount;
  if (course && !input.value.trim()) input.value = course.defaultTuition || '';
});

elements.manualEnrollmentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.manualEnrollmentForm).entries());
  const course = manualCoursesById().get(data.courseId);
  const student = buildStudentIndexes().studentsById.get(data.studentId);
  if (!course || !student) return;
  const id = `manual_enrollment_${safeFirebaseKey(data.courseId)}_${safeFirebaseKey(data.studentId)}`;
  const existingIndex = state.manualCourseEnrollments.findIndex((enrollment) => enrollment.id === id);
  const record = {
    id,
    updatedAt: new Date().toISOString(),
    createdAt: existingIndex >= 0 ? state.manualCourseEnrollments[existingIndex].createdAt : new Date().toISOString(),
    courseId: data.courseId,
    courseName: course.courseName,
    studentId: data.studentId,
    studentName: studentName(student),
    tuitionAmount: Math.round(parseNumber(data.tuitionAmount || course.defaultTuition)),
    dueDate: data.dueDate || data.paymentDate || todayIso(),
    paymentDate: data.paymentDate || '',
    note: String(data.note || '').trim()
  };
  if (existingIndex >= 0) {
    state.manualCourseEnrollments[existingIndex] = record;
  } else {
    state.manualCourseEnrollments.push(record);
  }
  elements.manualEnrollmentForm.reset();
  renderAll();
  try {
    await saveCloudRecord('manualCourseEnrollments', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
  await upsertReceivableFromEnrollment(record, course, student);
  renderAll();
});

elements.payrollForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.payrollForm).entries());
  const sessionCount = Number(data.sessionCount || 0);
  const rate = Number(String(data.rate || '0').replace(/,/g, ''));
  const adjustment = Number(String(data.adjustment || '0').replace(/,/g, ''));

  const record = {
    id: nowId('payroll'),
    createdAt: new Date().toISOString(),
    ...data,
    sessionCount,
    rate,
    adjustment,
    total: Math.round(sessionCount * rate + adjustment)
  };
  state.payrollRuns.push(record);
  elements.payrollForm.reset();
  renderAll();
  try {
    await saveCloudRecord('payrollRuns', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

function openPayrollRosterBlock(rosterKey) {
  if (!rosterKey) return;
  const month = elements.payrollSettlementMonth.value || elements.payrollCalcMonth.value || currentMonthIso();
  elements.payrollCalcMonth.value = month;
  if (sessionPlanEditorKey !== payrollSessionPlanKey(rosterKey, month)) {
    payrollPreview = null;
    elements.payrollCalcAdjustment.value = '';
    elements.payrollCalcNote.value = '';
    elements.payrollEventStudent.value = '';
    elements.payrollEventDate.value = '';
    elements.payrollEventSessionNo.value = '';
    elements.payrollEventNote.value = '';
  }
  elements.payrollRosterBlock.value = rosterKey;
  const block = selectedPayrollRosterBlock();
  if (block) {
    elements.payrollCalcTeacher.value = block.teacherSheet || '';
  }
  if (block?.source === 'manualCourse') {
    elements.payrollCalcShare.value = block.defaultShare || '50';
    elements.payrollCalcFixedRate.value = block.defaultFixedRate || '';
  }
  renderPayrollPreview();
  if (!document.querySelector('.single-class-review')) {
    renderPayrollCloseCheck();
    renderPayrollWorkflow();
    document.querySelector('.payroll-builder')?.scrollIntoView({ block: 'start' });
  }
}

elements.payrollCloseRows.addEventListener('click', (event) => {
  const target = event.target.closest('[data-open-payroll-block]');
  if (!target) return;
  openPayrollRosterBlock(target.dataset.openPayrollBlock);
});

elements.payrollSessionDates.addEventListener('input', () => {
  updatePayrollSessionSummary();
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  if (!payrollPreview) return;
  payrollPreview = buildPayrollPreview();
  renderPayrollPreview();
});

elements.payrollCalendarChecked?.addEventListener('change', () => {
  updatePayrollSessionSummary();
  if (payrollPreview) {
    payrollPreview = buildPayrollPreview();
    renderPayrollPreview();
  }
});

elements.payrollSessionHeadcount.addEventListener('click', (event) => {
  if (!event.target.closest('#payrollApplyCalculatedHeadcounts')) return;
  const block = selectedPayrollRosterBlock();
  const sessions = currentPayrollSessionRows();
  if (!block || !sessions.length) return;
  const rows = payrollHeadcountRowsForBlock(block, elements.payrollCalcMonth.value, sessions);
  for (const row of rows) {
    const session = sessions.find((item) => Number(item.sessionNo) === Number(row.sessionNo));
    if (!session || (session.verifiedHeadcount != null && session.verifiedHeadcount !== '')) continue;
    const key = payrollSessionDraftKey(session);
    payrollSessionVerificationDraft[key] = {
      ...(payrollSessionVerificationDraft[key] || {}),
      verifiedHeadcount: row.headcount
    };
  }
  updatePayrollSessionSummary();
  if (payrollPreview) {
    payrollPreview = buildPayrollPreview();
    renderPayrollPreview();
  }
});

elements.payrollSessionHeadcount.addEventListener('change', (event) => {
  const headcountInput = event.target.closest('[data-payroll-verified-headcount]');
  const noteInput = event.target.closest('[data-payroll-verification-note]');
  if (!headcountInput && !noteInput) return;
  const sessionNo = Number((headcountInput || noteInput).dataset.payrollVerifiedHeadcount || (headcountInput || noteInput).dataset.payrollVerificationNote);
  const session = currentPayrollSessionRows().find((row) => Number(row.sessionNo) === sessionNo);
  if (!session) return;
  const key = payrollSessionDraftKey(session);
  const draft = payrollSessionVerificationDraft[key] || {};
  if (headcountInput) draft.verifiedHeadcount = headcountInput.value;
  if (noteInput) draft.verificationNote = noteInput.value.trim();
  payrollSessionVerificationDraft[key] = draft;
  updatePayrollSessionSummary(event.target.closest('tr'));
  if (payrollPreview && !document.querySelector('.single-class-review')) {
    payrollPreview = buildPayrollPreview();
    renderPayrollPreview();
  }
});

elements.savePayrollSessionPlan.addEventListener('click', () => saveClassReview(false));
document.querySelector('#finishPayrollClass').addEventListener('click', () => saveClassReview(true));

let savingClassReview = false;
async function saveClassReview(advance) {
  if (savingClassReview) return;
  const feedback = document.querySelector('#reviewSaveFeedback');
  const block = selectedPayrollRosterBlock();
  const key = selectedPayrollSessionPlanKey();
  const sessions = currentPayrollSessionRows();
  const errors = payrollSessionPlanErrors();
  if (!block || !key || !sessions.length || errors.length) {
    feedback.textContent = errors[0] || '請先設定上課日期。';
    document.querySelector('#reviewDateEditor').open = true;
    updatePayrollSessionSummary();
    return;
  }
  const reviewErrors = attendanceVerificationErrors(payrollAttendanceReviewRows(block, sessions),
    { calendarChecked: elements.payrollCalendarChecked.checked });
  if (advance && reviewErrors.length) {
    feedback.textContent = reviewErrors[0];
    const row = elements.payrollSessionHeadcount.querySelector('.attendance-row-error');
    const count = row?.querySelector('.attendance-headcount-input');
    const missing = !elements.payrollCalendarChecked.checked ? elements.payrollCalendarChecked
      : count?.value === '' ? count : row?.querySelector('.attendance-note-input');
    missing?.focus();
    return;
  }
  const record = {
    id: key,
    updatedAt: new Date().toISOString(),
    month: elements.payrollCalcMonth.value,
    rosterKey: block.key,
    rosterSheet: block.teacherSheet,
    courseName: block.title || '',
    teacherName: elements.payrollCalcTeacher.value.trim() || block.teacherSheet,
    calendarChecked: elements.payrollCalendarChecked?.checked === true,
    attendanceVerifiedAt: reviewErrors.length === 0 ? new Date().toISOString() : '',
    sessions
  };
  savingClassReview = true;
  const builder = document.querySelector('.payroll-builder');
  builder.inert = true;
  feedback.textContent = '儲存中…';
  try {
    const uid = currentUser?.uid;
    await saveCloudRecord('courseSessionPlans', record, key);
    if (currentUser?.uid !== uid) return;
    state.courseSessionPlans[key] = record;
    updatePayrollSessionSummary();
    saveState();
    if (!currentUser) setCloudStatus('堂次日期與點名核對已儲存於本機');
    if (payrollSettlement) {
      payrollSettlement = buildPayrollSettlementData();
      renderPayrollSettlement();
    }
    renderPayrollCloseCheck();
    renderPayrollWorkflow();
    const focused = document.querySelector('.single-class-review') && selectedPayrollSessionPlanKey() === key;
    if (focused) feedback.textContent = currentUser ? '本班已儲存到雲端。' : '本班已儲存在本機。';
    if (focused && advance) {
      setActiveTab('teacher-payroll-ledger');
      const next = elements.cleanPayrollRows.querySelector('[data-pending="true"]');
      if (next) next.click();
      else window.scrollTo(0, 0);
    }
  } catch (error) {
    feedback.textContent = '雲端儲存失敗，請留在這班重試。';
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  } finally {
    builder.inert = false;
    savingClassReview = false;
  }
}

elements.savePayrollEvent.addEventListener('click', async () => {
  const block = selectedPayrollRosterBlock();
  const studentNameValue = elements.payrollEventStudent.value.trim();
  if (!block || !studentNameValue) {
    setCloudStatus('請先選老師名單區塊並填學生');
    return;
  }
  if (!elements.payrollEventDate.value && !/^[1-9]\d*$/.test(elements.payrollEventSessionNo.value.trim())) {
    setCloudStatus('請填進退班生效日或堂次');
    elements.payrollEventDate.focus();
    return;
  }
  const candidates = payrollStudentCandidates(studentNameValue, block.title || '');
  if (candidates.length > 1) { setCloudStatus('有同名學生，請從學生帳務確認身分後登記。'); return; }
  const saved = await addMembershipEvent({
    courseId: block.courseId || '',
    rosterKey: block.key,
    courseName: block.title || '',
    month: elements.payrollCalcMonth.value || '',
    date: elements.payrollEventDate.value || '',
    sessionNo: elements.payrollEventSessionNo.value.trim(),
    studentName: studentNameValue,
    studentId: candidates.length === 1 ? candidates[0].id : '',
    action: elements.payrollEventAction.value,
    note: elements.payrollEventNote.value.trim()
  });
  if (!saved) return;
  elements.payrollEventStudent.value = '';
  elements.payrollEventDate.value = '';
  elements.payrollEventSessionNo.value = '';
  elements.payrollEventNote.value = '';
  payrollPreview = buildPayrollPreview();
  renderPayrollPreview();
  if (payrollSettlement) {
    payrollSettlement = buildPayrollSettlementData();
    renderPayrollSettlement();
  }
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
});

elements.previewPayrollRun.addEventListener('click', () => {
  payrollPreview = buildPayrollPreview();
  renderPayrollPreview();
});

[
  elements.payrollCalcAdjustment,
  elements.payrollCalcFixedRate,
  elements.payrollCalcMonth,
  elements.payrollCalcSessions,
  elements.payrollCalcShare,
  elements.payrollCalcTeacher,
  elements.payrollRosterBlock
].forEach((element) => {
  element.addEventListener('change', () => {
    if (element === elements.payrollCalcMonth || element === elements.payrollRosterBlock) {
      syncPayrollSessionPlanEditor();
      if (element === elements.payrollRosterBlock) {
        const block = selectedPayrollRosterBlock();
        if (block && !elements.payrollCalcTeacher.value.trim()) {
          elements.payrollCalcTeacher.value = block.teacherSheet || '';
        }
        if (block?.source === 'manualCourse') {
          elements.payrollCalcShare.value = block.defaultShare || '50';
          elements.payrollCalcFixedRate.value = block.defaultFixedRate || '';
        }
      }
    } else {
      updatePayrollSessionSummary();
    }
    renderPayrollQuickEvents();
    renderPayrollCloseCheck();
    renderPayrollWorkflow();
    if (!payrollPreview) return;
    payrollPreview = buildPayrollPreview();
    renderPayrollPreview();
  });
});

elements.savePayrollPreview.addEventListener('click', async () => {
  if (!payrollPreview?.readyToSave) return;
  const record = {
    ...payrollPreview,
    id: nowId('payroll'),
    createdAt: new Date().toISOString(),
    rate: payrollPreview.payrollRule?.teacherPerHead || payrollPreview.payrollRule?.baseRate || payrollPreview.payrollRule?.hourlyRate || payrollPreview.payrollRule?.fixedSessionRate || 0,
    source: 'verified_session_payroll'
  };
  state.payrollRuns.push(record);
  renderAll();
  try {
    await saveCloudRecord('payrollRuns', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.exportPayrollPreviewCsv.addEventListener('click', () => {
  if (!payrollPreview) return;
  const rows = [
    ['月份', '老師', '班級/課程', '學生', '學校', '單堂收入', '有效堂數', '異動', '收入小計']
  ];
  for (const row of payrollPreview.rows) {
    rows.push([
      payrollPreview.month,
      payrollPreview.teacherName,
      payrollPreview.courseName,
      row.studentName,
      row.school,
      row.singleRevenue,
      row.sessionCount,
      row.eventNote,
      row.revenue
    ]);
  }
  rows.push([]);
  rows.push(['薪資小計', payrollPreview.total, '學生收入合計', payrollPreview.revenueTotal, '老師基礎薪資', payrollPreview.teacherBase, '調整', payrollPreview.adjustment]);
  downloadFile('bearhigh-payroll-preview.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

elements.exportPayrollPreviewPrint.addEventListener('click', () => {
  if (!payrollPreview) return;
  const popup = window.open('', '_blank');
  const html = numbersPreviewHtml(payrollPreview);
  if (!popup) {
    downloadFile('bearhigh-payroll-print.html', html, 'text/html;charset=utf-8');
    setCloudStatus('瀏覽器封鎖列印視窗，已改下載 HTML，可開啟後列印成 PDF');
    return;
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => popup.print(), 350);
});

elements.exportPayrollPreviewXls.addEventListener('click', () => {
  if (!payrollPreview) return;
  const filename = [
    'bearhigh-payroll',
    filenameSafe(payrollPreview.month),
    filenameSafe(payrollPreview.teacherName),
    filenameSafe(payrollPreview.courseName)
  ].filter(Boolean).join('-');
  downloadFile(`${filename}.xls`, buildPayrollXls(payrollPreview), 'application/vnd.ms-excel;charset=utf-8');
});

elements.buildPayrollSettlement.addEventListener('click', () => {
  payrollSettlement = buildPayrollSettlementData();
  renderPayrollSettlement();
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  renderMonthlyWorkflow();
});

elements.buildPayrollSettlementFromImport.addEventListener('click', () => {
  payrollSettlement = buildPayrollSettlementFromImportedPayroll();
  if (payrollSettlement.teachers.length) {
    setCloudStatus(`已從 Numbers 薪資表建立 ${payrollSettlement.month} 月結`);
  } else {
    setCloudStatus('匯入快照中找不到這個月份的 Numbers 薪資表');
  }
  renderPayrollSettlement();
  renderPayrollCloseCheck();
  renderPayrollWorkflow();
  renderMonthlyWorkflow();
});

elements.printPayrollSettlement.addEventListener('click', () => {
  if (!payrollSettlement) return;
  const popup = window.open('', '_blank');
  const html = buildPayrollSettlementPrintHtml(payrollSettlement);
  if (!popup) {
    downloadFile('bearhigh-payroll-settlement.html', html, 'text/html;charset=utf-8');
    setCloudStatus('瀏覽器封鎖列印視窗，已改下載 HTML，可開啟後列印成 PDF');
    return;
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => popup.print(), 350);
});

elements.payrollSettlementTeacherRows.addEventListener('click', (event) => {
  const button = event.target.closest('[data-print-payroll-teacher]');
  if (!button || !payrollSettlement) return;
  openPayrollSettlementTeacherPrint(payrollSettlement, button.dataset.printPayrollTeacher);
});

elements.savePayrollSettlement.addEventListener('click', async () => {
  if (!payrollSettlement || !payrollSettlement.teachers.length || payrollSettlement.readyToLock !== true) {
    setCloudStatus('仍有行事曆或逐堂點名尚未核對，不能儲存月結快照');
    return;
  }
  const record = JSON.parse(JSON.stringify({
    ...payrollSettlement,
    id: nowId('payroll_settlement'),
    savedAt: new Date().toISOString(),
    savedBy: currentUser?.email || 'local',
    status: 'locked_snapshot'
  }));
  state.payrollSettlements.push(record);
  renderAll();
  setCloudStatus('月結快照已儲存於本機');
  try {
    await saveCloudRecord('payrollSettlements', record);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.payrollSettlementArchiveRows.addEventListener('click', (event) => {
  const button = event.target.closest('[data-print-payroll-settlement]');
  if (!button) return;
  const record = (state.payrollSettlements || []).find((row) => row.id === button.dataset.printPayrollSettlement);
  if (!record) return;
  const popup = window.open('', '_blank');
  const html = buildPayrollSettlementPrintHtml(record);
  if (!popup) {
    downloadFile(`bearhigh-payroll-settlement-${filenameSafe(record.month)}.html`, html, 'text/html;charset=utf-8');
    setCloudStatus('瀏覽器封鎖列印視窗，已改下載 HTML，可開啟後列印成 PDF');
    return;
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => popup.print(), 350);
});

[
  elements.payrollSettlementHeadRate,
  elements.payrollSettlementHourlyRate,
  elements.payrollSettlementHours,
  elements.payrollSettlementMinBase,
  elements.payrollSettlementMinBonus,
  elements.payrollSettlementMinThreshold,
  elements.payrollSettlementMonth,
  elements.payrollSettlementScienceRate,
  elements.payrollSettlementShare
].forEach((element) => {
  element.addEventListener('change', () => {
    if (element === elements.payrollSettlementMonth) syncPayrollMonthFields(elements.payrollSettlementMonth.value || currentMonthIso());
    renderPayrollCloseCheck();
    renderPayrollWorkflow();
    if (payrollSettlement) {
      payrollSettlement = buildPayrollSettlementData();
      renderPayrollSettlement();
    }
    renderCleanPayrollLedger();
    renderMonthlyWorkflow();
  });
});

elements.batchPaymentStudent.addEventListener('change', () => {
  if (sheetPaymentDraft) {
    const form = elements.batchPaymentForm;
    for (const field of ['paidAmount','packageDiscount','voucherAmount','installmentNote']) form.elements[field].value = '';
    sheetPaymentDraft = null;
  }
  renderBatchPaymentChoices();
});
elements.batchPaymentReceivables.addEventListener('change', renderBatchPaymentPreview);
elements.batchPaymentForm.addEventListener('input', renderBatchPaymentPreview);
elements.batchPaymentForm.addEventListener('change', renderBatchPaymentPreview);
elements.batchPaymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const plan = batchPaymentPlan();
  if (!plan.rows.length || plan.paidAmount <= 0) return;
  if (sheetPaymentDraft && (sheetPaymentDraft.studentId !== elements.batchPaymentStudent.value || plan.unappliedAmount || plan.paidAmount > sheetPaymentDraft.outstanding)) {
    elements.batchPaymentPreview.textContent = '核對表與所選學生或未收餘額不符，請重新核對金額及科目。';
    return;
  }
  const changedReceivables = [];
  const payments = [];
  for (const row of plan.rows) {
    const receivable = row.receivable;
    const before = { ...receivable };
    receivable.originalAmount = row.originalAmount;
    receivable.discountAmount = row.discount;
    if (plan.discountInputTotal) {
      receivable.packageDiscountAmount = Math.round(row.discount * (plan.packageDiscount / Math.max(1, plan.discountInputTotal)));
      receivable.voucherAmount = row.discount - receivable.packageDiscountAmount;
    } else {
      receivable.packageDiscountAmount = parseNumber(receivable.packageDiscountAmount);
      receivable.voucherAmount = parseNumber(receivable.voucherAmount);
    }
    receivable.amount = row.netAmount;
    receivable.note = appendUniqueNotes(
      receivable.note,
      plan.packageDiscount ? `合報優惠分攤 ${formatMoney(receivable.packageDiscountAmount)}` : '',
      plan.voucherAmount ? `抵用券分攤 ${formatMoney(receivable.voucherAmount)}` : '',
      plan.installmentNote
    );
    if (row.paymentAmount > 0) {
      const payment = {
        id: nowId('payment'),
        receivableId: receivable.id,
        studentId: receivable.studentId,
        studentName: receivable.studentName,
        courseName: receivable.courseName,
        date: plan.date,
        amount: row.paymentAmount,
        method: plan.method,
        assetAccountId: plan.assetAccountId,
        incomeAccountId: receivable.incomeAccountId || 'income_tuition',
        ...(sheetPaymentDraft ? { sourceBill: sheetPaymentDraft.source } : {}),
        note: [
          '學生多科收款',
          plan.installmentNote,
          plan.packageDiscount ? `合報優惠總額 ${formatMoney(plan.packageDiscount)}` : '',
          plan.voucherAmount ? `抵用券總額 ${formatMoney(plan.voucherAmount)}` : ''
        ].filter(Boolean).join('；'),
        status: 'posted',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      state.paymentLedger.push(payment);
      payments.push(payment);
    }
    recomputeReceivable(receivable);
    changedReceivables.push({ before, after: receivable });
  }
  sheetPaymentDraft = null;
  elements.batchPaymentForm.reset();
  renderAll();
  for (const payment of payments) {
    await recordAudit('payment', payment.id, 'create', null, payment, '學生多科收款');
  }
  for (const row of changedReceivables) {
    await recordAudit('receivable', row.after.id, 'update', row.before, row.after, '合報/抵用券/分期收款後更新');
  }
  renderAll();
  try {
    await saveCloudRecordsBatch({
      paymentLedger: payments,
      receivables: changedReceivables.map((row) => row.after)
    });
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.withdrawalStudentSearch?.addEventListener('input', () => syncWithdrawalFormOptions());
elements.withdrawalStudent?.addEventListener('change', () => syncWithdrawalFormOptions());

elements.withdrawalRefundForm.addEventListener('input',renderRefundPreview);
elements.withdrawalRefundForm.addEventListener('change',renderRefundPreview);
elements.withdrawalRefundForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const plan = structuredClone(refundPlan());
  if (!plan?.canSubmit) {
    renderRefundPreview();
    return;
  }
  const submitButton = elements.withdrawalRefundForm.querySelector('button[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  const now = new Date().toISOString();
  const withdrawalId = nowId('withdrawal');
  plan.receivable.amount = plan.retainedCourseRevenue;
  plan.receivable.withdrawal = {
    id: withdrawalId,
    date: plan.date,
    withdrawSessionNo: plan.withdrawSessionNo,
    sessionsTaken: plan.sessionsTaken,
    totalSessions: plan.totalSessions,
    listPricePerSession: plan.listPricePerSession,
    retainedCourseRevenue: plan.retainedCourseRevenue,
    originalCoursePaidAmount: parseNumber(plan.receivable.paidAmount),
    originalPackagePaidTotal: plan.paidTotal,
    remainingSubjectCount: plan.remainingReceivables.length,
    remainingTuition: plan.remainingTuition,
    refundAmount: plan.refundAmount,
    computedRefund: plan.computedRefund,
    refundOverrideProvided: plan.refundOverrideProvided,
    method: plan.refundAmount > 0 ? plan.method : '無退費',
    note: plan.note
  };
  plan.receivable.updatedAt = now;
  const repricedReceivables = plan.remainingAllocations
    .map(({ row, amount }) => {
      row.amount = amount;
      row.discountAmount = Math.max(0, parseNumber(row.originalAmount) - amount);
      row.note = appendUniqueNotes(row.note, `退班後剩餘 ${formatMoney(plan.remainingReceivables.length)} 科重算合報學費`);
      row.updatedAt = now;
      return row;
    });
  const refund = plan.refundAmount > 0 ? {
    id: withdrawalId+'_refund',
    withdrawalId,
    receivableId: plan.receivable.id,
    studentId: plan.receivable.studentId,
    studentName: plan.receivable.studentName,
    courseName: plan.receivable.courseName,
    date: plan.remittedDate || plan.date,
    amount: -Math.abs(plan.refundAmount),
    method: plan.method,
    assetAccountId: plan.method === '現金退費'
      ? 'cash_on_hand'
      : (plan.method === '保留抵用' ? 'discount_voucher' : 'bank_main'),
    incomeAccountId: plan.receivable.incomeAccountId || 'income_tuition',
    note: [
      `退班第 ${plan.withdrawSessionNo || ''} 堂`,
      `已上 ${plan.sessionsTaken} 堂`,
      plan.note
    ].filter(Boolean).join('；'),
    status: 'posted',
    source: 'withdrawalRefund',
    createdAt: now,
    updatedAt: now
  } : null;
  const refundCase = refund ? {id:withdrawalId,studentId:refund.studentId,studentName:refund.studentName,receivableId:refund.receivableId,courseName:refund.courseName,amount:plan.refundAmount,receivedDate:plan.receivedDate,effectiveDate:plan.date,reference:plan.reference,stage:plan.accepted?'accepted':'posted',remittedDate:plan.accepted?'':plan.remittedDate,postedDate:plan.accepted?'':todayIso(),payment:refund} : null;

  const affectedReceivables = [plan.receivable, ...repricedReceivables];
  const receivablesById = new Map(affectedReceivables.map((row) => [row.id, row]));
  const reallocationTransfers = buildReceivableReallocation(
    affectedReceivables,
    plan.receivable.id,
    plan.refundAmount
  );
  const reallocationPayments = reallocationTransfers.flatMap((transfer, index) => {
    const from = receivablesById.get(transfer.fromReceivableId);
    const to = receivablesById.get(transfer.toReceivableId);
    const base = {
      withdrawalId,
      studentId: plan.receivable.studentId,
      studentName: plan.receivable.studentName,
      date: plan.date,
      method: '合報退班內部重分攤',
      assetAccountId: 'ar_tuition',
      incomeAccountId: plan.receivable.incomeAccountId || 'income_tuition',
      status: 'posted',
      source: 'withdrawalReallocation',
      createdAt: now,
      updatedAt: now
    };
    return [
      {
        ...base,
        id: `${withdrawalId}_reallocation_${index + 1}_out`,
        receivableId: from.id,
        courseName: from.courseName,
        amount: -transfer.amount,
        note: `退班後合報重分攤至 ${to.courseName}`
      },
      {
        ...base,
        id: `${withdrawalId}_reallocation_${index + 1}_in`,
        receivableId: to.id,
        courseName: to.courseName,
        amount: transfer.amount,
        note: `退班後合報由 ${from.courseName} 重分攤`
      }
    ];
  });
  const payments=[...reallocationPayments];
  if (refund && !plan.accepted) payments.push(refund);
  for (const r of affectedReceivables) {
    r.paidAmount=postedPaymentAmountForReceivable(r.id)+payments.filter(p=>p.receivableId===r.id).reduce((sum,p)=>sum+p.amount,0);
    r.balance=Math.max(0,r.amount-r.paidAmount);
    r.status=r.balance===0?'paid':r.paidAmount?'partial':'open';
  }
  if (plan.targetEnrollment) {
    plan.targetEnrollment.status = 'withdrawn';
    plan.targetEnrollment.endDate = plan.date;
    plan.targetEnrollment.withdrawSessionNo = plan.withdrawSessionNo;
    plan.targetEnrollment.sessionsTaken = plan.sessionsTaken;
    plan.targetEnrollment.withdrawal = { ...plan.receivable.withdrawal };
    plan.targetEnrollment.note = appendUniqueNotes(plan.targetEnrollment.note, `${plan.date.slice(5).replace('-', '/')}退`);
    plan.targetEnrollment.updatedAt = now;
  }
  const membershipEvent = {
    id: nowId('event'),
    createdAt: now,
    updatedAt: now,
    source: 'withdrawalRefund',
    courseId: plan.targetCourse?.id || plan.receivable.courseId || '',
    rosterKey: plan.targetCourse?.id ? `manualCourse::${plan.targetCourse.id}` : '',
    courseName: plan.receivable.courseName,
    month: plan.date.slice(0, 7),
    date: plan.date,
    // Tuition uses a term-wide ordinal. Payroll resolves the date within its month.
    sessionNo: '',
    studentName: plan.receivable.studentName,
    studentId: plan.receivable.studentId,
    action: '退出',
    note: `${plan.refundAmount > 0 ? `${plan.accepted?'待退款':'已退費'} ${formatMoney(plan.refundAmount)}` : '無退費'}；已上 ${formatMoney(plan.sessionsTaken)} 堂；保留收入 ${formatMoney(plan.retainedCourseRevenue)}；剩餘 ${formatMoney(plan.remainingReceivables.length)} 科重算 ${formatMoney(plan.remainingTuition)}`
  };

  const audit = {
    id: nowId('audit'),
    entityType: 'withdrawalRefund',
    entityId: withdrawalId,
    action: 'create',
    summary: `${plan.receivable.studentName} 退 ${plan.receivable.courseName}，${plan.refundAmount > 0 ? `${plan.accepted?'待退款':'已退費'} ${formatMoney(plan.refundAmount)}` : '無退費'}，老師名單保留歷史列`,
    studentId: plan.receivable.studentId,
    detail: {
      date: plan.date,
      withdrawSessionNo: plan.withdrawSessionNo,
      sessionsTaken: plan.sessionsTaken,
      retainedCourseRevenue: plan.retainedCourseRevenue,
      remainingTuition: plan.remainingTuition,
      refundAmount: plan.refundAmount,
      refundOverrideProvided: plan.refundOverrideProvided,
      reallocationCount: reallocationTransfers.length
    },
    createdAt: now,
    user: auditUser()
  };
  const changedEnrollments = plan.targetEnrollment ? [plan.targetEnrollment] : [];
  for (const row of repricedReceivables) {
    const enrollment = state.manualCourseEnrollments.find(item => item.id === row.enrollmentId);
    if (enrollment) changedEnrollments.push({...enrollment, tuitionAmount:row.amount, updatedAt:now});
  }
  const batch = {paymentLedger:payments, receivables:affectedReceivables, membershipEvents:[membershipEvent],
    manualCourseEnrollments:changedEnrollments, auditLogs:[audit], refundCases:refundCase ? [refundCase] : []};
  try {
    await commitStudentBatch(plan.receivable.studentId,batch);
    for (const [kind,rows] of Object.entries(batch)) mergeByIdIntoState(kind,rows);
    elements.withdrawalRefundForm.reset();renderAll();renderRefundPreview();
    if (refundCase) {document.querySelector('#refundCase').value=refundCase.id;renderRefundTracking();
      elements.refundPreview.textContent=plan.accepted?'已受理退科。請在下方退款追蹤登記匯款與入帳。':'退科與退款已入帳。';}
  } catch(error) {renderRefundPreview();elements.refundPreview.textContent='退班未確認：'+error.message;}
});

elements.paymentLedgerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(elements.paymentLedgerForm).entries());
  const receivable = receivableById(data.receivableId);
  if (!receivable || receivable.status === 'void') return;
  const amount = Math.round(parseNumber(data.amount));
  if (amount <= 0) return;
  const payment = {
    id: nowId('payment'),
    receivableId: receivable.id,
    studentId: receivable.studentId,
    studentName: receivable.studentName,
    courseName: receivable.courseName,
    date: data.date || todayIso(),
    amount,
    method: data.method || '轉帳',
    assetAccountId: data.assetAccountId || 'bank_main',
    incomeAccountId: receivable.incomeAccountId || 'income_tuition',
    note: String(data.note || '').trim(),
    status: 'posted',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const beforeReceivable = { ...receivable };
  state.paymentLedger.push(payment);
  recomputeReceivable(receivable);
  elements.paymentLedgerForm.reset();
  renderAll();
  await recordAudit('payment', payment.id, 'create', null, payment, '手動記入收款');
  await recordAudit('receivable', receivable.id, 'update', beforeReceivable, receivable, '收款後更新應收餘額');
  renderAll();
  try {
    await savePaymentRecord(payment);
    await saveReceivable(receivable);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.receivableRows.addEventListener('click', async (event) => {
  const fillButton = event.target.closest('[data-fill-payment]');
  if (fillButton) {
    const receivable = receivableById(fillButton.dataset.fillPayment);
    if (!receivable) return;
    elements.paymentReceivable.value = receivable.id;
    elements.paymentLedgerForm.elements.date.value = todayIso();
    elements.paymentLedgerForm.elements.amount.value = Math.max(0, Math.round(parseNumber(receivable.balance))) || '';
    elements.paymentLedgerForm.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }

  const voidButton = event.target.closest('[data-void-receivable]');
  if (voidButton) {
    const receivable = receivableById(voidButton.dataset.voidReceivable);
    if (!receivable || receivable.status === 'void' || parseNumber(receivable.paidAmount) > 0) return;
    const before = { ...receivable };
    receivable.status = 'void';
    receivable.balance = 0;
    receivable.voidedAt = new Date().toISOString();
    receivable.voidReason = '使用者作廢應收';
    receivable.updatedAt = new Date().toISOString();
    renderAll();
    await recordAudit('receivable', receivable.id, 'void', before, receivable, '作廢應收');
    renderAll();
    try {
      await saveReceivable(receivable);
    } catch (error) {
      setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
    }
  }
});

elements.receivableRows.addEventListener('change', async (event) => {
  const select = event.target.closest('[data-receivable-followup]');
  if (!select) return;
  const receivable = receivableById(select.dataset.receivableFollowup);
  if (!receivable) return;
  const before = { ...receivable };
  receivable.followUpStatus = select.value;
  receivable.updatedAt = new Date().toISOString();
  renderAll();
  await recordAudit('receivable', receivable.id, 'update', before, receivable, '更新催收狀態');
  renderAll();
  try {
    await saveReceivable(receivable);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.paymentLedgerRows.addEventListener('click', async (event) => {
  const voidButton = event.target.closest('[data-void-payment]');
  if (!voidButton) return;
  const payment = (state.paymentLedger || []).find((row) => row.id === voidButton.dataset.voidPayment);
  if (!payment || payment.status !== 'posted' || payment.reversalOf || payment.voidedAt || refundControlledPayment(payment)) return;
  const receivable = receivableById(payment.receivableId);
  const paymentBefore = { ...payment };
  const receivableBefore = receivable ? { ...receivable } : null;
  payment.voidedAt = new Date().toISOString();
  payment.voidReason = '使用者作廢收款';
  payment.updatedAt = new Date().toISOString();
  const reversal = {
    id: nowId('reversal'),
    receivableId: payment.receivableId,
    studentId: payment.studentId,
    studentName: payment.studentName,
    courseName: payment.courseName,
    date: todayIso(),
    amount: -parseNumber(payment.amount),
    method: payment.method,
    assetAccountId: payment.assetAccountId,
    incomeAccountId: payment.incomeAccountId || 'income_tuition',
    note: `沖銷 ${payment.id}`,
    status: 'posted',
    reversalOf: payment.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  state.paymentLedger.push(reversal);
  if (receivable) recomputeReceivable(receivable);
  renderAll();
  await recordAudit('payment', payment.id, 'void', paymentBefore, payment, '作廢收款');
  await recordAudit('payment', reversal.id, 'reverse', null, reversal, '新增沖銷分錄');
  if (receivable) {
    await recordAudit('receivable', receivable.id, 'update', receivableBefore, receivable, '作廢收款後更新應收餘額');
  }
  renderAll();
  try {
    await savePaymentRecord(payment);
    await savePaymentRecord(reversal);
    if (receivable) await saveReceivable(receivable);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.exportReceivablesCsv.addEventListener('click', () => {
  const rows = [['學生', '課程', '到期日', '應收', '已收', '未收', '狀態', '催收', '備註']];
  for (const receivable of state.receivables || []) {
    rows.push([
      receivable.studentName,
      receivable.courseName,
      receivable.dueDate,
      receivable.amount,
      receivable.paidAmount,
      receivable.balance,
      receivableStatusLabel(receivable.status),
      receivable.followUpStatus,
      receivable.note
    ]);
  }
  downloadFile('bearhigh-receivables.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

elements.exportPaymentLedgerCsv.addEventListener('click', () => {
  const rows = [['日期', '學生', '課程', '付款方式', '入帳科目', '金額', '狀態', '沖銷原收款', '備註']];
  for (const payment of (state.paymentLedger || []).filter(isCashPayment)) {
    rows.push([
      payment.date,
      payment.studentName,
      payment.courseName,
      payment.method,
      accountName(payment.assetAccountId),
      payment.amount,
      payment.voidedAt ? '已沖銷' : payment.status,
      payment.reversalOf || '',
      payment.note
    ]);
  }
  downloadFile('bearhigh-payment-ledger.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

elements.exportAccountingReportsCsv.addEventListener('click', () => {
  const reports = buildAccountingReports();
  const rows = [['報表', '項目', '金額']];
  for (const [label, value] of reports.profitLoss) rows.push(['損益表', label, value]);
  for (const [label, value] of reports.cashFlow) rows.push(['現金流', label, value]);
  for (const [label, value] of reports.aging) rows.push(['應收帳齡', label, value]);
  for (const [label, value] of reports.incomeByMonth) rows.push(['收入分科目/月報', label, value]);
  downloadFile('bearhigh-accounting-reports.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

document.querySelector('#exportJson').addEventListener('click', () => {
  downloadFile('bearhigh-accounting-local-draft.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
});

document.querySelector('#exportTuitionCsv')?.addEventListener('click', () => {
  const rows = [
    ['建立時間', '學生', 'cohort', '學校', '課程', '實收', '科目', '原價', '內建合報優惠', '規則金額', '額外合報優惠', '抵用券', '手動折扣', '實際收入', '備註']
  ];

  for (const payment of state.tuitionPayments) {
    for (const row of payment.allocation.rows) {
      rows.push([
        payment.createdAt,
        payment.studentName,
        payment.cohort,
        payment.school,
        payment.courseNames.join(' / '),
        payment.allocation.totals.paid,
        row.courseName,
        row.listPrice,
        row.builtInPackageDiscount,
        row.baseAmount,
        row.packageDiscount,
        row.voucher,
        row.manualDiscount,
        row.revenueAmount,
        payment.note
      ]);
    }
  }

  downloadFile('bearhigh-tuition-allocations.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

document.querySelector('#loadLocalImport').addEventListener('click', async () => {
  elements.importStatus.textContent = '載入中';
  try {
    const response = await fetch('./local-data/numbers_import_latest.json', { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    state.importSnapshot = await response.json();
    renderAll();
    setActiveTab('import');
  } catch (error) {
    elements.importStatus.textContent = '找不到本機快照';
    elements.importSummary.innerHTML = `<div class="record-item"><p>${escapeHtml(error.message)}</p></div>`;
  }
});

elements.loadCloudImport.addEventListener('click', () => {
  loadCloudImportSnapshot({ afterLoadTab: 'import' }).catch((error) => {
    setCloudStatus(`雲端讀取失敗：${error.code || error.message}`);
  });
});

document.querySelector('#clearImport').addEventListener('click', () => {
  state.importSnapshot = null;
  renderAll();
});

document.querySelector('#exportImportedPayrollCsv').addEventListener('click', () => {
  if (!state.importSnapshot) return;
  const rows = [['分頁', '月份/區塊', '起始欄', '原始列', '欄位', '值']];
  for (const teacherSheet of state.importSnapshot.teacherSheets || []) {
    for (const block of teacherSheet.payrollBlocks || []) {
      for (const row of block.rows || []) {
        for (const cell of row.cells || []) {
          rows.push([teacherSheet.summary?.sheet || block.sheet, block.title, block.startColumn, row.row, cell.column, cell.value]);
        }
      }
    }
  }
  downloadFile('bearhigh-imported-teacher-payroll.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

elements.importStudentSearch.addEventListener('input', renderImport);
elements.importPayrollSearch.addEventListener('input', renderImport);

function renderStudentViews() {
  renderStudentCenter();
  renderStudentMatrix();
  renderStudentOverviews();
  renderClassRoster();
}

[
  elements.studentKeyword,
  elements.studentSheetFilter,
  elements.studentCourseFilter,
  elements.studentPaymentFilter,
  elements.studentDuplicateOnly
].forEach((element) => {
  element.addEventListener('input', renderStudentViews);
  element.addEventListener('change', renderStudentViews);
});

elements.rosterMonth.value = new Date().toISOString().slice(0, 7);
elements.rosterMonth.addEventListener('change', renderClassRoster);

elements.studentCenterRows.addEventListener('click', (event) => {
  const button = event.target.closest('[data-view-student]');
  if (!button) return;
  selectedStudentId = button.dataset.viewStudent;
  renderStudentCenter();
});

elements.studentDetail.addEventListener('click', (event) => {
  const fillButton = event.target.closest('[data-fill-student]');
  if (fillButton) {
    fillStudentIntoForms(fillButton.dataset.fillStudent);
    setActiveTab('events');
    renderAllocationPreview();
    return;
  }

  const profileButton = event.target.closest('[data-save-student-profile]');
  if (profileButton) {
    const studentId = profileButton.dataset.saveStudentProfile;
    const record = {
      studentId,
      updatedAt: new Date().toISOString(),
      status: elements.studentDetail.querySelector('.student-profile-status')?.value || 'active',
      followUpDate: elements.studentDetail.querySelector('.student-profile-followup')?.value || '',
      owner: elements.studentDetail.querySelector('.student-profile-owner')?.value.trim() || '',
      note: elements.studentDetail.querySelector('.student-profile-note')?.value.trim() || ''
    };
    state.studentProfiles[studentId] = record;
    renderAll();
    saveCloudRecord('studentProfiles', record, studentId).catch((error) => {
      setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
    });
    return;
  }

  const noteButton = event.target.closest('[data-add-student-note]');
  if (noteButton) {
    const studentId = noteButton.dataset.addStudentNote;
    const student = buildStudentIndexes().studentsById.get(studentId);
    const note = elements.studentDetail.querySelector('.student-note-text')?.value.trim() || '';
    if (!student || !note) return;
    const record = {
      id: nowId('note'),
      studentId,
      studentName: studentName(student),
      kind: elements.studentDetail.querySelector('.student-note-kind')?.value || '備註',
      note,
      createdAt: new Date().toISOString()
    };
    state.studentNotes.push(record);
    renderAll();
    saveCloudRecord('studentNotes', record).catch((error) => {
      setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
    });
  }
});

[
  elements.masterCourseKeyword,
  elements.masterCourseTermFilter,
  elements.masterCourseTeacherFilter,
  elements.masterCourseArchivedOnly
].forEach((element) => {
  element?.addEventListener('input', renderMasterCourses);
  element?.addEventListener('change', renderMasterCourses);
});

[
  elements.masterTeacherKeyword,
  elements.masterTeacherTermFilter,
  elements.masterTeacherArchivedOnly
].forEach((element) => {
  element?.addEventListener('input', renderMasterTeachers);
  element?.addEventListener('change', renderMasterTeachers);
});

elements.masterCourseRows?.addEventListener('click', async (event) => {
  const viewButton = event.target.closest('[data-view-master-course]');
  if (viewButton) {
    selectedMasterCourseId = viewButton.dataset.viewMasterCourse;
    renderMasterCourses();
    return;
  }
  const archiveButton = event.target.closest('[data-archive-master-course]');
  if (!archiveButton) return;
  const course = (state.manualCourses || []).find((row) => row.id === archiveButton.dataset.archiveMasterCourse);
  if (!course) return;
  const before = { ...course };
  course.archived = !course.archived;
  course.updatedAt = new Date().toISOString();
  renderAll();
  await recordAudit('course', course.id, course.archived ? 'archive' : 'restore', before, course, '課程主檔封存狀態更新');
  try {
    await saveCloudRecord('manualCourses', course);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.masterCourseDetail?.addEventListener('click', (event) => {
  const viewButton = event.target.closest('[data-view-master-course]');
  if (!viewButton) return;
  selectedMasterCourseId = viewButton.dataset.viewMasterCourse;
  setActiveTab('courses');
  renderMasterCourses();
});

elements.masterTeacherRows?.addEventListener('click', async (event) => {
  const viewButton = event.target.closest('[data-view-master-teacher]');
  if (viewButton) {
    selectedMasterTeacherId = viewButton.dataset.viewMasterTeacher;
    renderMasterTeachers();
    return;
  }
  const archiveButton = event.target.closest('[data-archive-master-teacher]');
  if (!archiveButton) return;
  const teacher = (state.manualTeachers || []).find((row) => row.id === archiveButton.dataset.archiveMasterTeacher);
  if (!teacher) return;
  const before = { ...teacher };
  teacher.archived = !teacher.archived;
  teacher.updatedAt = new Date().toISOString();
  renderAll();
  await recordAudit('teacher', teacher.id, teacher.archived ? 'archive' : 'restore', before, teacher, '老師主檔封存狀態更新');
  try {
    await saveCloudRecord('manualTeachers', teacher);
  } catch (error) {
    setCloudStatus(`雲端寫入失敗：${error.code || error.message}`);
  }
});

elements.masterTeacherDetail?.addEventListener('click', (event) => {
  const viewButton = event.target.closest('[data-view-master-course]');
  if (!viewButton) return;
  selectedMasterCourseId = viewButton.dataset.viewMasterCourse;
  setActiveTab('courses');
  renderMasterCourses();
});

elements.previewMasterImport?.addEventListener('click', () => {
  masterImportPreview = buildMasterImportPlan();
  renderMasterImportPreview();
  const stats = masterImportPreview.stats;
  setCloudStatus(`Dry-run 完成：學生 ${formatMoney(stats.students.added)} 新增、課程 ${formatMoney(stats.courses.added)} 新增、選課 ${formatMoney(stats.enrollments.added)} 新增`);
});

elements.applyMasterImport?.addEventListener('click', async () => {
  const plan = masterImportPreview || buildMasterImportPlan();
  if (!state.importSnapshot?.students?.length) {
    setCloudStatus('請先載入匯入快照');
    return;
  }
  const existingReceivables = new Set((state.receivables || []).map((receivable) => receivable.id));
  const newReceivables = plan.receivables.filter((receivable) => parseNumber(receivable.amount) > 0 && !existingReceivables.has(receivable.id));
  mergeByIdIntoState('manualStudents', plan.students);
  mergeByIdIntoState('manualTerms', plan.terms);
  mergeByIdIntoState('manualTeachers', plan.teachers);
  mergeByIdIntoState('manualCourses', plan.courses);
  mergeByIdIntoState('manualCourseEnrollments', plan.enrollments);
  mergeByIdIntoState('receivables', newReceivables);
  recomputeAllReceivables();
  masterImportPreview = buildMasterImportPlan();
  renderAll();
  setCloudStatus('主檔已寫入本機，開始同步雲端');
  try {
    await saveCloudRecordsBatch({
      manualStudents: plan.students,
      manualTerms: plan.terms,
      manualTeachers: plan.teachers,
      manualCourses: plan.courses,
      manualCourseEnrollments: plan.enrollments,
      receivables: newReceivables
    });
    setCloudStatus('主檔已同步雲端');
  } catch (error) {
    setCloudStatus(`主檔同步中斷：${error.code || error.message}`);
  }
});

document.querySelector('#exportStudentFilterCsv').addEventListener('click', () => {
  if (!getStudents().length) return;
  const { nameCounts, tuitionByStudent } = buildStudentIndexes();
  const manualCourseMap = manualCoursesById();
  const enrollmentMap = manualEnrollmentsByStudent();
  const rows = [[
    '學生ID',
    '學生',
    '分頁',
    '列',
    '學校',
    '課程',
    '學費欄位數',
    '繳費狀態',
    '同名筆數'
  ]];

  for (const student of getStudents()) {
    const tuitionEntries = tuitionByStudent.get(student.id) || [];
    if (!studentMatchesFilters(student, tuitionEntries, nameCounts)) continue;
    rows.push([
      student.id,
      studentName(student),
      student.sheet,
      student.row,
      studentSchool(student),
      [
        ...(student.selectedCourses || []).map(courseLabel),
        ...(enrollmentMap.get(student.id) || [])
          .map((enrollment) => manualCourseMap.get(enrollment.courseId))
          .filter(Boolean)
          .map(manualCourseLabel)
      ].join(' / '),
      tuitionEntries.length,
      studentEffectivePaymentState(student.id, tuitionEntries).label,
      nameCounts.get(studentName(student)) || 0
    ]);
  }

  downloadFile('bearhigh-filtered-students.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

document.querySelector('#exportGradeSummaryCsv').addEventListener('click', () => {
  if (!getStudents().length) return;
  const { tuitionByStudent } = buildStudentIndexes();
  const manualCourseMap = manualCoursesById();
  const enrollmentMap = manualEnrollmentsByStudent();
  const rows = [['分頁/年級', '學生', '學校', '課程', '收費摘要', '總學收合計', '繳費狀態']];
  for (const student of getStudents()) {
    const tuitionEntries = tuitionByStudent.get(student.id) || [];
    const sheet = elements.studentSheetFilter.value;
    if (sheet && student.sheet !== sheet) continue;
    const manualEnrollments = enrollmentMap.get(student.id) || [];
    const manualTuitionText = manualEnrollments.map((enrollment) => {
      const course = manualCourseMap.get(enrollment.courseId);
      return `${course ? manualCourseLabel(course) : enrollment.courseName} ${formatMoney(parseNumber(enrollment.tuitionAmount))}`;
    }).join('；');
    rows.push([
      student.sheet,
      studentName(student),
      studentSchool(student),
      [
        ...(student.selectedCourses || []).map(courseLabel),
        ...manualEnrollments.map((enrollment) => manualCourseMap.get(enrollment.courseId)).filter(Boolean).map(manualCourseLabel)
      ].join(' / '),
      [tuitionSummaryText(tuitionEntries, 8), manualTuitionText].filter(Boolean).join('；'),
      tuitionTotal(tuitionEntries) + studentManualTuitionTotal(student.id),
      studentEffectivePaymentState(student.id, tuitionEntries).label
    ]);
  }
  downloadFile('bearhigh-grade-summary.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

document.querySelector('#exportCourseSummaryCsv').addEventListener('click', () => {
  if (!getStudents().length) return;
  const { tuitionByStudent } = buildStudentIndexes();
  const manualCourseMap = manualCoursesById();
  const enrollmentMap = manualEnrollmentsByStudent();
  const rows = [['班級/課程', '分頁', '學生', '學校', '對應收費', '收費金額', '繳費狀態']];
  const selectedCourse = elements.studentCourseFilter.value;
  for (const student of getStudents()) {
    for (const course of student.selectedCourses || []) {
      const key = courseKey(course);
      if (selectedCourse && key !== selectedCourse) continue;
      const tuitionEntries = tuitionByStudent.get(student.id) || [];
      const courseFee = courseTuitionForStudent(student, key, tuitionEntries);
      rows.push([
        courseLabel(course),
        student.sheet,
        studentName(student),
        studentSchool(student),
        courseFee?.label || '',
        courseFee?.amount || '',
        studentEffectivePaymentState(student.id, tuitionEntries).label
      ]);
    }
    for (const enrollment of enrollmentMap.get(student.id) || []) {
      const course = manualCourseMap.get(enrollment.courseId);
      const key = manualCourseKey(enrollment.courseId);
      if (selectedCourse && key !== selectedCourse) continue;
      rows.push([
        course ? manualCourseLabel(course) : enrollment.courseName,
        course?.cohort || student.sheet,
        studentName(student),
        studentSchool(student),
        enrollment.paymentDate ? `${formatMoney(parseNumber(enrollment.tuitionAmount))} / ${enrollment.paymentDate}` : formatMoney(parseNumber(enrollment.tuitionAmount)),
        parseNumber(enrollment.tuitionAmount),
        studentEffectivePaymentState(student.id, tuitionEntries).label
      ]);
    }
  }
  downloadFile('bearhigh-course-summary.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

document.querySelector('#exportStudentMatrixCsv').addEventListener('click', () => {
  if (!getStudents().length) return;
  const { rows, courseColumns, feeColumns, tuitionByStudent } = filteredStudentMatrixData();
  const header = [
    '分頁',
    '列',
    '姓名',
    '高中/學校',
    '國中',
    '年級',
    '繳費狀態',
    '總學收',
    ...courseColumns.map((column) => `課程｜${column.label}`),
    ...feeColumns.map((column) => `收費｜${column.label}`)
  ];
  const csvRows = [header];
  for (const student of rows) {
    const tuitionEntries = tuitionByStudent.get(student.id) || [];
    const courseSet = new Set((student.selectedCourses || []).map(courseKey));
    for (const enrollment of manualEnrollmentsByStudent().get(student.id) || []) {
      courseSet.add(manualCourseKey(enrollment.courseId));
    }
    const feeByKey = new Map(tuitionEntries.map((entry) => [`${entry.column}|${entry.header}|${entry.kind}`, entry]));
    for (const enrollment of manualEnrollmentsByStudent().get(student.id) || []) {
      feeByKey.set(`manualFee:${enrollment.courseId}`, {
        kind: 'manual',
        value: [
          formatMoney(parseNumber(enrollment.tuitionAmount)),
          enrollment.paymentDate || ''
        ].filter(Boolean).join(' / ')
      });
    }
    csvRows.push([
      student.sheet,
      student.row,
      studentName(student),
      studentSchool(student),
      student.profile?.juniorHigh || '',
      student.profile?.grade || '',
      studentEffectivePaymentState(student.id, tuitionEntries).label,
      tuitionTotal(tuitionEntries) + studentManualTuitionTotal(student.id),
      ...courseColumns.map((column) => courseSet.has(column.key) ? '✓' : ''),
      ...feeColumns.map((column) => tuitionEntryDisplayValue(feeByKey.get(column.key)))
    ]);
  }
  downloadFile('bearhigh-student-matrix.csv', toCsv(csvRows), 'text/csv;charset=utf-8');
});

document.querySelector('#exportClassRosterCsv').addEventListener('click', () => {
  const course = elements.studentCourseFilter.value;
  if (!course || !getStudents().length) return;
  const rows = [['課程', '學生ID', '學生', '分頁', '列', '學校', '收費', '繳費狀態', 'CRM狀態']];
  const courseName = studentCourseLabelForKey(course);
  for (const { student, tuitionEntries } of rosterRowsForCurrentCourse()) {
    const manualEnrollment = isManualCourseKey(course) ? manualEnrollmentForStudentCourse(student.id, manualCourseIdFromKey(course)) : null;
    const courseFee = manualEnrollment
      ? { label: `${formatMoney(parseNumber(manualEnrollment.tuitionAmount))}${manualEnrollment.paymentDate ? ` / ${manualEnrollment.paymentDate}` : ''}` }
      : courseTuitionForStudent(student, course, tuitionEntries);
    rows.push([
      courseName,
      student.id,
      studentName(student),
      student.sheet,
      student.row,
      studentSchool(student),
      courseFee?.label || tuitionSummaryText(tuitionEntries, 1),
      studentEffectivePaymentState(student.id, tuitionEntries).label,
      studentStatusLabel(student.id)
    ]);
  }
  downloadFile('bearhigh-class-roster.csv', toCsv(rows), 'text/csv;charset=utf-8');
});

document.querySelector('#clearAll').addEventListener('click', () => {
  const button = document.querySelector('#clearAll');
  const now = Date.now();
  if (now > clearArmedUntil) {
    clearArmedUntil = now + 3500;
    button.textContent = '再按一次清除';
    window.setTimeout(() => {
      if (Date.now() > clearArmedUntil) {
        button.textContent = '清除本機草稿';
      }
    }, 3600);
    return;
  }

  state.termPrices.splice(0);
  state.refundCases.splice(0);
  state.tuitionPayments.splice(0);
  state.membershipEvents.splice(0);
  state.classTransfers.splice(0);
  state.payrollRuns.splice(0);
  state.payrollSettlements.splice(0);
  state.studentNotes.splice(0);
  state.manualStudents.splice(0);
  state.manualTerms.splice(0);
  state.manualTeachers.splice(0);
  state.manualCourses.splice(0);
  state.manualCourseEnrollments.splice(0);
  state.accountingAccounts = defaultAccountingAccounts();
  state.receivables.splice(0);
  state.paymentLedger.splice(0);
  state.auditLogs.splice(0);
  state.studentProfiles = {};
  state.courseSessionPlans = {};
  state.importSnapshot = null;
  payrollPreview = null;
  sessionPlanEditorKey = '';
  clearArmedUntil = 0;
  button.textContent = '清除本機草稿';
  renderAll();
});

// Google access is requested on demand, per source and per signed-in user.
const el = id => document.getElementById(id);
const googleSessions = new Map();
let googleSourceGeneration = 0;
let sheetPaymentDraft = null;
async function googleReader(scope) {
  const user = auth.currentUser;
  if (!user) throw Error('請先登入帳務 APP。');
  let entry = googleSessions.get(scope);
  if (entry?.uid !== user.uid || entry.until <= Date.now()) {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/' + scope);
    provider.setCustomParameters({login_hint:user.email});
    const result = await reauthenticateWithPopup(user,provider);
    const token = GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    if (!token || user.uid !== auth.currentUser?.uid) throw Error('Google 授權未完成。');
    entry = {uid:user.uid,token,until:Date.now()+45*60*1000};
    googleSessions.set(scope,entry);
  }
  return async url => {
    if (user.uid !== auth.currentUser?.uid) throw Error('登入狀態已變更。');
    const res = await fetch(url,{headers:{Authorization:'Bearer '+entry.token},cache:'no-store'});
    if (!res.ok) {
      if (res.status===401 || res.status===403) googleSessions.delete(scope);
      throw Error('Google 讀取失敗（'+res.status+'），請確認帳號權限及對應 API 已啟用。');
    }
    return res.json();
  };
}
function action(label, click) {
  const btn=document.createElement('button');
  btn.type='button'; btn.className='ghost'; btn.textContent=label;
  btn.onclick=async()=>{
    btn.disabled=true;
    try { await click(); }
    catch(e) { message(btn.parentElement,e.message); }
    finally {btn.disabled=false;}
  };
  return btn;
}
function message(target,text) {
  if (!target) return;
  const p=document.createElement('p'); p.textContent=text; target.append(p);
}
function clearGoogleSources() {
  googleSourceGeneration++;
  el('sourceResult').replaceChildren();
  el('calendarCandidates').replaceChildren();
}
function rosterCandidates(students, person) {
  const linked = person.id && students.filter(s => String(s.sourceSheetStudentId || '') === person.id);
  if (linked?.length) return linked;
  return students.filter(s => normalizedCompareText(studentName(s)) === normalizedCompareText(person.name));
}
function rosterIdentityConflict(student, person) {
  return (student.sourceSheetStudentId && String(student.sourceSheetStudentId) !== person.id)
    || normalizedCompareText(studentName(student)) !== normalizedCompareText(person.name);
}
function appStudentFor(person) {
  const students = getStudents().filter(s => belongsToTab(s, person.tab));
  const candidates = rosterCandidates(students, person);
  if (candidates.length > 1 || candidates.some(s => rosterIdentityConflict(s, person)
    || (studentSchool(s) && person.school && normalizedCompareText(studentSchool(s)) !== normalizedCompareText(person.school)))) {
    throw Error('App 學生編號、姓名或學校無法唯一對應，請先核對學生主檔。');
  }
  return candidates[0];
}
function startSheetEnrollment(person,bill,period) {
  const student=appStudentFor(person);
  const form=elements.quickEnrollmentForm;
  form.reset();
  el("enrollmentSourceBill").replaceChildren();
  elements.quickEnrollmentStudentSearch.value=person.name;
  syncQuickEnrollmentStudentOptions();
  elements.quickEnrollmentStudent.value=student?.id || '';
  fillQuickEnrollmentStudent(student?.id || '');
  const cohorts = Array.from(elements.quickEnrollmentCohort.options, o => o.value);
  const cohort = student?.sheet || cohorts.find(c => c.normalize('NFKC').includes(person.tab.slice(0,3)+'高')) || person.tab.slice(0,3);
  elements.quickEnrollmentCohort.value=cohort;
  if (!elements.quickEnrollmentCohort.value) throw Error('APP 缺少此屆對應的年級。');
  syncQuickEnrollmentFormOptions(getStudents(),{preserveCourses:false});
  form.elements.studentName.value=person.name;
  form.elements.highSchool.value=person.school || studentSchool(student || {});
  form.elements.paymentDate.value='';
  form.elements.note.value=bill ? bill.tab+' 第 '+bill.row+' 列，本期應繳 '+bill.total : person.tab+' 報名名冊';
  setActiveTab('movement-ledger');
  if (!bill) {
    const rosterCourses = person.courses.filter(c => c.title.startsWith(period));
    const cards = Array.from(elements.quickEnrollmentCourses.querySelectorAll('[data-quick-course-id]'));
    const manual = [];
    elements.quickEnrollmentPricingMode.value = 'manual';
    for (const entry of rosterCourses) {
      const name = entry.title.slice(period.length);
      const matches = cards.filter(card => matchesBillCourse(manualCoursesById().get(card.dataset.quickCourseId), {name}, '【核對】'+period));
      if (matches.length !== 1) { manual.push(name); continue; }
      const card = matches[0];
      const check = card.querySelector('[name=courseIds]');
      if (check.disabled) continue;
      card.querySelector('[data-quick-first-class]').value='';
      check.checked = true;
      card.classList.add('is-selected');
      card.querySelector('[data-quick-tuition]').value = '';
    }
    message(el('enrollmentSourceBill'),'名冊 '+period+'｜'+rosterCourses.map(c=>c.title.slice(period.length)).join('、')+'。'+
      (manual.length ? '需核對班別：'+manual.join('、')+'。' : '')+'尚無帳單金額，請套用適用的合報或輸入實際分攤。');
    renderQuickEnrollmentPreview();
    return;
  }
  elements.quickEnrollmentPricingMode.value='manual';
  // A billed increment can differ from the revenue allocated to each course.
  // Only suggest allocations for a new bill with no historical adjustments.
  const box=el('enrollmentSourceBill');
  box.replaceChildren();
  message(box,'核對表第 '+bill.row+' 列｜'+bill.subjects.map(s=>s.name+' '+s.subtotal).join('、')+'｜合報折扣 '+bill.discount+'｜前期已繳 '+bill.credit+'｜本期應繳 '+bill.total);
  const selects=bill.subjects.map(subject=>{
    const label=document.createElement('label');
    label.textContent=subject.name+' 對應 APP 課程';
    const select=document.createElement('select');
    select.add(new Option('請選擇',''));
    for (const card of elements.quickEnrollmentCourses.querySelectorAll('[data-quick-course-id]')) {
      if (!card.querySelector('[name=courseIds]').disabled) select.add(new Option(card.querySelector('strong').textContent,card.dataset.quickCourseId));
    }
    const exact = Array.from(select.options).filter(o => matchesBillCourse(manualCoursesById().get(o.value), subject, bill.tab));
    if (exact.length === 1) select.value = exact[0].value;
    label.append(select);box.append(label);return select;
  });
  box.append(action('帶入勾選科目與金額草稿',()=>{
    if (form.elements.studentName.value!==person.name || form.elements.studentId.value!==(student?.id||'') || form.elements.cohort.value!==cohort) throw Error('選取學生已變更，請重查核對表。');
    const ids=selects.map(s=>s.value);
    if (ids.some(v=>!v) || new Set(ids).size!==ids.length) throw Error('請逐科選擇不同的 APP 課程。');
    const cards=ids.map(id=>elements.quickEnrollmentCourses.querySelector('[data-quick-course-id="'+CSS.escape(id)+'"]'));
    if (cards.some(c=>!c || c.querySelector('[name=courseIds]').disabled)) throw Error('課程名單已更新，請重新查詢。');
    const discounts = distributeAmountEven(bill.discount, bill.subjects);
    const adjustments = distributeAmountEven(bill.other, bill.subjects);
    const amounts = bill.subjects.map((subject, i) => ({amount: subject.subtotal - discounts[i].amount - adjustments[i].amount}));
    for (const c of elements.quickEnrollmentCourses.querySelectorAll('[data-quick-course-id]')) {
      c.querySelector('[name=courseIds]').checked=false;c.classList.remove('is-selected');
    }
    cards.forEach((c,i)=>{
      c.querySelector('[name=courseIds]').checked=true;c.classList.add('is-selected');
      c.querySelector('[data-quick-tuition]').value=bill.priorBase || bill.credit ? '' : amounts[i].amount;
      c.querySelector('[data-quick-first-class]').value=billMovementDate(bill.subjects[i],'進');
    });
    elements.quickEnrollmentPricingMode.value='manual';
    renderQuickEnrollmentPreview();
    if ((bill.priorBase || bill.credit) && student) {
      elements.quickEnrollmentPricingMode.value='general_current';
      try {
        const plan=enrollmentPricing(quickEnrollmentCourseRowsFromForm());
        const paid=plan.prior.reduce((sum,row)=>sum+row.paidAmount,0);
        if (plan.prior.length && paid===bill.credit && plan.money.due===bill.total) {
          renderQuickEnrollmentPreview();
          message(box,'已核對原款與本期補繳金額，請確認逐科分攤、第一堂及實收日期。');
          return;
        }
      } catch { /* Retain the bill as a manual reconciliation draft. */ }
      elements.quickEnrollmentPricingMode.value='manual';
      renderQuickEnrollmentPreview();
    }
    message(box,bill.priorBase || bill.credit ? '有前期抵扣。請核對新科收入分攤，本次補繳金額已保留在備註。' : '已將核對表列出的優惠平分至各科，請核對科目金額與實際進班日。');
  }));
}
function matchesBillCourse(course, subject, tab) {
  const term = tab.match(/【核對】\[(\d{3})-\d-([12])\]/);
  if (!course || !term) return false;
  if (/暑期/.test(course.sourceGroup || '')) return false;
  return course.term === term[1]+'學年度'+(term[2]==='1'?'上':'下')+'學期' &&
    billingCourseName(subject.name) === billingCourseName(course.courseName);
}
function startSheetPayment(person,bill) {
  const student=appStudentFor(person);
  if (!student || !Array.from(elements.batchPaymentStudent.options).some(o=>o.value===student.id)) throw Error('該生尚無可對應的 APP 應收。');
  const form=elements.batchPaymentForm;
  const source = { tab:bill.tab, row:bill.row, total:bill.total, credit:bill.credit, subjects:bill.subjects.map(s => s.name).join('、') };
  const recorded = state.paymentLedger.filter(p => p.status === 'posted' && p.studentId === student.id &&
    p.sourceBill?.tab === source.tab && p.sourceBill?.total === source.total && p.sourceBill?.credit === source.credit &&
    p.sourceBill?.subjects === source.subjects);
  const outstanding = Math.max(0,bill.total - recorded.reduce((sum,p) => sum + parseNumber(p.amount),0));
  if (!outstanding) throw Error('此帳單本期金額為零或已有足額收款，請查看既有流水。');
  sheetPaymentDraft = {studentId:student.id,bill,source,outstanding};
  form.reset();
  elements.batchPaymentStudent.value=student.id;
  renderBatchPaymentChoices();
  const matching = new Set();
  const receivables = receivablesForBatchStudent();
  const courses = manualCoursesById();
  for (const subject of bill.subjects) {
    const found = receivables.filter(r => {
      const c = courses.get(r.courseId);
      return r.balance > 0 && matchesBillCourse(c, subject, bill.tab);
    });
    if (found.length === 1) matching.add(found[0].id);
  }
  for (const c of elements.batchPaymentReceivables.querySelectorAll('input')) c.checked=matching.size === bill.subjects.length && matching.has(c.value);

  if (matching.size === bill.subjects.length && !bill.priorBase && !bill.credit) {
    const rows = selectedBatchReceivables();
    const rawTotal = rows.reduce((sum,r) => sum+Math.max(parseNumber(r.amount),parseNumber(r.originalAmount)),0);
    if (rawTotal === bill.total+bill.discount+bill.other && !rows.some(r => postedPaymentAmountForReceivable(r.id)>0)) {
      form.elements.packageDiscount.value=bill.discount;
      form.elements.voucherAmount.value=bill.other;
    }
  }
  form.elements.date.value=todayIso();
  form.elements.paidAmount.value=outstanding;
  form.elements.installmentNote.value=bill.tab+' 第 '+bill.row+' 列｜合報折扣 '+bill.discount+'、前期扣抵 '+bill.credit+'、其他折扣 '+bill.other;
  renderBatchPaymentPreview();setActiveTab('accounting');
  form.scrollIntoView({block:'start'});
}
const lookup=el('lookupStudent');
lookup.onclick=async()=>{
  clearGoogleSources();
  const generation=googleSourceGeneration;
  const panel=el('sourceResult');
  lookup.disabled=true;panel.textContent='查詢中…';
  try {
    const tab=el('sourceCohort').value,name=el('sourceStudent').value.trim().replace(/\s*繳了$/,'');
    const get=await googleReader('spreadsheets.readonly');
    const [person,tabs]=await Promise.all([findRoster(get,tab,name),listBills(get)]);
    if (generation!==googleSourceGeneration) return;
    panel.replaceChildren();message(panel,[person.name,person.school,person.courses.map(c=>c.title+'（'+c.mark+'）').join('、')].filter(Boolean).join('｜'));
    const period = document.createElement('select');
    period.setAttribute('aria-label','報名學期');
    const periods = new Set(person.courses.map(c => c.title.match(/^\[[^\]]+\]/)?.[0]).filter(Boolean));
    for (const p of periods) period.add(new Option(p,p));
    if (periods.size) panel.append(period,action('帶入學生進班表單',()=>startSheetEnrollment(person,null,period.value)));
    const select=document.createElement('select');select.setAttribute('aria-label','學費核對表');
    const grade=tab.slice(-1);
    const relevant=tabs.filter(t=>!/^【核對】\[\d{3}-\d-\d\]/.test(t) || t.includes('-'+({一:1,二:2,三:3})[grade]+'-'));
    if (!relevant.length) {message(panel,'此年級目前沒有【核對】學費單，可先使用名冊資料。');return;}
    relevant.forEach(t=>select.add(new Option(t,t)));panel.append(select);
    const output=document.createElement('div');select.onchange=()=>output.replaceChildren();
    panel.append(action('讀取所選學費單',async()=>{
      const title=select.value;output.replaceChildren();
      const bills=await findBills(get,title,person);
      if (select.value!==title || generation!==googleSourceGeneration) return;
      if (!bills.length) message(output,'該張核對表查無對應學生與學校。');
      for (const b of bills) {
        const card=document.createElement('section');
        message(card,'第 '+b.row+' 列｜'+b.grade+' '+b.school+'｜'+b.subjects.map(s=>s.name+' '+s.subtotal).join('、'));
        message(card,'合報 '+b.combo+'，折扣 '+b.discount+'，前期原價 '+b.priorBase+'，已繳扣抵 '+b.credit+'，其他折扣 '+b.other+'，本期應繳 '+b.total);
        card.append(action('帶入入班草稿',()=>startSheetEnrollment(person,b)),action('帶入收款草稿',()=>startSheetPayment(person,b)));output.append(card);
      }
    }),output);
  } catch(e) {if (generation===googleSourceGeneration) panel.textContent=e.message;}
  finally {lookup.disabled=false;}
};
for (const id of ['sourceCohort','sourceStudent']) el(id).addEventListener('input',clearGoogleSources);
el('calendarLookup').onclick=async e=>{
  const button=e.currentTarget, panel=el('calendarCandidates'), key=selectedPayrollSessionPlanKey(),month=elements.payrollCalcMonth.value;
  if (!key) {panel.textContent='請先選擇月份及老師名單區塊。';return;}
  button.disabled=true;panel.textContent='讀取本月行事曆…';
  try {
    const events=await monthEvents(await googleReader('calendar.events.readonly'),month);
    if (key!==selectedPayrollSessionPlanKey() || !auth.currentUser) {panel.replaceChildren();return;}
    panel.replaceChildren();
    const filter=document.createElement('input');filter.placeholder='依班別或科目篩選';filter.setAttribute('aria-label','篩選行事曆堂次');panel.append(filter);
    const choices=events.map(event=>{
      const label=document.createElement('label'), check=document.createElement('input');
      check.type='checkbox';label.append(check, event.date+' '+event.title);panel.append(label);
      return {check,label,...event};
    });
    filter.oninput=()=>choices.forEach(c=>c.label.hidden=!c.title.includes(filter.value.trim()));
    panel.append(action('將勾選日期加入堂次草稿',()=>{
      if (key!==selectedPayrollSessionPlanKey()) throw Error('班別或月份已變更，請重新讀取行事曆。');
      const dates=choices.filter(c=>c.check.checked).map(c=>c.date);
      if (!dates.length || new Set(dates).size!==dates.length) throw Error('請勾選本班的上課事件，同日多堂請人工核對。');
      addCalendarDraft(choices.filter(c=>c.check.checked),panel);
    }));
  } catch(err) {panel.textContent=err.message;} finally {button.disabled=false;}
};
function addCalendarDraft(events,panel) {
  const rows = currentPayrollSessionRows();
  if (validateSessionDatePlan(rows).length || (elements.payrollSessionDates.value.trim() && !rows.length)) throw Error('請先核對現有日期草稿。');
  const byDate = new Map(rows.map(row=>[row.date,row]));
  let changed = false;
  for (const event of events) {
    const original = byDate.get(event.date);
    const hours = event.hours ?? null;
    if (original?.courseTitle === event.title && (original.hours ?? null) === hours) continue;
    byDate.set(event.date,{...original,date:event.date,courseTitle:event.title,hours});
    changed = true;
  }
  panel.replaceChildren();
  if (!changed) {
    message(panel,'勾選的日期、課名與時數都已在草稿中。');
    return;
  }
  const ordered = [...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)).map((row,i)=>({...row,sessionNo:i+1}));
  payrollSessionVerificationDraft = Object.fromEntries(ordered.map(row=>[payrollSessionDraftKey(row),{
    ...(row.termSessionNo ? {termSessionNo:row.termSessionNo} : {}), courseTitle:row.courseTitle || '', hours:row.hours ?? null, verifiedHeadcount:row.verifiedHeadcount ?? '', verificationNote:row.verificationNote || ''
  }]));
  elements.payrollSessionDates.value = sessionDatesToText(ordered);
  elements.payrollCalcSessions.value = ordered.length;
  elements.payrollCalendarChecked.checked = false;
  elements.payrollSessionDates.dispatchEvent(new Event('input'));
  message(panel,'已帶入草稿，請核對日期與點名後儲存。');
}

// These reviews compare the signed-in App view with on-demand Google reads.
let reviewEpoch = 0;
const reviewBox = el('reviewResults');
const isActiveMark = mark => mark === '1' || mark === 'v';
const belongsToTab = (student,tab) => {
  const cohort = String(student.sheet || '').normalize('NFKC');
  return cohort === tab.slice(0,3) || cohort.includes(tab.slice(0,3)+'高');
};
function reviewList(parent, title) {
  const details=document.createElement('details'), summary=document.createElement('summary');
  summary.textContent=title; details.append(summary); parent.append(details); return details;
}
function startReview(id, run) {
  const button=el(id);
  button.onclick=async()=>{
    const epoch=++reviewEpoch, uid=auth.currentUser?.uid;
    const active=()=>epoch===reviewEpoch && !!uid && auth.currentUser?.uid===uid;
    reviewBox.textContent='讀取中…'; button.disabled=true;
    try {
      if (!uid || reviewLoadedUid!==uid) throw Error('請先登入並完成雲端帳務載入。');
      await run(active);
    } catch(err) { if (epoch===reviewEpoch) reviewBox.textContent=err.message; }
    finally {button.disabled=false;}
  };
}
async function readGrades() {
  const get=await googleReader('spreadsheets.readonly');
  return Promise.all(rosterTabs.map(tab=>read115Roster(get,tab)));
}
function reconcileGrade(grade) {
  const notes=[];
  const appStudents=getStudents().filter(s=>belongsToTab(s,grade.tab));
  const counts=new Map();
  for (const p of grade.people) counts.set(p.name,(counts.get(p.name)||0)+1);
  const matched=new Set();
  const courses=state.manualCourses.filter(c=>!c.archived && belongsToTab({sheet:c.cohort},grade.tab) && /^115學年度[上下]學期$/.test(c.term));
  const enrollmentMap=manualEnrollmentsByStudent();
  const gradeReceipts=new Map();
  for(const row of state.receivables){
    if(row.status==='void') continue;
    const key=row.studentId+'|'+row.courseId;
    gradeReceipts.set(key,[...(gradeReceipts.get(key)||[]),row]);
  }
  const courseMap=new Map(grade.columns.map(t=>[t,courses.filter(c=>matchesBillCourse(c,{name:t.replace(/^\[[^\]]+\]/,'')},'【核對】'+t))]));
  for(const p of grade.people){
    const label=grade.tab+' 第 '+p.row+' 列 '+p.name;
    const candidates=rosterCandidates(appStudents,p);
    if(candidates.length!==1 || (counts.get(p.name)!==1 && !candidates[0].sourceSheetStudentId)) {
      notes.push(label+'｜'+(!candidates.length?'App 查無同名學生':'同名，請核對身分')); continue;
    }
    const student=candidates[0];
    if(rosterIdentityConflict(student,p)){notes.push(label+'｜學生編號與姓名對應衝突');continue;}
    matched.add(student.id);
    const school=studentSchool(student);
    if (p.school && normalizedCompareText(school)!==normalizedCompareText(p.school)){
      notes.push(label+'｜學校：Sheet '+p.school+'／App '+(school||'空白')); continue;
    }
    const enrolled=new Set((enrollmentMap.get(student.id)||[]).filter(e=>!['archived','withdrawn'].includes(e.status)).map(e=>e.courseId));
    const marks=new Map(p.courses.map(c=>[c.title,c.mark]));
    const mapped=new Set();
    for(const [title,options] of courseMap){
      const mark=marks.get(title)||'';
      if(options.length!==1){
        if(mark) notes.push(label+'｜'+title+'：Sheet '+mark+'，App '+(options.length?'課程對應不唯一':'無對應課程'));
        continue;
      }
      const course=options[0];mapped.add(course.id);
      const has=enrolled.has(course.id);
      const receipts=gradeReceipts.get(student.id+'|'+course.id)||[];
      const paid=receipts.some(r=>r.paidAmount>0 && r.balance===0);
      if(mark && !isActiveMark(mark)) notes.push(label+'｜'+title+'：Sheet 標記「'+mark+'」待核，App '+(has?'在班':'無在班紀錄'));
      else if(has!==isActiveMark(mark)) notes.push(label+'｜'+title+'：Sheet '+(mark||'空白')+'／App '+(has?'在班':(paid?'已收款，首堂待登記':'無在班紀錄')));
      if(mark==='1' && !paid) notes.push(label+'｜'+title+'：Sheet 已繳，App 查無付清應收');
      if(mark!=='1' && paid) notes.push(label+'｜'+title+'：App 已付清，Sheet '+(mark||'空白'));
    }
    for(const c of courses) if(enrolled.has(c.id) && !mapped.has(c.id)) notes.push(label+'｜App 在班 '+c.term+c.courseName+'，Sheet 課程無唯一對應');
  }
  for(const s of appStudents) if(!matched.has(s.id) && !counts.has(studentName(s))) notes.push(grade.tab+' '+studentName(s)+'｜僅在 App，請核對歷史身分');
  return notes;
}
function showImportedIssues() {
  const box=reviewList(reviewBox,'12/1 匯入時的待核清單');
  const grade=document.createElement('select'),kind=document.createElement('select');
  grade.setAttribute('aria-label','待核年級'); kind.setAttribute('aria-label','待核類別');
  for(const t of [...rosterTabs,'其他']) grade.add(new Option(t,t));
  for(const t of ['入班生效日','學生','基本資料','選課','名冊差異','收款','退款／折扣','行事曆']) kind.add(new Option(t,t));
  const out=document.createElement('div');
  grade.onchange=kind.onchange=()=>out.replaceChildren();
  box.append(grade,kind,action('讀取待核項目',async()=>{
    const tab=grade.value, category=kind.value;
    const snap=await get(accountingRef('importReviews/verified-115-20261201/'+tab+'/'+category));
    if(!box.isConnected||grade.value!==tab||kind.value!==category)return;
    const rows=Object.values(snap.val()||{});out.replaceChildren();
    message(out,rows.length+' 項。這是匯入當時的核對紀錄。');
    let page=0;
    const more=action('再顯示 30 筆',()=>draw());
    function draw(){
      more.remove();
      for(const row of rows.slice(page,page+30)){
        const item=document.createElement('p');
        item.textContent=[row.name,row.row?'第 '+row.row+' 列':'',row.field,row.reason].filter(Boolean).join('｜');
        if(row.name && rosterTabs.includes(tab)) item.append(action('查最新報名及學費單',()=>{
          el('sheetLookup').open=true;el('sourceCohort').value=tab;el('sourceStudent').value=row.name;
          el('lookupStudent').click();el('sheetLookup').scrollIntoView({block:'start'});
        }));
        out.append(item);
      }
      page+=30;if(page<rows.length)out.append(more);
    }
    draw();
  }),out);
}
startReview('reviewRoster',async active=>{
  const grades=await readGrades();
  if(!active())return;
  reviewBox.replaceChildren();
  showImportedIssues();
  for(const grade of grades){
    const items=reconcileGrade(grade);
    const group=reviewList(reviewBox,grade.tab+'｜'+grade.people.length+' 位名冊學生，'+items.length+' 項差異或待核');
    for(const line of items) message(group,line);
    if(!items.length) message(group,'本次姓名、學校、選課與已繳標記核對相符。');
  }
});
function reviewMovement(change,card){
  const {person,title,label}=change;
  const period=title.match(/^\[[^\]]+\]/)?.[0];
  if(!period)return;
  const subject=title.slice(period.length);
  const incoming=label==='可能新進／加科', leaving=label==='可能退科';
  if(!incoming&&!leaving)return;
  const openDraft=(bill)=>{
    if(incoming){
      const single={...person,courses:[{title,mark:change.to}]};
      startSheetEnrollment(single,bill,period);
      return;
    }
    const s=appStudentFor(person);
    if(!s) throw Error('找不到唯一的 App 學生，請先核對名冊。');
    const rows=withdrawalEligibleReceivables().filter(r=>r.studentId===s.id && matchesBillCourse(manualCoursesById().get(r.courseId),{name:subject},'【核對】'+title));
    if(rows.length!==1) throw Error('找不到唯一的該科應收，請先核對帳務。');
    const form=elements.withdrawalRefundForm;
    form.reset(); elements.withdrawalStudentSearch.value=''; syncWithdrawalFormOptions(s.id);
    elements.refundReceivable.value=rows[0].id;
    const billed=bill?.subjects.find(item=>matchesBillCourse(manualCoursesById().get(rows[0].courseId),item,'【核對】'+title));
    form.elements.date.value=billed ? billMovementDate(billed,'退') : '';
    if(bill) form.elements.note.value=bill.tab+' 第 '+bill.row+' 列；請核對實退金額';
    renderRefundPreview();setActiveTab('movement-ledger');form.scrollIntoView({block:'start'});
  };
  card.append(action('開啟'+(incoming?'進班':'退班')+'草稿，自填日期',()=>openDraft(null)));
  card.append(action('查這一期學費單',async()=>{
    const get=await googleReader('spreadsheets.readonly');
    const tabs=(await listBills(get)).filter(t=>t.startsWith('【核對】'+period));
    const result=document.createElement('div');card.append(result);
    if(!tabs.length) {message(result,'此期沒有學費核對表，請核對原單後填寫。');return;}
    for(const tab of tabs){
      const bills=await findBills(get,tab,person);
      for(const bill of bills){
        message(result,tab+' 第 '+bill.row+' 列，本期 '+formatMoney(bill.total)+'；'+bill.subjects.map(s=>[s.name,formatMoney(s.subtotal),s.info,s.note].filter(Boolean).join(' ')).join('、'));
        result.append(action('用這張單開啟草稿',()=>openDraft(bill)));
      }
    }
    if(!result.childNodes.length)message(result,'查無姓名及學校吻合的學費單。');
  }));
}
startReview('reviewChanges',async active=>{
  const grades=await readGrades();
  if(!active())return;
  const people=grades.flatMap(g=>g.people);
  const key='bearhigh.review.115.v1.'+auth.currentUser.uid;
  const original=localStorage.getItem(key);
  let baseline=original && JSON.parse(original);
  if (!baseline) {
    const snap=await get(accountingRef('reviewBaselines/115-import-20261201'));
    if(!active())return;
    const imported=snap.val();
    if(imported?.at && Array.isArray(imported.people)) baseline={at:imported.at,people:imported.people.map(p=>({...p,courses:p.courses||[]}))};
  }
  const changes=changesSince(baseline?.people||people,people);
  reviewBox.replaceChildren();
  message(reviewBox,baseline?'自 '+new Date(baseline.at).toLocaleString('zh-TW')+' 起有 '+changes.length+' 項異動。':'此裝置首次核對。可用目前名冊建立比對基準。');
  showImportedIssues();
  for(const c of changes){
    const section=reviewList(reviewBox,[c.person.tab,c.person.name,c.title,c.label].join(' '));
    if(c.title)message(section,'Sheet 標記：'+(c.from||'空白')+' → '+(c.to||'空白'));
    reviewMovement(c,section);
  }
  reviewBox.append(action(baseline?'確認看過，更新此裝置基準':'建立此裝置比對基準',()=>{
    if(!active() || localStorage.getItem(key)!==original)throw Error('基準已改變，請重查。');
    localStorage.setItem(key,JSON.stringify({at:new Date().toISOString(),people}));
    message(reviewBox,'已保存本次名冊基準。');
  }));
});

startReview('reviewCalendar',async active=>{
  const month=selectedMonthlyWorkflowMonth();
  if(month<'2026-08' || month>'2027-07')throw Error('請選擇 115 學年的結算月份。');
  const term=month<'2027-02'?'115學年度上學期':'115學年度下學期';
  const courses=state.manualCourses.filter(c=>!c.archived && !/暑期/.test(c.sourceGroup||'') && c.term===term && !/國文|社會|蔣明/.test([c.subject,c.courseName,c.teacherName].join(' ')));
  if(!courses.length)throw Error('該學期查無可核對的課程主檔。');
  const all=await monthEvents(await googleReader('calendar.events.readonly'),month);
  const events=all.filter(e=>/數學|物理|化學|生物|地科|英文/.test(e.title));
  if(!active())return;
  if(!events.length){reviewBox.textContent='這個月未找到高中部課程事件。';return;}
  // Only curriculum terms are sent. Free-text notes, names, locations and dates stay in the browser.
  const titles=events.map(e=>calendarCourseHint(e.title));
  const unique=[...new Set(titles)];
  const labels=courses.map(c=>[calendarGrade(c.cohort),calendarCourseHint(c.courseName),calendarCourseHint(c.sourceGroup||'')].filter(Boolean).join(' '));
  const local=['127.0.0.1','localhost'].includes(location.hostname);
  const endpoint=local?'/api/calendar-review':'https://asia-east1-sciencebear-admin.cloudfunctions.net/bearhigh-calendar-review';
  const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+await auth.currentUser.getIdToken()},body:JSON.stringify({titles:unique,courses:labels})});
  if(!res.ok)throw Error('模型服務未完成（'+res.status+'），請確認高中部模型服務已啟用。');
  const {indices}=await res.json();
  if(!Array.isArray(indices)||indices.length!==unique.length||indices.some(i=>!Number.isInteger(i)||i < -1||i>=courses.length))throw Error('模型回覆不完整，請重查。');
  if(!active()||selectedMonthlyWorkflowMonth()!==month)return;
  reviewBox.replaceChildren();
  message(reviewBox,month+' 行事曆｜逐班確認後帶入堂次草稿。');
  const grouped=new Map();
  events.forEach((e,i)=>{
    const index=indices[unique.indexOf(titles[i])];
    const special=/模考|停課|取消|休課|不收費|考試|預計/.test(e.title);
    const course=special?null:courses[index];
    const key=course?.id||'';
    if(!grouped.has(key)) grouped.set(key,{course,events:[]});
    grouped.get(key).events.push(e);
  });
  for(const {course,events:group} of grouped.values()){
    const section=reviewList(reviewBox,(course?manualCourseLabel(course):'需人工確認')+'｜'+group.length+' 筆');
    for(const e of group)message(section,e.date+' '+e.title);
    if(course)section.append(action('帶入這班的堂次草稿',()=>{
      if(!active()||selectedMonthlyWorkflowMonth()!==month)throw Error('月份已改變，請重查。');
      const dates=group.map(e=>e.date);
      if(new Set(dates).size!==dates.length)throw Error('同班同日多筆事件，請在堂次工具核對。');
      syncPayrollMonthFields(month);setActiveTab('payroll');
      openPayrollRosterBlock('manualCourse::'+course.id);
      addCalendarDraft(group,el('calendarCandidates'));
    }));
  }
});

function startGoogleSignIn() {
  setCloudStatus('前往 Google 登入');
  elements.loginGateStatus.textContent = '前往 Google 登入';
  signInWithPopup(auth, googleProvider).catch((error) => {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(error?.code)) {
      elements.loginGateStatus.textContent = '改用跳轉登入';
      setCloudStatus('改用跳轉登入');
      return signInWithRedirect(auth, googleProvider);
    }
    showAuthError(error);
    return null;
  });
}

elements.signInGoogle.addEventListener('click', () => {
  startGoogleSignIn();
});

elements.loginGateSignIn.addEventListener('click', () => {
  startGoogleSignIn();
});

elements.signOutGoogle.addEventListener('click', async () => {
  await signOut(auth);
});

getRedirectResult(auth).catch((error) => {
  showAuthError(error);
});

onAuthStateChanged(auth, (user) => {
  reviewLoadedUid = '';
  reviewEpoch++;
  el('reviewResults').replaceChildren();
  if (currentUser?.uid !== user?.uid) { sheetPaymentDraft = null; googleSessions.clear(); clearGoogleSources(); el("enrollmentSourceBill").replaceChildren(); }
  renderAuth(user);
  if (user) {
    loadCloudImportSnapshot({ afterLoadTab: 'monthly-workflow' }).catch((error) => {
      if (currentUser?.uid !== user.uid) return;
      if (/permission[ _-]?denied/i.test([error.code, error.message].join(' '))) {
        elements.appShell.hidden = true;
        elements.loginGate.hidden = false;
        elements.loginGateSignIn.textContent = '選擇其他 Google 帳號';
        elements.loginGateStatus.textContent = '這個帳號沒有高中帳務權限。請改選原本的帳務管理員帳號。';
        return;
      }
      setCloudStatus(`雲端讀取失敗：${error.code || error.message}`);
    });
  }
});

const initialMonth = currentMonthIso();
if (!elements.payrollCalcMonth.value) elements.payrollCalcMonth.value = initialMonth;
if (!elements.payrollSettlementMonth.value) elements.payrollSettlementMonth.value = elements.payrollCalcMonth.value || initialMonth;
if (elements.cleanPayrollMonth && !elements.cleanPayrollMonth.value) elements.cleanPayrollMonth.value = elements.payrollSettlementMonth.value || initialMonth;
if (elements.monthlyWorkflowMonth && !elements.monthlyWorkflowMonth.value) elements.monthlyWorkflowMonth.value = elements.payrollSettlementMonth.value || initialMonth;

renderOptions();
renderAll();

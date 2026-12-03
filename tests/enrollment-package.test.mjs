import test from 'node:test';
import assert from 'node:assert/strict';
import {packageShares,planEnrollmentMoney} from '../public/js/enrollment-package.mjs';

const prior = [{courseId:'math',paidAmount:21600}];
const added = [{courseId:'physics'}];
const targets = new Map([['math',21100],['physics',21100]]);
test('加科合報保留前款，只補收差額，兩科各分攤 21100',()=>{
  const result=planEnrollmentMoney(prior,added,targets,true);
  assert.equal(result.due,20600);
  assert.deepEqual(result.transfers,[{from:'math',to:'physics',amount:500}]);
  assert.deepEqual(result.rows.map(r=>[r.paid,r.cash]),[[21100,0],[21100,20600]]);
  assert.equal(prior[0].paidAmount,21600);
});
test('未收差額時保留物理應收，不能重報原科或消失溢收',()=>{
  const result=planEnrollmentMoney(prior,added,targets,false);
  assert.deepEqual(result.rows.map(r=>[r.paid,r.cash]),[[21100,0],[500,0]]);
  assert.throws(()=>planEnrollmentMoney(prior,prior,targets,true));
  assert.throws(()=>planEnrollmentMoney([{courseId:'math',paidAmount:42500}],added,targets,false));
});
test('非整除套餐保留每一元',()=>assert.deepEqual(packageShares(41000,3),[13667,13667,13666]));

import {resolveMembershipEventSession} from '../public/js/sessions.mjs';
test('舊退班的學期堂次依生效日在當月定位',()=>{
  const month=[{sessionNo:1,date:'2026-11-04'},{sessionNo:2,date:'2026-11-11'}];
  assert.deepEqual(resolveMembershipEventSession({source:'withdrawalRefund',date:'2026-11-11',sessionNo:'19'},month,2),{sessionNo:2,source:'date'});
});

import {monthlyPayrollMembership} from '../public/js/sessions.mjs';
test('整期晚入班依日期計薪，當日退出；跨月延續在班狀態', () => {
  const sessions = [5,12,19,26].map((day,i) => ({sessionNo:i+1,date:'2026-11-'+String(day).padStart(2,'0')}));
  const active = events => monthlyPayrollMembership(events,'2026-11',sessions,4,true).effective.activeSessionNos;
  assert.deepEqual(active([{action:'加入',date:'2026-11-12',sessionNo:1},{action:'退出',date:'2026-11-26'}]), [2,3]);
  assert.deepEqual(active([{action:'加入',date:'2026-11-13'}]), [3,4]);
  assert.deepEqual(active([{action:'加入',date:'2026-12-01'}]), []);
  assert.deepEqual(active([{action:'加入',date:'2026-10-28'},{action:'退出',date:'2026-11-05'}]), []);
});

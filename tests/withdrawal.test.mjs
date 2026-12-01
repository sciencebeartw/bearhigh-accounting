import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildReceivableReallocation,
  calculateWithdrawalRefund,
  remainingWithdrawalPrice,
  distributeRemainingTuition,
  withdrawalPerSessionAmount
} from '../public/js/withdrawal.mjs';

test('three to two subjects reprices package before refunding attended sessions', () => {
  const result = calculateWithdrawalRefund({
    paidTotal: 61800,
    remainingTuition: 42200,
    sessionsTaken: 6,
    unitPrice: 1000
  });

  assert.equal(result.attendedCharge, 6000);
  assert.equal(result.refundAmount, 13600);
});

test('two to one subject uses the confirmed single-subject price', () => {
  const result = calculateWithdrawalRefund({
    paidTotal: 42200,
    remainingTuition: 21600,
    sessionsTaken: 6,
    unitPrice: 1000
  });

  assert.equal(result.refundAmount, 14600);
});

test('remaining package tuition is distributed without losing rounding remainder', () => {
  const rows = distributeRemainingTuition(42200, [{ id: 'a' }, { id: 'b' }]);
  assert.deepEqual(rows.map((row) => row.amount), [21100, 21100]);
});

test('manual zero refund remains distinguishable from the automatic refund', () => {
  const result = calculateWithdrawalRefund({
    paidTotal: 21600,
    remainingTuition: 0,
    sessionsTaken: 6,
    unitPrice: 1000,
    refundAmount: '0'
  });
  assert.equal(result.computedRefund, 15600);
  assert.equal(result.refundAmount, 0);
  assert.equal(result.refundOverrideProvided, true);
  assert.equal(result.refundDifference, -15600);
});

test('withdrawn roster uses the recorded withdrawal unit price instead of 24-session average', () => {
  assert.equal(withdrawalPerSessionAmount({
    status: 'withdrawn',
    amount: 20000,
    sessionCount: 24,
    sessionsTaken: 20,
    unitPrice: 1000
  }), 1000);
  assert.equal(withdrawalPerSessionAmount({ amount: 21600, sessionCount: 24 }), 900);
});

test('package repricing creates balanced internal transfers after the external refund', () => {
  const transfers = buildReceivableReallocation([
    { id: 'withdrawn', paidAmount: 20600, amount: 6000 },
    { id: 'remain-a', paidAmount: 20600, amount: 21100 },
    { id: 'remain-b', paidAmount: 20600, amount: 21100 }
  ], 'withdrawn', 13600);
  assert.deepEqual(transfers, [
    { fromReceivableId: 'withdrawn', toReceivableId: 'remain-a', amount: 500 },
    { fromReceivableId: 'withdrawn', toReceivableId: 'remain-b', amount: 500 }
  ]);
  assert.equal(transfers.reduce((sum, row) => sum + row.amount, 0), 1000);
});

test('a refund larger than the withdrawn subject credit first transfers the whole shortfall', () => {
  assert.deepEqual(buildReceivableReallocation([
    {id:'drop',paidAmount:3000,amount:1000},
    {id:'keep',paidAmount:24000,amount:18000}
  ],'drop',8000), [{fromReceivableId:'keep',toReceivableId:'drop',amount:6000}]);
});


test('退科沿用原方案，特殊價不覆蓋一般單科價', () => {
  const standard = {total:21600};
  const custom = {total:18000};
  assert.equal(remainingWithdrawalPrice(standard,[custom],''),standard);
  assert.equal(remainingWithdrawalPrice(standard,[custom],'學測組合'),custom);
  assert.equal(remainingWithdrawalPrice(standard,[],'學測組合'),null);
  assert.equal(remainingWithdrawalPrice(null,[custom, {total:17000}],'學測組合'),null);
});

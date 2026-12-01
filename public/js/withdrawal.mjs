function money(value) {
  const parsed = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

export function calculateWithdrawalRefund(input = {}) {
  const paidTotal = Math.max(0, money(input.paidTotal));
  const sessionsTaken = Math.max(0, money(input.sessionsTaken));
  const unitPrice = Math.max(0, money(input.unitPrice) || 1000);
  const remainingTuition = Math.max(0, money(input.remainingTuition));
  const attendedCharge = sessionsTaken * unitPrice;
  const computedRefund = Math.max(0, paidTotal - remainingTuition - attendedCharge);
  const override = String(input.refundAmount ?? '').trim();
  const refundOverrideProvided = override !== '';
  const refundAmount = override === '' ? computedRefund : Math.max(0, money(override));
  return {
    paidTotal,
    sessionsTaken,
    unitPrice,
    remainingTuition,
    attendedCharge,
    computedRefund,
    refundAmount,
    refundOverrideProvided,
    refundDifference: refundAmount - computedRefund
  };
}

export function distributeRemainingTuition(total, rows = []) {
  const amount = Math.max(0, money(total));
  const validRows = rows.filter(Boolean);
  if (!validRows.length) return [];
  const base = Math.floor(amount / validRows.length);
  let remainder = amount - base * validRows.length;
  return validRows.map((row) => ({
    row,
    amount: base + (remainder-- > 0 ? 1 : 0)
  }));
}

export function withdrawalPerSessionAmount(input = {}) {
  const amount = Math.max(0, money(input.amount));
  const sessionCount = Math.max(1, money(input.sessionCount));
  if (input.status === 'withdrawn') {
    const unitPrice = Math.max(0, money(input.unitPrice));
    if (unitPrice > 0) return unitPrice;
    const sessionsTaken = Math.max(0, money(input.sessionsTaken));
    if (sessionsTaken > 0) return Math.round(amount / sessionsTaken);
  }
  return Math.round(amount / sessionCount);
}

export function buildReceivableReallocation(rows = [], refundTargetId = '', refundAmount = 0) {
  const normalized = rows.filter((row) => row?.id).map((row) => {
    const paidBefore = Math.max(0, money(row.paidAmount));
    const paidAfterRefund = paidBefore - (row.id === refundTargetId ? Math.max(0, money(refundAmount)) : 0);
    const desiredPaid = Math.max(0, money(row.amount));
    return { id: row.id, paidAfterRefund, desiredPaid };
  });
  const surpluses = normalized
    .filter((row) => row.paidAfterRefund > row.desiredPaid)
    .map((row) => ({ ...row, available: row.paidAfterRefund - row.desiredPaid }));
  const deficits = normalized
    .filter((row) => row.paidAfterRefund < row.desiredPaid)
    .map((row) => ({ ...row, needed: row.desiredPaid - row.paidAfterRefund }));
  const transfers = [];
  let surplusIndex = 0;
  let deficitIndex = 0;
  while (surplusIndex < surpluses.length && deficitIndex < deficits.length) {
    const surplus = surpluses[surplusIndex];
    const deficit = deficits[deficitIndex];
    const amount = Math.min(surplus.available, deficit.needed);
    if (amount > 0) {
      transfers.push({ fromReceivableId: surplus.id, toReceivableId: deficit.id, amount });
      surplus.available -= amount;
      deficit.needed -= amount;
    }
    if (surplus.available <= 0) surplusIndex += 1;
    if (deficit.needed <= 0) deficitIndex += 1;
  }
  return transfers;
}


export function remainingWithdrawalPrice(standardRule, configuredRules, originalPriceId) {
  if (!originalPriceId && standardRule) return standardRule;
  return configuredRules.length === 1 ? configuredRules[0] : null;
}

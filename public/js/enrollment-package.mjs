// Existing receipts stay on their original dates. A credit moves between subjects in
// equal debit/credit entries before the new cash receipt is allocated.
export function packageShares(total, count) {
  if (!Number.isSafeInteger(total) || total <= 0 || !Number.isInteger(count) || count < 1 || total < count) throw Error('請確認套餐金額與科數。');
  const base = Math.floor(total / count);
  return Array.from({length:count}, (_, i) => base + Number(i < total % count));
}

export function planEnrollmentMoney(existing, added, targets, collect) {
  const rows = [...existing, ...added].map(row => {
    const target = targets.get(row.courseId);
    const paid = row.paidAmount || 0;
    if (![target, paid].every(Number.isSafeInteger) || target < 0 || paid < 0) throw Error('請逐科確認有效金額。');
    return {courseId:row.courseId, target, paid, cash:0};
  });
  if (new Set(rows.map(row => row.courseId)).size !== rows.length) throw Error('同一科已有應收，請先查學生帳務。');
  const transfers = [];
  for (const from of rows.filter(row => row.paid > row.target)) {
    for (const to of rows.filter(row => row.paid < row.target)) {
      const amount = Math.min(from.paid - from.target, to.target - to.paid);
      if (amount <= 0) break;
      from.paid -= amount;
      to.paid += amount;
      transfers.push({from:from.courseId, to:to.courseId, amount});
    }
    if (from.paid > from.target) throw Error('原收超過套餐總價，請先核對溢收與退款。');
  }
  const due = rows.reduce((sum,row) => sum + row.target - row.paid, 0);
  for (const row of rows) {
    row.cash = collect ? row.target - row.paid : 0;
    row.paid += row.cash;
  }
  return {rows, transfers, due};
}

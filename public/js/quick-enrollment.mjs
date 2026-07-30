function normalizedDate(value) {
  const text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

export function validateQuickEnrollmentCourseRows(rows = []) {
  const errors = [];
  const seen = new Set();
  const normalizedRows = [];

  for (const row of rows) {
    const courseId = String(row?.courseId || '').trim();
    const courseName = String(row?.courseName || courseId || '未命名課程').trim();
    const amount = Math.round(Number(String(row?.tuitionAmount ?? '').replace(/,/g, '')));
    const firstClassDate = normalizedDate(row?.firstClassDate);
    if (!courseId) {
      errors.push('有一筆課程缺少課程代碼。');
      continue;
    }
    if (seen.has(courseId)) {
      errors.push(`${courseName} 被重複選取。`);
      continue;
    }
    seen.add(courseId);
    if (!Number.isFinite(amount) || amount <= 0) errors.push(`${courseName} 的實際收入必須大於 0。`);
    if (!firstClassDate) errors.push(`${courseName} 必須填學生第一堂日期。`);
    normalizedRows.push({ ...row, courseId, courseName, tuitionAmount: Number.isFinite(amount) ? amount : 0, firstClassDate });
  }

  if (!normalizedRows.length) errors.unshift('請至少勾選一門課。');
  return {
    rows: normalizedRows,
    totalTuition: normalizedRows.reduce((sum, row) => sum + Math.max(0, row.tuitionAmount), 0),
    errors
  };
}

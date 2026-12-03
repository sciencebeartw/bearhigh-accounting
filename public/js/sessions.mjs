function parseInteger(value) {
  const number = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(number) ? Math.round(number) : 0;
}

export function normalizeIsoDate(value) {
  const match = String(value ?? '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return '';
  const [, year, month, day] = match;
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export function parseCourseSessionDates(value) {
  const rows = [];
  for (const line of String(value ?? '').split(/\r?\n/)) {
    const matches = line.match(/\d{4}-\d{1,2}-\d{1,2}/g) || [];
    for (const match of matches) {
      const date = normalizeIsoDate(match);
      if (!date) continue;
      const status = matches.length === 1
        ? line.replace(match, '').replace(/^[\s|｜,，:：-]+/, '').trim()
        : '';
      rows.push({ sessionNo: rows.length + 1, date, status });
    }
  }
  return rows;
}

export function sessionDatesToText(sessions) {
  return (sessions || [])
    .slice()
    .sort((a, b) => Number(a.sessionNo || 0) - Number(b.sessionNo || 0))
    .map((session) => {
      const date = normalizeIsoDate(session.date);
      return date && session.status ? `${date} | ${session.status}` : date;
    })
    .filter(Boolean)
    .join('\n');
}

export function validateSessionDatePlan(sessions, expectedSessionCount = 0) {
  const rows = sessions || [];
  const errors = [];
  const expected = parseInteger(expectedSessionCount);
  if (!rows.length) return errors;
  if (expected > 0 && rows.length !== expected) {
    errors.push(`堂次日期 ${rows.length} 筆，與本月堂數 ${expected} 不一致。`);
  }

  for (let index = 0; index < rows.length; index += 1) {
    const current = normalizeIsoDate(rows[index]?.date);
    if (!current) {
      errors.push(`第 ${index + 1} 堂日期格式不正確。`);
      continue;
    }
    if (index === 0) continue;
    const previous = normalizeIsoDate(rows[index - 1]?.date);
    if (previous && current <= previous) {
      errors.push(`第 ${index + 1} 堂日期必須晚於第 ${index} 堂。`);
    }
  }

  return errors;
}

function resolveSessionNo(event, sessions, defaultSessions) {
  const explicitSessionNo = parseInteger(event.sessionNo);
  // Older withdrawal records kept the semester ordinal. Resolve their payroll month by date.
  if (explicitSessionNo > 0 && !(event.source === 'withdrawalRefund' && normalizeIsoDate(event.date))) {
    return {
      sessionNo: Math.min(Math.max(explicitSessionNo, 1), defaultSessions + 1),
      source: 'manual'
    };
  }

  const eventDate = normalizeIsoDate(event.date);
  if (!eventDate || !sessions.length) {
    return {
      sessionNo: 0,
      source: 'missing'
    };
  }

  const matchedSession = sessions.find((session) => normalizeIsoDate(session.date) >= eventDate);
  return {
    sessionNo: matchedSession ? Number(matchedSession.sessionNo) : defaultSessions + 1,
    source: 'date'
  };
}

export function resolveMembershipEventSession(event, sessionDateRows = [], defaultSessionCount = 0) {
  const defaultSessions = Math.max(0, parseInteger(defaultSessionCount));
  const sessions = (sessionDateRows || []).filter((session) => normalizeIsoDate(session.date));
  return resolveSessionNo(event || {}, sessions, defaultSessions);
}

export function effectiveSessionsForEvents(defaultSessionCount, events, sessionDateRows = [], options = {}) {
  const defaultSessions = Math.max(0, parseInteger(defaultSessionCount));
  const sessions = (sessionDateRows || []).filter((session) => normalizeIsoDate(session.date));
  const notes = [];
  const resolvedEvents = [];

  for (const event of events || []) {
    const resolved = resolveSessionNo(event, sessions, defaultSessions);
    const datePrefix = event.date ? `${event.date} ` : '';
    if (!resolved.sessionNo) {
      notes.push(`${datePrefix}${event.action || '異動'}未填堂次，且無堂次日期表`);
      continue;
    }

    const sourceNote = resolved.source === 'date' ? '（由日期推算）' : '';
    if (event.action === '退出') {
      notes.push(`${datePrefix}退出第 ${resolved.sessionNo} 堂${sourceNote}`);
    } else if (event.action === '加入') {
      notes.push(`${datePrefix}加入第 ${resolved.sessionNo} 堂${sourceNote}`);
    }
    resolvedEvents.push({ event, sessionNo: resolved.sessionNo });
  }

  resolvedEvents.sort((left, right) => (
    left.sessionNo - right.sessionNo ||
    String(left.event.date || '').localeCompare(String(right.event.date || '')) ||
    (left.event.action === '退出' ? -1 : 1)
  ));
  let active = Object.prototype.hasOwnProperty.call(options, 'initiallyActive')
    ? options.initiallyActive !== false
    : resolvedEvents[0]?.event.action !== '加入';
  let eventIndex = 0;
  const activeSessionNos = [];
  for (let sessionNo = 1; sessionNo <= defaultSessions; sessionNo += 1) {
    while (eventIndex < resolvedEvents.length && resolvedEvents[eventIndex].sessionNo <= sessionNo) {
      const action = resolvedEvents[eventIndex].event.action;
      if (action === '退出') active = false;
      if (action === '加入') active = true;
      eventIndex += 1;
    }
    if (active) activeSessionNos.push(sessionNo);
  }
  const activeFrom = activeSessionNos[0] || defaultSessions + 1;
  const activeUntil = activeSessionNos[activeSessionNos.length - 1] || 0;
  return {
    sessions: activeSessionNos.length,
    note: notes.join('；'),
    activeFrom,
    activeUntil,
    activeSessionNos
  };
}

// Determine membership at the start of this payroll month before applying this month's dates.
export function monthlyPayrollMembership(events, month, sessions, count, initiallyActive) {
  const ordered = events.slice().sort((a, b) =>
    String(a.date || a.month || '').localeCompare(String(b.date || b.month || '')) ||
    Number(a.sessionNo || 0) - Number(b.sessionNo || 0) ||
    String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  let active = initiallyActive && ordered[0]?.action !== '加入';
  const current = [];
  for (const event of ordered) {
    const period = String(event.date || event.month || '').slice(0, 7);
    if (period && period < month) active = event.action === '加入';
    else if (!period || period === month) current.push(event.date && sessions.length ? { ...event, sessionNo: '' } : event);
  }
  const effective = effectiveSessionsForEvents(count, current, sessions, { initiallyActive: active });
  return { effective, events: current };
}

export function buildSessionHeadcountRows(sessionDateRows = [], students = []) {
  const sessions = (sessionDateRows || [])
    .filter((session) => normalizeIsoDate(session.date))
    .slice()
    .sort((a, b) => Number(a.sessionNo || 0) - Number(b.sessionNo || 0));
  const defaultSessionCount = sessions.length;

  return sessions.map((session) => {
    const sessionNo = Number(session.sessionNo || 0);
    const activeStudents = (students || []).filter((student) => {
      if (Array.isArray(student.effective?.activeSessionNos)) {
        return student.effective.activeSessionNos.includes(sessionNo);
      }
      return sessionNo >= Number(student.effective?.activeFrom || 1) &&
        sessionNo <= Number(student.effective?.activeUntil ?? defaultSessionCount);
    });
    const joinedNames = [];
    const withdrawnNames = [];

    for (const student of students || []) {
      for (const event of student.events || []) {
        const resolved = resolveMembershipEventSession(event, sessions, defaultSessionCount);
        if (resolved.sessionNo !== sessionNo) continue;
        const suffix = event.movementType === '換班'
          ? `（${event.transferDirection || (event.action === '加入' ? '轉入' : '轉出')}）`
          : '';
        if (event.action === '加入') joinedNames.push(`${student.name}${suffix}`);
        if (event.action === '退出') withdrawnNames.push(`${student.name}${suffix}`);
      }
    }

    return {
      sessionNo,
      date: normalizeIsoDate(session.date),
      status: String(session.status || '').trim(),
      headcount: activeStudents.length,
      activeNames: activeStudents.map((student) => student.name).filter(Boolean),
      joinedNames: Array.from(new Set(joinedNames.filter(Boolean))),
      withdrawnNames: Array.from(new Set(withdrawnNames.filter(Boolean)))
    };
  });
}

function optionalHeadcount(value) {
  if (value === '' || value === null || value === undefined) return null;
  const parsed = Number(String(value).replace(/,/g, '').trim());
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}

export function applySessionAttendanceVerification(calculatedRows = [], sessionDateRows = []) {
  const verificationBySession = new Map((sessionDateRows || []).map((session) => [
    Number(session.sessionNo || 0),
    session
  ]));

  return (calculatedRows || []).map((row) => {
    const verification = verificationBySession.get(Number(row.sessionNo || 0)) || {};
    const verifiedHeadcount = optionalHeadcount(verification.verifiedHeadcount);
    const verificationNote = String(verification.verificationNote || '').trim();
    const calculatedHeadcount = Math.max(0, Number(row.headcount || 0));
    const difference = verifiedHeadcount === null ? null : verifiedHeadcount - calculatedHeadcount;
    const isOverride = difference !== null && difference !== 0;
    return {
      ...row,
      ...(verification.courseTitle ? {courseTitle:verification.courseTitle} : {}),
      ...(verification.hours != null ? {hours:verification.hours} : {}),
      calculatedHeadcount,
      verifiedHeadcount,
      verificationNote,
      headcount: verifiedHeadcount === null ? calculatedHeadcount : verifiedHeadcount,
      difference,
      isVerified: verifiedHeadcount !== null,
      isOverride,
      verificationError: verifiedHeadcount === null
        ? '尚未核對點名人數'
        : (isOverride && !verificationNote ? '人數與系統推算不同，請填差異原因' : '')
    };
  });
}

export function attendanceVerificationErrors(rows = [], options = {}) {
  const errors = [];
  if (options.calendarChecked === false) errors.push('尚未確認 Google 行事曆堂次。');
  for (const row of rows || []) {
    if (!row.verificationError) continue;
    const prefix = row.date ? `${row.date} ` : `第 ${row.sessionNo || '?'} 堂 `;
    errors.push(`${prefix}${row.verificationError}。`);
  }
  return errors;
}

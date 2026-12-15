// Salary maths used by the salary screens, challans and registers. Demo rules:
// PF 12% of Basic+DA (wage capped at 15,000), EPS 8.33% of it, ESIC 0.75% / 3.25% when monthly gross <= 21,000,
// OT paid per extra hour at (gross / days / 8) x multiplier.

export type Row = Record<string, any> & { id: string };

export const daysIn = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
};

export type Pay = {
  employee: Row; site?: Row; structure?: Row;
  days: number; present: number; absent: number; off: number; leave: number; paidDays: number; otHours: number;
  basic: number; da: number; hra: number; other: number; otAmount: number; gross: number;
  pfWage: number; pf: number; epsEr: number; epfEr: number; esic: number; esicEr: number; lwf: number; lwfEr: number;
  advance: number; fine: number; damage: number; deductions: number; net: number;
};

export type PayData = { employees: Row[]; sites: Row[]; structures: Row[]; attendance: Row[]; advances: Row[]; fines: Row[]; damages: Row[]; lwfRates: Row[] };

export function attendanceFor(attendance: Row[], employeeId: string, month: string) {
  return attendance.find((a) => a.employeeId === employeeId && a.month === month);
}

export function computePay(data: PayData, employee: Row, month: string): Pay {
  const site = data.sites.find((s) => s.id === employee.siteId);
  const structure = data.structures.find((s) => s.siteId === employee.siteId && s.designation === employee.designation);
  const rec = attendanceFor(data.attendance, employee.id, month);
  const marks = Object.values((rec?.days ?? {}) as Record<string, string>);
  const count = (c: string) => marks.filter((x) => x === c).length;
  const days = daysIn(month);
  const present = count("P") + count("H") * 0.5, absent = count("A") + count("H") * 0.5, off = count("WO"), leave = count("L");
  const paidDays = present + off + leave;
  const otHours = Object.values((rec?.ot ?? {}) as Record<string, number>).reduce((a, b) => a + Number(b || 0), 0);
  const ratio = paidDays / days;
  const part = (v: unknown) => Math.round(Number(v || 0) * ratio);
  const basic = part(structure?.basic), da = part(structure?.da), hra = part(structure?.hra), other = part(structure?.other);
  const fullGross = Number(structure?.basic || 0) + Number(structure?.da || 0) + Number(structure?.hra || 0) + Number(structure?.other || 0);
  const otAmount = Math.round((fullGross / days / 8) * Number(structure?.otMultiplier || 0) * otHours);
  const gross = basic + da + hra + other + otAmount;
  const pfOn = !!structure?.pf, esicOn = !!structure?.esic && fullGross <= 21000;
  const pfWage = pfOn ? Math.min(basic + da, 15000) : 0;
  const pf = Math.round(pfWage * 0.12), epsEr = Math.round(pfWage * 0.0833), epfEr = pf - epsEr;
  const esic = esicOn ? Math.ceil(gross * 0.0075) : 0, esicEr = esicOn ? Math.ceil(gross * 0.0325) : 0;
  const rate = data.lwfRates.find((r) => r.state === site?.state);
  const lwfDue = rate && Number(rate.month) === Number(month.slice(5)) && paidDays > 0;
  const lwf = lwfDue ? Number(rate.employee) : 0, lwfEr = lwfDue ? Number(rate.employer) : 0;
  // Advance: recover the monthly instalment until the advance is paid back
  const advance = data.advances.filter((a) => a.employeeId === employee.id && String(a.date).slice(0, 7) <= month).reduce((sum, a) => {
    const [ay, am] = String(a.date).slice(0, 7).split("-").map(Number);
    const [y, m] = month.split("-").map(Number);
    const earlier = ((y - ay) * 12 + (m - am)) * Number(a.monthlyRecovery || 0);
    return sum + Math.max(0, Math.min(Number(a.monthlyRecovery || 0), Number(a.amount || 0) - earlier));
  }, 0);
  const inMonth = (rows: Row[]) => rows.filter((r) => r.employeeId === employee.id && String(r.date).startsWith(month)).reduce((a, r) => a + Number(r.amount || 0), 0);
  const fine = inMonth(data.fines), damage = inMonth(data.damages);
  const earned = gross > 0;
  const deductions = earned ? pf + esic + lwf + advance + fine + damage : 0;
  return {
    employee, site, structure, days, present, absent, off, leave, paidDays, otHours, basic, da, hra, other, otAmount, gross,
    pfWage, pf, epsEr, epfEr, esic, esicEr, lwf, lwfEr, advance: earned ? advance : 0, fine, damage, deductions, net: gross - deductions,
  };
}

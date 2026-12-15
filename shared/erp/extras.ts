// Shared rules for the extra features: site boundary, minimum wages, month locks, e-invoice details.

export type LatLng = { lat: number; lng: number };

/** Straight-line distance between two GPS points, in metres. */
export function distanceMeters(a: LatLng, b: LatLng) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/** How far from the site's pin a person may be and still count as "at the site". */
export const DEFAULT_RADIUS = 200;
/** GPS on phones is rarely better than this; a worse reading is treated as "not verified". */
export const MAX_ACCURACY = 150;

/** Edits to these collections are refused once the month is closed. The value reads the month from a record. */
export const LOCKED_COLLECTIONS: Record<string, (d: any) => string> = {
  attendance: (d) => String(d.month ?? ""),
  extraPay: (d) => String(d.month ?? ""),
  advances: (d) => String(d.date ?? "").slice(0, 7),
  fines: (d) => String(d.date ?? "").slice(0, 7),
  damages: (d) => String(d.date ?? "").slice(0, 7),
};

/** Collections that are written only by the server, never through the generic data API. */
export const SERVER_ONLY = ["auditLog", "outbox", "checkins", "trails"];

/** Collections that can be loaded from Excel at go-live. */
export const IMPORTABLE = ["employees", "customers", "sites"];

export const SKILL_OF: Record<string, "Unskilled" | "Semi-skilled" | "Skilled"> = {
  "Security Guard": "Unskilled", "Housekeeping Staff": "Unskilled",
  "Head Guard": "Semi-skilled", Gunman: "Semi-skilled", "QRT Driver": "Semi-skilled", Telecaller: "Semi-skilled",
  Supervisor: "Skilled", "Field Officer": "Skilled", "Office Executive": "Skilled", Manager: "Skilled", "Branch Manager": "Skilled", "Associate Director": "Skilled", "Managing Director": "Skilled", "Chief Executive Officer": "Skilled",
};
export const SKILLS = ["Unskilled", "Semi-skilled", "Skilled"] as const;

/** Sample monthly minimum wages (basic + DA). They change every six months: update them in Payroll > Minimum Wages. */
export const SAMPLE_MIN_WAGES: { state: string; skill: string; monthly: number }[] = [
  ["Haryana", 11800, 13000, 14300], ["Uttar Pradesh", 11300, 12500, 13900], ["Rajasthan", 10700, 11800, 13000], ["Delhi", 18456, 20357, 22390],
].flatMap(([state, ...rates]) => SKILLS.map((skill, i) => ({ state: state as string, skill, monthly: rates[i] as number })));

export const STATE_CODES: Record<string, string> = { Haryana: "06", "Uttar Pradesh": "09", Rajasthan: "08", Delhi: "07" };

/** Seller details printed on e-invoices. Sample values: replace with the company's registered details. */
export const SELLER: Record<string, { gstin: string; name: string; addr: string; loc: string; pin: string; state: string }> = {
  "Shield Security Services": { gstin: "06AABCS1234F1Z5", name: "Shield Security Services Pvt Ltd", addr: "Plot 12, Sector 44", loc: "Gurugram", pin: "122003", state: "Haryana" },
  "CleanPro Facility Services": { gstin: "06AABCC5678G1Z2", name: "CleanPro Facility Services Pvt Ltd", addr: "Plot 12, Sector 44", loc: "Gurugram", pin: "122003", state: "Haryana" },
};

/** "2026-10" -> true when the string looks like a month. */
export const isMonth = (m: unknown) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m));

// Builds the e-invoice file (NIC schema 1.1) for one bill, ready to upload on the e-invoice portal (IRP).
import { SELLER, STATE_CODES } from "@shared/erp/extras";
import type { Row } from "./lib";

/** Sample service codes: confirm them with your GST consultant before uploading. */
export const SAC: Record<string, string> = { "Housekeeping Staff": "998533", default: "998525" };

const ddmmyyyy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const money = (n: number) => Math.round(n * 100) / 100;

export function eInvoice(bill: Row, customer: Row | undefined): { json: object[]; problems: string[] } {
  const problems: string[] = [];
  const seller = SELLER[bill.company ?? customer?.company ?? ""] ?? Object.values(SELLER)[0];
  if (!customer?.gstin) problems.push(`${customer?.name ?? "The client"} has no GSTIN. Add it on the client record.`);
  const buyerState = customer?.state ?? "Haryana";
  const lines: Row[] = bill.lines ?? [];
  const taxable = Number(bill.taxable), gst = Number(bill.cgst) + Number(bill.sgst) + Number(bill.igst);
  const rate = taxable ? Math.round((gst / taxable) * 10000) / 100 : 0;
  const inter = Number(bill.igst) > 0;
  let used = { c: 0, s: 0, i: 0 };
  const items = lines.map((l, idx) => {
    const last = idx === lines.length - 1;
    const amt = Number(l.amount);
    const c = last ? money(Number(bill.cgst) - used.c) : inter ? 0 : money((amt * rate) / 200);
    const s = last ? money(Number(bill.sgst) - used.s) : inter ? 0 : money((amt * rate) / 200);
    const i = last ? money(Number(bill.igst) - used.i) : inter ? money((amt * rate) / 100) : 0;
    used = { c: used.c + c, s: used.s + s, i: used.i + i };
    return {
      SlNo: String(idx + 1), PrdDesc: `${l.designation} - ${l.site}`, IsServc: "Y", HsnCd: SAC[l.designation] ?? SAC.default,
      Qty: money(Number(l.units) || 1), Unit: "OTH", UnitPrice: money(Number(l.rate)), TotAmt: money(amt), Discount: 0, AssAmt: money(amt),
      GstRt: rate, IgstAmt: i, CgstAmt: c, SgstAmt: s, TotItemVal: money(amt + c + s + i),
    };
  });
  const pin = Number(String(customer?.pin ?? "").replace(/\D/g, "")) || 122001;
  if (!customer?.pin) problems.push("The client has no PIN code, so a sample one (122001) was used.");
  const json = [{
    Version: "1.1",
    TranDtls: { TaxSch: "GST", SupTyp: "B2B", RegRev: "N", IgstOnIntra: "N" },
    DocDtls: { Typ: "INV", No: bill.number, Dt: ddmmyyyy(String(bill.date)) },
    SellerDtls: { Gstin: seller.gstin, LglNm: seller.name, Addr1: seller.addr, Loc: seller.loc, Pin: Number(seller.pin), Stcd: STATE_CODES[seller.state] },
    BuyerDtls: { Gstin: customer?.gstin ?? "", LglNm: customer?.name ?? "", Pos: STATE_CODES[buyerState] ?? "06", Addr1: String(customer?.address ?? "").slice(0, 100), Loc: String(customer?.address ?? "").split(",").at(-1)?.trim() || buyerState, Pin: pin, Stcd: STATE_CODES[buyerState] ?? "06" },
    ItemList: items,
    ValDtls: { AssVal: money(taxable), CgstVal: money(Number(bill.cgst)), SgstVal: money(Number(bill.sgst)), IgstVal: money(Number(bill.igst)), TotInvVal: money(Number(bill.total)) },
  }];
  return { json, problems };
}

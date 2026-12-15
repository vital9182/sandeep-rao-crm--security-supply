import { createContext, useContext, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/hooks/use-toast";
import type { Row } from "@shared/erp/payroll";

export type { Row };
export type Data = Record<string, Row[]>;
export type Me = { id: string; userId: string; name: string; isAdmin: boolean; access: string[]; companies: string[]; employeeId: string | null };

export async function api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(url, {
    method, credentials: "include",
    headers: body && !form ? { "Content-Type": "application/json" } : {},
    body: form ? (body as FormData) : body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || res.statusText);
  return res.status === 204 ? (null as T) : res.json();
}

export const showError = (e: unknown) => toast({ title: "Could not do that", description: (e as Error).message, variant: "destructive" });
export const done = (title: string) => toast({ title });

export const CompanyContext = createContext<string>("All");

/** Loads collections and applies the company switcher. */
export function useData(collections: string[]) {
  const company = useContext(CompanyContext);
  const key = Array.from(new Set(collections)).sort().join(",");
  const q = useQuery<Data>({ queryKey: ["data", key], queryFn: () => api("GET", `/api/data?c=${key}`), staleTime: 60_000 });
  const data = useMemo(() => {
    const out: Data = {};
    for (const c of key.split(",")) out[c] = (q.data?.[c] ?? []).filter((r) => company === "All" || !r.company || r.company === company);
    return out;
  }, [q.data, key, company]);
  return { data, loading: q.isLoading, error: q.error as Error | null };
}

export function useSave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ collection, record, remove }: { collection: string; record: Partial<Row>; remove?: boolean }) =>
      remove ? api("DELETE", `/api/data/${collection}/${record.id}`)
        : record.id ? api<Row>("PUT", `/api/data/${collection}/${record.id}`, record)
        : api<Row>("POST", `/api/data/${collection}`, record),
    onSuccess: () => Promise.all(["data", "org"].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
    onError: showError,
  });
}

export const rupees = (v: unknown) => `₹${Math.round(Number(v || 0)).toLocaleString("en-IN")}`;
const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (offset = 0) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
export const niceDate = (v: unknown) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "");
export const niceMonth = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
export const daysUntil = (date: string) => Math.round((new Date(`${date}T00:00:00`).getTime() - new Date(`${isoDate()}T00:00:00`).getTime()) / 86_400_000);
export const byId = (rows: Row[] | undefined, id: unknown) => rows?.find((r) => r.id === id);
export const sum = <T,>(rows: T[], f: (r: T) => unknown) => rows.reduce((a, r) => a + Number(f(r) || 0), 0);

/** The text that stands for a record in dropdowns and tables. */
export function labelOf(collection: string, r: Row | undefined, data: Data = {}): string {
  if (!r) return "";
  if (collection === "employees") return `${r.name} (${r.code})`;
  if (collection === "sites") return r.name;
  if (collection === "items") return [r.name, r.size, r.colour].filter(Boolean).join(" · ");
  if (collection === "bills") return `${r.number} · ${byId(data.customers, r.customerId)?.name ?? ""} · ${rupees(r.total)}`;
  if (collection === "leads") return r.organisation ? `${r.name} - ${r.organisation}` : r.name;
  if (collection === "questions") return `${r.activity}: ${r.question}`;
  return r.name ?? r.number ?? r.title ?? r.id;
}

export type Cell = string | number | null | undefined;

export async function exportExcel(fileName: string, headers: string[], rows: Cell[][]) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const sheet = [headers.map((value) => ({ value, fontWeight: "bold" as const })), ...rows.map((r) => r.map((value) => ({ value: value ?? "" })))];
  await writeXlsxFile(sheet as any, { columns: headers.map(() => ({ width: 20 })) } as any).toFile(`${fileName}.xlsx`);
}

export function downloadText(fileName: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function uploadFile(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  return (await api<{ url: string }>("POST", "/api/upload", form)).url;
}

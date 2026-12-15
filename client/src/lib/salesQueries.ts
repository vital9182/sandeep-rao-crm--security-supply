import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SalesRow } from "@shared/sales";

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, credentials: "include", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Request failed");
  return r.status === 204 ? (null as T) : r.json();
}

export type SalesSummary = {
  from: string; to: string;
  leadIds: string[]; // the Sales team lead(s): their report is the team's score
  people: { id: string; name: string }[];
  reports: SalesRow[];
  pending: { storyId: string; title: string; userId: string | null; userName: string; occurrenceDate: string | null; status: string }[];
};

/** Every report in the range (India dates). Kept for a minute; live sync refreshes it when anyone saves. */
export function useSalesSummary(from: string, to: string, enabled = true) {
  return useQuery<SalesSummary>({
    queryKey: ["sales", "summary", from, to],
    queryFn: () => call("GET", `/api/sales/summary?from=${from}&to=${to}`),
    enabled,
    staleTime: 60_000,
  });
}

export function useMySales(from: string, to: string, enabled = true) {
  return useQuery<{ reports: SalesRow[]; pending: SalesSummary["pending"] }>({
    queryKey: ["sales", "mine", from, to],
    queryFn: () => call("GET", `/api/sales/mine?from=${from}&to=${to}`),
    enabled,
    staleTime: 60_000,
  });
}

export function useStorySalesReport(storyId: string, enabled = true) {
  return useQuery<(SalesRow & { updatedAt: string }) | null>({
    queryKey: ["sales", "story", storyId],
    queryFn: () => call("GET", `/api/stories/${storyId}/sales-report`),
    enabled: !!storyId && enabled,
  });
}

export function useSaveSalesReport(storyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Record<string, unknown>) => call("PUT", `/api/stories/${storyId}/sales-report`, data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["sales"] }); qc.invalidateQueries({ queryKey: ["activity"] }); },
  });
}

export function useDeleteSalesReport(storyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call("DELETE", `/api/stories/${storyId}/sales-report`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sales"] }),
  });
}

export type DeskNumbers = { date: string; any: boolean; calls: number; connected: number; followUps: number; demosBooked: number; demosDone: number; orders: number } | null;
/** What the story's owner did in the Lead Desk that day, counted into report numbers. */
export function useStoryDeskNumbers(storyId: string, enabled = true) {
  return useQuery<DeskNumbers>({
    queryKey: ["sales", "desk-numbers", storyId],
    queryFn: () => call("GET", `/api/stories/${storyId}/desk-numbers`),
    enabled: !!storyId && enabled,
    staleTime: 30_000,
  });
}

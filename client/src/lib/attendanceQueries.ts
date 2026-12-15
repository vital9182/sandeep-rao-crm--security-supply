import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AttRow } from "@shared/attendance";

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, credentials: "include", headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Request failed");
  return r.json();
}
export type AttendanceData = { today: string; rows: AttRow[]; canMarkIds: string[] };

/** Present / absent per person and day (you see your team, or everyone if you are a founder / Chief of Staff). */
export function useAttendance(from: string, to: string) {
  return useQuery<AttendanceData>({ queryKey: ["attendance", from, to], queryFn: () => call("GET", `/api/attendance?from=${from}&to=${to}`), staleTime: 30_000 });
}
export function useMarkAttendance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { userId: string; date: string; mark: "absent" | "present" | null }) => call("PUT", "/api/attendance/mark", v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["attendance"] }),
  });
}

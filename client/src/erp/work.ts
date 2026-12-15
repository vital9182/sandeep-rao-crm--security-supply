// Data for the self-service screens (tasks, requests, learning).
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Person } from "@shared/erp/org";
import { api, done, Row, showError } from "./lib";

export type Task = Row & { title: string; assigneeId: string; assignedBy: string; acceptedAt: string | null; due: string; status: string; priority: string; comments: { by: string; at: string; text: string }[]; kind?: "Scheduled" | "Ad-hoc"; quadrant?: number; hours?: number; assignedAt?: string; doneAt?: string | null; quality?: number; rework?: number; verified?: boolean };
export type Step = { to: string; label: string; slaHours: number; approverName: string; decidedByName: string; startedAt: string | null; decidedAt?: string; decision?: string; note?: string };
export type Ask = Row & { number: string; typeName: string; kind: string; personId: string; personName: string; personCode: string; division: string; status: string; current: number; steps: Step[]; withName: string; dueAt: string | null; overdueHours: number; escalatedNames: string[]; forMe: boolean; canDecide: boolean };
export type AskData = { requests: Ask[]; types: (Row & { route: Step[] })[]; balance: { type: string; total: number; used: number; pending: number; left: number }[] };

export const useOrg = () => useQuery<Person[]>({ queryKey: ["org"], queryFn: () => api("GET", "/api/org"), staleTime: 60_000 });
export const useTasks = () => useQuery<Task[]>({ queryKey: ["tasks"], queryFn: () => api("GET", "/api/tasks"), staleTime: 15_000 });
export const useAsks = () => useQuery<AskData>({ queryKey: ["requests"], queryFn: () => api("GET", "/api/requests"), staleTime: 15_000 });
export const useLearning = () => useQuery<any[]>({ queryKey: ["learning"], queryFn: () => api("GET", "/api/learning"), staleTime: 15_000 });

/** One change to a self-service record, then refresh what it affects. */
export function useAct(...keys: string[]) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ url, body, method = "POST" }: { url: string; body?: unknown; method?: string; message?: string }) => api<any>(method, url, body),
    onSuccess: async (_r, v) => {
      await Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] })));
      if (v.message) done(v.message);
    },
    onError: showError,
  });
}

export const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
export const isLate = (t: Task) => t.status !== "Done" && new Date(t.due).getTime() < Date.now();
export const isWaitingTask = (t: Task, myId?: string | null) => t.assigneeId === myId && !t.acceptedAt;

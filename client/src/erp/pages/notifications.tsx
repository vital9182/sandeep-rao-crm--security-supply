import { useState } from "react";
import { Link } from "wouter";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Me } from "../lib";
import { isLate, isWaitingTask, useAsks, useLearning, useTasks } from "../work";

/** What is waiting for this person, across tasks, approvals and training. */
export function useInbox(me: Me) {
  const { data: tasks = [] } = useTasks();
  const { data: asks } = useAsks();
  const { data: courses = [] } = useLearning();
  const waiting = tasks.filter((t) => isWaitingTask(t, me.employeeId));
  const late = tasks.filter((t) => t.assigneeId === me.employeeId && !!t.acceptedAt && isLate(t));
  const approvals = (asks?.requests ?? []).filter((r) => r.forMe);
  const training = courses.filter((c) => c.mandatory && c.state !== "Completed");
  return [
    { n: waiting.length, text: `${waiting.length} task(s) sent to you, waiting to be accepted`, href: "/tasks/board" },
    { n: late.length, text: `${late.length} of your tasks are past their due time`, href: "/tasks/board" },
    { n: approvals.length, text: `${approvals.length} request(s) waiting for your approval`, href: "/services/approvals" },
    { n: training.length, text: `${training.length} mandatory training(s) to finish`, href: "/learning/mine" },
  ].filter((x) => x.n > 0);
}

export function Notifications({ me }: { me: Me }) {
  const items = useInbox(me);
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button variant="ghost" size="icon" aria-label={`Notifications: ${items.length}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Bell />
        {items.length > 0 && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{items.length}</span>}
      </Button>
      {open && <>
        <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
        <div className="fixed right-2 top-14 z-40 w-80 max-w-[calc(100vw-1rem)] divide-y rounded-xl border bg-card shadow-lg">
          {items.map((i) => <Link key={i.text} href={i.href} onClick={() => setOpen(false)} className="block p-3 text-sm hover:bg-muted">{i.text}</Link>)}
          {!items.length && <div className="p-3 text-sm text-muted-foreground">Nothing is waiting for you.</div>}
        </div>
      </>}
    </div>
  );
}

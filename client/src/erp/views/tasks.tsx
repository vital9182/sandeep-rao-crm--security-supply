// Task management, following the CRM's rules: work sent to you waits until you accept it with a date
// or decline it with a reason; it is arranged by the organisation hierarchy.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { Check, MessageSquare, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ASSOCIATE, managersOf, OPERATIONS, Person, PRIORITIES, SUPPORT_DIVISIONS, TASK_STATUSES, teamOf, TOP } from "@shared/erp/org";
import { BRANCHES } from "@shared/erp/modules";
import { api, isoDate, Me, niceDate, showError } from "../lib";
import { Badge, Card, DataTable, inputClass, Modal, Select, Stat } from "../ui";
import { isLate, isWaitingTask, Task, useAct, useOrg, useTasks, when } from "../work";

const useMe = () => useQuery<Me>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me") }).data!;
const personOptions = (people: Person[]) => people.filter((p) => p.status !== "Left").map((p) => ({ value: p.id, label: `${p.name} - ${p.designation} (${p.code})` }));
const PRIORITY_TONE = { Critical: "red", High: "amber", Medium: "grey", Low: "grey" } as const;

/** Who this person may give work to (the server enforces the same rule). */
function assignable(people: Person[], myId: string, admin: boolean) {
  const me = people.find((p) => p.id === myId);
  if (!me || admin) return people;
  const team = teamOf(people, me.id);
  const managers = new Set(people.map((p) => p.reportsTo));
  return people.filter((p) => p.id === me.id || team.has(p.id) || (p.division === me.division && me.division !== OPERATIONS) || (team.size > 0 && managers.has(p.id)));
}

export function NewTask({ onClose, assigneeId }: { onClose: () => void; assigneeId?: string }) {
  const me = useMe();
  const { data: people = [] } = useOrg();
  const act = useAct("tasks");
  const [v, setV] = useState({ title: "", description: "", assigneeId: assigneeId ?? me.employeeId ?? "", priority: "Medium", due: `${isoDate()}T18:00`, quadrant: "2", hours: "1" });
  const options = personOptions(assignable(people, me.employeeId ?? "", me.isAdmin));
  return (
    <Modal title="New task" onClose={onClose}>
      <label className="text-sm font-medium">What needs to be done?<input autoFocus className={inputClass} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
      <label className="text-sm font-medium">Details<textarea className={cn(inputClass, "h-20 py-2")} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></label>
      <label className="text-sm font-medium">Give it to<Select label="Give it to" value={v.assigneeId} onChange={(x) => setV({ ...v, assigneeId: x })} placeholder="Choose…" options={options} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Priority<Select label="Priority" value={v.priority} onChange={(x) => setV({ ...v, priority: x })} options={[...PRIORITIES]} /></label>
        <label className="text-sm font-medium">Due<input type="datetime-local" className={inputClass} value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} /></label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">How important is it?<Select label="How important is it?" value={v.quadrant} onChange={(x) => setV({ ...v, quadrant: x })} options={[{ value: "1", label: "Urgent and important" }, { value: "2", label: "Important, not urgent" }, { value: "3", label: "Urgent, not important" }, { value: "4", label: "Neither" }]} /></label>
        <label className="text-sm font-medium">Hours it should take<input type="number" min={0} max={40} className={inputClass} value={v.hours} onChange={(e) => setV({ ...v, hours: e.target.value })} /></label>
      </div>
      <Button disabled={!v.title.trim() || !v.assigneeId || act.isPending}
        onClick={() => act.mutate({ url: "/api/tasks", body: v, message: v.assigneeId === me.employeeId ? "Added to your work" : "Sent. It waits until they accept it." }, { onSuccess: onClose })}>Create task</Button>
    </Modal>
  );
}

function TaskDialog({ task, people, onClose }: { task: Task; people: Person[]; onClose: () => void }) {
  const me = useMe();
  const act = useAct("tasks");
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [due, setDue] = useState(task.due);
  const [declining, setDeclining] = useState(false);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const send = (action: string, value?: string, message?: string, after?: () => void, extra?: object) =>
    act.mutate({ url: `/api/tasks/${task.id}`, body: { action, value, ...extra }, message }, { onSuccess: after });
  const waiting = isWaitingTask(task, me.employeeId);
  return (
    <Modal wide title={task.title} description={`From ${name(task.assignedBy)} to ${name(task.assigneeId)} · due ${when(task.due)}`} onClose={onClose}>
      {task.description && <p className="whitespace-pre-line text-sm">{task.description}</p>}
      <div className="flex flex-wrap gap-2">
        <Badge text={task.priority} tone={PRIORITY_TONE[task.priority as keyof typeof PRIORITY_TONE]} />
        <Badge text={task.acceptedAt ? task.status : "Waiting to be accepted"} tone={task.acceptedAt ? "green" : "amber"} />
        {isLate(task) && <Badge text="Late" tone="red" />}
        {task.repeatId && <Badge text="Repeating" />}
      </div>
      {waiting ? (
        <Card className="space-y-2 p-3">
          {declining ? <>
            <textarea aria-label="Reason" className={cn(inputClass, "h-20 py-2")} placeholder="Why can you not take this? It goes back to the sender." value={reason} onChange={(e) => setReason(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeclining(false)}>Cancel</Button>
              <Button variant="destructive" disabled={!reason.trim()} onClick={() => send("decline", reason, "Declined and sent back", onClose)}>Decline and send back</Button>
            </div>
          </> : <>
            <label className="text-sm font-medium">When will you do it?<input type="datetime-local" className={inputClass} value={due} onChange={(e) => setDue(e.target.value)} /></label>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDeclining(true)}><X /> Decline</Button>
              <Button onClick={() => send("accept", undefined, "Added to your work", onClose, { due })}><Check /> Accept</Button>
            </div>
          </>}
        </Card>
      ) : task.acceptedAt && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">Status<Select label="Status" value={task.status} onChange={(x) => send("status", x)} options={[...TASK_STATUSES]} /></label>
          <label className="text-sm font-medium">Reassign<Select label="Reassign" value="" onChange={(x) => x && send("reassign", x, "Reassigned", onClose)} placeholder="Keep as it is" options={personOptions(assignable(people, me.employeeId ?? "", me.isAdmin))} /></label>
        </div>
      )}
      {task.status === "Done" && task.assigneeId !== me.employeeId && (me.isAdmin || task.assignedBy === me.employeeId) && (
        <Card className="space-y-2 p-3">
          <div className="text-sm font-semibold">{task.verified ? `Verified: quality ${task.quality}/5` : "Check this work"}</div>
          {!task.verified && <div className="flex flex-wrap items-center gap-1">{[1, 2, 3, 4, 5].map((q) => <Button key={q} size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={`Verify with quality ${q}`} onClick={() => send("verify", String(q), `Verified, ${q}/5`)}>{q}</Button>)}<span className="text-xs text-muted-foreground">Rate 1 to 5 to verify</span></div>}
          <div className="flex gap-2"><input aria-label="What to correct" className={inputClass} placeholder="Not right? Say what to correct" value={reason} onChange={(e) => setReason(e.target.value)} /><Button variant="outline" disabled={!reason.trim()} onClick={() => send("rework", reason, "Sent back for rework", onClose)}>Send back</Button></div>
        </Card>
      )}
      <div>
        <div className="mb-1 flex items-center gap-1 text-sm font-semibold"><MessageSquare className="h-4 w-4" /> Comments</div>
        {task.comments.map((c, i) => <div key={i} className="border-b py-1.5 text-sm"><b>{c.by}</b> <span className="text-xs text-muted-foreground">{when(c.at)}</span><div>{c.text}</div></div>)}
        <div className="mt-2 flex gap-2">
          <input aria-label="Comment" className={inputClass} placeholder="Write a comment" value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button variant="outline" disabled={!comment.trim()} onClick={() => send("comment", comment, undefined, () => setComment(""))}>Send</Button>
        </div>
      </div>
      {(me.isAdmin || task.assignedBy === me.employeeId) && (
        <Button variant="ghost" className="justify-self-start text-destructive" onClick={() => window.confirm("Delete this task?") && send("delete", undefined, "Task deleted", onClose)}><Trash2 /> Delete task</Button>
      )}
    </Modal>
  );
}

const BOARDS = [["mine", "Mine"], ["waiting", "Assigned to me"], ["given", "Assigned by me"], ["team", "My team"]] as const;

export function TaskBoard() {
  const me = useMe();
  const myId = me.employeeId;
  const search = useSearch();
  const person = new URLSearchParams(search).get("person");
  const [, go] = useLocation();
  const { data: tasks = [], isLoading } = useTasks();
  const { data: people = [] } = useOrg();
  const [board, setBoard] = useState<string>(me.isAdmin && !myId ? "team" : "mine");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [column, setColumn] = useState(""); // the one status shown on a phone
  const act = useAct("tasks");
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "—";
  const team = teamOf(people, myId ?? "");
  const inBoard = (t: Task, b: string) =>
    b === "mine" ? t.assigneeId === myId && !!t.acceptedAt
      : b === "waiting" ? isWaitingTask(t, myId)
      : b === "given" ? t.assignedBy === myId && t.assigneeId !== myId
      : me.isAdmin || team.has(t.assigneeId);
  const shown = tasks.filter((t) => (person ? t.assigneeId === person : inBoard(t, board)));
  const open = tasks.find((t) => t.id === openId);
  const boards = BOARDS.filter(([key]) => key !== "team" || me.isAdmin || team.size > 0);

  const onPhone = column || TASK_STATUSES.find((s) => shown.some((t) => t.status === s)) || TASK_STATUSES[0];

  return (
    <>
      <div className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap">
        {person ? (
          <><Badge text={`Showing work of ${name(person)}`} tone="amber" /><Button variant="outline" size="sm" onClick={() => go("/tasks/board")}><X /> Show my boards</Button></>
        ) : boards.map(([key, label]) => {
          const n = tasks.filter((t) => inBoard(t, key) && t.status !== "Done").length;
          return <Button key={key} variant={board === key ? "default" : "outline"} onClick={() => setBoard(key)}>{label} ({n})</Button>;
        })}
        <Button className="sm:ml-auto" onClick={() => setAdding(true)} disabled={!myId}><Plus /> New task</Button>
      </div>
      {!myId && <Card className="p-3 text-sm text-muted-foreground">This login is not linked to a person in the organisation, so it can view tasks but not send them.</Card>}
      <div className="flex flex-wrap gap-1.5 sm:hidden" role="group" aria-label="Status">
        {TASK_STATUSES.map((s) => <button key={s} onClick={() => setColumn(s)} aria-pressed={onPhone === s} className={cn("rounded-full border px-3 py-1.5 text-sm", onPhone === s ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>{s} ({shown.filter((t) => t.status === s).length})</button>)}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {TASK_STATUSES.map((status) => {
          const column = shown.filter((t) => t.status === status).sort((a, b) => a.due.localeCompare(b.due));
          return (
            <div key={status} data-column className={cn("min-w-0 flex-1 rounded-xl bg-muted/60 p-2 sm:block sm:min-w-52", onPhone !== status && "hidden")} aria-label={status}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => {
                const id = e.dataTransfer.getData("task");
                if (id) act.mutate({ url: `/api/tasks/${id}`, body: { action: "status", value: status } });
              }}>
              <div className="px-1 pb-2 text-sm font-semibold">{status} <span className="text-muted-foreground">({column.length})</span></div>
              <div className="space-y-2 sm:max-h-[60vh] sm:overflow-y-auto">
                {column.slice(0, 50).map((t) => (
                  <button key={t.id} draggable={!!t.acceptedAt} onDragStart={(e) => e.dataTransfer.setData("task", t.id)} onClick={() => setOpenId(t.id)}
                    className="block w-full rounded-lg border bg-card p-2.5 text-left shadow-sm hover:border-primary">
                    <div className="text-sm font-medium">{t.title}</div>
                    <div className="mt-1 text-xs text-muted-foreground">{t.assigneeId === myId ? `From ${name(t.assignedBy)}` : `With ${name(t.assigneeId)}`}</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Badge text={t.priority} tone={PRIORITY_TONE[t.priority as keyof typeof PRIORITY_TONE]} />
                      {!t.acceptedAt && <Badge text="Not accepted" tone="amber" />}
                      <span className={cn("text-xs", isLate(t) ? "font-semibold text-destructive" : "text-muted-foreground")}>{when(t.due)}</span>
                    </div>
                  </button>
                ))}
                {!column.length && <div className="px-1 py-4 text-center text-xs text-muted-foreground">{isLoading ? "Loading…" : "Nothing here"}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {open && <TaskDialog key={open.id} task={open} people={people} onClose={() => setOpenId(null)} />}
      {adding && <NewTask onClose={() => setAdding(false)} assigneeId={person ?? undefined} />}
    </>
  );
}

export function TaskTeam() {
  const me = useMe();
  const [, go] = useLocation();
  const { data: tasks = [] } = useTasks();
  const { data: people = [] } = useOrg();
  const [division, setDivision] = useState("");
  const [branch, setBranch] = useState("");
  const [only, setOnly] = useState("With tasks");
  const team = teamOf(people, me.employeeId ?? "");
  const members = people.filter((p) => p.status !== "Left" && (me.isAdmin || team.has(p.id)) && (!division || p.division === division) && (!branch || p.branch === branch));
  const rows = members.map((p) => {
    const mine = tasks.filter((t) => t.assigneeId === p.id);
    const open = mine.filter((t) => t.status !== "Done");
    return { id: p.id, name: p.name, code: p.code, designation: p.designation, division: p.division, branch: p.branch, manager: managersOf(people, p.id)[0]?.name ?? "",
      open: open.length, waiting: open.filter((t) => !t.acceptedAt).length, late: open.filter(isLate).length, blocked: open.filter((t) => t.status === "Blocked").length, done: mine.length - open.length };
  }).filter((r) => only === "Everyone" || r.open + r.done > 0).sort((a, b) => b.late - a.late || b.open - a.open);
  const total = (k: "open" | "waiting" | "late" | "blocked") => rows.reduce((a, r) => a + r[k], 0);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Open tasks" value={total("open")} /><Stat label="Not accepted yet" value={total("waiting")} /><Stat label="Late" value={total("late")} /><Stat label="Blocked" value={total("blocked")} />
      </div>
      <DataTable name="Team task overview" rows={rows as any}
        toolbar={<>
          <Select label="Division" className="w-52" value={division} onChange={setDivision} placeholder="All divisions" options={[OPERATIONS, ...SUPPORT_DIVISIONS]} />
          <Select label="Branch" className="w-36" value={branch} onChange={setBranch} placeholder="All branches" options={[...BRANCHES]} />
          <Select label="Show" className="w-36" value={only} onChange={setOnly} options={["With tasks", "Everyone"]} />
        </>}
        columns={[
          { label: "Name", value: (r) => r.name }, { label: "Designation", value: (r) => r.designation }, { label: "Division", value: (r) => r.division }, { label: "Branch", value: (r) => r.branch }, { label: "Reports to", value: (r) => r.manager },
          { label: "Open", value: (r) => r.open, right: true }, { label: "Not accepted", value: (r) => r.waiting, right: true },
          { label: "Late", value: (r) => r.late, right: true, render: (r) => (r.late ? <Badge text={String(r.late)} tone="red" /> : 0) },
          { label: "Blocked", value: (r) => r.blocked, right: true }, { label: "Done", value: (r) => r.done, right: true },
        ]}
        actions={(r) => <Button size="sm" variant="outline" onClick={() => go(`/tasks/board?person=${r.id}`)}>Tasks</Button>} />
    </>
  );
}

/** The hierarchy chart, built from each person's "Reports to". */
export function OrgChart() {
  const [, go] = useLocation();
  const { data: tasks = [] } = useTasks();
  const { data: all = [] } = useOrg();
  const [division, setDivision] = useState<string | null>(null);
  const people = all.filter((p) => p.status !== "Left");
  const open = (ids: Set<string>) => tasks.filter((t) => t.status !== "Done" && ids.has(t.assigneeId));
  const count = (ids: string[]) => {
    const list = open(new Set(ids));
    const late = list.filter(isLate).length;
    return list.length ? <span className="whitespace-nowrap text-xs">{list.length} open{late > 0 && <b className="ml-1 text-destructive">{late} late</b>}</span> : null;
  };
  const chip = (p: Person) => (
    <button key={p.id} onClick={() => go(`/tasks/board?person=${p.id}`)} className="flex w-full items-center justify-between gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-left hover:border-primary">
      <span className="min-w-0"><span className="block truncate text-sm font-medium">{p.name}</span><span className="block truncate text-xs text-muted-foreground">{p.designation}</span></span>
      {count([p.id])}
    </button>
  );
  const banner = (title: string, note: string, tone = "bg-[#1f2a44] text-white") => <div className={cn("rounded-xl px-4 py-2 text-center", tone)}><div className="font-semibold">{title}</div><div className="text-xs opacity-80">{note}</div></div>;
  const line = <div className="mx-auto h-4 w-px bg-border" />;
  const top = people.filter((p) => p.division === TOP);
  const associates = people.filter((p) => p.division === ASSOCIATE);
  const branchManagers = people.filter((p) => p.designation === "Branch Manager");

  return (
    <div className="space-y-1">
      <div className="mx-auto max-w-xl space-y-2">{banner(TOP, "Strategy · Approvals · Business direction")}<div className="grid gap-2 sm:grid-cols-2">{top.map(chip)}</div></div>
      {line}
      <div className="mx-auto max-w-xl space-y-2">{banner(ASSOCIATE, "Routine operations · Coordination · Follow-ups", "bg-amber-100 text-amber-900")}{associates.map(chip)}</div>
      {line}
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_1.5fr]">
        <div className="space-y-3">
          {banner("Operations", "Branch operations and field execution", "bg-blue-800 text-white")}
          {branchManagers.map((bm) => {
            const branches = BRANCHES.filter((b) => people.some((p) => p.branch === b && p.division === OPERATIONS && managersOf(people, p.id).some((m) => m.id === bm.id)));
            return (
              <Card key={bm.id} className="space-y-2 p-2">
                {chip(bm)}
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                  {branches.map((b) => {
                    const officers = people.filter((p) => p.branch === b && p.designation === "Field Officer");
                    const under = new Set(officers.flatMap((o) => Array.from(teamOf(people, o.id))));
                    return (
                      <div key={b} className="space-y-1.5 rounded-lg bg-muted/60 p-2">
                        <div className="text-center text-sm font-semibold">{b} Branch</div>
                        <div className="text-center text-xs text-muted-foreground">{officers.length} field officers · {under.size.toLocaleString("en-IN")} staff at sites</div>
                        {officers.map(chip)}
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
        <div className="space-y-3">
          {banner("Corporate / Support Divisions", "Company-wide functions", "bg-emerald-800 text-white")}
          <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SUPPORT_DIVISIONS.map((d) => {
              const members = people.filter((p) => p.division === d);
              const shown = members.filter((p) => p.designation !== "QRT Driver");
              const drivers = members.filter((p) => p.designation === "QRT Driver");
              return (
                <Card key={d} className="space-y-1.5 p-2">
                  <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold">{d}</span><span className="text-xs text-muted-foreground">Team {shown.length}</span></div>
                  {count(members.map((m) => m.id))}
                  {shown.map(chip)}
                  {drivers.length > 0 && <>
                    <button className="w-full rounded-lg bg-amber-100 px-2 py-1 text-left text-xs font-semibold text-amber-900" onClick={() => setDivision(division === d ? null : d)}>QRT Drivers - {drivers.length}</button>
                    {division === d && drivers.map(chip)}
                  </>}
                </Card>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function TaskRepeat() {
  const me = useMe();
  const { data: people = [] } = useOrg();
  const { data: rules = [] } = useQuery<any[]>({ queryKey: ["repeats"], queryFn: () => api("GET", "/api/repeats") });
  const act = useAct("repeats", "tasks");
  const blank = { title: "", assigneeId: me.employeeId ?? "", every: "Every day", weekday: 1, monthDay: 1, time: "18:00", priority: "Medium" };
  const [v, setV] = useState<any>(null);
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const schedule = (r: any) => (r.every === "Every week" ? `Every ${DAYS[r.weekday]}` : r.every === "Every month" ? `Day ${r.monthDay} of each month` : "Every day except Sunday");
  return (
    <>
      <DataTable name="Repeating tasks" rows={rules}
        toolbar={<Button onClick={() => (me.employeeId ? setV(blank) : showError(new Error("Sign in as a person in the organisation to set up tasks.")))}><Plus /> New repeating task</Button>}
        columns={[
          { label: "Task", value: (r) => r.title }, { label: "For", value: (r) => people.find((p) => p.id === r.assigneeId)?.name },
          { label: "Set up by", value: (r) => people.find((p) => p.id === r.createdBy)?.name }, { label: "When", value: (r) => `${schedule(r)} at ${r.time}` }, { label: "Started", value: (r) => niceDate(r.createdAt) },
        ]}
        actions={(r) => <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => window.confirm("Stop repeating this task?") && act.mutate({ url: `/api/repeats/${r.id}`, method: "DELETE" })}><Trash2 /></Button>} />
      {v && (
        <Modal title="New repeating task" onClose={() => setV(null)}>
          <label className="text-sm font-medium">Task<input className={inputClass} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
          <label className="text-sm font-medium">For<Select label="For" value={v.assigneeId} onChange={(x) => setV({ ...v, assigneeId: x })} options={personOptions(assignable(people, me.employeeId ?? "", me.isAdmin))} /></label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Repeats<Select label="Repeats" value={v.every} onChange={(x) => setV({ ...v, every: x })} options={["Every day", "Every week", "Every month"]} /></label>
            <label className="text-sm font-medium">Time<input type="time" className={inputClass} value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} /></label>
            {v.every === "Every week" && <label className="text-sm font-medium">Day<Select label="Day" value={String(v.weekday)} onChange={(x) => setV({ ...v, weekday: Number(x) })} options={DAYS.map((d, i) => ({ value: String(i), label: d }))} /></label>}
            {v.every === "Every month" && <label className="text-sm font-medium">Date of month<input type="number" min={1} max={28} className={inputClass} value={v.monthDay} onChange={(e) => setV({ ...v, monthDay: Number(e.target.value) })} /></label>}
          </div>
          <Button disabled={!v.title.trim() || act.isPending} onClick={() => act.mutate({ url: "/api/repeats", body: v, message: "Saved" }, { onSuccess: () => setV(null) })}>Save</Button>
        </Modal>
      )}
    </>
  );
}

// Training: video, reading and a quiz. Mandatory courses have a due date; managers see who is late.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileText, PlayCircle, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OPERATIONS, SUPPORT_DIVISIONS } from "@shared/erp/org";
import { api, Me, niceDate } from "../lib";
import { Badge, Card, DataTable, Letterhead, Modal, PrintSheet, Select, Stat } from "../ui";
import { useAct, useLearning } from "../work";

const TONE = { Completed: "green", Overdue: "red", "In progress": "amber", "Not started": "grey" } as const;
const Status = ({ state }: { state: string }) => <Badge text={state} tone={TONE[state as keyof typeof TONE]} />;

function Video({ url, onEnded }: { url: string; onEnded: () => void }) {
  const youtube = url.match(/(?:youtu\.be\/|[?&]v=)([\w-]{11})/)?.[1];
  if (youtube) {
    return (
      <div className="space-y-2">
        <iframe title="Lesson video" className="aspect-video w-full rounded-lg" src={`https://www.youtube-nocookie.com/embed/${youtube}`} allowFullScreen />
        <Button variant="outline" size="sm" onClick={onEnded}>I have watched this</Button>
      </div>
    );
  }
  return <video className="aspect-video w-full rounded-lg bg-black" src={url} controls onEnded={onEnded} />;
}

function Course({ course, onClose }: { course: any; onClose: () => void }) {
  const act = useAct("learning");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [result, setResult] = useState<{ score: number; passed: boolean } | null>(null);
  const [certificate, setCertificate] = useState(false);
  const { data: me } = useQuery<Me>({ queryKey: ["me"], queryFn: () => api<Me>("GET", "/api/me") });
  const step = (name: string) => act.mutate({ url: `/api/learning/${course.id}`, body: { step: name } });
  const hasReading = !!(course.reading || course.document);
  const ready = (!course.videoUrl || course.video) && (!hasReading || course.doc);
  const done = (ok: boolean) => ok && <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-label="Done" />;
  return (
    <Modal wide title={course.title} description={`${course.category} · ${course.mandatory ? "Mandatory" : "Optional"} · due ${niceDate(course.due)}`} onClose={onClose}>
      {course.videoUrl && <section className="space-y-2">
        <h3 className="flex items-center gap-2 font-semibold"><PlayCircle className="h-4 w-4" /> 1. Watch {done(course.video)}</h3>
        <Video url={course.videoUrl} onEnded={() => !course.video && step("video")} />
        {!course.video && <p className="text-xs text-muted-foreground">Watch to the end; it is marked automatically.</p>}
      </section>}
      {hasReading && <section className="space-y-2">
        <h3 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" /> 2. Read {done(course.doc)}</h3>
        <div className="max-h-40 overflow-y-auto whitespace-pre-line rounded-lg border p-3 text-sm">{course.reading}</div>
        {course.document && <a className="text-sm text-primary underline" href={course.document} target="_blank" rel="noreferrer">Open attached document</a>}
        {!course.doc && <Button variant="outline" size="sm" onClick={() => step("doc")}>I have read this</Button>}
      </section>}
      {course.passedAt ? (
        <Card className="flex flex-wrap items-center justify-between gap-2 border-emerald-500 p-3">
          <span className="font-semibold">Passed with {course.score}% on {niceDate(course.passedAt)}</span>
          <Button variant="outline" size="sm" onClick={() => setCertificate(true)}><Printer /> Certificate</Button>
        </Card>
      ) : course.quiz.length > 0 && <section className="space-y-3">
        <h3 className="font-semibold">3. Quiz <span className="text-sm font-normal text-muted-foreground">(pass mark {course.passPct || 60}%)</span></h3>
        {!ready && <p className="text-sm text-muted-foreground">Finish watching and reading to unlock the quiz.</p>}
        {ready && course.quiz.map((q: any, i: number) => (
          <fieldset key={i} className="space-y-1">
            <legend className="text-sm font-medium">{i + 1}. {q.q}</legend>
            {(["A", "B", "C"] as const).filter((o) => q[o.toLowerCase()]).map((o) => (
              <label key={o} className={cn("flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-sm", answers[i] === o && "border-primary bg-primary/10")}>
                <input type="radio" name={`q${i}`} checked={answers[i] === o} onChange={() => setAnswers({ ...answers, [i]: o })} /> {q[o.toLowerCase()]}
              </label>
            ))}
          </fieldset>
        ))}
        {result && !result.passed && <p role="alert" className="text-sm font-semibold text-destructive">You scored {result.score}%. Review the lesson and try again.</p>}
        {ready && <Button disabled={Object.keys(answers).length < course.quiz.length || act.isPending}
          onClick={() => act.mutate({ url: `/api/learning/${course.id}`, body: { step: "quiz", answers: course.quiz.map((_: any, i: number) => answers[i]) } }, { onSuccess: setResult })}>Submit answers</Button>}
      </section>}
      {certificate && (
        <PrintSheet title="Certificate" onClose={() => setCertificate(false)}>
          <Letterhead company="Workforce Suite" title="CERTIFICATE OF COMPLETION" />
          <p className="my-8 text-center text-base">This certifies that<br /><b className="text-2xl">{me?.name}</b><br />has completed the course<br /><b>{course.title}</b><br />with a score of {course.score}% on {niceDate(course.passedAt)}.</p>
        </PrintSheet>
      )}
    </Modal>
  );
}

export function MyLearning() {
  const { data: courses = [], isLoading } = useLearning();
  const [openId, setOpen] = useState<string | null>(null);
  const open = courses.find((c) => c.id === openId);
  const pending = courses.filter((c) => c.mandatory && c.state !== "Completed");
  return (
    <>
      {pending.length > 0 && <Card className="border-amber-400 p-3 text-sm">You have <b>{pending.length}</b> mandatory course(s) to finish{pending.some((c) => c.state === "Overdue") ? ", some already overdue" : ""}.</Card>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[...courses].sort((a, b) => Number(a.state === "Completed") - Number(b.state === "Completed")).map((c) => (
          <Card key={c.id} className="flex flex-col gap-2 p-4">
            <div className="flex items-start justify-between gap-2"><span className="font-semibold">{c.title}</span><Status state={c.state} /></div>
            <div className="text-sm text-muted-foreground">{c.category} · {c.mandatory ? "Mandatory" : "Optional"} · due {niceDate(c.due)}</div>
            <div className="text-xs text-muted-foreground">{[c.videoUrl && "Video", (c.reading || c.document) && "Reading", c.quiz.length && `${c.quiz.length} questions`].filter(Boolean).join(" · ")}</div>
            <Button className="mt-auto" variant={c.state === "Completed" ? "outline" : "default"} onClick={() => setOpen(c.id)}>{c.state === "Completed" ? "View" : c.video || c.doc ? "Continue" : "Start"}</Button>
          </Card>
        ))}
        {!courses.length && <Card className="p-6 text-sm text-muted-foreground sm:col-span-2">{isLoading ? "Loading…" : "Sign in as an employee to see assigned courses."}</Card>}
      </div>
      {open && <Course key={open.id} course={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function LearningReport() {
  const { data: rows = [], isLoading } = useQuery<any[]>({ queryKey: ["learning", "report"], queryFn: () => api("GET", "/api/learning/report") });
  const [division, setDivision] = useState("");
  const [course, setCourse] = useState("");
  const [state, setState] = useState("");
  const shown = rows.filter((r) => (!division || r.division === division) && (!course || r.course === course) && (!state || r.state === state));
  const count = (s: string) => shown.filter((r) => r.state === s).length;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Completed" value={shown.length ? `${Math.round((count("Completed") / shown.length) * 100)}%` : "—"} note={`${count("Completed").toLocaleString("en-IN")} of ${shown.length.toLocaleString("en-IN")}`} />
        <Stat label="Overdue" value={count("Overdue").toLocaleString("en-IN")} onClick={() => setState("Overdue")} />
        <Stat label="In progress" value={count("In progress")} onClick={() => setState("In progress")} />
        <Stat label="Not started" value={count("Not started").toLocaleString("en-IN")} onClick={() => setState("Not started")} />
      </div>
      <DataTable name="Training completion" rows={shown} empty={isLoading ? "Loading…" : "No mandatory courses for this selection."}
        toolbar={<>
          <Select label="Course" className="w-56" value={course} onChange={setCourse} placeholder="All courses" options={Array.from(new Set(rows.map((r) => r.course)))} />
          <Select label="Division" className="w-48" value={division} onChange={setDivision} placeholder="All divisions" options={[OPERATIONS, ...SUPPORT_DIVISIONS]} />
          <Select label="State" className="w-36" value={state} onChange={setState} placeholder="Any state" options={Object.keys(TONE)} />
        </>}
        columns={[
          { label: "Code", value: (r) => r.code }, { label: "Name", value: (r) => r.name }, { label: "Division", value: (r) => r.division }, { label: "Branch", value: (r) => r.branch },
          { label: "Course", value: (r) => r.course }, { label: "Due", value: (r) => niceDate(r.due) }, { label: "State", value: (r) => r.state, render: (r) => <Status state={r.state} /> }, { label: "Score", value: (r) => r.score, right: true },
        ]} />
    </>
  );
}

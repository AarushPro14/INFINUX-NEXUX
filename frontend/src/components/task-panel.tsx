"use client";

import { BellRing, Check, Clock3, Send, Users } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";

type Staff = { id: string; name: string | null; email: string };
type Update = { id: string; kind: "REPLY" | "COMPLETED"; message: string; createdAt: string; author: { name: string | null; email: string; role: string } };
type Task = { id: string; title: string; description: string; scheduledAt: string; status: "OPEN" | "DONE"; completedAt: string | null; assignee: Staff; updates: Update[] };
type Draft = { title: string; description: string; assigneeIds: string[]; scheduledAt: string };
const localDateTime = () => { const date = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); return date.toISOString().slice(0, 16); };

export default function TaskPanel({ role }: { role: "OWNER" | "STAFF" }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [queued, setQueued] = useState<Draft[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [scheduledAt, setScheduledAt] = useState(localDateTime());
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [alertTask, setAlertTask] = useState<Task | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/tasks", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { tasks: Task[]; staff: Staff[] };
      setTasks(data.tasks); setStaff(data.staff);
      if (role === "STAFF") {
        const dismissed = new Set(JSON.parse(sessionStorage.getItem("task-alerts-dismissed") || "[]") as string[]);
        const next = data.tasks.find(task => task.status === "OPEN" && !dismissed.has(task.id));
        setAlertTask(next ?? null);
      }
    } catch { /* A later refresh will retry. */ }
  }, [role]);
  useEffect(() => { void refresh(); const timer = window.setInterval(() => void refresh(), 30000); return () => window.clearInterval(timer); }, [refresh]);

  async function assign(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    const drafts = [...queued, ...(title.trim() ? [{ title: title.trim(), description, assigneeIds: selected, scheduledAt }] : [])];
    if (!drafts.length) { setError("Add a task before assigning."); return; }
    if (drafts.some(draft => !draft.assigneeIds.length)) { setError("Select at least one staff member for every task."); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tasks: drafts.map(draft => ({ ...draft, scheduledAt: new Date(draft.scheduledAt).toISOString() })) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not assign the task.");
      setNotice(`${data.taskCount} task${data.taskCount === 1 ? "" : "s"} assigned across ${data.count} staff assignment${data.count === 1 ? "" : "s"}.`); setTitle(""); setDescription(""); setSelected([]); setQueued([]); setScheduledAt(localDateTime()); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not assign the task."); }
    finally { setBusy(false); }
  }

  function queueTask() {
    setError("");
    if (!title.trim() || !selected.length) { setError("Add a title and select staff before queuing this task."); return; }
    setQueued(value => [...value, { title: title.trim(), description, assigneeIds: selected, scheduledAt }]);
    setTitle(""); setDescription("");
  }

  async function updateTask(taskId: string, action: "reply" | "done") {
    setError(""); setNotice(""); setBusy(true);
    try {
      const response = await fetch("/api/tasks", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId, action, message: replies[taskId] ?? "" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update the task.");
      setReplies(value => ({ ...value, [taskId]: "" })); setNotice(action === "done" ? "Task marked done. The Boss has been notified." : "Your update was sent to the Boss."); await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update the task."); }
    finally { setBusy(false); }
  }

  function dismissAlert() {
    if (!alertTask) return;
    const dismissed = new Set(JSON.parse(sessionStorage.getItem("task-alerts-dismissed") || "[]") as string[]); dismissed.add(alertTask.id);
    sessionStorage.setItem("task-alerts-dismissed", JSON.stringify([...dismissed])); setAlertTask(null); void refresh();
  }

  const draftCount = queued.length + (title.trim() ? 1 : 0);
  return <section id="tasks" className="task-panel">
    <div className="task-panel-heading"><div><div className="page-kicker">{role === "OWNER" ? "TEAM TASKS" : "YOUR TASKS"}</div><h2>{role === "OWNER" ? "Assign and follow up" : "Assigned to you"}</h2><p>{role === "OWNER" ? "Send work to one or more staff members and follow their updates." : "Your scheduled work and conversations with the Boss."}</p></div><span className="task-count"><Check size={14}/>{tasks.filter(task => task.status === "DONE").length} done · {tasks.filter(task => task.status === "OPEN").length} open</span></div>
    {role === "OWNER" && <form className="task-assign-form" onSubmit={assign}>
      <div className="task-form-row"><label>Task title<input value={title} onChange={event => setTitle(event.target.value)} maxLength={200} placeholder="What needs to get done?"/><small>{title.length}/200</small></label><label>Schedule for<input type="datetime-local" value={scheduledAt} onChange={event => setScheduledAt(event.target.value)} required/></label></div>
      <label>Description<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={10000} rows={4} placeholder="Add instructions or context (optional)"/><small>{description.length.toLocaleString()}/10,000</small></label>
      <div className="task-staff-select"><div><strong><Users size={15}/> Assign to staff</strong><button type="button" onClick={() => setSelected(selected.length === staff.length ? [] : staff.map(member => member.id))}>{selected.length === staff.length ? "Clear selection" : "Select all"}</button></div>{staff.length ? <div className="task-staff-options">{staff.map(member => <label key={member.id}><input type="checkbox" checked={selected.includes(member.id)} onChange={event => setSelected(value => event.target.checked ? [...value, member.id] : value.filter(id => id !== member.id))}/><span>{member.name || member.email}<small>{member.email}</small></span></label>)}</div> : <p>No active staff members are available.</p>}</div>
      {queued.length > 0 && <div className="task-queue"><strong>{queued.length} task{queued.length === 1 ? "" : "s"} ready to assign</strong>{queued.map((draft, index) => <div key={`${draft.title}-${index}`}><span>{draft.title} · {draft.assigneeIds.length} staff · {new Date(draft.scheduledAt).toLocaleString()}</span><button type="button" onClick={() => setQueued(value => value.filter((_, itemIndex) => itemIndex !== index))}>Remove</button></div>)}</div>}
      {error && <p className="task-feedback error" role="alert">{error}</p>}{notice && <p className="task-feedback" role="status">{notice}</p>}<div className="task-form-actions"><button className="task-secondary" type="button" disabled={busy} onClick={queueTask}>Add task to batch</button><button className="task-primary" type="submit" disabled={busy || !staff.length || (!selected.length && !queued.length)}><Send size={15}/>{busy ? "Assigning…" : `Assign ${draftCount ? `${draftCount} task${draftCount === 1 ? "" : "s"}` : "task"}`}</button></div>
    </form>}
    {role === "STAFF" && <>{error && <p className="task-feedback error" role="alert">{error}</p>}{notice && <p className="task-feedback" role="status">{notice}</p>}</>}
    <div className="task-list">{tasks.length ? tasks.map(task => <article className={`task-card ${task.status === "DONE" ? "completed" : ""}`} key={task.id}>
      <div className="task-card-top"><div><span className={`task-status ${task.status.toLowerCase()}`}>{task.status === "DONE" ? "Done" : "Open"}</span><h3>{task.title}</h3></div><span className="task-schedule"><Clock3 size={13}/>{new Date(task.scheduledAt).toLocaleString()}</span></div>
      {role === "OWNER" && <p className="task-assignee">Assigned to <strong>{task.assignee.name || task.assignee.email}</strong></p>}
      {task.description && <p className="task-description">{task.description}</p>}
      {task.updates.length > 0 && <div className="task-updates"><strong>Updates</strong>{task.updates.map(update => <div key={update.id}><span>{update.kind === "COMPLETED" ? "Completed" : "Reply"} · {update.author.name || update.author.email} · {new Date(update.createdAt).toLocaleString()}</span><p>{update.message}</p></div>)}</div>}
      {role === "STAFF" && task.status === "OPEN" && <div className="task-reply"><label htmlFor={`task-reply-${task.id}`}>Reply to the Boss<textarea id={`task-reply-${task.id}`} maxLength={10000} rows={2} value={replies[task.id] ?? ""} onChange={event => setReplies(value => ({ ...value, [task.id]: event.target.value }))} placeholder="Share progress, ask a question, or explain an issue"/></label><div><button type="button" onClick={() => void updateTask(task.id, "reply")} disabled={busy || !(replies[task.id] ?? "").trim()}><Send size={13}/> Send reply</button><button className="task-done-button" type="button" onClick={() => void updateTask(task.id, "done")} disabled={busy}><Check size={14}/> Mark task done</button></div></div>}
    </article>) : <div className="task-empty">{role === "OWNER" ? "No tasks yet. Assign a task above to get started." : "No tasks are scheduled for you right now."}</div>}</div>
    {alertTask && <div className="task-alert-backdrop" role="presentation"><section className="task-alert" role="dialog" aria-modal="true" aria-labelledby="task-alert-title"><span><BellRing size={18}/> New task</span><h2 id="task-alert-title">{alertTask.title}</h2><p>{alertTask.description || "The Boss has assigned you a task."}</p><button type="button" onClick={dismissAlert}>View task</button></section></div>}
  </section>;
}

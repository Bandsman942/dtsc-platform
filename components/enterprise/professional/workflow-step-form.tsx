"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Field, NativeSelect, statusLabel } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA } from "@/components/enterprise/professional/finance-register";
import { useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { priorityItems, workText, type Choice } from "@/components/enterprise/professional/work-parts";
import { actionName, conditionWords, fieldName, isBlank, roleName, whoWords, type Blocker, type People } from "@/components/enterprise/professional/workflow-words";
import { Input } from "@/components/ui/input";
import type { WorkflowAssignmentStrategy, WorkflowStepType } from "@/lib/enterprise/workflows/constants";
import { comparisons, destinations, markWord, OFFERED_MARKS, readMarks, waysOf, writeMarks, type Answer, type Draft, type DraftStep } from "@/lib/enterprise/workflows/draft-editing";
import type { WorkflowChoices } from "@/lib/enterprise/workflows/editor-choices";
import { workflowReadinessMessage } from "@/lib/enterprise/workflows/readiness-messages";

export type StepAnswers = { content: Omit<DraftStep, "code" | "position">; ways: Partial<Record<Answer, string>> };
type Assignment = { strategy: WorkflowAssignmentStrategy; userId?: string; role?: string; departmentId?: string };
const text = (data: FormData, name: string) => String(data.get(name) || "").trim();
/** What each new step is made of before anything is chosen. */
export function blankStep(type: WorkflowStepType, choices: WorkflowChoices, locale: ProfessionalErpLocale): Omit<DraftStep, "code" | "position"> {
  const who: Assignment = { strategy: choices.people[0] };
  const title = `{{entity.title}}`, number = choices.fields.find((field) => field.type === "NUMBER") || choices.fields[0];
  const configuration = type === "CREATE_APPROVAL" ? { assignment: who, titleTemplate: locale === "en" ? `Approve ${title}` : `Valider ${title}` }
    : type === "NOTIFICATION" ? { recipient: { strategy: choices.people.includes("ENTITY_REQUESTER") ? "ENTITY_REQUESTER" : "ENTITY_CREATOR" }, titleTemplate: "{{workflow.name}}", bodyTemplate: title }
      : type === "CREATE_TASK" ? { titleTemplate: title, taskType: "TASK", priority: "NORMAL", assignment: who }
        : type === "CONDITION" ? { condition: { field: number?.id || "status", operator: number?.type === "NUMBER" ? "GREATER_THAN" : "EQUALS", value: number?.type === "NUMBER" ? 0 : number?.values?.[0] || "" } }
          : type === "WAIT_UNTIL" ? { mode: "RELATIVE_HOURS", hours: 24 } : type === "DOMAIN_ACTION" ? { action: choices.actions[0] || "" } : {};
  return { stepType: type, name: "", configuration } as unknown as Omit<DraftStep, "code" | "position">;
}

/** Who it goes to. What is proposed is what the engine can find for this kind of record. */
function Who({ value, onChange, label, choices, people, optional = false, decides = false }: { value?: Assignment; onChange: (value: Assignment | undefined) => void; label: string; choices: WorkflowChoices; people: People; optional?: boolean; decides?: boolean }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const strategies = value && !choices.people.includes(value.strategy) ? [...choices.people, value.strategy] : choices.people;
  const persons = decides ? people.members : people.everyone;
  const without = value?.strategy === "DEPARTMENT_MANAGER" ? people.departments.filter((entry) => !entry.hasEligibleManager && (!value.departmentId || entry.id === value.departmentId)).map((entry) => entry.label) : [];
  const keeping = (items: Choice[], id?: string, name = id) => id && !items.some((item) => item.id === id) ? [...items, { id, label: name || id }] : items;
  return <>
    <Field label={label} help=""><NativeSelect value={value?.strategy || ""} onChange={(next) => onChange(next ? { strategy: next as WorkflowAssignmentStrategy } : undefined)} items={[...(optional ? [{ id: "", label: t("wf.whoNobody") }] : []), ...strategies.map((id) => ({ id, label: t(`wf.who.${id}`) }))]} /></Field>
    {value?.strategy === "SPECIFIC_USER" ? <Field label={t("wf.f.person")} help=""><NativeSelect required value={value.userId || ""} onChange={(userId) => onChange({ strategy: "SPECIFIC_USER", userId })} items={[{ id: "", label: t("wf.f.choose") }, ...keeping(persons, value.userId, whoWords(locale, value, people))]} /></Field> : null}
    {value?.strategy === "SPECIFIC_ROLE" ? <Field label={t("wf.f.role")} help=""><NativeSelect required value={value.role || ""} onChange={(role) => onChange({ strategy: "SPECIFIC_ROLE", role })} items={[{ id: "", label: t("wf.f.choose") }, ...keeping(people.roles.map((role) => ({ id: role.id, label: t("wf.f.roleCount", { name: roleName(locale, role), count: role.count }) })), value.role)]} /></Field> : null}
    {value?.strategy === "DEPARTMENT_MANAGER" && people.departments.length ? <Field label={t("wf.f.department")} help=""><NativeSelect value={value.departmentId || ""} onChange={(departmentId) => onChange({ strategy: "DEPARTMENT_MANAGER", ...(departmentId ? { departmentId } : {}) })} items={[{ id: "", label: t("wf.f.ownDepartment") }, ...people.departments]} /></Field> : null}
    {decides && !people.members.length && people.everyone.length ? <Warning>{t("wf.f.nobody")}</Warning> : without.length ? <Warning>{t("wf.f.noManager", { names: without.slice(0, 6).join(", ") })}</Warning> : null}
  </>;
}
export function Warning({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-2 rounded-control bg-dtsc-warning-soft px-3 py-2 text-body text-dtsc-warning"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 [overflow-wrap:anywhere]">{children}</span></p>;
}

/** The question a condition asks of the record. The comparison and the value follow the kind of the field. */
function Question({ value, onChange, choices, people }: { value: { field: string; operator: string; value?: unknown }; onChange: (value: { field: string; operator: string; value?: unknown }) => void; choices: WorkflowChoices; people: People }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const field = choices.fields.find((entry) => entry.id === value.field);
  const type = field?.type || "STRING", several = value.operator === "IN" || value.operator === "NOT_IN";
  const operators = [...comparisons(type), ...(several ? [value.operator as "IN"] : [])];
  const list: Choice[] | null = field?.values ? field.values.map((id) => ({ id, label: field.id === "priority" ? priorityItems(locale).find((entry) => entry.id === id)?.label || id : statusLabel(locale, id) })) : value.field === "departmentId" ? people.departments : type === "BOOLEAN" ? [{ id: "true", label: t("wf.answer.TRUE") }, { id: "false", label: t("wf.answer.FALSE") }] : null;
  const shown = Array.isArray(value.value) ? value.value.join(", ") : value.value === undefined ? "" : String(value.value).slice(0, type === "DATE" ? 10 : undefined);
  const write = (next: string) => onChange({ ...value, value: several ? next.split(",").map((entry) => entry.trim()).filter(Boolean) : type === "BOOLEAN" ? next === "true" : next });
  const pick = (id: string) => { const next = choices.fields.find((entry) => entry.id === id); onChange({ field: id, operator: next?.type === "NUMBER" ? "GREATER_THAN" : "EQUALS", value: next?.type === "BOOLEAN" ? true : next?.values?.[0] || "" }); };
  return <>
    <Field label={t("wf.f.field")} help=""><NativeSelect value={value.field} onChange={pick} items={[...choices.fields, ...(field ? [] : [{ id: value.field }])].map((entry) => ({ id: entry.id, label: fieldName(locale, entry.id) }))} /></Field>
    <Field label={t("wf.f.is")} help=""><NativeSelect value={value.operator} onChange={(operator) => onChange({ field: value.field, operator, ...(isBlank(operator) ? {} : { value: value.value ?? "" }) })} items={operators.map((id) => ({ id, label: t(type === "DATE" && ["GREATER_THAN", "GREATER_THAN_OR_EQUAL", "LESS_THAN", "LESS_THAN_OR_EQUAL"].includes(id) ? `wf.isDay.${id as "LESS_THAN"}` : `wf.is.${id}`) }))} /></Field>
    {isBlank(value.operator) ? null : <Field label={t(several ? "wf.f.values" : "wf.f.value")} help="">
      {list && !several ? <NativeSelect required value={shown} onChange={write} items={[{ id: "", label: t("wf.f.choose") }, ...list]} /> : <Input required type={several ? "text" : type === "NUMBER" ? "number" : type === "DATE" ? "date" : "text"} step={type === "NUMBER" ? "any" : undefined} maxLength={200} value={shown} onChange={(event) => write(event.target.value)} autoComplete="off" />}
    </Field>}
  </>;
}

/** One step: what it does, to whom, and what comes next. Used beside the list on a computer, and in a window on a phone. */
export function StepForm({ id, draft, step, choices, people, blockers = [], ways: shownWays = true, onDirty, onSubmit, children }: {
  id: string; draft: Draft; /** A step of the draft, or one that is being added: it has no code yet. */ step: Omit<DraftStep, "code" | "position"> & { code?: string }; choices: WorkflowChoices; people: People; blockers?: Blocker[]; ways?: boolean; onDirty?: () => void; onSubmit: (answers: StepAnswers) => void; children?: ReactNode;
}) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const marksId = useId();
  const type = step.stepType;
  const [configuration, setConfiguration] = useState<Record<string, unknown>>(() => ({ ...step.configuration }));
  const change = (next: Record<string, unknown>) => { setConfiguration((current) => ({ ...current, ...next })); onDirty?.(); };
  const auto = (given: Record<string, unknown>) => type === "CONDITION" ? conditionWords(locale, given.condition as { field: string; operator: string; value?: unknown }, people, choices) : type === "DOMAIN_ACTION" ? actionName(locale, String(given.action || ""))
    : type === "CREATE_APPROVAL" ? t("wf.name.CREATE_APPROVAL") : type === "NOTIFICATION" ? t("wf.name.NOTIFICATION") : type === "CREATE_TASK" ? t("wf.name.CREATE_TASK") : type === "WAIT_UNTIL" ? t("wf.name.WAIT_UNTIL") : step.name;
  const [first] = useState(() => auto(step.configuration as Record<string, unknown>));
  const ways = step.code && shownWays ? waysOf(draft, { code: step.code, stepType: type }) : [];
  const targets = step.code ? destinations(draft, step.code) : [];
  const split = ways.find((way) => way.answer === "CANCELLED")?.to !== ways.find((way) => way.answer === "REJECTED")?.to;
  const marks = OFFERED_MARKS.map((mark) => markWord(mark, locale)).join(", ");
  const canonical = type === "CREATE_APPROVAL" && Boolean(configuration.canonicalApprovalTarget);
  const person = (key: "assignment" | "recipient", decides = false, optional = false) => <Who value={configuration[key] as Assignment | undefined} onChange={(value) => change({ [key]: value })} label={t(`wf.f.who.${type as "ASSIGN"}`)} choices={choices} people={people} decides={decides} optional={optional} />;
  const line = (name: string, label: string, required: boolean, rows = 0) => rows
    ? <Field label={label} help=""><textarea name={name} rows={rows} required={required} maxLength={500} defaultValue={readMarks(String(configuration[name] || ""), locale)} aria-describedby={marksId} className={FINANCE_TEXTAREA} /></Field>
    : <Field label={label} help=""><Input name={name} required={required} maxLength={200} defaultValue={readMarks(String(configuration[name] || ""), locale)} aria-describedby={marksId} autoComplete="off" /></Field>;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const given: Record<string, unknown> = { ...configuration };
    for (const name of ["titleTemplate", "bodyTemplate", "descriptionTemplate", "commentTemplate"]) if (data.has(name)) { const said = writeMarks(text(data, name)); if (said) given[name] = said; else delete given[name]; }
    if (type === "CREATE_TASK") { given.priority = text(data, "priority") || "NORMAL"; const days = Number(text(data, "dueDays")); if (days > 0) given.dueInHours = Math.round(days * 24); else delete given.dueInHours; if (!given.assignment) delete given.assignment; }
    if (type === "WAIT_UNTIL" && given.mode === "RELATIVE_HOURS") { given.hours = Math.max(1, Math.round(Number(text(data, "length")) * (text(data, "unit") === "days" ? 24 : 1))); delete given.field; }
    if (type === "WAIT_UNTIL" && given.mode === "ENTITY_DATE") delete given.hours;
    if (type === "CONDITION") { const condition = given.condition as { field: string; value?: unknown }; if (choices.fields.find((field) => field.id === condition.field)?.type === "NUMBER" && typeof condition.value === "string") given.condition = { ...condition, value: Number(condition.value) }; }
    const typed = text(data, "name");
    onSubmit({
      // A name that was made from the step follows it; one that was written stays.
      content: { stepType: type, configuration: given, name: (!typed || typed === first ? auto(given) : typed).slice(0, 140), ...(step.description ? { description: step.description } : {}) } as unknown as StepAnswers["content"],
      ways: Object.fromEntries(ways.flatMap((way) => { const to = text(data, `way-${way.answer}`); return to && !way.kept ? [[way.answer, to]] : []; })),
    });
  }
  const hours = Number(configuration.hours || 24);
  return <form id={id} data-dtsc-guided-form={id} data-step-form={type} onSubmit={submit} onInput={onDirty} onChange={onDirty} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
    {blockers.map((blocker) => <Warning key={blocker.code}>{workflowReadinessMessage(blocker.code, locale)}</Warning>)}
    {type === "CONDITION" ? <Question value={configuration.condition as { field: string; operator: string; value?: unknown }} onChange={(condition) => change({ condition })} choices={choices} people={people} /> : null}
    {canonical ? <p className="text-body text-dtsc-muted">{t("wf.f.designated")}</p> : type === "CREATE_APPROVAL" ? person("assignment", true) : type === "NOTIFICATION" ? person("recipient") : type === "CREATE_TASK" ? person("assignment", false, true) : type === "ASSIGN" ? person("assignment") : null}
    {type === "CREATE_APPROVAL" ? line("titleTemplate", t("wf.f.title.CREATE_APPROVAL"), false) : type === "NOTIFICATION" ? <>{line("titleTemplate", t("wf.f.title.NOTIFICATION"), true)}{line("bodyTemplate", t("wf.f.body"), true, 3)}</> : type === "CREATE_TASK" ? <>{line("titleTemplate", t("wf.f.title.CREATE_TASK"), true)}{line("descriptionTemplate", t("wf.f.taskNote"), false, 2)}</> : null}
    {["CREATE_APPROVAL", "NOTIFICATION", "CREATE_TASK"].includes(type) ? <p id={marksId} className="-mt-2 text-meta text-dtsc-muted">{t("wf.f.marks", { marks })}</p> : null}
    {type === "CREATE_TASK" ? <div className="grid min-w-0 grid-cols-2 gap-4">
      <Field label={t("wf.f.priority")} help=""><NativeSelect name="priority" defaultValue={String(configuration.priority || "NORMAL")} items={priorityItems(locale).map((entry) => entry.id === "CRITICAL" ? { ...entry, id: "URGENT" } : entry)} /></Field>
      <Field label={t("wf.f.due")} help=""><Input name="dueDays" type="number" min={0} max={365} step="any" defaultValue={configuration.dueInHours ? Number(configuration.dueInHours) / 24 : ""} /></Field>
    </div> : null}
    {type === "WAIT_UNTIL" ? <>
      <Field label={t("wf.f.wait")} help=""><NativeSelect value={String(configuration.mode)} onChange={(mode) => change(mode === "ENTITY_DATE" ? { mode, field: choices.fields.find((field) => field.type === "DATE")?.id || "" } : { mode, hours: 24 })} items={[{ id: "RELATIVE_HOURS", label: t("wf.f.wait.RELATIVE_HOURS") }, ...(choices.fields.some((field) => field.type === "DATE") ? [{ id: "ENTITY_DATE", label: t("wf.f.wait.ENTITY_DATE") }] : [])]} /></Field>
      {configuration.mode === "ENTITY_DATE" ? <Field label={t("wf.f.field")} help=""><NativeSelect value={String(configuration.field || "")} onChange={(field) => change({ field })} items={choices.fields.filter((field) => field.type === "DATE").map((field) => ({ id: field.id, label: fieldName(locale, field.id) }))} /></Field>
        : <div className="grid min-w-0 grid-cols-2 gap-4"><Field label={t("wf.f.length")} help=""><Input name="length" type="number" min={1} max={8760} required defaultValue={hours % 24 ? hours : hours / 24} /></Field><Field label={t("wf.f.unit")} help=""><NativeSelect name="unit" defaultValue={hours % 24 ? "hours" : "days"} items={[{ id: "hours", label: t("wf.f.unit.hours") }, { id: "days", label: t("wf.f.unit.days") }]} /></Field></div>}
    </> : null}
    {type === "DOMAIN_ACTION" ? <><Field label={t("wf.f.action")} help=""><NativeSelect value={String(configuration.action || "")} onChange={(action) => change({ action })} items={choices.actions.map((action) => ({ id: action, label: actionName(locale, action) }))} /></Field>{line("commentTemplate", t("wf.f.comment"), false)}</> : null}
    {ways.length ? <div className="grid min-w-0 gap-4 border-t border-dtsc-border pt-4">{ways.filter((way) => way.answer !== "CANCELLED" || split).map((way) => way.kept ? <div key={way.answer} className="min-w-0"><p className="text-meta text-dtsc-muted">{t(`wf.way.${way.answer}`)}</p><p className="text-body text-dtsc-muted">{t("wf.edit.keptWay")}</p></div>
      : <Field key={way.answer} label={t(`wf.way.${way.answer}`)} help=""><NativeSelect name={`way-${way.answer}`} required defaultValue={way.to || ""} items={[...(way.to ? [] : [{ id: "", label: t("wf.f.choose") }]), ...targets.map((target) => ({ id: target.code, label: target.name }))]} /></Field>)}</div> : null}
    {children}
    {type === "START" ? null : <Field label={t("wf.f.name")} help={t("wf.f.nameHelp")}><Input name="name" maxLength={140} placeholder={auto(configuration)} defaultValue={step.name && step.name !== first ? step.name : type === "END" ? step.name : ""} required={type === "END"} autoComplete="off" /></Field>}
  </form>;
}

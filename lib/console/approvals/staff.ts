import type { AdminSession } from "@/lib/admin-api";
import { normalizePositionCode } from "@/lib/business-roles";
import type { ApprovalChange } from "@/lib/console/approvals/rule";
import { approvalsActive, holdForSecondApproval } from "@/lib/console/approvals/service";
import { prisma } from "@/lib/prisma";
import { getEmployeePositionCode } from "@/lib/work-prestations";

type Data = Record<string, unknown>;
const POSTS = ["CEO", "COO"];
const amount = (value: unknown) => value === null || value === undefined || value === "" ? null : Number(value).toFixed(2);

/** Pay, post, and who decides: the changes of a staff record that wait for a second person. The other fields are written at once. */
export async function holdStaffChange(req: Request, session: AdminSession, entity: string, id: string | null, data: Data) {
  if (!["employees", "positions"].includes(entity) || !await approvalsActive()) return null;
  if (entity === "positions") {
    if (!id || !data.code) return null;
    const position = await prisma.dtscPosition.findUnique({ where: { id }, select: { title: true, code: true } });
    const code = normalizePositionCode(data.code);
    if (!position || position.code === code) return null;
    return holdForSecondApproval(req, session, { action: "POSITION_CODE", targetId: id, targetLabel: position.title, payload: data, changes: [{ field: "positionCode", before: position.code, after: code }] });
  }

  const title = async (positionId: unknown) => positionId ? (await prisma.dtscPosition.findUnique({ where: { id: String(positionId) }, select: { title: true } }))?.title ?? null : null;
  if (!id) {
    const userId = String(data.userId);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    if (!user) return null;
    return holdForSecondApproval(req, session, {
      action: "EMPLOYEE_CREATE", targetId: userId, targetLabel: user.name, subjectUserId: userId, payload: data,
      changes: [{ field: "position", before: null, after: await title(data.positionId) }, { field: "salary", before: null, after: amount(data.monthlyCompensation) }],
    });
  }

  const employee = await prisma.hrcfoEmployee.findUnique({
    where: { id },
    select: { userId: true, fullName: true, status: true, monthlyCompensation: true, positionId: true, positionCode: true, jobTitle: true, position: { select: { code: true, title: true } } },
  });
  if (!employee) return null;
  const changes: ApprovalChange[] = [];
  if (data.positionId && data.positionId !== employee.positionId) changes.push({ field: "position", before: employee.position?.title || employee.jobTitle, after: await title(data.positionId) });
  // An empty field of the form arrives as 0: no pay and zero are the same here.
  if (data.monthlyCompensation !== undefined && Number(data.monthlyCompensation || 0) !== Number(employee.monthlyCompensation || 0)) changes.push({ field: "salary", before: amount(employee.monthlyCompensation), after: amount(data.monthlyCompensation) });
  // Leaving or coming back moves the two posts that approve, and gives a former collaborator their rights again.
  if (data.status && data.status !== employee.status && (POSTS.includes(getEmployeePositionCode(employee)) || employee.status === "EXITED")) changes.push({ field: "employeeStatus", before: employee.status, after: String(data.status) });
  if (!changes.length) return null;
  return holdForSecondApproval(req, session, { action: "EMPLOYEE_CHANGE", targetId: id, targetLabel: employee.fullName, subjectUserId: employee.userId, payload: data, changes });
}

/** While the rule is on, a holder of the CEO or COO post is not deleted: their post is changed first, with a second approval. */
export async function protectsApprover(entity: string, id: string) {
  if (entity !== "employees" || !await approvalsActive()) return false;
  const employee = await prisma.hrcfoEmployee.findUnique({ where: { id }, select: { positionCode: true, jobTitle: true, position: { select: { code: true } } } });
  return Boolean(employee && POSTS.includes(getEmployeePositionCode(employee)));
}

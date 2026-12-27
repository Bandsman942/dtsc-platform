import assert from 'node:assert/strict';
import fs from 'node:fs';
import { hrScreens, timeScreens } from './lib/hr-screens.mjs';

const dossier = fs.readFileSync('components/enterprise/professional/enterprise-employee-dossier-dialog.tsx', 'utf8');
const hr = hrScreens();
const self = fs.readFileSync('components/enterprise/professional/enterprise-my-hr-self-service.tsx', 'utf8');
const workspace = fs.readFileSync('components/enterprise/professional/enterprise-time-attendance-workspace.tsx', 'utf8');
const time = timeScreens();
const route = fs.readFileSync('app/api/enterprise/[organizationId]/my-hr/route.ts', 'utf8');
const moduleHub = fs.readFileSync('app/enterprise-modules/page.tsx', 'utf8');
const personalRoute = fs.readFileSync('app/enterprise-modules/my-hr/page.tsx', 'utf8');
const payrollWorkspace = fs.readFileSync('components/enterprise/professional/enterprise-payroll-operations-workspace.tsx', 'utf8');

// Sections and content use DTSC surface tokens in both themes.
assert.match(dossier, /function Section\(\{ title, icon: Icon, children/);
assert.match(dossier, /border-dtsc-border bg-dtsc-surface p-3 text-dtsc-ink/);
assert.doesNotMatch(dossier, /<Section[^>]*\bcolor=/);
assert.doesNotMatch(dossier, /border-(sky|violet|fuchsia|amber|emerald)-500\//);
assert.match(dossier, /<StatusBadge tone=\{employee\.archivedAt/);

assert.match(hr, /grouped\.map\(\(\[departmentId, employees\]\) => <details/);
assert.match(hr, /divide-dtsc-border border-y border-dtsc-border/);
for (const name of ['sky', 'violet', 'emerald', 'amber']) {
  assert.doesNotMatch(hr, new RegExp('(?:bg|border|text)-' + name + '-\\d'));
}
assert.match(hr, /<StatusBadge tone=\{contract\.status === \"ACTIVE\" \? \"success\"/);
assert.match(hr, /if \(contract\.archivedAt\) return [^\n]+hr\.archived/); // an archived contract says so before anything else

// #1431: the personal space is a page of its own, on the shared surfaces and badges, without a colour of its own.
for (const section of ['my-hr-clock', 'my-hr-leaves', 'my-hr-reports', 'my-hr-payslips']) assert.ok(self.includes(`id="${section}"`), section);
assert.doesNotMatch(self + time, /(?:bg|border|text)-(?:sky|emerald|violet|amber|slate|red)-\d/);
assert.match(self, /<RequestStanding record=\{item\} locale=\{locale\} \/>/);
assert.match(time, /professionalErpEnumLabel\(locale, "timeStatus", record\.status\)/);
assert.match(self, /<StatusBadge tone="info">\{t\("tm\.clockRunning"\)\}/); // active clock status
assert.match(self, /const t = hrText\(locale\);/);

// It was a tab of the Time module: its address still opens it, and the module no longer draws it twice.
assert.match(workspace, /if \(asked === "SELF_SERVICE"\) router\.replace\(MY_HR\)/);
assert.doesNotMatch(workspace, /<EnterpriseMyHrSelfService/);
// Each professional register keeps the shared filters; the personal space never renders the operational ones.
assert.match(time, /<HrDesign2Tools kind=\{kind\}/);
assert.doesNotMatch(self, /<HrDesign2Tools|<HrRegister/);

// Each private history is paginated independently on the server, including an
// active clock record that stays visible while history pages change.
for (const key of ['page', 'reportPage', 'clockPage', 'leavePage']) {
  assert.ok(self.includes(`turn("${key}")`) && route.includes(`boundedPage("${key}")`), `Missing private page parameter ${key}`);
}
for (const pagination of ['payslipsPagination', 'reportsPagination', 'clockSessionsPagination', 'leavesPagination']) assert.ok(self.includes(`pagination={data.${pagination}}`), pagination);
assert.doesNotMatch(self, /clockSessions\.slice\(|timesheets\.slice\(/);
assert.match(route, /getActiveEnterpriseSelfEmployee\(session, organizationId\)/);
assert.match(route, /hasEnterpriseSelfHrModule\(session, organizationId, "TIME_ATTENDANCE"\)/);
assert.match(route, /skip: \(reportPage - 1\) \* pageSize, take: pageSize/);
assert.match(route, /skip: \(clockPage - 1\) \* pageSize, take: pageSize/);
assert.match(route, /reportsPagination:/);
assert.match(route, /clockSessionsPagination:/);
assert.match(route, /activeClockSession,/);
assert.match(route, /Cache-Control": "private, no-store/);

// Navigation never implies management permissions; links are resolved from the
// canonical module registry and the owner-only fallback route stays available.
assert.match(self, /relatedModules\.map\(\(module\) => <Link key=\{module\.code\} href=\{module\.href\}/);
assert.match(workspace, /<Link href=\{MY_HR\}/);
assert.match(workspace, /address\.get\("tab"\)/);
assert.match(moduleHub, /\?tab=SELF_SERVICE/);
assert.match(moduleHub, /hasEnterpriseSelfHrModule\(session, organizationId/);
assert.doesNotMatch(moduleHub, /<EnterpriseMyHrSelfService/);
assert.doesNotMatch(payrollWorkspace, /<EnterpriseMyHrSelfService/);
assert.match(payrollWorkspace, /href="\/enterprise-modules\/my-hr"/);
assert.match(personalRoute, /getEnterpriseNavigationModules\(organizationId, user\.id, user\.locale\)/);
assert.match(personalRoute, /hasEnterpriseSelfHrModule\(session, organizationId/);
assert.match(personalRoute, /<EnterpriseMyHrSelfService organizationId=\{organizationId\} relatedModules=\{relatedModules\}/);

console.log('HOTFIX #1036: DTSC palette, HR links, personal tab and private pagination contract passed (OWNER_E2E pending).');

import type { Screen } from "@shared/erp/modules";
import { RecordList } from "./ui";
import { PostingOrders, Renewals } from "./views/customers";
import { Approvals, Letters, MobileInfo } from "./views/recruitment";
import { Attendance, Employees, MisReports, Salary } from "./views/payroll";
import { Challans, Lwf, Registers } from "./views/compliance";
import { Bills, Ledger, Outstanding, PendingBills, Receipts } from "./views/billing";
import { DutyReports, MarkDuty, OfficerMuster, SiteReports, Tracking } from "./views/operations";
import { Enquiries, Followups, Leads, Pipeline } from "./views/sales";
import { Users } from "./views/control";
import { OrgChart, TaskBoard, TaskRepeat, TaskTeam } from "./views/tasks";
import { LeaveBalance, MyDocuments, MyRequests, RequestApprovals, SlaBoard } from "./views/services";
import { LearningReport, MyLearning } from "./views/learning";
import { BankFile, MonthClose, Notes, Settlement, WageCheck } from "./views/finance";
import { CheckinReview, MyAttendance } from "./views/field";
import { AuditLog, ExpiryAlerts, Outbox } from "./views/admin";
import { Collections, Coverage, Profit } from "./views/insights";
import { Forecast } from "./views/forecast";
import { Performance } from "./views/performance";
import { Items, Moves, PurchaseOrders, Receive, Stock } from "./views/inventory";

const VIEWS: Record<string, React.ComponentType<{ screen: Screen }>> = {
  taskBoard: TaskBoard, taskTeam: TaskTeam, performance: Performance, orgChart: OrgChart, taskRepeat: TaskRepeat,
  myRequests: MyRequests, requestApprovals: RequestApprovals, leaveBalance: LeaveBalance, myDocuments: MyDocuments, slaBoard: SlaBoard,
  myLearning: MyLearning, learningReport: LearningReport,
  renewals: Renewals, posting: PostingOrders,
  approvals: Approvals, mobileInfo: MobileInfo, letters: Letters,
  employees: Employees, attendance: Attendance, salary: Salary, reports: MisReports,
  pendingBills: PendingBills, bills: Bills, receipts: Receipts, outstanding: Outstanding, ledger: Ledger,
  tracking: Tracking, markDuty: MarkDuty, dutyReports: DutyReports, officerMuster: OfficerMuster, siteReports: SiteReports,
  enquiries: Enquiries, leads: Leads, pipeline: Pipeline, followups: Followups,
  users: Users,
  bankFile: BankFile, settlement: Settlement, monthClose: MonthClose, wageCheck: WageCheck, notes: Notes,
  myAttendance: MyAttendance, checkinReview: CheckinReview, auditLog: AuditLog, outbox: Outbox, expiryAlerts: ExpiryAlerts,
  challans: Challans, lwf: Lwf, registers: Registers,
  coverage: Coverage, profit: Profit, forecast: Forecast, collections: Collections,
  items: Items, purchaseOrders: PurchaseOrders, receive: Receive, stock: Stock, moves: Moves,
};

export function ScreenView({ screen }: { screen: Screen }) {
  const View = screen.view ? VIEWS[screen.view] : RecordList;
  return <View screen={screen} />;
}

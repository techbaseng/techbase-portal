export type Role = 'admin' | 'principal' | 'bursar' | 'instructor' | 'student';
export const ROLES: Role[] = ['admin', 'principal', 'bursar', 'instructor', 'student'];
export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrator', principal: 'School principal', bursar: 'Bursar',
  instructor: 'Instructor', student: 'Student',
};
export interface Profile {
  uid: string; name: string; email: string; role: Role;
  schoolIds: string[]; campusIds: string[]; active: boolean;
}
export interface School {
  id: string; name: string; shortName?: string; address?: string;
  contactName?: string; contactPhone?: string; feePerStudent?: number; active: boolean;
}
export interface Campus { id: string; schoolId: string; name: string; address?: string; contactName?: string; contactPhone?: string; active: boolean }
export interface Invite { id: string; role: Role; schoolIds: string[]; campusIds: string[] }
export interface AuditEntry {
  id: string; actorName?: string; action: string; targetType: string; targetId: string; summary: string; at?: { toDate(): Date };
}
export interface Student {
  studentNo: string; schoolId: string; campusId: string; firstName: string; lastName: string;
  className: string; status: 'active' | 'left';
}
export interface Term { id: string; label: string; session: string; term: number; weeks: number; startsOn?: string; endsOn?: string }
export interface Attendance { id: string; termId: string; schoolId: string; campusId: string; className: string; week: string; marks: Record<string, boolean> }
export interface Report { id: string; schoolId: string; campusId: string; project: string; status: 'Done' | 'In progress' | 'Not done'; instructorName: string; date: string; note?: string; createdBy?: string }
export interface Invoice {
  id: string; invoiceNo: string; schoolId: string; campusId: string; termId: string; issuedOn: string; studentCount: number;
  rate: number; broughtForward: number; amount: number; note?: string; status: 'open' | 'cancelled';
}
export interface Payment { id: string; invoiceId: string; schoolId: string; campusId: string; amount: number; paidOn: string; method: string; reference?: string; note?: string; voided: boolean; voidReason?: string }
export interface Billing { address: string; phones: string; email: string; accounts: { bank: string; number: string; name: string }[] }

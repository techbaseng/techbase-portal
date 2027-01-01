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
  contactName?: string; contactPhone?: string; active: boolean;
}
export interface Campus { id: string; schoolId: string; name: string; address?: string; active: boolean }
export interface Invite { id: string; role: Role; schoolIds: string[]; campusIds: string[] }
export interface AuditEntry {
  id: string; actorName?: string; action: string; targetType: string; targetId: string; summary: string; at?: { toDate(): Date };
}
export interface Student {
  studentNo: string; schoolId: string; campusId: string; firstName: string; lastName: string;
  className: string; status: 'active' | 'left';
}

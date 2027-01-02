import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc, doc, getDoc, getDocs, collection, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'portal-rules-test',
    firestore: { rules: readFileSync('firebase/firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

const T = serverTimestamp();
const adminProfile = { name: 'Admin', email: 'admin@x.com', role: 'admin', schoolIds: [], campusIds: [], active: true };
const principalProfile = { name: 'Pat', email: 'pat@x.com', role: 'principal', schoolIds: ['s1'], campusIds: [], active: true };

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/admin1'), { ...adminProfile, createdAt: new Date() });
    await setDoc(doc(db, 'users/pat1'), { ...principalProfile, createdAt: new Date() });
    await setDoc(doc(db, 'schools/s1'), { name: 'School One', active: true, createdAt: new Date() });
    await setDoc(doc(db, 'schools/s2'), { name: 'School Two', active: true, createdAt: new Date() });
    await setDoc(doc(db, 'campuses/c1'), { schoolId: 's1', name: 'Campus 1', active: true, createdAt: new Date() });
    await setDoc(doc(db, 'campuses/c2'), { schoolId: 's2', name: 'Campus 2', active: true, createdAt: new Date() });
  });
});

const asAdmin = () => env.authenticatedContext('admin1', { email: 'admin@x.com', email_verified: true }).firestore();
const asPat = () => env.authenticatedContext('pat1', { email: 'pat@x.com', email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

async function seedInvite(email: string, role = 'instructor') {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'invites/' + email), {
      role, schoolIds: ['s1'], campusIds: ['c1'], createdAt: new Date(), createdBy: 'admin1',
    });
  });
}
const claimDoc = (email: string, role = 'instructor') => ({
  name: 'New Person', email, role, schoolIds: ['s1'], campusIds: ['c1'], active: true, createdAt: T,
});

describe('anonymous visitors', () => {
  it('cannot read or write anything', async () => {
    const db = anon();
    await assertFails(getDoc(doc(db, 'schools/s1')));
    await assertFails(getDocs(collection(db, 'schools')));
    await assertFails(getDoc(doc(db, 'users/admin1')));
    await assertFails(setDoc(doc(db, 'schools/x'), { name: 'X', active: true, createdAt: T }));
  });
});

describe('schools and campuses', () => {
  it('admin can add and edit a school and a campus', async () => {
    const db = asAdmin();
    await assertSucceeds(setDoc(doc(db, 'schools/s3'), { name: 'School Three', active: true, createdAt: T }));
    await assertSucceeds(updateDoc(doc(db, 'schools/s3'), { name: 'School 3', active: false }));
    await assertSucceeds(setDoc(doc(db, 'campuses/c3'), { schoolId: 's3', name: 'Main', active: true, createdAt: T }));
  });
  it('admin cannot attach a campus to a school that does not exist', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'campuses/cx'), { schoolId: 'nope', name: 'X', active: true, createdAt: T }));
  });
  it('admin can delete a school and a campus; nobody else can', async () => {
    await assertFails(deleteDoc(doc(asPat(), 'campuses/c1')));
    await assertFails(deleteDoc(doc(asPat(), 'schools/s1')));
    await assertFails(deleteDoc(doc(anon(), 'campuses/c1')));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'campuses/c1')));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'schools/s1')));
  });
  it('a campus can have its own contact person and phone, and they can be edited', async () => {
    const db = asAdmin();
    await assertSucceeds(updateDoc(doc(db, 'campuses/c1'), { contactName: 'Mrs Ade', contactPhone: '0801 234 5678', address: '1 Road' }));
    await assertFails(updateDoc(doc(db, 'campuses/c1'), { contactPhone: 'x'.repeat(31) }));
    await assertFails(updateDoc(doc(db, 'campuses/c1'), { schoolId: 's2' }));
    await assertFails(updateDoc(doc(asPat(), 'campuses/c1'), { contactName: 'Pat' }));
  });
  it('a school and its first campus can be created together in one save', async () => {
    const db = asAdmin();
    const b = writeBatch(db);
    b.set(doc(db, 'schools/s7'), { name: 'Titilope Nursery and Primary School', active: true, createdAt: T });
    b.set(doc(db, 'campuses/c7'), { schoolId: 's7', name: 'Main campus', address: '5 Street', contactName: 'Head', contactPhone: '0800', active: true, createdAt: T });
    await assertSucceeds(b.commit());
    const b2 = writeBatch(db);
    b2.set(doc(db, 'campuses/c8'), { schoolId: 'ghost', name: 'Nowhere', active: true, createdAt: T });
    await assertFails(b2.commit());
  });
  it('a principal cannot create or edit schools', async () => {
    await assertFails(setDoc(doc(asPat(), 'schools/s9'), { name: 'S9', active: true, createdAt: T }));
    await assertFails(updateDoc(doc(asPat(), 'schools/s1'), { name: 'Renamed' }));
  });
  it('a principal reads only their own school and its campuses', async () => {
    const db = asPat();
    await assertSucceeds(getDoc(doc(db, 'schools/s1')));
    await assertFails(getDoc(doc(db, 'schools/s2')));
    await assertFails(getDocs(collection(db, 'schools')));
    await assertSucceeds(getDoc(doc(db, 'campuses/c1')));
    await assertFails(getDoc(doc(db, 'campuses/c2')));
    await assertSucceeds(getDocs(query(collection(db, 'campuses'), where('schoolId', '==', 's1'))));
    await assertFails(getDocs(query(collection(db, 'campuses'), where('schoolId', '==', 's2'))));
  });
  it('a deactivated principal loses access', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'users/pat1'), { active: false });
    });
    await assertFails(getDoc(doc(asPat(), 'schools/s1')));
  });
});

describe('claiming an invite', () => {
  it('a verified user claims their invite and the invite is removed', async () => {
    await seedInvite('nw@x.com');
    const db = env.authenticatedContext('u1', { email: 'NW@x.com', email_verified: true }).firestore();
    const batch = writeBatch(db);
    batch.set(doc(db, 'users/u1'), claimDoc('nw@x.com'));
    batch.delete(doc(db, 'invites/nw@x.com'));
    await assertSucceeds(batch.commit());
  });
  it('an unverified email cannot claim', async () => {
    await seedInvite('nw@x.com');
    const db = env.authenticatedContext('u1', { email: 'nw@x.com', email_verified: false }).firestore();
    await assertFails(setDoc(doc(db, 'users/u1'), claimDoc('nw@x.com')));
  });
  it('no invite means no profile', async () => {
    const db = env.authenticatedContext('u2', { email: 'who@x.com', email_verified: true }).firestore();
    await assertFails(setDoc(doc(db, 'users/u2'), claimDoc('who@x.com')));
  });
  it('cannot claim a higher role than invited', async () => {
    await seedInvite('nw@x.com', 'instructor');
    const db = env.authenticatedContext('u1', { email: 'nw@x.com', email_verified: true }).firestore();
    await assertFails(setDoc(doc(db, 'users/u1'), claimDoc('nw@x.com', 'admin')));
  });
  it('cannot claim extra schools or campuses', async () => {
    await seedInvite('nw@x.com');
    const db = env.authenticatedContext('u1', { email: 'nw@x.com', email_verified: true }).firestore();
    await assertFails(setDoc(doc(db, 'users/u1'), { ...claimDoc('nw@x.com'), schoolIds: ['s1', 's2'] }));
  });
  it('cannot use someone else’s invite', async () => {
    await seedInvite('nw@x.com');
    const db = env.authenticatedContext('u3', { email: 'other@x.com', email_verified: true }).firestore();
    await assertFails(setDoc(doc(db, 'users/u3'), claimDoc('other@x.com')));
    await assertFails(getDoc(doc(db, 'invites/nw@x.com')));
  });
  it('cannot create a profile for another uid', async () => {
    await seedInvite('nw@x.com');
    const db = env.authenticatedContext('u1', { email: 'nw@x.com', email_verified: true }).firestore();
    await assertFails(setDoc(doc(db, 'users/someoneelse'), claimDoc('nw@x.com')));
  });
  it('only an admin can create invites', async () => {
    const inv = { role: 'instructor', schoolIds: ['s1'], campusIds: [], createdAt: T, createdBy: 'pat1' };
    await assertFails(setDoc(doc(asPat(), 'invites/a@x.com'), inv));
    await assertSucceeds(setDoc(doc(asAdmin(), 'invites/a@x.com'), { ...inv, createdBy: 'admin1' }));
    await assertFails(setDoc(doc(asAdmin(), 'invites/Upper@x.com'), { ...inv, createdBy: 'admin1' }));
  });
});

describe('roles cannot be escalated', () => {
  it('a user cannot change their own role or active flag', async () => {
    await assertFails(updateDoc(doc(asPat(), 'users/pat1'), { role: 'admin' }));
    await assertFails(updateDoc(doc(asPat(), 'users/pat1'), { schoolIds: ['s1', 's2'] }));
    await assertSucceeds(updateDoc(doc(asPat(), 'users/pat1'), { name: 'Pat B' }));
  });
  it('an admin can change another user but not their own role', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'users/pat1'), { role: 'bursar' }));
    await assertFails(updateDoc(doc(asAdmin(), 'users/admin1'), { role: 'instructor' }));
    await assertFails(updateDoc(doc(asAdmin(), 'users/admin1'), { active: false }));
  });
  it('nobody can delete a user', async () => {
    await assertFails(deleteDoc(doc(asAdmin(), 'users/pat1')));
  });
  it('a principal cannot list or read other users', async () => {
    await assertFails(getDocs(collection(asPat(), 'users')));
    await assertFails(getDoc(doc(asPat(), 'users/admin1')));
    await assertSucceeds(getDoc(doc(asPat(), 'users/pat1')));
  });
});

const stu = (over: Record<string, unknown> = {}) => ({
  studentNo: 'TB-000001', schoolId: 's1', campusId: 'c1', firstName: 'Bola', lastName: 'Ade',
  className: 'JSS1', status: 'active', createdAt: T, ...over,
});

describe('students', () => {
  it('admin can add a student whose campus belongs to the school', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'students/TB-000001'), stu()));
  });
  it('rejects a campus from another school, a bad class, a bad id and a mismatched number', async () => {
    const db = asAdmin();
    await assertFails(setDoc(doc(db, 'students/TB-000001'), stu({ campusId: 'c2' })));
    await assertFails(setDoc(doc(db, 'students/TB-000001'), stu({ className: 'Year 9' })));
    await assertFails(setDoc(doc(db, 'students/abc'), stu({ studentNo: 'abc' })));
    await assertFails(setDoc(doc(db, 'students/TB-000002'), stu()));
  });
  it('cannot create the same student number twice', async () => {
    const db = asAdmin();
    await assertSucceeds(setDoc(doc(db, 'students/TB-000001'), stu()));
    await assertFails(setDoc(doc(db, 'students/TB-000001'), stu({ firstName: 'Other' })));
  });
  it('admin can edit, mark left and delete; never change the school or number', async () => {
    const db = asAdmin();
    await assertSucceeds(setDoc(doc(db, 'students/TB-000001'), stu()));
    await assertSucceeds(updateDoc(doc(db, 'students/TB-000001'), { className: 'JSS2', status: 'left' }));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { schoolId: 's2' }));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { studentNo: 'TB-000009' }));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { campusId: 'c2' }));
    await assertFails(deleteDoc(doc(asPat(), 'students/TB-000001')));
    await assertFails(deleteDoc(doc(asIns(), 'students/TB-000001')));
    await assertSucceeds(deleteDoc(doc(db, 'students/TB-000001')));
  });
  it('principals read their own school only and cannot write', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'students/TB-000001'), { ...stu(), createdAt: new Date() });
      await setDoc(doc(db, 'students/TB-000002'), { ...stu({ studentNo: 'TB-000002', schoolId: 's2', campusId: 'c2' }), createdAt: new Date() });
    });
    const db = asPat();
    await assertSucceeds(getDoc(doc(db, 'students/TB-000001')));
    await assertFails(getDoc(doc(db, 'students/TB-000002')));
    await assertSucceeds(getDocs(query(collection(db, 'students'), where('schoolId', '==', 's1'))));
    await assertFails(getDocs(query(collection(db, 'students'), where('schoolId', '==', 's2'))));
    await assertFails(getDocs(collection(db, 'students')));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { className: 'JSS3' }));
    await assertFails(setDoc(doc(db, 'students/TB-000003'), stu({ studentNo: 'TB-000003' })));
  });
  it('an instructor reads only students at their own campuses', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'users/ins1'), { name: 'Ins', email: 'ins@x.com', role: 'instructor', schoolIds: ['s1'], campusIds: ['c1'], active: true, createdAt: new Date() });
      await setDoc(doc(db, 'campuses/c1b'), { schoolId: 's1', name: 'Other campus', active: true, createdAt: new Date() });
      await setDoc(doc(db, 'students/TB-000001'), { ...stu(), createdAt: new Date() });
      await setDoc(doc(db, 'students/TB-000004'), { ...stu({ studentNo: 'TB-000004', campusId: 'c1b' }), createdAt: new Date() });
    });
    const db = env.authenticatedContext('ins1', { email: 'ins@x.com', email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(db, 'students/TB-000001')));
    await assertFails(getDoc(doc(db, 'students/TB-000004')));
    await assertSucceeds(getDocs(query(collection(db, 'students'), where('campusId', '==', 'c1'))));
  });
});

describe('student number counter and import records', () => {
  it('counter starts at 1 and only ever goes up, in steps of at most 600', async () => {
    const db = asAdmin();
    await assertSucceeds(setDoc(doc(db, 'counters/students'), { next: 1 }));
    await assertSucceeds(updateDoc(doc(db, 'counters/students'), { next: 201 }));
    await assertFails(updateDoc(doc(db, 'counters/students'), { next: 5 }));
    await assertFails(updateDoc(doc(db, 'counters/students'), { next: 5000 }));
    await assertFails(setDoc(doc(db, 'counters/other'), { next: 1 }));
    await assertFails(getDoc(doc(asPat(), 'counters/students')));
  });
  it('import records are append-only and admin-only', async () => {
    const rec = { fileName: 'a.xlsx', schoolId: 's1', campusId: 'c1', total: 10, added: 9, skipped: 1, createdBy: 'admin1', createdAt: T };
    await assertSucceeds(setDoc(doc(asAdmin(), 'imports/i1'), rec));
    await assertFails(updateDoc(doc(asAdmin(), 'imports/i1'), { added: 10 }));
    await assertFails(setDoc(doc(asPat(), 'imports/i2'), { ...rec, createdBy: 'pat1' }));
  });
});

const term = { label: '2026/27 1st term', session: '2026/2027', term: 1, weeks: 10, createdAt: T };
const seedTerm = () => env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'terms/t1'), { ...term, createdAt: new Date() });
});
const seedInstructor = () => env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'users/ins1'), { name: 'Ins', email: 'ins@x.com', role: 'instructor', schoolIds: ['s1'], campusIds: ['c1'], active: true, createdAt: new Date() });
});
const asIns = () => env.authenticatedContext('ins1', { email: 'ins@x.com', email_verified: true }).firestore();
const att = (over: Record<string, unknown> = {}) => ({
  termId: 't1', schoolId: 's1', campusId: 'c1', className: 'JSS1', week: '03', marks: { 'TB-000001': true, 'TB-000002': false },
  updatedBy: 'ins1', updatedAt: T, ...over,
});

describe('terms and school fee', () => {
  it('admin creates terms; everyone active can read; nobody else writes', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'terms/t1'), term));
    await assertSucceeds(getDoc(doc(asPat(), 'terms/t1')));
    await assertFails(setDoc(doc(asPat(), 'terms/t2'), term));
    await assertFails(setDoc(doc(asAdmin(), 'terms/t3'), { ...term, term: 4 }));
    await assertFails(deleteDoc(doc(asAdmin(), 'terms/t1')));
  });
  it('admin can set a fee per student on a school, a negative fee is refused', async () => {
    await assertSucceeds(updateDoc(doc(asAdmin(), 'schools/s1'), { feePerStudent: 8000 }));
    await assertFails(updateDoc(doc(asAdmin(), 'schools/s1'), { feePerStudent: -5 }));
    await assertFails(updateDoc(doc(asPat(), 'schools/s1'), { feePerStudent: 1 }));
  });
});

describe('attendance', () => {
  beforeEach(async () => { await seedTerm(); await seedInstructor(); });
  const id = 't1_c1_JSS1_w03';
  it('an instructor marks their own campus, and can correct it later', async () => {
    await assertSucceeds(setDoc(doc(asIns(), 'attendance/' + id), att()));
    await assertSucceeds(setDoc(doc(asIns(), 'attendance/' + id), att({ marks: { 'TB-000001': false } })));
  });
  it('an instructor cannot mark another campus, or forge the document id', async () => {
    await assertFails(setDoc(doc(asIns(), 'attendance/t1_c2_JSS1_w03'), att({ campusId: 'c2', schoolId: 's2' })));
    await assertFails(setDoc(doc(asIns(), 'attendance/t1_c1_JSS2_w03'), att()));
    await assertFails(setDoc(doc(asIns(), 'attendance/' + id), att({ updatedBy: 'admin1' })));
    await assertFails(setDoc(doc(asIns(), 'attendance/' + id), att({ week: '3' })));
  });
  it('admin can mark any campus; principals can read but not write', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'attendance/' + id), att({ updatedBy: 'admin1' })));
    await assertSucceeds(getDoc(doc(asPat(), 'attendance/' + id)));
    await assertFails(setDoc(doc(asPat(), 'attendance/t1_c1_JSS1_w04'), att({ week: '04', updatedBy: 'pat1' })));
    await assertFails(deleteDoc(doc(asIns(), 'attendance/' + id)));
    await assertFails(deleteDoc(doc(asPat(), 'attendance/' + id)));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'attendance/' + id)));
  });
  it('a term that does not exist is refused', async () => {
    await assertFails(setDoc(doc(asIns(), 'attendance/nope_c1_JSS1_w03'), att({ termId: 'nope' })));
  });
  it('an instructor reads only their own campus', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'attendance/' + id), att({ updatedBy: 'admin1' })));
    await assertSucceeds(getDocs(query(collection(asIns(), 'attendance'), where('campusId', '==', 'c1'))));
    await assertFails(getDocs(query(collection(asIns(), 'attendance'), where('campusId', '==', 'c2'))));
  });
});

describe('training reports', () => {
  beforeEach(seedInstructor);
  const rep = (over: Record<string, unknown> = {}) => ({
    schoolId: 's1', campusId: 'c1', project: 'Scratch: animate a name', status: 'Done', instructorName: 'Ins', date: '2026-10-12', createdBy: 'ins1', createdAt: T, ...over,
  });
  it('an instructor files a report for their campus and edits their own', async () => {
    await assertSucceeds(setDoc(doc(asIns(), 'reports/r1'), rep()));
    await assertSucceeds(updateDoc(doc(asIns(), 'reports/r1'), { status: 'In progress' }));
    await assertFails(updateDoc(doc(asIns(), 'reports/r1'), { campusId: 'c2' }));
    await assertFails(deleteDoc(doc(asIns(), 'reports/r1')));
    await assertFails(deleteDoc(doc(asPat(), 'reports/r1')));
    await assertSucceeds(deleteDoc(doc(asAdmin(), 'reports/r1')));
  });
  it('refuses a bad date, a bad status, another campus and a forged author', async () => {
    await assertFails(setDoc(doc(asIns(), 'reports/r2'), rep({ date: '12/10/2026' })));
    await assertFails(setDoc(doc(asIns(), 'reports/r2'), rep({ status: 'Finished' })));
    await assertFails(setDoc(doc(asIns(), 'reports/r2'), rep({ campusId: 'c2', schoolId: 's2' })));
    await assertFails(setDoc(doc(asIns(), 'reports/r2'), rep({ createdBy: 'admin1' })));
  });
  it('a principal reads but cannot write; admin can write anywhere', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'reports/r3'), rep({ createdBy: 'admin1' })));
    await assertSucceeds(getDoc(doc(asPat(), 'reports/r3')));
    await assertFails(setDoc(doc(asPat(), 'reports/r4'), rep({ createdBy: 'pat1' })));
  });
});

describe('invoices and payments', () => {
  beforeEach(seedTerm);
  const inv = (over: Record<string, unknown> = {}) => ({
    invoiceNo: '00002010', schoolId: 's1', campusId: 'c1', termId: 't1', issuedOn: '2027-01-05', studentCount: 61, rate: 8000,
    broughtForward: 88000, amount: 488000, status: 'open', createdBy: 'admin1', createdAt: T, ...over,
  });
  it('admin issues an invoice whose amount equals students times rate', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'invoices/00002010'), inv()));
  });
  it('refuses a wrong total, a mismatched id, a wrong campus or a non-admin', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'invoices/00002010'), inv({ amount: 100 })));
    await assertFails(setDoc(doc(asAdmin(), 'invoices/00002011'), inv()));
    await assertFails(setDoc(doc(asAdmin(), 'invoices/00002010'), inv({ campusId: 'c2' })));
    await assertFails(setDoc(doc(asPat(), 'invoices/00002010'), inv({ createdBy: 'pat1' })));
  });
  it('an invoice can be cancelled once but its figures never change', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'invoices/00002010'), inv()));
    await assertFails(updateDoc(doc(asAdmin(), 'invoices/00002010'), { rate: 1 }));
    await assertFails(updateDoc(doc(asAdmin(), 'invoices/00002010'), { amount: 1 }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'invoices/00002010'), { status: 'cancelled' }));
    await assertFails(updateDoc(doc(asAdmin(), 'invoices/00002010'), { status: 'open' }));
    await assertFails(deleteDoc(doc(asAdmin(), 'invoices/00002010')));
  });
  it('a principal reads their own school invoices only', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'invoices/00002010'), { ...inv(), createdAt: new Date() });
      await setDoc(doc(ctx.firestore(), 'invoices/00002011'), { ...inv({ invoiceNo: '00002011', schoolId: 's2', campusId: 'c2' }), createdAt: new Date() });
    });
    await assertSucceeds(getDoc(doc(asPat(), 'invoices/00002010')));
    await assertFails(getDoc(doc(asPat(), 'invoices/00002011')));
    await assertSucceeds(getDocs(query(collection(asPat(), 'invoices'), where('schoolId', '==', 's1'))));
  });
  const pay = (over: Record<string, unknown> = {}) => ({
    invoiceId: '00002010', schoolId: 's1', campusId: 'c1', amount: 100000, paidOn: '2027-01-10', method: 'Bank transfer', voided: false, createdBy: 'admin1', createdAt: T, ...over,
  });
  it('admin records a payment against an invoice and may void it, never edit or delete', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'invoices/00002010'), inv()));
    await assertSucceeds(setDoc(doc(asAdmin(), 'payments/p1'), pay()));
    await assertFails(updateDoc(doc(asAdmin(), 'payments/p1'), { amount: 5 }));
    await assertFails(updateDoc(doc(asAdmin(), 'payments/p1'), { voided: true }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'payments/p1'), { voided: true, voidReason: 'Entered twice' }));
    await assertFails(updateDoc(doc(asAdmin(), 'payments/p1'), { voided: false, voidReason: 'x' }));
    await assertFails(deleteDoc(doc(asAdmin(), 'payments/p1')));
  });
  it('refuses payments for a missing invoice, another school, zero amount or by a non-admin', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'invoices/00002010'), inv()));
    await assertFails(setDoc(doc(asAdmin(), 'payments/p2'), pay({ invoiceId: '00009999' })));
    await assertFails(setDoc(doc(asAdmin(), 'payments/p2'), pay({ schoolId: 's2', campusId: 'c2' })));
    await assertFails(setDoc(doc(asAdmin(), 'payments/p2'), pay({ amount: 0 })));
    await assertFails(setDoc(doc(asPat(), 'payments/p2'), pay({ createdBy: 'pat1' })));
  });
  it('invoice counter can start anywhere (to continue existing numbers) and only go up', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'counters/invoices'), { next: 2010 }));
    await assertSucceeds(updateDoc(doc(asAdmin(), 'counters/invoices'), { next: 2011 }));
    await assertFails(updateDoc(doc(asAdmin(), 'counters/invoices'), { next: 2000 }));
  });
  it('billing details are admin-write, staff-read', async () => {
    const b = { address: 'Lagos', phones: '0812', email: 'a@x.com', accounts: [{ bank: 'WEMA', number: '1', name: 'T' }], updatedAt: T };
    await assertSucceeds(setDoc(doc(asAdmin(), 'settings/billing'), b));
    await assertSucceeds(getDoc(doc(asPat(), 'settings/billing')));
    await assertFails(setDoc(doc(asPat(), 'settings/billing'), b));
  });
});

describe('audit log', () => {
  const entry = { actorUid: 'admin1', actorName: 'Admin', action: 'school.create', targetType: 'school', targetId: 's1', summary: 'Added', at: T };
  it('admin can append but never edit or delete', async () => {
    await assertSucceeds(setDoc(doc(asAdmin(), 'auditLogs/a1'), entry));
    await assertFails(updateDoc(doc(asAdmin(), 'auditLogs/a1'), { summary: 'Changed' }));
    await assertFails(deleteDoc(doc(asAdmin(), 'auditLogs/a1')));
  });
  it('cannot forge another actor', async () => {
    await assertFails(setDoc(doc(asAdmin(), 'auditLogs/a2'), { ...entry, actorUid: 'pat1' }));
  });
  it('non-admins cannot write or read it', async () => {
    await assertFails(setDoc(doc(asPat(), 'auditLogs/a3'), { ...entry, actorUid: 'pat1' }));
    await assertFails(getDocs(collection(asPat(), 'auditLogs')));
  });
});


describe('principals and bursars tied to particular campuses', () => {
  const stuIn = (no: string, campusId: string) => ({
    studentNo: no, schoolId: 's1', campusId, firstName: 'A', lastName: 'B', className: 'JSS1', status: 'active', createdAt: new Date(),
  });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'campuses/c1b'), { schoolId: 's1', name: 'Campus 1B', active: true, createdAt: new Date() });
      await setDoc(doc(db, 'users/bur1'), { name: 'Bee', email: 'bee@x.com', role: 'bursar', schoolIds: ['s1'], campusIds: ['c1b'], active: true, createdAt: new Date() });
      await setDoc(doc(db, 'students/TB-000010'), stuIn('TB-000010', 'c1'));
      await setDoc(doc(db, 'students/TB-000011'), stuIn('TB-000011', 'c1b'));
      await setDoc(doc(db, 'invoices/00002001'), { schoolId: 's1', campusId: 'c1', termId: 't1', amount: 1, status: 'open' });
      await setDoc(doc(db, 'invoices/00002002'), { schoolId: 's1', campusId: 'c1b', termId: 't1', amount: 1, status: 'open' });
    });
  });
  const asBur = () => env.authenticatedContext('bur1', { email: 'bee@x.com', email_verified: true }).firestore();
  it('with no campuses ticked, a principal sees the whole school', async () => {
    await assertSucceeds(getDoc(doc(asPat(), 'students/TB-000010')));
    await assertSucceeds(getDoc(doc(asPat(), 'students/TB-000011')));
    await assertSucceeds(getDocs(query(collection(asPat(), 'students'), where('schoolId', '==', 's1'))));
  });
  it('with campuses ticked, they see only those campuses', async () => {
    await assertSucceeds(getDoc(doc(asBur(), 'students/TB-000011')));
    await assertFails(getDoc(doc(asBur(), 'students/TB-000010')));
    await assertSucceeds(getDocs(query(collection(asBur(), 'students'), where('campusId', '==', 'c1b'))));
    await assertFails(getDocs(query(collection(asBur(), 'students'), where('schoolId', '==', 's1'))));
    await assertSucceeds(getDoc(doc(asBur(), 'invoices/00002002')));
    await assertFails(getDoc(doc(asBur(), 'invoices/00002001')));
  });
});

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
  it('admin cannot delete schools or campuses', async () => {
    await assertFails(deleteDoc(doc(asAdmin(), 'schools/s1')));
    await assertFails(deleteDoc(doc(asAdmin(), 'campuses/c1')));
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
  it('admin can edit and mark left, never delete, never change the school or number', async () => {
    const db = asAdmin();
    await assertSucceeds(setDoc(doc(db, 'students/TB-000001'), stu()));
    await assertSucceeds(updateDoc(doc(db, 'students/TB-000001'), { className: 'JSS2', status: 'left' }));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { schoolId: 's2' }));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { studentNo: 'TB-000009' }));
    await assertFails(updateDoc(doc(db, 'students/TB-000001'), { campusId: 'c2' }));
    await assertFails(deleteDoc(doc(db, 'students/TB-000001')));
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

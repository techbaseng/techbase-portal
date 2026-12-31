import { collection, doc, serverTimestamp, type WriteBatch } from 'firebase/firestore';
import { db } from './firebase';
import type { Profile } from './types';

/** Adds an audit entry to a batch so the change and its record are saved together. */
export function audit(batch: WriteBatch, actor: Profile, action: string, targetType: string, targetId: string, summary: string) {
  batch.set(doc(collection(db, 'auditLogs')), {
    actorUid: actor.uid, actorName: actor.name, action, targetType, targetId,
    summary: summary.slice(0, 300), at: serverTimestamp(),
  });
}

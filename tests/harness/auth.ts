// Stand-in for firebase/auth in the UI test build: always signed in as the person chosen by ?role=.
const user = { uid: 'u-test', email: 'test@techbasengr.com.ng', emailVerified: true, displayName: 'Test User', reload: async () => undefined, getIdToken: async () => 't' };
const a: any = { currentUser: user };
export const getAuth = () => a;
export const onAuthStateChanged = (_a: any, cb: (u: any) => void) => { setTimeout(() => cb(user), 0); return () => undefined; };
export const signInWithEmailAndPassword = async () => undefined;
export const createUserWithEmailAndPassword = async () => ({ user });
export const sendEmailVerification = async () => undefined;
export const sendPasswordResetEmail = async () => undefined;
export const signInWithPopup = async () => undefined;
export class GoogleAuthProvider {}
export const signOut = async () => undefined;
export type User = typeof user;

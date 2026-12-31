# Techbase STEM Programme Portal

Private-access portal for Techbase Consultant Services: schools, campuses, staff access, and (in later phases) students, attendance, training reports and fee records.

Live at https://portal.techbasengr.com.ng (after setup below). Public marketing site: https://techbasengr.com.ng.

## Phase 2 (this version)
Landing page, sign-in (email + password with email confirmation, or Google), invite-only access, roles, schools and campuses, staff invitations, administrator activity log.

Design rules:
- **Firebase Spark plan only.** No Cloud Functions, no payments. Money features (later) are record-keeping only.
- **Invite only.** An administrator invites an email address with a role and schools. That person creates an account with the same email, confirms it, and the portal creates their profile from the invite. Rules stop anyone claiming more than they were invited for.
- **Roles can only be changed by an active administrator**, and never on their own account.
- **Nothing is deleted from the app.** Schools, campuses and people are switched off, not removed.
- **Every administrator change is written to `auditLogs`** in the same save as the change. Entries cannot be edited or deleted.
- **No student data lives in this repository.** Never commit spreadsheets or exports.

## Data model (Phase 2)
| Collection | Key | Notes |
|---|---|---|
| `users/{uid}` | Firebase Auth uid | name, email, role (`admin`, `principal`, `bursar`, `instructor`, `student`), `schoolIds`, `campusIds`, `active` |
| `invites/{lowercase email}` | email | role, schoolIds, campusIds, createdBy |
| `schools/{id}` | auto | name, shortName, address, contact, active |
| `campuses/{id}` | auto | schoolId, name, address, active |
| `auditLogs/{id}` | auto | actor, action, target, summary, time |

Planned next: students (permanent ID), terms, attendance by date, training reports, fee settings, invoices (rate frozen when issued), payments, import history.

## Setup checklist (one time)
1. **Firebase project** (console.firebase.google.com): add project `techbase-portal`, Analytics off, stay on the free Spark plan.
2. **Authentication** > Get started: enable *Email/Password* and *Google*. Under Settings > Authorized domains add `portal.techbasengr.com.ng` and `techbaseng.github.io`.
3. **Firestore Database** > Create database > production mode. Pick a location (it cannot be changed later).
4. **Rules** tab: paste the whole of `firebase/firestore.rules`, then Publish.
5. **Project settings** > Your apps > Web (`</>`): register an app, copy `apiKey`, `authDomain`, `projectId`, `appId`.
6. **GitHub** repo > Settings > Secrets and variables > Actions: add `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`.
7. **GitHub** repo > Settings > Pages: Source = *GitHub Actions*; Custom domain = `portal.techbasengr.com.ng`; tick *Enforce HTTPS* once available.
8. **DNS at Whogohost**: add a `CNAME` record, host `portal`, value `techbaseng.github.io`.
9. **First administrator**: open the portal, create an account with your email and confirm it. In Firebase > Authentication > Users copy your *User UID*. In Firestore create document `users/<that UID>` with: `name` (string), `email` (string, lowercase), `role` = `admin` (string), `schoolIds` (array, empty), `campusIds` (array, empty), `active` = true (boolean), `createdAt` (timestamp). Back in the portal press *Check again*.

## Development
```
npm ci
npm run dev           # needs VITE_FIREBASE_* in .env.local
npm run typecheck
npm run test:rules    # Firestore emulator + rules tests (needs Java)
npm run build
```
Rules tests run automatically on every pull request (`.github/workflows/ci.yml`).

# Techbase STEM Programme Portal

Private-access portal for Techbase Consultant Services: schools, campuses, staff access, and (in later phases) students, attendance, training reports and fee records.

Live at https://portal.techbasengr.com.ng (after setup below). Public marketing site: https://techbasengr.com.ng.

## Schools and campuses
A **school** has one or many **campuses**. Students, attendance, training reports and invoices always belong to a campus.
- **One location** (e.g. Titilope Nursery and Primary School): adding the school also creates its single campus, with the address, contact person and phone you type.
- **Several campuses** (e.g. Baptist Model High Schools: Ikola, Ijegun, Isolo): add the school, then add each campus with its own address, contact person and phone.
- Open a school (Schools > the school card) to edit details. Every edit screen says what is being edited ("Editing campus: Ikola") and every box has a label.
- **Delete students** (administrator only): Students page > Delete on one student, or Schools > the school > a campus > "Delete all students and records…" (type the campus name to confirm). That clears the campus's students, attendance records and training reports so the campus or school can then be deleted. Invoices and payments can never be deleted. Use "Mark as left" for real children who simply left.
- **Delete** (administrator only) is allowed for a campus or school only when nothing is attached (no students, attendance, reports, invoices, payments, staff or waiting invites). Otherwise the app explains what is attached and suggests **Switch off**.
- **Principals and bursars**: by default they see the whole school. In Staff, tick particular campuses to limit someone to them (for example one principal per BMHS campus). Instructors always work per campus.
- After merging, paste the updated `firebase/firestore.rules` into Firebase console > Firestore Database > Rules and press Publish.

## Phase 3: students and Excel import
Students page (filter, search, add, edit, mark as left) and a spreadsheet import (.xlsx or .csv) with a preview that flags missing or unknown classes, one-word names and repeated names before anything is saved. Class labels like JS1, SSS2, Pry 4 are cleaned to JSS1, SS2, Primary 4. Students are never deleted. Only administrators change student records; principals, bursars and instructors can view their own school or campuses.

## Phase 4: terms, attendance and training reports
- **Setup** (administrator): terms (session, 1st/2nd/3rd term, number of weeks), fee per student for each school, and the address and bank accounts printed on invoices.
- **Attendance**: pick term, campus, class and week, tap each student (present, absent, not marked) and save. A term overview shows every week for the class with percentages. Instructors mark only their own campuses; principals and bursars view. Weekly sheets with WEEK 1, WEEK 2… columns (1 = present, 0 = absent) can be imported; students are matched by name to students already in the portal.
- **Training reports**: instructors record what was taught, status (Done, In progress, Not done) and date. The administrator can import past reports from a sheet with School, Project Carried Out, Status, Instructor, Date, and match each school name to a campus.

## Phase 5: fees and invoices (records only)
- The administrator raises an invoice for a campus and term: number of students (filled in from the active students), fee each (taken from the school), and the balance brought forward (filled in from the campus's latest unpaid invoice). **Each invoice keeps the fee it was raised at.** Invoice numbers run on from a counter (first use asks for the starting number; the last one issued on paper was 00002009).
- Payments are recorded by the administrator against an invoice. A mistake is **voided with a reason**, never edited or deleted. Balance = brought forward + amount - payments that are not voided.
- "Still to be paid" counts only the newest open invoice of each campus, because each new invoice already carries the earlier balance.
- The invoice page prints or saves as PDF and matches the paper invoice (logo, bill to, items, total balance, bank accounts, contact line).
- Principals and bursars can view their own school's invoices. There is no online payment anywhere.

## Phase 2
Landing page, sign-in (email + password with email confirmation, or Google), invite-only access, roles, schools and campuses, staff invitations, administrator activity log.

Design rules:
- **Firebase Spark plan only.** No Cloud Functions, no payments. Money features (later) are record-keeping only.
- **Invite only.** An administrator invites an email address with a role and schools. That person creates an account with the same email, confirms it, and the portal creates their profile from the invite. Rules stop anyone claiming more than they were invited for.
- **Roles can only be changed by an active administrator**, and never on their own account.
- **Switch off instead of deleting.** People, students and money records are never deleted. Only an administrator can delete a school or campus, and only when nothing is attached to it.
- **Every administrator change is written to `auditLogs`** in the same save as the change. Entries cannot be edited or deleted.
- **No student data lives in this repository.** Never commit spreadsheets or exports.

## Data model (Phase 2)
| Collection | Key | Notes |
|---|---|---|
| `users/{uid}` | Firebase Auth uid | name, email, role (`admin`, `principal`, `bursar`, `instructor`, `student`), `schoolIds`, `campusIds`, `active` |
| `invites/{lowercase email}` | email | role, schoolIds, campusIds, createdBy |
| `schools/{id}` | auto | name, shortName, address, contactName, contactPhone, active |
| `campuses/{id}` | auto | schoolId, name, address, contactName, contactPhone, active |
| `auditLogs/{id}` | auto | actor, action, target, summary, time |
| `students/{TB-000123}` | student number | school, campus, name, class, status |
| `terms/{id}` | e.g. 2026-2027-t1 | label, session, term, weeks, dates |
| `attendance/{term_campus_class_weekNN}` | one per class per week | marks: studentNo -> true/false |
| `reports/{id}` | auto | campus, project, status, instructor, date |
| `invoices/{00002010}` | invoice number | campus, term, students, fee, brought forward, amount, status |
| `payments/{id}` | auto | invoice, amount, date, method, voided |
| `settings/billing` | fixed | address, phones, email, bank accounts |
| `counters/{students,invoices}` | fixed | next number |

Added in Phase 3: `students/{TB-000123}` (permanent number as the document id; school, campus, class, status; names and class only, nothing else), `counters/students` (next number), `imports/{id}` (one record per spreadsheet import).



## Setup checklist (one time)
1. **Firebase project** (console.firebase.google.com): add project `techbase-portal`, Analytics off, stay on the free Spark plan.
2. **Authentication** > Get started: enable *Email/Password* and *Google*. Under Settings > Authorized domains add `portal.techbasengr.com.ng` and `techbaseng.github.io`.
3. **Firestore Database** > Create database > production mode. Pick a location (it cannot be changed later).
4. **Rules** tab: paste the whole of `firebase/firestore.rules`, then Publish.
5. **Project settings** > Your apps > Web (`</>`): register an app, copy `apiKey`, `authDomain`, `projectId`, `appId`.
6. **GitHub** repo > Settings > Secrets and variables > Actions: add `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`.
7. **GitHub** repo > Settings > Pages: Source = *GitHub Actions*; Custom domain = `portal.techbasengr.com.ng`; tick *Enforce HTTPS* once available.
8. **DNS at Whogohost** (this points `portal.techbasengr.com.ng` at the portal). See "Step 8 in detail" below.
9. **First administrator** (this makes you the boss account). See "Step 9 in detail" below.

### Step 8 in detail: add the DNS record at Whogohost
A DNS record is like an address-book entry. This one tells the internet: "when someone types `portal.techbasengr.com.ng`, send them to GitHub, where the portal lives."

1. Go to https://whogohost.com and log in to your client area.
2. Click **Domains**, then **My Domains**.
3. Click **techbasengr.com.ng**, then look for **Manage DNS** (it may be called *DNS Management* or *Manage Nameservers / DNS Records*).
4. Click **Add record** (or **Add new record**) and fill in:
   - **Type:** `CNAME`
   - **Name** (also called *Host*): `portal`  (only that word, not the whole address)
   - **Value** (also called *Target* or *Points to*): `techbaseng.github.io`  (no `https://`, no slash, no spaces)
   - **TTL:** leave the default
5. Click **Save**.
6. **Do not change or delete any other record.** The records for `@` and `www` keep your main website working.
7. Wait. It can take a few minutes, sometimes up to a few hours. To check, open https://dnschecker.org, choose **CNAME**, type `portal.techbasengr.com.ng`, and press Search. When you see `techbaseng.github.io`, it is ready.
8. Go to the repo on GitHub: **Settings > Pages**. Under *Custom domain* it should say `portal.techbasengr.com.ng`. If it says "DNS check unsuccessful", wait a little and press **Check again**.
9. When the green tick appears, tick **Enforce HTTPS**. If the box is greyed out, wait up to an hour and refresh the page. GitHub is still preparing the security certificate.
10. Open https://portal.techbasengr.com.ng. You should see the portal landing page.

If you have trouble: make sure the Name is only `portal`, the Value is exactly `techbaseng.github.io`, and the record type is CNAME (not A).

### Step 9 in detail: make yourself the first administrator
Everyone else joins by invitation, but someone has to be first. You create your own administrator record by hand, once, in the Firebase console. Nobody else can do this, because the rules do not allow it from the website.

**Part A: create your login**
1. Open https://portal.techbasengr.com.ng and click **Sign in**, then **New account**.
2. Type your full name, your email, and a password of at least 8 characters, then click **Create account**.
3. Open your email (check spam too) and click the confirmation link from Firebase.
4. Go back to the portal and click **I have confirmed it**. You will now see **No invitation found**. That is expected. Leave this page open.

**Part B: copy your User UID**
1. Open https://console.firebase.google.com and open your `techbase-portal` project.
2. In the left menu click **Build > Authentication**, then the **Users** tab.
3. Find your email. In the **User UID** column, click the copy icon (or select the text and copy it). It is a long mix of letters and numbers.

**Part C: create your administrator record**
1. In the left menu click **Build > Firestore Database**, then the **Data** tab.
2. Click **Start collection**. For *Collection ID* type `users` (lower case) and click **Next**.
3. For *Document ID*, paste your User UID exactly. Do not click *Auto-ID*.
4. Add these fields one by one (name, type, value). Spelling and the **type** matter:

   | Field | Type | Value |
   |---|---|---|
   | `name` | string | your full name |
   | `email` | string | your email, all lower case |
   | `role` | string | `admin` |
   | `schoolIds` | array | leave empty (see note) |
   | `campusIds` | array | leave empty (see note) |
   | `active` | boolean | `true` |
   | `createdAt` | timestamp | pick today's date and time |

   Note: if the console will not save an empty array, add one item to it with the text `none`. This does no harm for an administrator.
5. Click **Save**.

**Part D: finish**
1. Go back to the portal tab and click **Check again**.
2. You should now see **Hello** and your name, with **Schools**, **Staff** and **Activity** at the top. You are the administrator.

If it still says **No invitation found**, check these in order:
- The Document ID is exactly your User UID (no spaces at the start or end).
- `role` is the word `admin`, typed as a string.
- `active` is a **boolean** set to true, not the text "true".
- You confirmed your email (Part A, step 3).

After this, add schools on **Schools**, then invite your instructors and principals on **Staff**.

## Development (optional)
You do **not** need this to use the portal. This part is for running a copy on your own computer while changing the code. Claude can do the coding for you.

**One-time setup on your computer**
1. Install **Node.js** version 22 or newer from https://nodejs.org (choose the LTS download). Check it worked by opening a terminal and typing `node -v`.
2. Install **Git** from https://git-scm.com.
3. Download the project: `git clone https://github.com/techbaseng/techbase-portal` then `cd techbase-portal`.
4. Install what the project needs: `npm ci` (this can take a minute).
5. Create a file called `.env.local` in the project folder with your Firebase values (the same four as in the checklist):
   ```
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=...
   VITE_FIREBASE_PROJECT_ID=...
   VITE_FIREBASE_APP_ID=...
   ```
   This file is private to your computer and is never uploaded.
6. In Firebase > Authentication > Settings > Authorized domains, add `localhost`.

**Everyday commands**
| Command | What it does |
|---|---|
| `npm run dev` | Starts the portal at http://localhost:5173. Edits show up straight away. Stop it with Ctrl+C. |
| `npm run typecheck` | Looks for mistakes in the code without running it. |
| `npm run test:rules` | Tests the security rules on a pretend database. Needs Java 25 or newer (get "Temurin 25" from https://adoptium.net). The first run downloads the emulator. |
| `npm run build` | Makes the finished website in a folder called `dist`. |

**Careful:** `npm run dev` talks to your real Firebase project, so anything you add while testing is real. For practice, create a second Firebase project called `techbase-portal-test` and put its values in `.env.local`.

**How a change goes live**
1. Work on a branch and open a pull request. GitHub runs the checks automatically (type check plus the security-rules tests). Wait for the green tick.
2. Click **Merge pull request**, then **Confirm merge**.
3. The **Deploy** workflow starts by itself. Watch it in the repo's **Actions** tab. After about two minutes the new version is live.
4. If the green tick is missing or Deploy shows a red cross, click it to read the error, or send a screenshot to Claude.

**Changing the security rules:** after merging a change to `firebase/firestore.rules`, copy the file's whole contents into Firebase > Firestore Database > **Rules** and press **Publish**. Merging alone does not update the live database rules.

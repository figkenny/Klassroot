# Klassroot: Firestore data design (Phase 1)

Prepared 1 December 2026 from the exported source (96 Postgres tables, 269 endpoints). Design only: no code or live data has been changed.

Firebase project given by the owner: ID `classroot`, name `klassroot`. To be confirmed in Phase 2 (the exact project ID is needed for the Firestore web address).

## 1. Decisions that apply everywhere

1. **Server only.** The browser never talks to Firestore. Security rules deny all client access; the Cloudflare Workers use a service account kept as a Cloudflare secret.
2. **Document IDs.** Migrated records keep their old numeric ID as the document ID (as text), so every link between records stays valid. New records get Firestore automatic IDs. Each migrated document also stores `legacyId`.
3. **Uniqueness.** Firestore has no unique constraints, so uniqueness comes from the document ID: one enrolment per student per class (`{classId}_{studentId}`), one review per student per course, one referral per referred user, one voucher per code, one conversion per `{provider}_{externalTxId}`.
4. **Money.** Every wallet change is one Firestore transaction (read first, then write): a ledger entry plus the wallet balance. Payment webhooks use the provider's transaction ID as the document ID, so a repeated webhook cannot credit twice.
5. **No joins.** Names and titles that screens show next to a record are copied into it when it is written (for example a student's display name on an enrolment), and updated by the endpoint that changes them.
6. **Expiry.** Short-lived records (sessions, password resets, login attempts, voucher attempts, postback logs, transfer lookups) get an expiry field with Firestore's automatic deletion.
7. **Secrets are not data.** The `AdminSecrets` table should not move into Firestore. Its values go to Cloudflare secrets.

## 2. Collections

### Accounts and staff
| Today (tables) | Firestore | Notes |
|---|---|---|
| Users, UserProfiles | `users/{uid}` | One document; profile fields merged in |
| UserPasswords | `userSecrets/{uid}` | bcrypt hash copied unchanged; never returned by any endpoint |
| Sessions | `sessions/{id}` | Expiry field with automatic deletion |
| PasswordResets | `passwordResets/{id}` | Expiry field |
| LoginAttempts | `loginAttempts/{id}` | Expiry field (or counters for rate limits) |
| BankAccounts | `bankAccounts/{id}` | Field `userId`, indexed |
| FinanceTeam, SupportAgents, StaffAliases | `staff/{uid}` | Fields: roles, alias |
| Notifications | `users/{uid}/notifications/{id}` | |
| AuditLogs | `auditLogs/{id}` | Append only |
| FraudFlags | `fraudFlags/{id}` | |
| AppSettings | `appSettings/{key}` | |
| AdminSecrets | not migrated | Move to Cloudflare secrets |

### Money
| Today | Firestore | Notes |
|---|---|---|
| LedgerEntries | `ledger/{id}` | Append only; fields: userId, kind, amountKobo, note, externalTxId, createdAt |
| (computed balance) | `wallets/{uid}` | New: balanceKobo plus the parts needed for "withdrawable", updated in the same transaction as each ledger entry. The exact fields are fixed in Phase 3 from `computeWithdrawable` |
| Deposits | `deposits/{reference}` | Reference as ID stops double credit |
| Withdrawals | `withdrawals/{id}` | |
| WalletTransfers, TransferLookups | `walletTransfers/{id}`, `transferLookups/{id}` (expiry) | |
| OwnerWithdrawals | `ownerWithdrawals/{id}` | |
| GiftVouchers | `giftVouchers/{code}` | Code is the ID |
| VoucherCashouts, VoucherAttempts | `voucherCashouts/{id}`, `voucherAttempts/{id}` (expiry) | |
| RefundRequests | `refundRequests/{id}` | |
| FinanceCases, FinanceCaseMessages | `financeCases/{id}` with `messages` subcollection | |
| Conversions, OfferSessions, OfferwallUsers, OfferwallProviders, PostbackLogs | `conversions/{provider}_{externalTxId}`, `offerSessions/{id}`, `offerwallUsers/{uid}`, `offerwallProviders/{key}`, `postbackLogs/{id}` (expiry) | |
| KpLedger, KpLocks, KpDays, KpCredibility | `kpLedger/{id}`, `kpLocks/{id}`, `kpDays/{season}_{day}`, `kpCredibility/{userId}_{day}` | |

### Classes
| Today | Firestore | Notes |
|---|---|---|
| Classrooms | `classrooms/{id}` | |
| ClassroomPosts, Attachments, Assessments, Questions | `classrooms/{id}/posts/{postId}` | Attachments and the test (with questions) stored inside the post document |
| ClassroomComments | `classrooms/{id}/posts/{postId}/comments/{id}` | |
| ClassroomPostReads | `classEnrollments/{classId}_{studentId}` field `readPostIds` | Used for lesson ordering |
| ClassroomEnrollments | `classEnrollments/{classId}_{studentId}` | |
| ClassroomAttempts | `classrooms/{id}/posts/{postId}/attempts/{studentId}_{n}` | |
| ClassroomPostsFormatBackup | not migrated | Old formatting backup |

### Courses
| Today | Firestore | Notes |
|---|---|---|
| Courses, CourseOutcomes | `courses/{id}` | Outcomes stored inside |
| CourseLessons, LessonOutcomes | `courses/{id}/lessons/{id}` | Outcome links stored inside |
| CourseQuestions, LessonQuizQuestions | `courses/{id}/examQuestions/{id}`, `courses/{id}/lessons/{id}/quizQuestions/{id}` | |
| CourseEnrollments | `courseEnrollments/{courseId}_{studentId}` | LessonProgress stored inside as a map |
| ExamAttempts, LessonQuizAttempts, LessonQuizAnswers | subcollections of the enrolment | |
| ReviewCards | `courseEnrollments/{id}/reviewCards/{questionId}` | |
| CourseReviews | `courseReviews/{courseId}_{studentId}` | |
| Certificates | `certificates/{code}` | Code is the ID, so verification is a single read |

### Tutors and referrals
| Today | Firestore |
|---|---|
| TutorApplications | `tutorApplications/{userId}` |
| TutorProfiles | `tutorProfiles/{userId}` |
| TutorRecruitCommissions | `tutorRecruitCommissions/{id}` |
| Referrals | `referrals/{referredId}` |
| Invites, InviteTouches, InviteCommissions | `invites/{token}`, `inviteTouches/{id}`, `inviteCommissions/{id}` |

### Messaging
| Today | Firestore |
|---|---|
| Messages, MessageReactions | `conversations/{lowerId}_{higherId}/messages/{id}`, reactions stored inside the message |
| ChatGroups, ChatGroupMembers | `chatGroups/{id}` (members stored as a map) |
| GroupMessages, GroupMessageReactions | `chatGroups/{id}/messages/{id}`, reactions inside |
| ChatReports | `chatReports/{id}` |
| Calls | not migrated (feature removed) |

### Quizzes, past questions, news, support, jobs
| Today | Firestore |
|---|---|
| QuizCompetitions | `quizCompetitions/{id}` |
| QuizEntries, Rounds, Matches, Brackets, Draws, Rankings, Attempts, Questions, Sponsorships | subcollections of `quizCompetitions/{id}` |
| PqQuestions, PqAttempts, PqSubscriptions | `pqQuestions/{id}`, `pqAttempts/{id}`, `pqSubscriptions/{id}` |
| NewsPosts, NewsPictures | `newsPosts/{id}`, `newsPictures/{id}` |
| SupportTickets, TicketMessages | `supportTickets/{id}` with `messages` subcollection |
| AiUsage | `aiUsage/{id}` |
| Jobs, JobBids, Services, Reviews | `jobs/{id}` (bids as subcollection), `services/{id}`, `reviews/{id}` |
| Tasks, Submissions | `tasks/{id}`, `submissions/{id}` (micro tasks were removed; migrate as archive only) |

## 3. Things that need extra design

- **Admin totals** (total deposits, payouts, withdrawable balance for all users). Today these are SQL sums. Plan: Firestore sum queries for deposits and withdrawals, plus a scheduled job that recomputes total withdrawable and caches it. A single running-total document would be written too often to be safe.
- **Hot documents.** A single document can only be written about once per second. Competition counters (`enrolmentCount`, `totalCollectedKobo`) need sharded counters if a quiz opens to many people at once.
- **Transaction size.** A transaction can write at most 500 documents. Payouts to many people (quiz prizes, bulk vouchers) are split into batches, each with an idempotency key.
- **Queries that need indexes.** Examples: ledger by user and date; enrolments by student; classes by start time and status; news by published date; tickets by status. The list is generated in Phase 2 from the real queries.
- **Text search.** Any "search by name or email" in the admin pages will need exact or prefix matching only, or an extra search service.

## 4. Data move and checks (Phase 5)

1. Export every Postgres table to JSON.
2. A script writes each record into the collections above in batches.
3. Checks before cutover: row counts per table; every user's wallet balance equals the sum of their ledger; admin totals match; ten sample students, tutors and courses compared by hand.
4. Final run during a short announced pause, with the Floot app kept as a fallback.

## 5. Open questions for the owner

1. Confirm the Firebase project ID (`classroot`) and that the Blaze plan is on.
2. Confirm the endpoints run as Cloudflare Workers (recommended, since secrets are in Cloudflare).
3. Are the micro task tables (Tasks, Submissions) needed again, or archive only?
4. Is a short pause during cutover acceptable, and on which day?

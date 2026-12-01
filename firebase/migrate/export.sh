#!/usr/bin/env bash
# Writes one JSON file per table from the OLD (Floot/Postgres) database. Needs `psql` and the old database address:
#   DATABASE_URL='postgres://...' ./firebase/migrate/export.sh ./export
# The files hold passwords hashes and personal data: keep the folder private and never commit it (it is in .gitignore).
set -euo pipefail
OUT="${1:-./export}"; mkdir -p "$OUT"
for pair in users:users userPasswords:user_passwords ledgerEntries:ledger_entries deposits:deposits withdrawals:withdrawals walletTransfers:wallet_transfers bankAccounts:bank_accounts referrals:referrals financeTeam:finance_team supportAgents:support_agents tutorApplications:tutor_applications fraudFlags:fraud_flags appSettings:app_settings classrooms:classrooms classroomEnrollments:classroom_enrollments courses:courses courseEnrollments:course_enrollments courseLessons:course_lessons lessonProgress:lesson_progress certificates:certificates kpLedger:kp_ledger kpLocks:kp_locks tutorRecruitCommissions:tutor_recruit_commissions giftVouchers:gift_vouchers voucherCashouts:voucher_cashouts refundRequests:refund_requests examAttempts:exam_attempts inviteTouches:invite_touches inviteCommissions:invite_commissions jobs:jobs jobBids:job_bids quizCompetitions:quiz_competitions quizEntries:quiz_entries quizAttempts:quiz_attempts quizQuestions:quiz_questions quizRounds:quiz_rounds quizMatches:quiz_matches quizBrackets:quiz_brackets quizRankings:quiz_rankings pqQuestions:pq_questions pqAttempts:pq_attempts pqSubscriptions:pq_subscriptions courseQuestions:course_questions courseOutcomes:course_outcomes lessonOutcomes:lesson_outcomes lessonQuizQuestions:lesson_quiz_questions courseReviews:course_reviews classroomPosts:classroom_posts classroomAttachments:classroom_attachments classroomAssessments:classroom_assessments classroomQuestions:classroom_questions classroomComments:classroom_comments classroomAttempts:classroom_attempts classroomPostReads:classroom_post_reads; do
  name="${pair%%:*}"; table="${pair##*:}"
  psql "$DATABASE_URL" -At -c "select coalesce(json_agg(t), '[]'::json) from ${table} t" > "$OUT/$name.json"
  echo "exported $table"
done

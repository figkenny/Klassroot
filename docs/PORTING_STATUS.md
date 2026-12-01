# Porting status

41 of 269 endpoints are ported to Firestore (generated from `worker/index.ts`; regenerate with `python3 scripts/porting_status.py`).

| Group | Ported | Remaining | Lines left |
|---|---|---|---|
| _realtime | 0 | 3 | 131 |
| admin | 1 | 77 | 3383 |
| ai | 0 | 6 | 257 |
| auth | 7 | 0 | 0 |
| bank | 2 | 0 | 0 |
| chat | 0 | 10 | 406 |
| root | 1 | 3 | 114 |
| class | 1 | 21 | 1342 |
| course | 3 | 17 | 918 |
| employer | 2 | 4 | 112 |
| finance | 1 | 6 | 247 |
| group | 0 | 10 | 379 |
| income | 2 | 0 | 0 |
| invite | 4 | 0 | 0 |
| jobs | 0 | 8 | 352 |
| kp | 1 | 1 | 54 |
| news | 0 | 1 | 31 |
| notifications | 0 | 2 | 59 |
| paystack | 1 | 0 | 0 |
| pq | 0 | 6 | 255 |
| profile | 0 | 6 | 233 |
| quiz | 0 | 6 | 312 |
| referrals | 3 | 0 | 0 |
| refund | 2 | 0 | 0 |
| review | 0 | 3 | 99 |
| services | 0 | 3 | 140 |
| sponsor | 0 | 3 | 78 |
| study | 0 | 8 | 69 |
| support | 0 | 8 | 382 |
| transfer | 3 | 0 | 0 |
| tutor | 0 | 10 | 305 |
| voucher | 5 | 0 | 0 |
| wallet | 1 | 0 | 0 |
| worker | 1 | 6 | 255 |

## Not ported yet

**_realtime**: _realtime/lastseen, _realtime/send, _realtime/token

**admin**: admin/agent_add, admin/agent_remove, admin/agents, admin/alias, admin/aliases, admin/android_key, admin/audit, admin/backup, admin/chat_report, admin/chat_reports, admin/course_decide, admin/courses, admin/deposit, admin/deposits, admin/earnings, admin/finance_add, admin/finance_remove, admin/finance_team, admin/import, admin/invite_setting, admin/invite_setting, admin/job_resolve, admin/jobs, admin/kp, admin/kp_pool, admin/kp_rate, admin/money_user, admin/money_users, admin/news, admin/news_delete, admin/news_picture_delete, admin/news_picture_save, admin/news_picture_upload, admin/news_pictures, admin/news_save, admin/overview, admin/owner_withdraw, admin/owner_withdraw_status, admin/owner_withdrawals, admin/payouts, admin/pq_ai, admin/pq_overview, admin/pq_prices, admin/pq_questions, admin/pq_questions_delete, admin/pq_questions_save, admin/quiz, admin/quiz_ai, admin/quiz_bracket, admin/quiz_bracket, admin/quiz_questions, admin/referral_setting, admin/refunds, admin/settings, admin/sponsor, admin/sponsors, admin/tasks, admin/tutor_decide, admin/tutor_fee, admin/tutor_grant, admin/tutor_recruit_setting, admin/tutor_recruit_setting, admin/tutor_recruits, admin/tutors, admin/user, admin/user_reset_link, admin/user_status, admin/users, admin/video_image, admin/video_outline, admin/video_publish, admin/video_scenes, admin/video_upload, admin/voucher_cancel, admin/vouchers, admin/vouchers_create, admin/withdrawal

**ai**: ai/class_questions, ai/classwork, ai/lesson, ai/questions, ai/research, ai/teach

**chat**: chat/delete, chat/edit, chat/messages, chat/people, chat/photo_upload, chat/react, chat/read, chat/report, chat/send, chat/video_upload

**root**: claim, claim, setup

**class**: class/assessment, class/assessment_reset, class/assessment_start, class/assessment_submit, class/attachment_access, class/attachment_upload, class/board_delete, class/close, class/comment_create, class/create, class/lesson, class/lessons, class/list, class/mine, class/post_create, class/post_update, class/posts, class/remove_student, class/reopen, class/reschedule, class/students

**course**: course/create, course/edit, course/exam_start, course/exam_submit, course/extras, course/extras, course/get, course/lesson_complete, course/list, course/mine, course/remove, course/review, course/review_delete, course/reviews, course/update, course/verify, course/video_upload

**employer**: employer/dashboard, employer/deposit, employer/task_status, employer/tasks

**finance**: finance/case, finance/case_create, finance/case_reply, finance/case_status, finance/cases, finance/queue

**group**: group/create, group/detail, group/join, group/join_preview, group/link, group/list, group/members, group/message, group/react, group/send

**jobs**: jobs/act, jobs/bid, jobs/create, jobs/detail, jobs/download, jobs/list, jobs/mine, jobs/upload

**kp**: kp/summary

**news**: news/list

**notifications**: notifications/list, notifications/read

**pq**: pq/attempt, pq/overview, pq/save, pq/start, pq/submit, pq/subscribe

**profile**: profile/avatar_remove, profile/avatar_save, profile/avatar_upload, profile/me, profile/public, profile/update

**quiz**: quiz/join, quiz/list, quiz/match_play, quiz/my_bracket, quiz/play, quiz/standings

**review**: review/decide, review/pending, review/rate

**services**: services/act, services/create, services/list

**sponsor**: sponsor/logo_upload, sponsor/mine, sponsor/request

**study**: study/attempt, study/attempts, study/overview, study/progress, study/quiz_answer, study/quiz_start, study/review, study/review_answer

**support**: support/assign, support/claim, support/create, support/desk, support/mine, support/reply, support/status, support/ticket

**tutor**: tutor/apply, tutor/appointment, tutor/cv_upload, tutor/fee_pay, tutor/my_profile, tutor/profile, tutor/profile, tutor/sample_upload, tutor/status, tutor/training_start

**worker**: worker/history, worker/payout_methods, worker/proof_upload, worker/submit, worker/tasks, worker/withdraw_alt

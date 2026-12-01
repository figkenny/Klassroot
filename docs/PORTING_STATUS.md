# Porting status

236 of 269 endpoints are ported to Firestore (generated from `worker/index.ts`; regenerate with `python3 scripts/porting_status.py`).

| Group | Ported | Remaining | Lines left |
|---|---|---|---|
| _realtime | 0 | 3 | 131 |
| admin | 60 | 18 | 943 |
| ai | 0 | 6 | 257 |
| auth | 7 | 0 | 0 |
| bank | 2 | 0 | 0 |
| chat | 10 | 0 | 0 |
| root | 1 | 3 | 114 |
| class | 22 | 0 | 0 |
| course | 20 | 0 | 0 |
| employer | 6 | 0 | 0 |
| finance | 7 | 0 | 0 |
| group | 10 | 0 | 0 |
| income | 2 | 0 | 0 |
| invite | 4 | 0 | 0 |
| jobs | 8 | 0 | 0 |
| kp | 2 | 0 | 0 |
| news | 1 | 0 | 0 |
| notifications | 2 | 0 | 0 |
| paystack | 1 | 0 | 0 |
| pq | 6 | 0 | 0 |
| profile | 6 | 0 | 0 |
| quiz | 6 | 0 | 0 |
| referrals | 3 | 0 | 0 |
| refund | 2 | 0 | 0 |
| review | 3 | 0 | 0 |
| services | 3 | 0 | 0 |
| sponsor | 0 | 3 | 78 |
| study | 8 | 0 | 0 |
| support | 8 | 0 | 0 |
| transfer | 3 | 0 | 0 |
| tutor | 10 | 0 | 0 |
| voucher | 5 | 0 | 0 |
| wallet | 1 | 0 | 0 |
| worker | 7 | 0 | 0 |

## Not ported yet

**_realtime**: _realtime/lastseen, _realtime/send, _realtime/token

**admin**: admin/pq_ai, admin/pq_overview, admin/pq_prices, admin/pq_questions, admin/pq_questions_delete, admin/pq_questions_save, admin/quiz, admin/quiz_ai, admin/quiz_bracket, admin/quiz_bracket, admin/quiz_questions, admin/sponsor, admin/sponsors, admin/video_image, admin/video_outline, admin/video_publish, admin/video_scenes, admin/video_upload

**ai**: ai/class_questions, ai/classwork, ai/lesson, ai/questions, ai/research, ai/teach

**root**: claim, claim, setup

**sponsor**: sponsor/logo_upload, sponsor/mine, sponsor/request

// Cloudflare Worker entry: serves the API at /_api/* from Firestore and everything else from the built website.
// Endpoints are added to ROUTES one group at a time as they are ported from the old SQL version.
import { makeCtx, type Ctx, type Env } from "../firebase/context";
import * as auth from "../firebase/endpoints/auth";
import * as account from "../firebase/endpoints/account";
import * as learning from "../firebase/endpoints/learning";
import * as study from "../firebase/endpoints/study";
import * as support from "../firebase/endpoints/support";
import * as tutor from "../firebase/endpoints/tutor";
import * as misc from "../firebase/endpoints/misc";
import * as profile from "../firebase/endpoints/profile";
import * as classes from "../firebase/endpoints/classes";
import * as chat from "../firebase/endpoints/chat";
import * as groups from "../firebase/endpoints/groups";
import * as kp from "../firebase/endpoints/kp";
import * as adminStaff from "../firebase/endpoints/adminStaff";
import * as courses from "../firebase/endpoints/courses";
import * as earning from "../firebase/endpoints/earning";
import * as jobs from "../firebase/endpoints/jobs";
import * as pq from "../firebase/endpoints/pq";
import * as quiz from "../firebase/endpoints/quiz";
import * as wallet from "../firebase/endpoints/wallet";
import * as storage from "../firebase/storage";
import * as money from "../firebase/endpoints/money";

type Handler = (request: Request, ctx: Ctx) => Promise<Response>;

export const ROUTES: Record<string, Handler> = {
  "POST /_api/auth/login_with_password": auth.login,
  "GET /_api/auth/session": auth.session,
  "POST /_api/auth/logout": auth.logout,
  "GET /_api/auth/signup_check": account.signupCheck,
  "POST /_api/auth/register_with_password": account.register,
  "POST /_api/auth/forgot_password": account.forgotPassword,
  "POST /_api/auth/reset_password": account.resetPassword,
  "GET /_api/me": account.me,
  "GET /_api/wallet/deposits": account.walletDeposits,
  "GET /_api/transfer/lookup": account.transferLookup,
  "GET /_api/transfer/history": account.transferHistory,
  "POST /_api/class/enroll": learning.classEnroll,
  "POST /_api/course/enroll": learning.courseEnroll,
  "POST /_api/course/exam_pay": learning.examPay,
  "POST /_api/course/certificate_pay": learning.certificatePay,
  "POST /_api/finance/pay": wallet.financePay,
  "POST /_api/refund/request": wallet.refundRequest,
  "GET /_api/refund/mine": wallet.refundMine,
  "POST /_api/admin/refund_decide": wallet.adminRefundDecide,
  "GET /_api/bank/list": wallet.bankList,
  "POST /_api/bank/resolve": wallet.bankResolve,
  "POST /_api/voucher/buy": wallet.voucherBuy,
  "POST /_api/voucher/cancel": wallet.voucherCancel,
  "POST /_api/voucher/cashout": wallet.voucherCashout,
  "GET /_api/voucher/mine": wallet.voucherMine,
  "POST /_api/voucher/redeem": wallet.voucherRedeem,
  "POST /_api/kp/lock": wallet.kpLock,
  "GET /_api/income/mine": wallet.incomeMine,
  "GET /_api/income/spending": wallet.incomeSpending,
  "GET /_api/referrals/mine": wallet.referralsMine,
  "GET /_api/referrals/network": wallet.referralsNetwork,
  "GET /_api/referrals/tutor_recruits": wallet.referralsTutorRecruits,
  "GET /_api/invite/mine": wallet.inviteMine,
  "GET /_api/invite/preview": wallet.invitePreview,
  "POST /_api/invite/settle": wallet.inviteSettle,
  "POST /_api/invite/touch": wallet.inviteTouch,
  "POST /_api/jobs/act": jobs.jobsAct,
  "POST /_api/jobs/bid": jobs.jobsBid,
  "POST /_api/jobs/create": jobs.jobsCreate,
  "GET /_api/jobs/detail": jobs.jobsDetail,
  "GET /_api/jobs/download": jobs.jobsDownload,
  "GET /_api/jobs/list": jobs.jobsList,
  "GET /_api/jobs/mine": jobs.jobsMine,
  "POST /_api/jobs/upload": jobs.jobsUpload,
  "POST /_api/worker/withdraw_alt": earning.workerWithdrawAlt,
  "GET /_api/worker/payout_methods": earning.workerPayoutMethods,
  "GET /_api/worker/history": earning.workerHistory,
  "GET /_api/worker/tasks": earning.workerTasks,
  "POST /_api/worker/proof_upload": earning.workerProofUpload,
  "POST /_api/worker/submit": earning.workerSubmit,
  "POST /_api/employer/tasks": earning.employerTasks,
  "POST /_api/employer/deposit": earning.employerDeposit,
  "POST /_api/employer/task_status": earning.employerTaskStatus,
  "GET /_api/employer/dashboard": earning.employerDashboard,
  "POST /_api/quiz/join": quiz.quizJoin,
  "GET /_api/quiz/list": quiz.quizList,
  "POST /_api/quiz/play": quiz.quizPlay,
  "POST /_api/quiz/match_play": quiz.quizMatchPlay,
  "GET /_api/quiz/standings": quiz.quizStandings,
  "GET /_api/quiz/my_bracket": quiz.quizMyBracket,
  "GET /_api/pq/attempt": pq.pqAttempt,
  "GET /_api/pq/overview": pq.pqOverview,
  "POST /_api/pq/save": pq.pqSave,
  "POST /_api/pq/start": pq.pqStart,
  "POST /_api/pq/submit": pq.pqSubmit,
  "POST /_api/pq/subscribe": pq.pqSubscribe,
  "GET /_api/profile/me": profile.profileMe,
  "GET /_api/profile/public": profile.profilePublic,
  "POST /_api/profile/update": profile.profileUpdate,
  "POST /_api/profile/avatar_upload": profile.avatarUpload,
  "POST /_api/profile/avatar_save": profile.avatarSaveEp,
  "POST /_api/profile/avatar_remove": profile.avatarRemoveEp,
  "GET /_api/notifications/list": misc.notificationsList,
  "POST /_api/notifications/read": misc.notificationsRead,
  "GET /_api/news/list": misc.newsList,
  "GET /_api/services/list": misc.servicesList,
  "POST /_api/services/create": misc.servicesCreate,
  "POST /_api/services/act": misc.servicesAct,
  "GET /_api/review/pending": misc.reviewPending,
  "POST /_api/review/decide": misc.reviewDecide,
  "POST /_api/review/rate": misc.reviewRate,
  "POST /_api/tutor/apply": tutor.tutorApply,
  "GET /_api/tutor/status": tutor.tutorStatusEp,
  "POST /_api/tutor/cv_upload": tutor.tutorCvUpload,
  "POST /_api/tutor/training_start": tutor.tutorTrainingStart,
  "POST /_api/tutor/fee_pay": tutor.tutorFeePay,
  "GET /_api/tutor/my_profile": tutor.tutorMyProfile,
  "GET /_api/tutor/profile": tutor.tutorProfileGet,
  "POST /_api/tutor/profile": tutor.tutorProfileSave,
  "POST /_api/tutor/sample_upload": tutor.tutorSampleUpload,
  "GET /_api/tutor/appointment": tutor.tutorAppointment,
  "POST /_api/support/create": support.supportCreate,
  "GET /_api/support/mine": support.supportMine,
  "GET /_api/support/desk": support.supportDesk,
  "GET /_api/support/ticket": support.supportTicket,
  "POST /_api/support/reply": support.supportReply,
  "POST /_api/support/status": support.supportStatus,
  "POST /_api/support/claim": support.supportClaim,
  "POST /_api/support/assign": support.supportAssign,
  "POST /_api/finance/case_create": support.financeCaseCreateEp,
  "GET /_api/finance/cases": support.financeCasesEp,
  "GET /_api/finance/case": support.financeCaseGet,
  "POST /_api/finance/case_reply": support.financeCaseReplyEp,
  "POST /_api/finance/case_status": support.financeCaseStatusEp,
  "GET /_api/finance/queue": support.financeQueueEp,
  "GET /_api/study/overview": study.studyOverview,
  "GET /_api/study/progress": study.studyProgress,
  "POST /_api/study/quiz_start": study.studyQuizStart,
  "POST /_api/study/quiz_answer": study.studyQuizAnswer,
  "GET /_api/study/attempts": study.studyAttempts,
  "GET /_api/study/attempt": study.studyAttempt,
  "GET /_api/study/review": study.studyReview,
  "POST /_api/study/review_answer": study.studyReviewAnswer,
  "POST /_api/chat/delete": chat.chatDelete,
  "POST /_api/chat/edit": chat.chatEdit,
  "GET /_api/chat/messages": chat.chatMessages,
  "GET /_api/chat/people": chat.chatPeopleEp,
  "POST /_api/chat/photo_upload": chat.chatPhotoUpload,
  "POST /_api/chat/react": chat.chatReact,
  "POST /_api/chat/read": chat.chatRead,
  "POST /_api/chat/report": chat.chatReport,
  "POST /_api/chat/send": chat.chatSend,
  "POST /_api/chat/video_upload": chat.chatVideoUpload,
  "POST /_api/group/create": groups.groupCreate,
  "GET /_api/group/detail": groups.groupDetailEp,
  "POST /_api/group/join": groups.groupJoin,
  "GET /_api/group/join_preview": groups.groupJoinPreview,
  "POST /_api/group/link": groups.groupLinkEp,
  "GET /_api/group/list": groups.groupList,
  "POST /_api/group/members": groups.groupMembers,
  "POST /_api/group/message": groups.groupMessage,
  "POST /_api/group/react": groups.groupReact,
  "POST /_api/group/send": groups.groupSend,
  "POST /_api/admin/agent_add": adminStaff.agentAddEp,
  "POST /_api/admin/agent_remove": adminStaff.agentRemoveEp,
  "GET /_api/admin/agents": adminStaff.agentsEp,
  "POST /_api/admin/alias": adminStaff.aliasEp,
  "GET /_api/admin/aliases": adminStaff.aliasesEp,
  "GET /_api/admin/audit": adminStaff.auditEp,
  "POST /_api/admin/finance_add": adminStaff.financeAddEp,
  "POST /_api/admin/finance_remove": adminStaff.financeRemoveEp,
  "GET /_api/admin/finance_team": adminStaff.financeTeamEp,
  "GET /_api/admin/invite_setting": adminStaff.inviteSettingGet,
  "POST /_api/admin/invite_setting": adminStaff.inviteSettingPost,
  "POST /_api/admin/referral_setting": adminStaff.referralSettingPost,
  "GET /_api/admin/tutor_recruit_setting": adminStaff.recruitSettingGet,
  "POST /_api/admin/tutor_recruit_setting": adminStaff.recruitSettingPost,
  "POST /_api/admin/settings": adminStaff.settingsPost,
  "GET /_api/admin/kp": adminStaff.kpGet,
  "POST /_api/admin/kp_pool": adminStaff.kpPoolPost,
  "POST /_api/admin/kp_rate": adminStaff.kpRatePost,
  "GET /_api/kp/summary": kp.kpSummaryEp,
  "POST /_api/kp/lock": kp.kpLock,
  "GET /_api/class/list": classes.classList,
  "GET /_api/class/mine": classes.classMine,
  "POST /_api/class/create": classes.classCreate,
  "POST /_api/class/close": classes.classClose,
  "POST /_api/class/reopen": classes.classReopen,
  "POST /_api/class/reschedule": classes.classReschedule,
  "GET /_api/class/students": classes.classStudentsGet,
  "POST /_api/class/remove_student": classes.classRemoveStudent,
  "GET /_api/class/posts": classes.classPosts,
  "GET /_api/class/lessons": classes.classLessons,
  "GET /_api/class/lesson": classes.classLesson,
  "POST /_api/class/post_create": classes.classPostCreate,
  "POST /_api/class/post_update": classes.classPostUpdate,
  "POST /_api/class/comment_create": classes.classCommentCreate,
  "POST /_api/class/board_delete": classes.classBoardDelete,
  "GET /_api/class/assessment": classes.classAssessment,
  "POST /_api/class/assessment_start": classes.classAssessmentStart,
  "POST /_api/class/assessment_submit": classes.classAssessmentSubmit,
  "POST /_api/class/assessment_reset": classes.classAssessmentReset,
  "POST /_api/class/attachment_upload": classes.classAttachmentUpload,
  "GET /_api/class/attachment_access": classes.classAttachmentAccess,
  "GET /_api/course/list": courses.courseList,
  "GET /_api/course/mine": courses.courseMine,
  "GET /_api/course/get": courses.courseGet,
  "GET /_api/course/edit": courses.courseEdit,
  "POST /_api/course/create": courses.courseCreate,
  "POST /_api/course/update": courses.courseUpdate,
  "POST /_api/course/remove": courses.courseRemove,
  "POST /_api/course/lesson_complete": courses.courseLessonComplete,
  "POST /_api/course/exam_start": courses.courseExamStart,
  "POST /_api/course/exam_submit": courses.courseExamSubmit,
  "POST /_api/course/review": courses.courseReview,
  "POST /_api/course/review_delete": courses.courseReviewDelete,
  "GET /_api/course/reviews": courses.courseReviewsGet,
  "POST /_api/course/video_upload": courses.courseVideoUpload,
  "GET /_api/course/verify": courses.courseVerify,
  "GET /_api/course/extras": courses.courseExtrasGet,
  "POST /_api/course/extras": courses.courseExtrasPost,
  "PUT /_api/files/put": storage.handlePut,
  "GET /_api/files/get": storage.handleGetPrivate,
  "POST /_api/employer/pay": money.pay,
  "POST /_api/employer/pay_verify": money.payVerify,
  "POST /_api/paystack/webhook": money.paystackWebhook,
  "POST /_api/worker/withdraw": money.withdraw,
  "POST /_api/transfer/send": money.transferSend,
};

type WorkerEnv = Env & { ASSETS: { fetch: (r: Request) => Promise<Response> } };

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/_api/")) {
      const handler = url.pathname.startsWith("/_api/files/public/") && request.method === "GET" ? storage.handleGetPublic : ROUTES[`${request.method} ${url.pathname}`];
      if (!handler) {
        return new Response(JSON.stringify({ error: "Not ported to Firebase yet" }), { status: 501, headers: { "Content-Type": "application/json" } });
      }
      return handler(request, makeCtx(env));
    }
    // the website: try the file, otherwise fall back to the app's start page (single-page app)
    const res = await env.ASSETS.fetch(request);
    if (res.status === 404 && request.method === "GET" && !url.pathname.includes(".")) {
      return env.ASSETS.fetch(new Request(new URL("/", request.url), request));
    }
    return res;
  },
};

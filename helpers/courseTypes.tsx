export type CourseCard = {
  id: number;
  title: string;
  description: string;
  category: string;
  priceKobo: number;
  examFeeKobo: number;
  certificateFeeKobo: number;
  passMarkPercent: number;
  lessonCount: number;
  creatorId: number;
  creatorName: string;
  creatorAvatarUrl: string | null;
  // published by Klassroot itself (the admin): shown as "by Klassroot" with the purple verified badge
  byKlassroot?: boolean;
  enrolledCount: number;
  isEnrolled: boolean;
  isMine: boolean;
};

export type LessonView = {
  id: number;
  position: number;
  title: string;
  // hidden until the student has enrolled
  content: string | null;
  videoUrl: string | null;
  // a playable link to an uploaded lesson video (only for people with access)
  videoPlayUrl: string | null;
  completed: boolean;
  // how many questions the tutor wrote for this lesson's quiz (the questions themselves are only shown after you finish it)
  quizQuestions: number;
};

export type CourseDetail = CourseCard & {
  status: string;
  adminNote: string | null;
  maxAttempts: number;
  examMinutes: number;
  questionCount: number;
  lessons: LessonView[];
  // Details written by the tutor (shown with a "provided by the tutor" label; Klassroot does not verify them)
  estimatedMinutes: number | null;
  requirements: string | null;
  outcomes: string[];
  rating: { avg: number; count: number } | null; // from verified enrolments only
  tutorHeadline: string | null;
  hasSample: boolean;
  refundDays: number;
  access: boolean; // enrolled, the creator or an admin
  exam: {
    examPaid: boolean;
    attemptsUsed: number;
    allLessonsDone: boolean;
    passed: boolean;
    bestScore: number | null;
    certificateCode: string | null;
    certificateUnlocked: boolean;
  } | null;
};
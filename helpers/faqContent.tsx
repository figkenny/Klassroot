import { platformRules } from "./platformRules";

export type FaqItem = { q: string; a: string };

const fee = platformRules.ownerFeePercent;
const workerShare = 100 - platformRules.ownerFeePercent;

export const faqs: FaqItem[] = [
  {
    q: "What can I do on Klassroot?",
    a: "Join live classes and courses, pass exams to earn certificates, compete in the Quiz Arena and chat with other members. Approved tutors can also open paid classes and publish courses.",
  },
  {
    q: "How do I pay for classes and courses?",
    a: "Add funds to your balance with a secure online payment (card, bank transfer or USSD), then pay from your balance when you join a class, enroll in a course, or register for an exam. Your balance is credited as soon as the payment is confirmed.",
  },
  {
    q: "How do exams and certificates work?",
    a: "Finish all the lessons in a course, then take its timed exam. The exam is marked automatically. If you reach the pass mark you get a certificate with a unique ID that anyone can check online. If the course has an exam fee or certificate fee, you pay it from your balance.",
  },
  {
    q: "Can I get a refund?",
    a: "You can request a refund for a class until it starts, and for a course within 7 days of buying it, as long as you haven't paid for or taken the exam. Send the request from the class or course, and our team decides. Exam and certificate fees are not refundable.",
  },
  {
    q: "How do I become a tutor?",
    a: "Sign up as a member, then click Teach on your dashboard and apply with your details (adding a CV is optional). The Tutor Assistant reviews every application within 5 minutes and approves it tentatively (anything unclear goes to an admin, who decides, or if no admin is available within 10 minutes it is approved for them). Once approved, you take the free Introduction to Desktop Publishing course and pass its exam to get your certificate. To get your appointment letter with Klassroot teaching certification and start teaching, you then pay a one-time platform fee of ₦5,000. After that you can open paid classes and publish courses.",
  },
  {
    q: "Can I earn by recruiting tutors?",
    a: "Yes. In your Profile, open Recruit tutors and earn and share your tutor link. When someone signs up with it and becomes a tutor, you earn 10% of the one-time platform fee they pay to become certified, and a share (2% to start with; the exact percentage is shown in that panel) of every payment that tutor receives from students (class prices, course prices, exam fees and certificate fees), for as long as they keep earning. That percentage is taken from the tutor's own earning (Klassroot's service fee is unchanged); the 10% on the platform fee is paid by Klassroot. If a student is refunded, the matching commission is taken back. The commission goes to your balance and can be withdrawn like other earnings.",
  },
  {
    q: "How does Klassroot make money?",
    a: `Klassroot charges a ${fee}% service fee on the class prices, course prices, exam fees and certificate fees paid to tutors. Tutors keep the remaining ${workerShare}%. There is no fee to create an account.`,
  },
  {
    q: "Can I send money to another member?",
    a: "Yes. In Wallet, enter the member's email, check the name that appears, then enter the amount (₦100 to ₦100,000 each time). It's free and instant, but it can't be undone, so check the name carefully. The person can spend what you send on classes, courses and the Quiz Arena, and can withdraw it once it has been spent.",
  },
  {
    q: "What are gift vouchers?",
    a: "A gift voucher is a code worth ₦500 to ₦100,000 that you buy from your balance and give to a friend. A 5% gifting fee is added to the price (a ₦1,000 voucher costs ₦1,050), and your friend gets the full value. They enter the code under Gifts to add the money to their own balance. Vouchers are valid for 12 months. If one hasn't been used, you can cancel it at any time and get its value back; the fee is not refunded. Money from a voucher can be spent on classes and courses. It can be withdrawn once it has been spent, or you can cash it out under Gifts: you give up 30% to Klassroot and the rest becomes withdrawable (the 8% withdrawal fee still applies when you withdraw).",
  },
  {
    q: "Can I withdraw my money?",
    a: "Money you earn (from teaching, quiz prizes or referrals) can be withdrawn to your Nigerian bank account once it reaches ₦1,000. Money you deposited can be withdrawn only after it has been spent on Klassroot. An 8% withdrawal fee is taken from the amount you withdraw (withdraw ₦10,000 and you receive ₦9,200). Payments are made every Friday. You can request a withdrawal any day except Friday (payment day), and requests are reviewed and paid on Friday.",
  },
  {
    q: "Is my money safe?",
    a: "Balances are calculated on our servers, never in your browser, and payments are confirmed by our payment provider before your balance changes. We review every withdrawal. Never share your password and never pay anyone outside the app.",
  },
  {
    q: "Can I chat with other members?",
    a: "Yes. Use the Chat tab to message anyone and send photos. Every class also has a discussion board for the tutor and students.",
  },
];

export type HelpTopic = { id: string; title: string; body: string[] };

export const helpTopics: HelpTopic[] = [
  {
    id: "getting-started",
    title: "Getting started",
    body: [
      "Tap Sign up and create your account with your name, email and a password. After you log in, your dashboard has a menu on the left with Classes, Courses, Quiz Arena, Wallet and Chat.",
    ],
  },
  {
    id: "classes",
    title: "Joining classes",
    body: [
      "Open Classes and pick a class. You can join while seats are free, until the tutor stops taking students. After you pay, the live class link and the class discussion board appear under My classes.",
      "If a tutor reschedules a class you will get a notification, and the new time is posted on the class board.",
    ],
  },
  {
    id: "courses",
    title: "Courses, exams and certificates",
    body: [
      "Enroll in a course, finish every lesson, then take the timed exam. When you pass, your certificate is issued with a unique ID. Open it to print it or save it as a PDF.",
    ],
  },
  {
    id: "past-questions",
    title: "Past Questions and mock exams",
    body: [
      "Open Past Questions in your dashboard to practise WAEC, NECO, JAMB and Post-UTME questions by subject and year, or take a full timed CBT mock exam. You need a subscription (1 month, 3 months or 1 year), paid from your wallet balance. Buying again adds time on top of what is left.",
      "Your answers are saved as you go. When you submit, you see your score, a breakdown by subject (and a JAMB style score out of 400 when you take four subjects), and the correct answer with the reason for every question. Results of past attempts stay available after your plan ends.",
    ],
  },
  {
    id: "payments",
    title: "Adding funds",
    body: [
      "Open Wallet, enter an amount (minimum ₦500) and tap Pay online. You can pay with your card, bank transfer or USSD on a secure payment page. Your balance is credited as soon as the payment is confirmed.",
    ],
  },
  {
    id: "withdrawals",
    title: "Withdrawals",
    body: [
      "Payments are made every Friday. You can request a withdrawal any day of the week except Friday, which is payment day. You can withdraw money you earned once it reaches ₦1,000. Enter your bank details carefully. Requests are reviewed and then paid by bank transfer on Friday. If a request is rejected, the money returns to your balance. Money you deposited can be withdrawn only after it has been spent. An 8% withdrawal fee is taken from the amount you withdraw, and you see exactly what you will receive before you confirm.",
    ],
  },
  {
    id: "tutors",
    title: "Teaching on Klassroot",
    body: [
      "Sign up as a member, then click Teach on your dashboard, fill in your details and, if you like, upload your CV. The Tutor Assistant reviews your application within 5 minutes. After you are approved, take the free Introduction to Desktop Publishing course, pass its exam to get your certificate, then pay the one-time ₦5,000 platform fee to receive your appointment letter. Then you can open paid classes, post to your class board, reschedule classes, remove a student with a refund, and publish courses with lessons, videos and exams.",
    ],
  },
  {
    id: "refunds",
    title: "Refunds",
    body: [
      "Request a refund for a class before it starts, or for a course within 7 days of buying it and before you pay for or take the exam. You can follow your requests on the Support page.",
    ],
  },
  {
    id: "account-problems",
    title: "Account problems",
    body: [
      "If you cannot log in, check that you are using the email you registered with. For anything else, open the Support page or send a message to the Admin from the Chat tab.",
    ],
  },
  {
    id: "security",
    title: "Staying safe",
    body: [
      "Never share your password. Klassroot will never ask you to pay anyone outside the app. Do not send money to anyone who contacts you in chat. Report suspicious behaviour to the Admin.",
    ],
  },
  {
    id: "referrals",
    title: "Referrals",
    body: [
      "Every member has an invite code and link on their Profile page. When a friend you invite makes their first paid enrollment or deposit, you can earn a reward if the programme is switched on.",
    ],
  },
  {
    id: "contact",
    title: "Contact support",
    body: [
      "Open the Support page from your Profile to send a complaint or open a dispute. It goes to a customer service representative, who replies on the same page. You can follow its status there (Received, Being handled, Resolved) and write back at any time.",
    ],
  },
];

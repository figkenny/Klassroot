import { platformRules } from "./platformRules";

export type LegalSection = { heading: string; body: string[] };

const fee = platformRules.ownerFeePercent;
const workerShare = 100 - platformRules.ownerFeePercent;
export type LegalPage = { title: string; intro: string; sections: LegalSection[] };

export const legalPages: Record<string, LegalPage> = {
  "course-terms": {
    title: "Course, Exam and Certificate Terms",
    intro: "How courses, exams and certificates work on Klassroot.",
    sections: [
      {
        heading: "Courses",
        body: [
          "Courses are created by Klassroot or by admin-approved tutors. Approved tutors publish their courses themselves, and Klassroot may review, edit, unpublish or remove any course that breaks the rules. Paying the course price gives you access to its lessons, including any lesson videos. If a tutor edits or removes a course after you enrolled, you keep your access and your progress.",
          `Klassroot charges the same ${fee}% service fee on the course price, the exam fee and the certificate fee of tutor courses. The tutor receives the remaining ${workerShare}%. For courses created by Klassroot itself, Klassroot keeps the full amount.`,
          "Course content is provided for learning only. Klassroot does not guarantee any job, income or accreditation from a course.",
        ],
      },
      {
        heading: "Exams",
        body: [
          "You must finish every lesson before you can take the exam. Exams are timed, marked automatically by our servers, and have a limited number of attempts. Any exam fee is paid once per course and is not refundable. Cheating, sharing answers or using automation can lead to removal and loss of access.",
        ],
      },
      {
        heading: "Certificates",
        body: [
          "A certificate is issued when you reach the pass mark. If a certificate fee applies, the certificate is unlocked once it is paid. Each certificate has a unique ID that anyone can check on the public verification page, which shows only your name, the course, your score and the date.",
          "Certificates show that you passed a Klassroot course exam. They are not a degree, licence or government-recognised qualification.",
        ],
      },
      {
        heading: "Problems",
        body: ["If a course is not as described, message the tutor first and then open a request on the Support page."],
      },
    ],
  },
  "tutor-rules": {
    title: "Tutor and Classroom Terms",
    intro: "Rules for teaching and joining paid classes on Klassroot.",
    sections: [
      {
        heading: "Becoming a tutor",
        body: [
          "Worker accounts can apply to teach. You must describe your subjects and experience. An admin reviews every application and may approve or decline it. Only approved tutors can open paid classrooms. We may remove a tutor's approval at any time.",
          "Uploading a CV (PDF or Word) is optional. If you upload one, it is private. Only you and Klassroot admins can open it.",
        ],
      },
      {
        heading: "Tutor recruiting commission",
        body: [
          "A member who invites someone to Klassroot with their referral link earns a percentage (2% at the start; the current percentage is shown on their Profile page) of every amount that person receives as a tutor from students (class prices, course prices, exam fees and certificate fees), for as long as that person keeps earning. This percentage is taken from the tutor's own earning on each payment; Klassroot's service fee is not reduced. The member who invited a tutor also earns 10% of the one-time tutor platform fee that tutor pays, and Klassroot pays that from its own fee.",
          "Commissions are reversed if the related student payment is refunded. We may stop or take back commissions that come from fake accounts, self-dealing or any other abuse of the programme, and may remove the accounts involved.",
        ],
      },
      {
        heading: "Paid classes",
        body: [
          `Students pay the class price from their Klassroot balance. Klassroot deducts a ${fee}% service fee and the tutor receives the remaining ${workerShare}%, credited to their balance when the student enrolls.`,
          "Tutors are independent and are responsible for the class content and for running the live session through the class link they provide. Klassroot does not run or record the classes.",
        ],
      },
      {
        heading: "Refunds and problems",
        body: [
          "A student can request a refund for a class until it starts, and the tutor's earning from that student is taken back if the refund is approved. A tutor can also remove a student from a class, in which case the student is always refunded in full. If a class doesn't take place or isn't as described, the student should message the tutor first and then open a request on the Support page.",
          "Fraud, fake classes, harassment or collecting payments outside Klassroot can lead to removal and loss of earnings.",
        ],
      },
    ],
  },
  "earning-rules": {
    title: "Earning Rules",
    intro: "How earning works on Klassroot, and what to expect.",
    sections: [
      {
        heading: "Ways to earn",
        body: [
          "You can earn by teaching (approved tutors earn from their classes and courses), by winning prizes in the Quiz Arena, and through referrals when that programme is switched on.",
          "Rewards are never promised in advance, and reward amounts can change.",
        ],
      },
      {
        heading: "Not allowed",
        body: [
          "Using bots, scripts or fake information; creating more than one account; or any attempt to cheat a prize, quiz or referral programme. These can lead to lost rewards, held withdrawals and account suspension.",
        ],
      },
    ],
  },
  "referral-rules": {
    title: "Referral Rules",
    intro: "Invite friends and earn when they take part for real.",
    sections: [
      {
        heading: "How it works",
        body: [
          "Share your personal code or link. When a friend signs up with it and completes a qualifying action, such as their first paid enrollment or a deposit of ₦1,000 or more, you may receive a reward.",
          "Reward amounts are set by Klassroot and can change or be switched off at any time.",
        ],
      },
      {
        heading: "Not allowed",
        body: [
          "Referring yourself, creating fake or duplicate accounts, paying people to sign up, or any form of referral farming. Rewards from such activity are removed and accounts may be suspended.",
        ],
      },
    ],
  },
  about: {
    title: "About Klassroot",
    intro: "Klassroot is a Nigerian platform for learning, certification and earning: live classes, courses, exams, certificates and quiz competitions.",
    sections: [
      {
        heading: "What we do",
        body: [
          "Approved tutors open paid classes and publish courses. Members join classes, finish courses, pass exams and earn certificates anyone can verify. Members can also compete in the Quiz Arena, all paid in Naira.",
          "Members can chat and share photos, and every class has its own discussion board.",
        ],
      },
      {
        heading: "Our promise",
        body: [
          "Tutors are approved before they teach, payments are confirmed by our payment provider, every withdrawal is reviewed, and we remove fraudulent content and accounts.",
        ],
      },
    ],
  },
  contact: {
    title: "Contact us",
    intro: "We are here to help.",
    sections: [
      {
        heading: "How to reach us",
        body: [
          "Log in and use the Chat tab to send a message to the Admin. Include your username, what happened and any screenshots.",
          "You can also read answers to common questions in the Help Centre.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms and Conditions",
    intro: "By creating an account or using Klassroot you agree to these terms.",
    sections: [
      {
        heading: "1. Your account",
        body: [
          "You must give accurate information, keep your password private and be responsible for activity on your account. One person should not run multiple accounts.",
        ],
      },
      {
        heading: "2. Learners",
        body: [
          "You agree to take part honestly: no cheating in exams or quizzes, no sharing answers, and no fake or duplicate accounts. Cheating can lead to loss of access, loss of prizes and suspension.",
        ],
      },
      {
        heading: "3. Tutors",
        body: [
          "Tutors agree to teach honestly, to deliver the classes and courses they sell as described, and to treat students fairly. See the Tutor and Classroom Terms and the Course, Exam and Certificate Terms.",
        ],
      },
      {
        heading: "4. Fees",
        body: [
          `Klassroot charges a service fee of ${fee}% on class prices, course prices, exam fees and certificate fees paid to tutors. Tutors receive ${workerShare}%. For example, on a ₦1,000 class the tutor receives ₦${workerShare * 10} and Klassroot keeps ₦${fee * 10}.`,
          "There is no fee to create an account. We may change the fee in future; any change applies only to payments made after the change is announced.",
        ],
      },
      {
        heading: "5. Prohibited activity",
        body: [
          "Fraud, harassment, scams, fake accounts, attempts to manipulate balances, and illegal or harmful content are not allowed. We may remove content and suspend or ban accounts that break these terms.",
        ],
      },
      {
        heading: "6. Changes",
        body: ["We may update these terms. Continuing to use Klassroot after an update means you accept it."],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    intro: "This explains what information Klassroot collects and how it is used.",
    sections: [
      {
        heading: "Information we collect",
        body: [
          "Account details (name, email, password stored in hashed form), class, course and exam activity, balances and transactions, bank details you submit for withdrawals, tutor applications and CVs, messages and photos you send, and technical data needed to keep the service secure.",
        ],
      },
      {
        heading: "How we use it",
        body: [
          "To run your account, process payments and withdrawals, show your name to people you work with, prevent fraud and improve the service.",
        ],
      },
      {
        heading: "Sharing",
        body: [
          "We do not sell your personal information. Other members can see your display name. Chat photos are stored privately and only shared with the person you send them to. We may disclose information when the law requires it.",
        ],
      },
      {
        heading: "Your choices",
        body: ["You can ask us to correct or delete your account information by messaging the Admin."],
      },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    intro: "Klassroot uses a small number of cookies and similar storage.",
    sections: [
      {
        heading: "What we use",
        body: [
          "A secure session cookie keeps you logged in. We also use basic analytics to understand how the site is used. You can clear cookies in your browser at any time, but you will be logged out.",
        ],
      },
    ],
  },
  payment: {
    title: "Payment Policy",
    intro: "How money moves on Klassroot.",
    sections: [
      {
        heading: "Deposits",
        body: [
          "Any member can add funds to their Klassroot balance with a secure online payment (card, bank transfer or USSD). The minimum deposit is ₦500. Funds are credited once the payment is confirmed by our payment provider, and can then be used for classes, courses, exams, certificates, quiz entries and other Klassroot payments.",
          "Deposited money is for payments on Klassroot. It can be withdrawn to a bank account only after it has been spent; money you earn (from teaching, quiz prizes or referrals) remains withdrawable.",
        ],
      },
      {
        heading: "Paying for classes and courses",
        body: [
          "The price is taken from your balance when you join a class, enroll in a course, or pay an exam or certificate fee. The prices are shown before you pay.",
        ],
      },
      {
        heading: "Tutor earnings",
        body: [
          `When a student pays, the tutor receives ${workerShare}% and the ${fee}% service fee goes to Klassroot. The tutor's share is credited to their balance straight away.`,
        ],
      },
      {
        heading: "Your responsibility",
        body: ["Only pay through the secure payment page in the app. Klassroot will never ask you to send money to a personal account in chat."],
      },
    ],
  },
  withdrawal: {
    title: "Withdrawal Policy",
    intro: "How members take their earnings out.",
    sections: [
      {
        heading: "Payment day",
        body: [
          "Payments are made every Friday. You can request a withdrawal on any day of the week except Friday, which is payment day, so new requests are closed that day (Nigeria time). Requests made from Saturday to Thursday are reviewed and paid on Friday.",
        ],
      },
      {
        heading: "Minimum and methods",
        body: [
          "The minimum withdrawal is ₦1,000. Money is sent by bank transfer to the Nigerian bank account you provide.",
          "When switched on, you can also withdraw to a PayPal account or a USDT wallet (TRC20 or BEP20). These are paid in US dollars at the exchange rate shown when you request the withdrawal, minus a fee that is shown before you confirm. They are paid by hand after review, so they can take longer than a bank transfer.",
          "Cryptocurrency transfers cannot be reversed. If you give a wrong wallet address or network, the money is lost and Klassroot cannot recover it. Always double-check before confirming.",
        ],
      },
      {
        heading: "Review",
        body: [
          "Every withdrawal request is reviewed to protect members from fraud. Requests with wrong bank details, suspicious activity or unresolved disputes may be delayed or rejected.",
        ],
      },
      {
        heading: "Rejected requests",
        body: ["If a withdrawal is rejected, the amount is returned to your available balance."],
      },
    ],
  },
  refund: {
    title: "Refund Policy",
    intro: "When money is returned.",
    sections: [
      {
        heading: "Classes",
        body: ["You can request a refund for a class until it starts. A tutor who removes you from a class must refund you in full. Approved refunds go back to your balance."],
      },
      {
        heading: "Courses",
        body: ["You can request a refund for a course within 7 days of buying it, as long as you have not paid for or taken the exam. Exam and certificate fees are not refundable."],
      },
      {
        heading: "Deposits",
        body: ["Deposits that were credited to a balance can be used for payments on Klassroot. Contact the Admin if you were charged but your balance was not updated."],
      },
    ],
  },
  "anti-fraud": {
    title: "Anti-Fraud Policy",
    intro: "Klassroot has zero tolerance for fraud.",
    sections: [
      {
        heading: "What counts as fraud",
        body: [
          "Cheating in exams or quizzes, multiple accounts, false payment claims, fake classes or courses, stolen payment details, attempts to exploit bugs, and impersonating other members.",
        ],
      },
      {
        heading: "What we do",
        body: [
          "We review withdrawals, monitor suspicious behaviour, and may freeze balances, remove classes or courses and suspend or ban accounts while we investigate.",
        ],
      },
      {
        heading: "Report it",
        body: ["If you see something suspicious, message the Admin from the Chat tab."],
      },
    ],
  },
  community: {
    title: "Community Guidelines",
    intro: "Be honest, respectful and fair.",
    sections: [
      {
        heading: "Our standards",
        body: [
          "Treat other members with respect. No harassment, hate speech, threats or sexual content. No spam or asking members to pay you outside the platform. Do not share other people's private information.",
        ],
      },
      {
        heading: "Breaking the rules",
        body: ["Accounts that break these guidelines can be warned, suspended or banned."],
      },
    ],
  },
};
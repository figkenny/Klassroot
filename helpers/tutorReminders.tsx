// Reminders the admin sends, as "Klassroot", to approved tutors who have not finished onboarding.
// Shared by the admin screen (to show and edit the messages) and the Worker (to send them).
// In a title or message, {name} becomes the tutor's first name and {fee} their platform fee (for example ₦5,000).

export const REMINDER_STAGES = ["course", "exam", "letter_fee", "letter_waived", "verified"] as const;
export type ReminderStage = (typeof REMINDER_STAGES)[number];

// A tutor is reminded about the same step at most once in this many days, so pressing Send again never spams anyone.
export const REMINDER_GAP_DAYS = 3;
// How many tutors one press of Send reaches (keeps each send inside the Worker's limits). Press again for the next group.
export const REMINDER_BATCH = 200;

export type ReminderTemplate = { label: string; who: string; title: string; body: string; button: string };

export const REMINDER_TEMPLATES: Record<ReminderStage, ReminderTemplate> = {
  course: {
    label: "Take the free course",
    who: "Approved tutors who have not started the free Introduction to Desktop Publishing course",
    title: "{name}, your Klassroot teaching journey starts here",
    body:
      "Congratulations again on your approval as a Klassroot tutor. Your blue tick is already beside your name, and it turns green once you finish onboarding.\n\n" +
      "Your next step is our FREE course, Introduction to Desktop Publishing: just 2 short lessons you can finish on your phone today.\n\n" +
      "Students across Nigeria are looking for good tutors right now. Start the course today and be one of the first tutors they find.",
    button: "Start the free course",
  },
  exam: {
    label: "Write the exam and get the certificate",
    who: "Tutors who started the free course but have not passed its exam",
    title: "{name}, you are one exam away from your certificate",
    body:
      "Well done for starting Introduction to Desktop Publishing. You have done the hard part.\n\n" +
      "All that is left is the exam: 20 questions in 10 minutes, all from the lessons you have just studied. Pass it and your Klassroot certificate is issued immediately, ready to show and share.\n\n" +
      "Find 10 quiet minutes today and write it. Your students are waiting.",
    button: "Write the exam",
  },
  letter_fee: {
    label: "Get the appointment letter (fee to pay)",
    who: "Tutors who passed the exam but have not paid the platform fee",
    title: "Congratulations {name}, your appointment letter is ready",
    body:
      "You passed the exam and your certificate is ready. Well done!\n\n" +
      "Only one step remains between you and your first paying students: pay the one-time {fee} platform fee to receive your official Klassroot appointment letter and teaching certification.\n\n" +
      "As soon as it is paid, your tick turns green and you can open paid classes, publish courses and start earning. Open Classes, then Teach.",
    button: "Get my appointment letter",
  },
  letter_waived: {
    label: "Get the appointment letter (fee waived)",
    who: "Tutors who passed the exam and whose platform fee Klassroot waived",
    title: "Good news {name}: your platform fee has been waived",
    body:
      "You passed the exam, and Klassroot has waived your platform fee. You pay nothing.\n\n" +
      "Your official appointment letter is ready to collect. Open Classes, then Teach, to get it. Your tick turns green and you can start your first paid class today.",
    button: "Collect my appointment letter",
  },
  verified: {
    label: "Verified tutors (announcements)",
    who: "Verified tutors who can already teach (appointment letter collected, or made a tutor by an admin)",
    title: "{name}, your new Klassroot tutor guides are ready",
    body:
      "As a verified Klassroot tutor, you now have step-by-step guides made just for you:\n" +
      "• How to create a class: from title and price to your first enrolment\n" +
      "• How to create a lesson: notes, videos and PDFs, with the Tutor Assistant to help you draft\n" +
      "• How to create Classwork, Tests and Homework: questions that Klassroot marks automatically\n\n" +
      "Each step shows exactly what you should see on your screen, so you can follow along on your phone.\n\n" +
      "Open Classes, then Teach, and tap “Read the tutor guides”. Your students are waiting: open your first class this week.",
    button: "Open the tutor guides",
  },
};

export const fillReminder = (text: string, v: { name: string; feeKobo: number }) =>
  text.replace(/\{name\}/g, v.name).replace(/\{fee\}/g, `₦${(v.feeKobo / 100).toLocaleString("en-NG")}`);

export const firstName = (displayName: string) => (displayName.trim().split(/\s+/)[0] || "there").slice(0, 40);

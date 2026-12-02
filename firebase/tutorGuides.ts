// Step-by-step guides for verified tutors (approved, course passed, appointment letter collected).
// Kept on the server and sent only to tutors who can teach (see endpoints/tutor/guides_GET), so nobody else can read them.
// Each step has a "screen" description: what the tutor should see on their phone at that moment.
// Keep the facts in step with the app: limits come from CLASS_LIMITS, MIN/MAX_CLASS_PRICE_KOBO, platformRules,
// MAX_POST_ATTACHMENTS, MAX_QUESTIONS and MAX_LESSON_CHARS.
import type { TutorGuide } from "../endpoints/tutor/guides_GET.schema";

export const TUTOR_GUIDES: TutorGuide[] = [
  {
    id: "create-class",
    title: "How to create a class on Klassroot",
    summary: "Open a paid classroom that students can find, pay for and join. It takes about 5 minutes.",
    steps: [
      {
        title: "Open Classes, then Teach",
        body:
          "From your dashboard, tap Classes in the menu (under Learn). At the top of the Classes page you will see three buttons. Tap Teach. " +
          "(Before you were certified this button said “Apply to Teach” or “Teaching status”; now it says Teach.)",
        screen: [
          "Three buttons across the top: Browse · My classes · Teach",
          "A card titled “Open a paid classroom” with a green “Certified Klassroot tutor” badge",
          "A gold “View your appointment letter” card (tap it any time to print or save your letter as a PDF)",
          "Below it, the empty class form, starting with a “Class title” box",
        ],
      },
      {
        title: "Give the class a clear title",
        body:
          "Type a title of 5 to 100 characters. Say who it is for and what it covers, so a student understands it at a glance. " +
          "A counter under the box shows how many characters you have used.",
        screen: ["Class title box, e.g. “SS2 Chemistry: Organic Chemistry Made Simple”", "Under it: “44 / 100 characters · write 5 to 100”"],
        tip: "Good: “WAEC Physics Revision: Motion and Forces (SS3)”. Weak: “Physics class”.",
      },
      {
        title: "Choose who you teach and the subject",
        body:
          "Under “Who do you teach?”, pick Senior secondary school (SS1 to SS3) or University or other higher institution.\n\n" +
          "Secondary: tap the Subject box and choose ONE subject from the list (English Language, General Mathematics, Physics, Chemistry, Biology, Economics, Government and more). Each class teaches one subject only.\n\n" +
          "University: type the course code and title instead, e.g. MAT 101: Elementary Mathematics I.",
        screen: [
          "A drop-down showing “Senior secondary school (SS1 to SS3)”",
          "Under it, “Subject (one subject per class)” with “Choose the subject this class teaches”",
          "If you pick University, the drop-down becomes a text box: “Course code and title, e.g. MAT 101: Elementary Mathematics I”",
        ],
      },
      {
        title: "Describe what students will learn",
        body:
          "In “What will students learn?”, write 20 to 1,500 characters. Students read this before they pay, so sell the class honestly: " +
          "the topics you will cover, how often you post, and what they will be able to do at the end.",
        screen: ["A large box: “What will students learn?”", "Under it a character counter: “… / 1,500 characters · write 20 to 1,500”"],
        tip: "Example: “We cover hydrocarbons, functional groups and naming (IUPAC). A lesson, classwork and a test every week. By the end you can answer WAEC organic chemistry questions with confidence.”",
      },
      {
        title: "Set the price and (if you want) a student limit",
        body:
          "Enter the price per student in naira: at least ₦500 and at most ₦500,000. Students pay from their Klassroot balance and you are credited automatically. " +
          "Klassroot keeps a 25% service fee and you receive the rest: a ₦2,000 class pays you ₦1,500 per student.\n\n" +
          "Student limit is optional. Leave it empty for no limit, or enter a whole number to cap the seats.",
        screen: [
          "Two boxes side by side: “Price per student (₦, min 500)” and “Student limit (optional, empty = no limit)”",
          "Small grey help text: “Price in naira, lowest ₦500, highest ₦500,000”",
        ],
      },
      {
        title: "Choose when the class runs",
        body:
          "Start time is optional.\n\n" +
          "Leave it empty for a class that is always open: students join any time and learn from your posts (best for self-paced classes).\n\n" +
          "Or pick a date and time for a live class. A “Minutes” box then appears: set the length, 15 to 600 minutes.",
        screen: ["“Start time (optional). Leave empty for a class that is always open, with no start time.”", "A date-and-time picker; once filled, a “Minutes” box appears beside it (60 by default)"],
      },
      {
        title: "Add your live class link (optional)",
        body:
          "If you teach live, paste your Zoom, Google Meet or other video link. It must start with https://. " +
          "Only students who have joined the class can see it: they get a “Join class” button.",
        screen: ["A box: “Class link (Zoom, Google Meet, video…) shown only to students who joined”", "Grey help text: “Optional. Must start with https://”"],
      },
      {
        title: "Set a closing date for new students (optional)",
        body: "Under “Stop taking new students at”, pick a date and time if enrolment should close. Leave it empty to keep taking students.",
        screen: ["A date-and-time picker labelled “Stop taking new students at (optional)”"],
      },
      {
        title: "Tap Open classroom",
        body:
          "Check everything, then tap Open classroom. If something is missing, a red message tells you exactly which box to fix. " +
          "When it works you see “Your classroom is now open for enrollment”, and students can find your class under Browse straight away.",
        screen: ["A blue “Open classroom” button at the bottom of the form", "After tapping: a green pop-up, “Your classroom is now open for enrollment”"],
      },
      {
        title: "Manage your class",
        body:
          "Tap My classes. Your class is under “Classes I teach”, with these buttons:\n" +
          "• Reschedule: change the start time.\n" +
          "• Students: see who has joined.\n" +
          "• Close to new students / Reopen enrollment.\n" +
          "• Share or invite buttons: send the class link to WhatsApp and other apps to bring in students.\n" +
          "• Open classroom discussion: the classroom itself, where you post lessons, classwork, tests and homework (see the next guide).",
        screen: ["A “Classes I teach” card listing your class with its price, subject and seats", "Buttons under it: Reschedule · Students · Close to new students", "An “Open classroom discussion” button"],
        tip: "Share your class link in WhatsApp groups as soon as it is open. Classes with a clear title, an honest description and a first lesson already posted fill fastest.",
      },
    ],
  },
  {
    id: "create-lesson",
    title: "How to create a lesson",
    summary: "Post a lesson (notes, with videos or PDFs if you like) inside your classroom.",
    steps: [
      {
        title: "Open your classroom",
        body: "Go to Classes, then My classes. Under “Classes I teach”, find your class and tap Open classroom discussion.",
        screen: [
          "Your class title at the top, with a Back button",
          "A “Join live class” button if your class has a link",
          "A blue button: “+ New post, test or homework”",
          "Two view buttons: Topics · By date",
          "In Topics: a shelf of your topics on the left; tap one and its Lessons, Classwork, Tests and Homework appear on the right, in that order",
        ],
      },
      {
        title: "Start a new post and choose Lesson",
        body: "Tap “+ New post, test or homework”. A form called “New post for your class” opens. At the top are five choices. Tap Lesson.",
        screen: ["Heading: “New post for your class”", "Five round buttons: Lesson · Classwork · Test · Homework · Announcement (the one you pick turns blue)"],
      },
      {
        title: "Give the lesson a title and a topic",
        body:
          "Title: e.g. “Photosynthesis: Lesson 1” (up to 120 characters).\n\n" +
          "The Subject box is already filled with your class subject and is greyed out, because a class teaches one subject.\n\n" +
          "Topic: type the topic, e.g. Photosynthesis. This matters: the topic links this lesson to the classwork, test and homework you post later. " +
          "Students must read the lesson before they can open the classwork, test or homework of the SAME topic, so spell the topic the same way every time. " +
          "Topics you used before are suggested as you type.",
        screen: ["A “Title, e.g. Quadratic equations: Test 1” box", "Two boxes side by side: your subject (grey, fixed) and “Topic, e.g. Algebra”"],
      },
      {
        title: "Let the Tutor Assistant draft it (optional)",
        body:
          "Under the title you will see the Tutor Assistant box. Only you can see it. Type the topic, pick Beginner, Intermediate or Advanced, then tap “Write the lesson”. " +
          "In a few seconds a full draft (at least 500 words) appears in the lesson box. Always read it, correct anything wrong and add your own examples before you post.",
        screen: [
          "A grey box: “Tutor Assistant (only you can see this). Say the topic and it writes a draft for you to check.”",
          "A topic box, three buttons (Beginner · Intermediate · Advanced) and a “✨ Write the lesson” button",
          "After it finishes: “Draft written. Read it, edit it, then post.”",
        ],
      },
      {
        title: "Write and format the lesson",
        body:
          "Type (or edit) your lesson in the big box. Leave a blank line between paragraphs. Use the formatting buttons above the box:\n" +
          "• B (bold) and U (underline) for key words: select the words, then tap the button.\n" +
          "• Topic: turns a line into a bold, underlined heading.\n" +
          "• Bullet list and Numbered list for steps and points.\n" +
          "• Preview: see exactly how students will see it, then tap it again to keep editing.\n" +
          "A lesson can be up to 6,000 characters. For a long topic, split it: Lesson 1, Lesson 2 and so on, with the same topic.",
        screen: ["A toolbar: B · U · Topic · • list · 1. list · Preview", "A large writing box under it"],
        tip: "A strong lesson has: what students will learn, a short explanation, 2 or 3 worked examples, and a summary of key points.",
      },
      {
        title: "Attach videos or PDFs (optional)",
        body:
          "Under “Videos and PDFs”, tap the attach button and choose a file from your phone. You can add up to 4 files to one post: " +
          "MP4, WebM or MOV videos up to 100 MB, and PDFs up to 10 MB. Wait for “File attached” before you post. " +
          "Students watch and read them inside Klassroot.",
        screen: ["A section titled “Videos and PDFs” with an attach button", "Each attached file listed with a video or PDF icon, its name and a bin icon to remove it", "Green pop-up after each upload: “File attached”"],
        tip: "Record short videos (5 to 10 minutes each). They upload faster on mobile data and students finish them.",
      },
      {
        title: "Post it",
        body:
          "Tap Post. You see “Posted to your class” and the lesson appears in your classroom straight away for every student in the class. " +
          "Its topic appears on the topic shelf on the left (new topics are added below the ones you started earlier, like chapters in a syllabus). Students tap the topic to open it.",
        screen: ["A blue “Post” button and a Cancel button at the bottom", "After posting: “Posted to your class”", "The topic on the left-hand shelf; tap it to see the lesson under “Lessons”"],
      },
      {
        title: "Edit, delete and answer questions",
        body:
          "Tap a lesson to open it. Use the pencil (Edit) to correct it, or the bin (Delete) to remove it. Deleting also removes its comments and any exam results, so be careful.\n\n" +
          "Under every post is a Discussion. Students ask questions there; reply quickly, because quick answers keep students coming back and recommending your class.",
        screen: ["The open lesson with a pencil and a bin icon at the top", "“Discussion (3)” at the bottom with a comment box and a send button"],
      },
    ],
  },
  {
    id: "create-assessment",
    title: "How to create Classwork, a Test or Homework",
    summary: "Set questions that Klassroot marks automatically, or written work with instructions.",
    steps: [
      {
        title: "Know the learning order",
        body:
          "Inside each topic, students go in this order: Lesson → Classwork → Test → Homework. A student can only start the classwork after reading the lesson of the same topic, " +
          "the test after handing in the classwork, and so on. If a step is missing (for example, no classwork), they go straight to the next one.\n\n" +
          "So: post the lesson first, and give the classwork, test and homework exactly the same topic as the lesson.",
        screen: [
          "On the topic shelf, tapping a topic shows its posts in sections: Lessons, Classwork, Tests, Homework (and Announcements last)",
          "Students see their progress under each topic on the shelf, e.g. “1 of 3 done · 1 waiting”, and “All done” with a tick when finished",
          "What a student sees if they skip ahead: a “Locked” card saying, for example, “Read the lesson “Photosynthesis: Lesson 1” first.”",
        ],
      },
      {
        title: "Start a new post and choose the type",
        body: "Open your classroom (My classes → Open classroom discussion), tap “+ New post, test or homework”, then tap Classwork, Test or Homework.",
        screen: ["“New post for your class” with Lesson · Classwork · Test · Homework · Announcement; your choice is blue"],
      },
      {
        title: "Title and topic",
        body: "Give it a clear title, e.g. “Photosynthesis: Classwork 1”, and type the SAME topic you used for the lesson (pick it from the suggestions to be sure the spelling matches).",
        screen: ["Title box and the Topic box with your earlier topics suggested as you type"],
      },
      {
        title: "Decide: auto-marked or written",
        body:
          "Find the switch “Computer-based and auto-marked”.\n\n" +
          "ON: students answer multiple-choice questions on screen and see their score the moment they submit. Best for classwork and tests.\n\n" +
          "OFF: it is a written task. Students read your instructions (for example, “Answer questions 1 to 5 in your notebook”) like any other post.",
        screen: ["A switch with the words “Computer-based and auto-marked. Students answer on screen and see their score the moment they submit.”"],
      },
      {
        title: "Write the instructions",
        body: "In the main box, write what students read before they start, e.g. “Answer all questions. You have 20 minutes. No calculators.” You can also attach a PDF or video here.",
        screen: ["The writing box now says “Instructions students see before they start, e.g. Answer all questions. No calculators.”"],
      },
      {
        title: "Set a time limit (optional)",
        body:
          "With the switch ON, a “Time limit (minutes, empty = no limit)” box appears. Enter 1 to 240 minutes, or leave it empty. " +
          "The timer starts when the student taps Start. Answers that arrive more than a minute after time is up are not marked.",
        screen: ["A small number box: “Time limit (minutes, empty = no limit)”, e.g. 30"],
      },
      {
        title: "Add the questions",
        body:
          "For each question:\n" +
          "1. Write the question in “Write the question”.\n" +
          "2. Fill in the options A, B, C, D (at least two).\n" +
          "3. Tick the round circle beside the CORRECT option.\n" +
          "4. Set the marks for the question (1 to 10).\n" +
          "5. Fill in “Why this answer is correct”: students read this after they submit, so it teaches as well as tests.\n" +
          "6. “Marking note for you only” is optional and private.\n\n" +
          "Tap “+ Add a question” for the next one (up to 50). Use the bin to remove a question.",
        screen: [
          "A card “Question 1” with a marks box and a bin icon",
          "Four option boxes (Option A to Option D), each with a round circle on its left: tick the circle beside the right answer",
          "Two boxes under the options: “Why this answer is correct (students read this after marking)” and “Marking note for you only (optional)”",
          "A “+ Add a question” button under the last question",
        ],
      },
      {
        title: "Let the Tutor Assistant write questions (optional)",
        body:
          "In the Tutor Assistant box, type the topic, choose the level, enter how many questions you want (up to 20 at a time), and tap “Write the questions”. " +
          "It uses what you have written in the main box as study material. The questions are added to your list. Check EVERY question and its ticked answer before you post: you are responsible for the marking.",
        screen: ["Tutor Assistant box with the topic, level buttons, a “Questions” number box and a “✨ Write the questions” button", "After it finishes: “5 questions added. Check every answer before you post.”"],
      },
      {
        title: "Post it",
        body: "Tap Post. If anything is incomplete, a message names the question to fix, e.g. “Question 3: choose the correct answer”. When it works, you see “Posted to your class”.",
        screen: ["Red pop-ups such as “Question 2: fill in at least two answer options” until everything is complete", "Then “Posted to your class”"],
      },
      {
        title: "What your students see",
        body:
          "Students tap the post, then Start, and confirm. Each student can take it once. Questions show one at a time with Previous and Next, and a question list to jump around. " +
          "When they tap Submit, they immediately see their score, every question with their answer, the correct answer and your explanation.",
        screen: ["Student view: “Computer-based test … It is marked as soon as you submit and you see your score straight away. You can take it once.” and a Start button", "After submitting: a big score such as “16/20 · 80%”"],
      },
      {
        title: "See results and allow a retake",
        body:
          "Open the post to see “Results (N submitted)”: a table of every student and their score. To let a student try again, tap Allow retake beside their name and confirm. Their result is cleared and they can start again.\n\n" +
          "Once any student has started, the questions are locked so marking stays fair. You can still edit the instructions, topic and files. To change the questions, allow everyone who started to retake first.",
        screen: ["A “Results (12 submitted)” table: student name, score, and an “Allow retake” button on each row"],
        tip: "Use Classwork for practice right after the lesson, a Test to check understanding at the end of the topic, and Homework to keep students practising until the next lesson.",
      },
    ],
  },
];

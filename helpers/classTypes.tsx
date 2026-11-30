export type ClassItem = {
  id: number;
  title: string;
  description: string;
  subject: string;
  priceKobo: number;
  capacity: number;
  enrolled: number;
  // -1 (and capacity 0) means there is no limit on students
  seatsLeft: number;
  startsAt: string;
  durationMinutes: number;
  tutorId: number;
  tutorName: string;
  tutorAvatarUrl: string | null;
  // published by Klassroot itself (the admin): shown as "by Klassroot" with the purple verified badge
  byKlassroot?: boolean;
  isMine: boolean;
  isEnrolled: boolean;
  status: string;
  // when set, enrollment closes by itself at this time (otherwise it stays open until the tutor closes it)
  enrollUntil: string | null;
  // only visible to the tutor and to students who have paid
  joinLink: string | null;
};
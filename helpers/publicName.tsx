// Nothing about the admin is shown to members or the public: not the name, the photo, the username, phone or location.
// Everything the admin publishes (courses, classes, posts, chat) appears as "Klassroot" with a royal purple verified badge.
export const ADMIN_PUBLIC_NAME = "Klassroot";

type Subject = { role: string; displayName: string };

// Name as shown to a given viewer. Admins still see real names in their own screens.
export const publicName = (subject: Subject, viewerRole: string): string =>
  subject.role === "admin" && viewerRole !== "admin" ? ADMIN_PUBLIC_NAME : subject.displayName;

// Profile photo as shown to a given viewer (the admin's own photo is never shown to members).
export const publicAvatar = (subject: { role: string; avatarUrl: string | null }, viewerRole: string): string | null =>
  subject.role === "admin" && viewerRole !== "admin" ? null : subject.avatarUrl;

// Used for what the admin publishes (courses, classes, quizzes): always "Klassroot", for every viewer.
export const publisherName = (role: string, displayName: string): string => (role === "admin" ? ADMIN_PUBLIC_NAME : displayName);
export const publisherAvatar = (role: string, avatarUrl: string | null): string | null => (role === "admin" ? null : avatarUrl);

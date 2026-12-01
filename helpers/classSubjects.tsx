// Senior secondary school (SS1 to SS3) subjects a tutor can open a class for. One class = one subject.
export const CLASS_SUBJECTS = [
  "English Language",
  "General Mathematics",
  "Further Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Agricultural Science",
  "Economics",
  "Government",
  "Literature in English",
  "Geography",
  "History",
  "Commerce",
  "Financial Accounting",
  "Christian Religious Studies",
  "Islamic Religious Studies",
  "Civic Education",
  "Computer Studies / ICT",
  "Data Processing",
  "Technical Drawing",
  "Food and Nutrition",
  "Home Management",
  "Visual Art",
  "Music",
  "Marketing",
  "Store Management",
  "Yoruba",
  "Igbo",
  "Hausa",
  "French",
  "Physical and Health Education",
] as const;

export type ClassSubject = (typeof CLASS_SUBJECTS)[number];

// Returns the official spelling of a subject, or null when it is not on the list.
export const canonicalSubject = (value: string): ClassSubject | null => {
  const v = value.trim().toLowerCase();
  return CLASS_SUBJECTS.find((s) => s.toLowerCase() === v) ?? null;
};

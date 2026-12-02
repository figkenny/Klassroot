import { apiCall } from "../../helpers/apiCall";

// Step-by-step teaching guides. Only verified tutors (appointment letter collected) and admins can load them.
export type GuideStep = { title: string; body: string; screen: string[]; tip?: string };
export type TutorGuide = { id: string; title: string; summary: string; steps: GuideStep[] };
export type OutputType = { guides: TutorGuide[] };

export const getTutorGuides = () => apiCall<OutputType>("GET", "tutor/guides");

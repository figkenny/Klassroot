import { apiCall } from "../../helpers/apiCall";

export type NewsPicture = { id: number; url: string; name: string; createdAt: string };
export type OutputType = { items: NewsPicture[] };

export const getNewsPictures = () => apiCall<OutputType>("GET", "admin/news_pictures");

// Shared by the server, the admin screen and the member screens: the kinds of announcement and how they are labelled.
export const NEWS_CATEGORIES = ["update", "news", "offer", "maintenance"] as const;
export type NewsCategory = (typeof NEWS_CATEGORIES)[number];

export const NEWS_LABEL: Record<NewsCategory, string> = {
  update: "App update",
  news: "News",
  offer: "Offer",
  maintenance: "Maintenance",
};

export type NewsItem = {
  id: number;
  title: string;
  body: string;
  category: NewsCategory;
  pinned: boolean;
  publishedAt: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
};

export const asNewsCategory = (v: string): NewsCategory => ((NEWS_CATEGORIES as readonly string[]).includes(v) ? (v as NewsCategory) : "news");

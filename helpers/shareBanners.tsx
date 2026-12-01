// Klassroot's ready-made marketing pictures. The admin can attach any of them to a News post, and every member can
// share them together with their own invite link. The wide banner comes first.
export type ShareBanner = { id: string; title: string; url: string; caption: string; orientation: "portrait" | "landscape" };

export const SHARE_BANNERS: ShareBanner[] = [
  {
    id: "learn-teach-earn-wide",
    title: "Wide banner",
    url: "/_cdn/static/c03a9d99-5517-4b37-84f0-9764b7d5f94e-KlassRoot_-Learn-Teach-Earn-Excel.png",
    caption: "Learn, teach, earn and excel on Klassroot.",
    orientation: "landscape",
  },
  {
    id: "hiring-tutors",
    title: "We are hiring tutors",
    url: "/_cdn/static/d75b88f7-96a3-4c5b-b738-09003e1802ce-KlassRoot-Tutor-Recruitment-Poster.png",
    caption: "Klassroot is hiring tutors. Teach what you know and get paid.",
    orientation: "portrait",
  },
  {
    id: "learn-grow-earn",
    title: "Learn. Grow. Earn.",
    url: "/_cdn/static/aee488e4-b999-4770-9a46-32b2770a436b-905bec00-276c-4f59-b245-a959eeac7eca.png",
    caption: "Learn. Grow. Earn. Join me on Klassroot.",
    orientation: "portrait",
  },
  {
    id: "learn-teach-earn-excel",
    title: "Learn, teach, earn and excel",
    url: "/_cdn/static/95219565-e18c-4aec-b0dc-ae18fea080e1-KlassRoot_-Learn-Teach-Earn-and-Excel.png",
    caption: "Learn, teach, earn and excel on Klassroot.",
    orientation: "portrait",
  },
];

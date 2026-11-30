import type { SocialPlatform, TaskAction } from "./schema";

export const taskLabels = {
  platform: {
    facebook: "Facebook",
    twitter: "X / Twitter",
    youtube: "YouTube",
    instagram: "Instagram",
    tiktok: "TikTok",
  } as Record<SocialPlatform, string>,
  action: {
    like: "Like",
    comment: "Comment",
    share: "Share",
    custom_comment: "Custom comment",
    follow: "Follow",
    subscribe: "Subscribe",
  } as Record<TaskAction, string>,
};
import { schema as newsSaveSchema } from "../../endpoints/admin/news_save_POST.schema";
import { schema as newsDeleteSchema } from "../../endpoints/admin/news_delete_POST.schema";
import { schema as pictureUploadSchema } from "../../endpoints/admin/news_picture_upload_POST.schema";
import { schema as pictureSaveSchema } from "../../endpoints/admin/news_picture_save_POST.schema";
import { schema as pictureDeleteSchema } from "../../endpoints/admin/news_picture_delete_POST.schema";
import { schema as courseDecideSchema } from "../../endpoints/admin/course_decide_POST.schema";
import { adminCourses, adminNews, decideCourse, deleteNews, deleteNewsPicture, newsPictureSlot, newsPictures, saveNews, saveNewsPicture } from "../adminContent";
import type { Ctx } from "../context";
import { runEndpoint } from "../runEndpoint";

export const newsGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => adminNews(ctx));
export const newsSavePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: newsSaveSchema }, (a, i) => saveNews(ctx, a, i));
export const newsDeletePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: newsDeleteSchema }, (a, i) => deleteNews(ctx, a, i.id));
export const newsPicturesGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => newsPictures(ctx));
export const newsPictureUploadPost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: pictureUploadSchema }, (_a, i) => newsPictureSlot(ctx, i.sizeBytes));
export const newsPictureSavePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: pictureSaveSchema }, (a, i) => saveNewsPicture(ctx, a, i));
export const newsPictureDeletePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: pictureDeleteSchema }, (a, i) => deleteNewsPicture(ctx, a, i.id));
export const coursesGet = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin" }, () => adminCourses(ctx));
export const courseDecidePost = (r: Request, ctx: Ctx) => runEndpoint(r, ctx, { rule: "admin", schema: courseDecideSchema }, (a, i) => decideCourse(ctx, a, i));

import assert from "node:assert/strict";
import { positiveId, updatePageSearch } from "./usePageQuery";

const classUrl = updatePageSearch("?tab=classes&view=mine&source=invite", { class: 12, lesson: null });
assert.equal(classUrl, "?tab=classes&view=mine&source=invite&class=12");
const lessonUrl = updatePageSearch(classUrl, { lesson: 7 });
assert.equal(positiveId(new URLSearchParams(lessonUrl).get("class")), 12);
assert.equal(positiveId(new URLSearchParams(lessonUrl).get("lesson")), 7);
assert.equal(updatePageSearch(lessonUrl, { class: null, lesson: null }), "?tab=classes&view=mine&source=invite");
assert.equal(updatePageSearch("?tab=classes&class=12", { tab: "", class: null }), "");
for (const value of [null, "", "0", "-1", "1.5", "1e2", "12x", "9007199254740992"]) assert.equal(positiveId(value), null);
console.log("page navigation query tests passed");

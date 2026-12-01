import { sceneCount, sectionSizes, videoSettings, SCENES_PER_BATCH, MAX_VIDEO_BYTES } from "./videoStudioRules";

describe("video studio rules", () => {
  it("cuts every length into batches that add up to the scene count", () => {
    for (const m of [2, 5, 10, 30]) {
      const sizes = sectionSizes(m);
      expect(sizes.reduce((a, b) => a + b, 0)).toBe(sceneCount(m));
      expect(Math.max(...sizes)).toBeLessThanOrEqual(SCENES_PER_BATCH);
    }
  });

  it("keeps a 30-minute video under the upload limit", () => {
    const s = videoSettings(30);
    expect((s.bitrate * 30 * 60) / 8).toBeLessThan(MAX_VIDEO_BYTES);
    expect(s.width).toBe(854);
  });
});

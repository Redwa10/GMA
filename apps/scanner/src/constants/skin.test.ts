import { afterEach, describe, expect, it } from "vitest";
import { getAppSkin, SKIN_COPY } from "./skin";

describe("scanner white-label skin", () => {
  const original = process.env.EXPO_PUBLIC_APP_SKIN;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.EXPO_PUBLIC_APP_SKIN;
    } else {
      process.env.EXPO_PUBLIC_APP_SKIN = original;
    }
  });

  it("defaults to gym skin when EXPO_PUBLIC_APP_SKIN is unset or unknown", () => {
    delete process.env.EXPO_PUBLIC_APP_SKIN;
    expect(getAppSkin()).toBe("gym");
    expect(SKIN_COPY.gym.appName).toBe("GymLink Gate");

    process.env.EXPO_PUBLIC_APP_SKIN = "other";
    expect(getAppSkin()).toBe("gym");
  });

  it("activates study_hub skin when EXPO_PUBLIC_APP_SKIN=study_hub", () => {
    process.env.EXPO_PUBLIC_APP_SKIN = "study_hub";
    expect(getAppSkin()).toBe("study_hub");
    expect(SKIN_COPY.study_hub.appName).toBe("StudyHub Access");
    expect(SKIN_COPY.study_hub.orgLabel).toBe("Study Space");
    expect(SKIN_COPY.study_hub.registerAction).toBe("Issue Study Pass");
    expect(SKIN_COPY.study_hub.memberNoun).toBe("Pass Holder");
    expect(SKIN_COPY.study_hub.planLabel).toBe("Access Plan");
    expect(SKIN_COPY.study_hub.validStatus).toBe("Access Granted");
    expect(SKIN_COPY.study_hub.expiredStatus).toBe("Pass Expired");
    expect(SKIN_COPY.study_hub.todayCountLabel).toBe("Today's Entries");
    expect(SKIN_COPY.study_hub.privacyPath).toBe("/studyhub-privacy");
    expect(SKIN_COPY.study_hub.termsPath).toBe("/studyhub-terms");
    expect(SKIN_COPY.study_hub.privacyBody.toLowerCase()).not.toContain("gym");
    expect(SKIN_COPY.study_hub.termsBody.toLowerCase()).not.toContain("gym");
    expect(SKIN_COPY.gym.privacyPath).toBe("/privacy");
    expect(SKIN_COPY.gym.termsPath).toBe("/terms");
  });
});

import { describe, expect, it } from "vitest";
import {
  MEMBER_CODE_ALPHABET,
  MEMBER_CODE_REGEX,
  generateMemberCode,
  isValidMemberCode,
} from "./member-code.js";

describe("member code generator", () => {
  it("uses the 31-char unambiguous alphabet without I, L, O, 0, 1", () => {
    expect(MEMBER_CODE_ALPHABET).toBe("ABCDEFGHJKMNPQRSTUVWXYZ23456789");
    expect(MEMBER_CODE_ALPHABET).toHaveLength(31);
    for (const forbidden of ["I", "L", "O", "0", "1"]) {
      expect(MEMBER_CODE_ALPHABET).not.toContain(forbidden);
    }
  });

  it("generates codes matching M-XXXXXXX", () => {
    for (let i = 0; i < 100; i++) {
      const code = generateMemberCode();
      expect(code).toMatch(MEMBER_CODE_REGEX);
      expect(isValidMemberCode(code)).toBe(true);
    }
  });

  it("rejects malformed or ambiguous-character codes", () => {
    expect(isValidMemberCode("M-ABCDEFG")).toBe(true);
    expect(isValidMemberCode("M-ABCDEFI")).toBe(false);
    expect(isValidMemberCode("M-ABCDEFL")).toBe(false);
    expect(isValidMemberCode("M-ABCDEFO")).toBe(false);
    expect(isValidMemberCode("M-ABCDEF0")).toBe(false);
    expect(isValidMemberCode("M-ABCDEF1")).toBe(false);
    expect(isValidMemberCode("X-ABCDEFG")).toBe(false);
    expect(isValidMemberCode("M-ABCDEF")).toBe(false);
    expect(isValidMemberCode("M-ABCDEFGH")).toBe(false);
  });
});

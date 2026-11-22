import { describe, expect, it } from "vitest";
import { validatePassword } from "./password-policy";

describe("password policy", () => {
  it("requires the shared complexity policy", () => {
    expect(validatePassword("short").ok).toBe(false);
    expect(validatePassword("long-enough-password").ok).toBe(false);
    expect(validatePassword("Secure-Local-123").ok).toBe(true);
  });

  it("rejects common temporary passwords", () => {
    expect(validatePassword("1234567890Aa!").ok).toBe(true);
    expect(validatePassword("password123").ok).toBe(false);
  });

  it("rejects additional common passwords from the bundled deny-list", () => {
    expect(validatePassword("admin123").ok).toBe(false);
    expect(validatePassword("welcome123").ok).toBe(false);
    expect(validatePassword("123456").ok).toBe(false);
    expect(validatePassword("qwerty").ok).toBe(false);
  });

  it("rejects passwords similar to email or display name", () => {
    expect(validatePassword("john123!", { email: "john.doe@example.com" }).ok).toBe(false);
    expect(validatePassword("Somchai123!", { email: "user@example.com", displayName: "Somchai Jaidee" }).ok).toBe(false);
  });

  it("accepts password not similar to email or display name", () => {
    expect(validatePassword("Str0ng!Passw0rd", { email: "user@example.com", displayName: "John Doe" }).ok).toBe(true);
    expect(validatePassword("Str0ng!Passw0rd").ok).toBe(true);
  });
});

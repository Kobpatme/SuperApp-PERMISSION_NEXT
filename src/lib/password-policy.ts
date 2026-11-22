export type PasswordValidation = { ok: true } | { ok: false; message: string };

export function passwordCriteria(password: string) {
  return { length: password.length >= 12 && password.length <= 256, letter: /[a-zA-Z]/.test(password), number: /\d/.test(password), symbol: /[^a-zA-Z0-9]/.test(password) };
}

/** Bundled deny-list of common passwords (no network call required). Sorted for readability. */
const commonPasswords = new Set([
  "password",
  "password123",
  "1234567890",
  "qwerty123",
  "welcome123",
  "admin123",
  "123456",
  "123456789",
  "12345678",
  "1234567",
  "12345",
  "qwerty",
  "abc123",
  "monkey",
  "dragon",
  "master",
  "login",
  "letmein",
  "shadow",
  "sunshine",
  "trustno1",
  "iloveyou",
  "batman",
  "football",
  "baseball",
  "superman",
  "michael",
  "charlie",
  "soccer",
  "harley",
  "ranger",
  "thomas",
  "jordan",
  "hunter",
  "robert",
  "access",
  "flower",
  "hannah",
  "andrew",
  "maggie",
  "zoe",
  "buster",
  "summer",
  "roberto",
  "thunder",
  "tigger",
  "testing",
  "gorilla",
  "gandalf",
  "maverick",
  "sergey",
]);

/** Simple similarity score: length of longest common substring normalized by shorter string length. */
function similarityScore(a: string, b: string): number {
  const s1 = a.toLocaleLowerCase("en-US");
  const s2 = b.toLocaleLowerCase("en-US");
  if (!s1 || !s2) return 0;
  let max = 0;
  for (let i = 0; i < s1.length; i++) {
    for (let j = 0; j < s2.length; j++) {
      let k = 0;
      while (i + k < s1.length && j + k < s2.length && s1[i + k] === s2[j + k]) k++;
      if (k > max) max = k;
    }
  }
  return max / Math.min(s1.length, s2.length);
}

/** Returns true when password shares too many consecutive characters with email or displayName (>= 50% of the shorter). */
function isTooSimilarTo(password: string, email: string, displayName?: string): boolean {
  const emailLocal = email.split("@")[0];
  if (similarityScore(password, emailLocal) > 0.5) return true;
  if (similarityScore(password, email) > 0.4) return true;
  if (displayName && similarityScore(password, displayName) > 0.5) return true;
  return false;
}

export function validatePassword(password: string, context?: { email?: string; displayName?: string }): PasswordValidation {
  if (password.length < 12) return { ok: false, message: "รหัสผ่านต้องมีอย่างน้อย 12 ตัว" };
  if (password.length > 256) return { ok: false, message: "รหัสผ่านยาวเกินไป" };
  const criteria = passwordCriteria(password);
  if (!criteria.letter || !criteria.number || !criteria.symbol) {
    return { ok: false, message: "รหัสผ่านต้องมีตัวอักษร ตัวเลข และสัญลักษณ์" };
  }
  if (commonPasswords.has(password.toLocaleLowerCase("en-US"))) return { ok: false, message: "โปรดเลือกรหัสผ่านที่คาดเดาได้ยากกว่านี้" };
  if (context?.email && isTooSimilarTo(password, context.email, context.displayName)) {
    return { ok: false, message: "รหัสผ่านไม่ควรคล้ายคลึงกับอีเมลหรือชื่อที่แสดงค่ะ" };
  }
  return { ok: true };
}

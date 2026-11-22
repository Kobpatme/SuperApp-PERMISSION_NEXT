import React, { type Ref } from "react";
import { PasswordField } from "@/components/auth/password-field";
import { copy } from "@/lib/copy";
import { validatePassword } from "@/lib/password-policy";

type Errors = { currentPassword?: string; password?: string; confirm?: string };
type Submission = { currentPassword: string; password: string; confirm: string; pending: boolean; setErrors(errors: Errors): void; focus(field: keyof Errors): void };
export function submitPasswordChange(event: { preventDefault(): void }, options: Submission) {
  if (options.pending) { event.preventDefault(); return; }
  const passwordValidation = validatePassword(options.password);
  const errors: Errors = {
    currentPassword: !options.currentPassword ? "กรุณากรอกรหัสผ่านปัจจุบันค่ะ" : undefined,
    password: !passwordValidation.ok ? passwordValidation.message : undefined,
    confirm: options.password !== options.confirm ? copy.auth.passwordMismatch : undefined,
  };
  options.setErrors(errors);
  const first = errors.currentPassword ? "currentPassword" : errors.password ? "password" : errors.confirm ? "confirm" : undefined;
  if (first) { event.preventDefault(); options.focus(first); }
}

export function ChangePasswordFields({ currentPassword, password, confirm, errors, currentPasswordRef, passwordRef, confirmRef, onCurrentPasswordChange, onPasswordChange, onConfirmChange }: {
  currentPassword: string; password: string; confirm: string; errors: Errors; currentPasswordRef: Ref<HTMLInputElement>; passwordRef: Ref<HTMLInputElement>; confirmRef: Ref<HTMLInputElement>; onCurrentPasswordChange(value: string): void; onPasswordChange(value: string): void; onConfirmChange(value: string): void;
}) {
  return <><PasswordField label="รหัสผ่านปัจจุบัน" inputRef={currentPasswordRef} name="currentPassword" minLength={1} maxLength={256} autoComplete="current-password" required value={currentPassword} error={errors.currentPassword} onChange={event => onCurrentPasswordChange(event.target.value)} className="ui-field-control ui-building-field"/><PasswordField label={copy.auth.newPassword} inputRef={passwordRef} name="password" minLength={12} maxLength={256} autoComplete="new-password" required autoFocus value={password} error={errors.password} onChange={event => onPasswordChange(event.target.value)} className="ui-field-control ui-building-field"/><PasswordField label={copy.auth.confirmPassword} inputRef={confirmRef} name="confirm" minLength={12} maxLength={256} autoComplete="new-password" required value={confirm} onChange={event => onConfirmChange(event.target.value)} error={errors.confirm || (confirm && password !== confirm ? copy.auth.passwordMismatch : undefined)} className="ui-field-control ui-building-field"/></>;
}

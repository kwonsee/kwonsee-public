// 비밀번호 변경 폼: 현재 비밀번호를 백엔드(POST /workspace/password)에서 확인하고 새 비밀번호로 바꾼다.
"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiUrl } from "@/lib/api";

type PasswordFormProps = { accessToken: string };

type PasswordResponse = {
  ok?: boolean;
  detail?: string;
};

export function PasswordForm({ accessToken }: PasswordFormProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !currentPassword || !newPassword || !confirmPassword) return;

    setError(null);
    setSuccess(null);

    if (newPassword.length < 6) {
      setError("새 비밀번호는 6자 이상이어야 합니다.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("새 비밀번호가 일치하지 않습니다.");
      return;
    }
    if (currentPassword === newPassword) {
      setError("새 비밀번호는 현재 비밀번호와 달라야 합니다.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(apiUrl("/workspace/password"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      const payload = (await response.json().catch(() => null)) as PasswordResponse | null;
      if (!response.ok || payload?.ok !== true) {
        const detail = payload?.detail;
        setError(typeof detail === "string" && detail ? detail : "비밀번호를 변경하지 못했습니다.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(payload.detail ?? "비밀번호가 변경되었습니다.");
    } catch {
      setError("백엔드 서버에 연결할 수 없어 비밀번호를 변경하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="current-password">현재 비밀번호</Label>
        <Input
          id="current-password"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          required
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="new-password">새 비밀번호 (6자 이상)</Label>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          value={newPassword}
          required
          onChange={(event) => setNewPassword(event.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm-password">새 비밀번호 확인</Label>
        <Input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          value={confirmPassword}
          required
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">
          {success}
        </p>
      )}
      <Button
        type="submit"
        className="w-full"
        disabled={saving || !currentPassword || !newPassword || !confirmPassword}
      >
        {saving ? "변경 중..." : "비밀번호 변경"}
      </Button>
    </form>
  );
}

// 비밀번호 변경 화면: 로그인한 회원에게만 변경 폼을 보여 준다.
"use client";

import Link from "next/link";
import { PasswordForm } from "@/components/password-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useSessionStore } from "@/stores/session-store";

export function AccountPassword() {
  const accessToken = useSessionStore((state) => state.session?.accessToken ?? null);

  if (!accessToken) {
    return (
      <>
        <p className="text-muted-foreground">로그인한 뒤 비밀번호를 바꿀 수 있습니다.</p>
        <Button asChild>
          <Link href="/login">로그인</Link>
        </Button>
      </>
    );
  }

  return (
    <Card className="w-full max-w-sm">
      <CardContent className="space-y-6">
        <h1 className="text-2xl font-bold">비밀번호 변경</h1>
        <PasswordForm accessToken={accessToken} />
      </CardContent>
    </Card>
  );
}

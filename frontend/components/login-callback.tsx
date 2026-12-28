// Google·관리자 로그인 마무리: 주소의 code 를 백엔드(/login/google/callback, /login/admin/callback)로 보내고, 승인된 경우에만 세션을 저장한다.
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { LoginResponse } from "@/components/login-form";
import { Button } from "@/components/ui/button";
import { apiUrl } from "@/lib/api";
import { LOGIN_PROVIDERS, type LoginProvider } from "@/lib/redirect-login";
import { readTokens } from "@/lib/session-renewal";
import { homePath, requestAccessLevel } from "@/lib/workspace-access";
import { type Session, useSessionStore } from "@/stores/session-store";

async function requestSession(provider: LoginProvider): Promise<Session> {
  const { label, apiPath, callbackPath, verifierKey } = LOGIN_PROVIDERS[provider];
  const params = new URLSearchParams(window.location.search);
  const authCode = params.get("code");
  const codeVerifier = sessionStorage.getItem(verifierKey);
  // 검증값은 한 번만 쓴다.
  sessionStorage.removeItem(verifierKey);

  if (params.get("error") === "access_denied") throw new Error(`${label} 로그인이 취소되었습니다.`);
  if (!authCode || !codeVerifier) throw new Error(`${label} 로그인 정보가 없습니다. 다시 로그인해 주세요.`);

  let response: Response;
  try {
    response = await fetch(apiUrl(`${apiPath}/callback`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        auth_code: authCode,
        code_verifier: codeVerifier,
        // Cloudflare 는 시작할 때와 같은 주소를 한 번 더 확인한다.
        ...(provider === "admin" && { redirect_to: `${window.location.origin}${callbackPath}` }),
      }),
    });
  } catch {
    throw new Error("백엔드 서버에 연결할 수 없어 로그인에 실패했습니다.");
  }

  const data: LoginResponse = await response.json().catch(() => ({}));
  const tokens = readTokens(data);
  if (!response.ok || !tokens || !data.user?.id) {
    throw new Error(
      typeof data.detail === "string" ? data.detail : `${label} 로그인에 실패했습니다. 다시 시도해 주세요.`,
    );
  }
  const accessLevel = await requestAccessLevel(tokens.accessToken);
  return { ...tokens, userId: data.user.id, accessLevel };
}

export function LoginCallback({ provider }: { provider: LoginProvider }) {
  const router = useRouter();
  const login = useSessionStore((state) => state.login);
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    // code 는 한 번만 쓸 수 있어, 개발 모드에서 effect 가 두 번 실행돼도 한 번만 보낸다.
    if (startedRef.current) return;
    startedRef.current = true;

    requestSession(provider)
      .then((session) => {
        login(session);
        router.replace(homePath(session.accessLevel));
      })
      .catch((cause: Error) => setError(cause.message));
  }, [login, provider, router]);

  if (!error) return <p className="text-muted-foreground">{LOGIN_PROVIDERS[provider].label} 로그인을 확인하는 중입니다...</p>;

  return (
    <>
      <p role="alert" className="text-destructive">
        {error}
      </p>
      <Button asChild>
        <Link href="/login">로그인으로 돌아가기</Link>
      </Button>
    </>
  );
}

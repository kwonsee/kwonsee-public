// 다른 사이트에서 본인을 확인하는 로그인(Google 멤버십, Cloudflare 관리자) 시작: 백엔드가 만든 주소로 이동한다.
import { apiUrl } from "@/lib/api";

// 백엔드 페이로드 형식 (backend/spokes/launcher/login/domian/login_model.py 의 GoogleLoginStart, AdminLoginStart)
type LoginStart = { authorize_url: string; code_verifier: string };

export type LoginProvider = "google" | "admin";
export const LOGIN_PROVIDERS = {
  google: { label: "Google", apiPath: "/login/google", callbackPath: "/auth/callback", verifierKey: "google_code_verifier" },
  admin: { label: "관리자", apiPath: "/login/admin", callbackPath: "/auth/admin/callback", verifierKey: "admin_code_verifier" },
} as const;

export async function startRedirectLogin(provider: LoginProvider): Promise<void> {
  const { label, apiPath, callbackPath, verifierKey } = LOGIN_PROVIDERS[provider];
  const response = await fetch(apiUrl(apiPath), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ redirect_to: `${window.location.origin}${callbackPath}` }),
  });
  if (!response.ok) throw new Error(`${label} 로그인 시작 실패: ${response.status}`);

  const data: LoginStart = await response.json();
  sessionStorage.setItem(verifierKey, data.code_verifier);
  window.location.assign(data.authorize_url);
}

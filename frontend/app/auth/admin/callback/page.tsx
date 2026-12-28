// 관리자 로그인 콜백 (/auth/admin/callback): Cloudflare Zero Trust 로그인 후 돌아오는 주소

import { LoginCallback } from "@/components/login-callback";

export default function AdminCallbackPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
      <LoginCallback provider="admin" />
    </main>
  );
}

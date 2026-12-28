// 비밀번호 변경 (/account/password)

import { AccountPassword } from "@/components/account-password";

export default function AccountPasswordPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 bg-muted p-6 text-foreground md:p-10">
      <AccountPassword />
    </main>
  );
}

// 로그인 직후 권한 확인: 백엔드(GET /workspace/me)가 관리자(admin)·팀원(member)·일반 회원(basic) 중 무엇으로 승인했는지 받는다.
import { apiUrl } from "@/lib/api";
import type { AccessLevel } from "@/stores/session-store";

// 백엔드 페이로드 형식 (backend/spokes/workspace/teamroom/domain/workspace_model.py 의 WorkspaceAccess)
type WorkspaceAccess = { access_level?: unknown; email?: string; detail?: unknown };

export async function requestAccessLevel(accessToken: string): Promise<AccessLevel> {
  let response: Response;
  try {
    response = await fetch(apiUrl("/workspace/me"), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new Error("백엔드 서버에 연결할 수 없어 로그인에 실패했습니다.");
  }

  const data: WorkspaceAccess = await response.json().catch(() => ({}));
  const accessLevel = data.access_level;
  if (!response.ok || (accessLevel !== "admin" && accessLevel !== "member" && accessLevel !== "basic")) {
    throw new Error(typeof data.detail === "string" && data.detail ? data.detail : "로그인 권한을 확인하지 못했습니다.");
  }
  return accessLevel;
}

// 로그인 후 처음 보여 줄 화면: 관리자는 라운지, 팀원은 작업장, 일반 회원은 홈
export function homePath(accessLevel: AccessLevel): string {
  if (accessLevel === "admin") return "/admin";
  return accessLevel === "member" ? "/workshop" : "/";
}

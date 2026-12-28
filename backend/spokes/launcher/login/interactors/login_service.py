import base64
import hashlib
import os
import secrets
from pathlib import Path
from urllib.parse import urlencode

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException

from ..domian.login_model import GoogleLoginStart, LoginResult, LoginUser

ENV_PATH = Path(__file__).resolve().parents[4] / ".env"

# 멤버십 회원 명단
MEMBER_TABLE = "users"

# Supabase 의 Redirect URLs 와 같아야 한다
GOOGLE_REDIRECT_URLS = {
    "http://127.0.0.1:5173/auth/callback",
    "http://localhost:5173/auth/callback",
    "https://www.kwonsee.com/auth/callback",
}


def supabase_config() -> tuple[str, str]:
    load_dotenv(ENV_PATH, override=True)
    url = (os.getenv("SUPABASE_URL") or os.getenv("SUPABASE_URl") or "").strip().rstrip("/")
    key = (
        os.getenv("SUPABASE_KEY")
        or os.getenv("SUPABASE_PUBLISHABLE_KEY")
        or os.getenv("SUPABASE_ANON_KEY")
        or ""
    ).strip()
    return url, key


class loginService:
    def __init__(self, supabase_url: str, supabase_key: str):
        if not supabase_url or not supabase_key:
            raise HTTPException(status_code=500, detail="Supabase 설정이 누락되었습니다.")
        self.supabase_url = supabase_url
        self.supabase_key = supabase_key

    def start_google_login(self, redirect_to: str) -> GoogleLoginStart:
        """구글 로그인 주소와 PKCE 검증값을 만든다."""
        if redirect_to not in GOOGLE_REDIRECT_URLS:
            raise HTTPException(status_code=400, detail="허용되지 않은 로그인 주소입니다.")

        code_verifier = secrets.token_urlsafe(48)
        digest = hashlib.sha256(code_verifier.encode()).digest()
        query = urlencode(
            {
                "provider": "google",
                "redirect_to": redirect_to,
                "code_challenge": base64.urlsafe_b64encode(digest).decode().rstrip("="),
                "code_challenge_method": "s256",
            }
        )
        return GoogleLoginStart(
            authorize_url=f"{self.supabase_url}/auth/v1/authorize?{query}",
            code_verifier=code_verifier,
        )

    async def finish_google_login(self, auth_code: str, code_verifier: str) -> LoginResult:
        """콜백으로 받은 코드를 Supabase 에서 확인하고, 멤버십 명단에 있는 계정만 세션으로 바꾼다."""
        response = await self._request_token(
            "pkce", {"auth_code": auth_code, "code_verifier": code_verifier}
        )
        result = self._login_result(
            response, "Google 로그인에 실패했습니다. 다시 시도해 주세요."
        )
        await self.require_membership(result.user.email)
        return result

    async def require_membership(self, email: str | None) -> None:
        """회원 명단(public.users)에 있는 이메일이 아니면 403 으로 막는다.

        구글 로그인을 시도하면 Supabase 인증 계정이 저절로 생기므로, 인증 계정이 있는지로는 판단하지 않는다.
        """
        login_email = (email or "").strip().lower()
        # 임시: 관리자 로그인(Cloudflare Zero Trust)이 완성되면 이 예외를 없앤다.
        admin_emails = {
            admin_email.strip().lower()
            for admin_email in (os.getenv("ADMIN_EMAILS") or "").split(",")
        }
        if login_email and login_email in admin_emails:
            return

        secret_key = (os.getenv("SUPABASE_SECRET_KEY") or "").strip()
        if not secret_key:
            raise HTTPException(status_code=503, detail="Supabase 설정이 누락되었습니다.")
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(
                    f"{self.supabase_url}/rest/v1/{MEMBER_TABLE}",
                    headers={"apikey": secret_key},
                    params={"select": "email"},
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502, detail="멤버십 명단을 확인하지 못했습니다."
            ) from exc
        if response.status_code >= 400:
            raise HTTPException(
                status_code=502, detail="멤버십 명단을 확인하지 못했습니다."
            )
        member_emails = {
            str(row.get("email") or "").strip().lower() for row in response.json()
        }
        if not login_email or login_email not in member_emails:
            raise HTTPException(
                status_code=403, detail="멤버십에 등록된 계정이 아닙니다."
            )

    async def refresh_login(self, refresh_token: str) -> LoginResult:
        """로그인이 끝나기 전에 새 토큰을 받는다. 거절되면 401, 일시적인 문제면 502 를 돌려준다."""
        response = await self._request_token(
            "refresh_token", {"refresh_token": refresh_token}
        )
        if response.status_code == 429 or response.status_code >= 500:
            raise HTTPException(
                status_code=502,
                detail="로그인을 연장하지 못했습니다. 잠시 후 다시 시도합니다.",
            )
        return self._login_result(
            response, "로그인이 만료되었습니다. 다시 로그인해 주세요."
        )

    async def _request_token(self, grant_type: str, body: dict) -> httpx.Response:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                return await client.post(
                    f"{self.supabase_url}/auth/v1/token",
                    params={"grant_type": grant_type},
                    headers={"apikey": self.supabase_key},
                    json=body,
                )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=502,
                detail="Supabase 인증 서버에 연결할 수 없습니다.",
            ) from exc

    @staticmethod
    def _login_result(response: httpx.Response, error_detail: str) -> LoginResult:
        try:
            payload = response.json()
        except ValueError:
            payload = None

        user = payload.get("user") if isinstance(payload, dict) else None
        if (
            response.status_code != 200
            or not isinstance(user, dict)
            or not user.get("id")
            or not payload.get("access_token")
            or not payload.get("refresh_token")
        ):
            raise HTTPException(
                status_code=401,
                detail=error_detail,
            )
        return LoginResult(
            ok=True,
            access_token=payload["access_token"],
            refresh_token=payload["refresh_token"],
            expires_in=payload["expires_in"],
            user=LoginUser(id=user["id"], email=user.get("email")),
        )

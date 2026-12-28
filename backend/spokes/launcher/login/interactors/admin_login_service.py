import base64
import hashlib
import json
import os
import secrets
import time
from urllib.parse import urlencode

import httpx
from fastapi import HTTPException

from ..domian.login_model import AdminLoginStart, LoginResult
from .login_service import loginService, supabase_config

# Cloudflare Zero Trust 의 kwonsee-admin 앱에 등록한 Redirect URLs 와 같아야 한다
ADMIN_REDIRECT_URLS = {
    "http://127.0.0.1:5173/auth/admin/callback",
    "https://www.kwonsee.com/auth/admin/callback",
}
FAIL_DETAIL = "관리자 로그인에 실패했습니다. 다시 시도해 주세요."


class AdminLoginService:
    """관리자 로그인: Cloudflare Zero Trust(OIDC)로 본인을 확인하고 Supabase 세션을 만든다."""

    def __init__(self):
        # supabase_config 가 .env 를 읽는다
        self.supabase_url, self.supabase_key = supabase_config()
        self.client_id = (os.getenv("CF_ACCESS_CLIENT_ID") or "").strip()
        self.client_secret = (os.getenv("CF_ACCESS_CLIENT_SECRET") or "").strip()
        self.issuer = (os.getenv("CF_ACCESS_ISSUER") or "").strip().rstrip("/")
        self.supabase_secret_key = (os.getenv("SUPABASE_SECRET_KEY") or "").strip()
        # Cloudflare 에서 PIN 을 받는 이메일. 멤버십 회원의 이메일이어도 된다
        self.login_email = (os.getenv("CF_ACCESS_ADMIN_EMAIL") or "").strip().lower()
        # 로그인하면 이 관리자 계정(ADMIN_EMAILS 의 첫 번째)의 세션을 만든다
        self.admin_email = (os.getenv("ADMIN_EMAILS") or "").split(",")[0].strip().lower()
        if not all(
            (
                self.supabase_url,
                self.supabase_key,
                self.supabase_secret_key,
                self.client_id,
                self.client_secret,
                self.issuer,
                self.login_email,
                self.admin_email,
            )
        ):
            raise HTTPException(
                status_code=503, detail="관리자 로그인 설정이 누락되었습니다."
            )

    @staticmethod
    def _require_redirect_url(redirect_to: str) -> None:
        if redirect_to not in ADMIN_REDIRECT_URLS:
            raise HTTPException(status_code=400, detail="허용되지 않은 로그인 주소입니다.")

    def start_admin_login(self, redirect_to: str) -> AdminLoginStart:
        """Cloudflare 로그인 주소와 PKCE 검증값을 만든다."""
        self._require_redirect_url(redirect_to)
        code_verifier = secrets.token_urlsafe(48)
        digest = hashlib.sha256(code_verifier.encode()).digest()
        query = urlencode(
            {
                "client_id": self.client_id,
                "response_type": "code",
                "scope": "openid email",
                "redirect_uri": redirect_to,
                "state": secrets.token_urlsafe(16),
                "code_challenge": base64.urlsafe_b64encode(digest).decode().rstrip("="),
                "code_challenge_method": "S256",
            }
        )
        return AdminLoginStart(
            authorize_url=f"{self.issuer}/authorization?{query}",
            code_verifier=code_verifier,
        )

    async def finish_admin_login(
        self, auth_code: str, code_verifier: str, redirect_to: str
    ) -> LoginResult:
        """Cloudflare 가 확인한 이메일이 관리자 로그인용일 때만 관리자 계정의 세션을 만든다."""
        self._require_redirect_url(redirect_to)
        response = await self._post(
            f"{self.issuer}/token",
            "Cloudflare 인증 서버에 연결할 수 없습니다.",
            data={
                "grant_type": "authorization_code",
                "code": auth_code,
                "redirect_uri": redirect_to,
                "code_verifier": code_verifier,
            },
            auth=(self.client_id, self.client_secret),
        )
        email = self._verified_email(response)
        if email != self.login_email:
            raise HTTPException(status_code=403, detail="관리자 계정이 아닙니다.")
        return await self._create_session(self.admin_email)

    def _verified_email(self, response: httpx.Response) -> str:
        """id_token 의 발급자·대상·만료 시간을 확인하고 이메일을 꺼낸다.

        토큰을 브라우저가 아니라 Cloudflare 에서 HTTPS 로 직접 받으므로, OIDC 규격(Core 3.1.3.7)에 따라
        서명 대신 이 연결로 발급자를 확인한다. 브라우저가 보낸 id_token 을 이 함수에 넣으면 안 된다.
        """
        try:
            if response.status_code != 200:
                raise ValueError
            payload = response.json()["id_token"].split(".")[1]
            claims = json.loads(
                base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))
            )
            audience = claims["aud"]
            audiences = audience if isinstance(audience, list) else [audience]
            if (
                claims["iss"] != self.issuer
                or self.client_id not in audiences
                or claims["exp"] <= time.time()
            ):
                raise ValueError
            return str(claims["email"]).strip().lower()
        except (AttributeError, IndexError, KeyError, TypeError, ValueError) as exc:
            raise HTTPException(status_code=401, detail=FAIL_DETAIL) from exc

    async def _create_session(self, email: str) -> LoginResult:
        """메일을 보내지 않고 일회용 로그인 토큰을 만들어 바로 Supabase 세션으로 바꾼다."""
        error_detail = "Supabase 인증 서버에 연결할 수 없습니다."
        link_response = await self._post(
            f"{self.supabase_url}/auth/v1/admin/generate_link",
            error_detail,
            headers={"apikey": self.supabase_secret_key},
            json={"type": "magiclink", "email": email},
        )
        token_hash = (
            link_response.json().get("hashed_token")
            if link_response.status_code == 200
            else None
        )
        if not token_hash:
            raise HTTPException(status_code=502, detail=FAIL_DETAIL)
        response = await self._post(
            f"{self.supabase_url}/auth/v1/verify",
            error_detail,
            headers={"apikey": self.supabase_key},
            json={"type": "magiclink", "token_hash": token_hash},
        )
        return loginService._login_result(response, FAIL_DETAIL)

    @staticmethod
    async def _post(url: str, error_detail: str, **options) -> httpx.Response:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                return await client.post(url, **options)
        except httpx.HTTPError as exc:
            raise HTTPException(status_code=502, detail=error_detail) from exc

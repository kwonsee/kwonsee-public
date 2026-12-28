// 로그인 폼: 백엔드(/login, /workspace/me)가 승인한 경우에만 세션을 저장하고 관리자는 /admin, 팀원은 /workshop, 일반 회원은 / 로 이동한다.
"use client"

import { useState } from "react"
import type { FormEvent } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { apiUrl } from "@/lib/api"
import { startRedirectLogin, type LoginProvider } from "@/lib/redirect-login"
import { readTokens } from "@/lib/session-renewal"
import { homePath, requestAccessLevel } from "@/lib/workspace-access"
import { useSessionStore } from "@/stores/session-store"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export type LoginResponse = {
  ok?: boolean
  access_token?: string
  refresh_token?: string
  expires_in?: number
  user?: {
    id?: string
    email?: string
  }
  detail?: string
}

const membershipButtonClass = "bg-emerald-800 text-white hover:bg-emerald-700"

export function LoginForm({ className, ...props }: React.ComponentProps<"div">) {
  const router = useRouter()
  const login = useSessionStore((state) => state.login)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password || loading) return

    setError(null)
    setLoading(true)

    try {
      const response = await fetch(apiUrl("/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      })

      let data: LoginResponse = {}
      try {
        data = await response.json()
      } catch {
        data = {}
      }

      const tokens = readTokens(data)
      const userId = data.user?.id
      if (
        !response.ok ||
        !tokens ||
        typeof userId !== "string" ||
        !userId
      ) {
        setError(data.detail ?? "이메일 또는 비밀번호가 올바르지 않습니다.")
        return
      }

      let accessLevel
      try {
        accessLevel = await requestAccessLevel(tokens.accessToken)
      } catch (cause) {
        setError((cause as Error).message)
        return
      }

      login({ ...tokens, userId, accessLevel })
      router.push(homePath(accessLevel))
    } catch {
      setError("백엔드 서버에 연결할 수 없어 로그인에 실패했습니다.")
    } finally {
      setLoading(false)
    }
  }

  async function handleRedirectLogin(provider: LoginProvider) {
    setError(null)
    setLoading(true)
    try {
      await startRedirectLogin(provider)
    } catch {
      setError("로그인을 시작하지 못했습니다. 잠시 후 다시 시도해 주세요.")
      setLoading(false)
    }
  }

  return (
    <Card className={className} {...props}>
      <CardContent>
        <form onSubmit={handleSubmit}>
          <FieldGroup>
            <h1 className="text-2xl font-bold">멤버십 로그인</h1>
            <Field>
              <Button type="button" onClick={() => handleRedirectLogin("google")} disabled={loading} className={membershipButtonClass}>
                멤버십
              </Button>
              <FieldDescription className="text-center">
                멤버십 승인을 받은 Google 계정으로 로그인합니다.
              </FieldDescription>
            </Field>
            <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">이메일 로그인</FieldSeparator>
            <Field>
              <FieldLabel htmlFor="email">이메일</FieldLabel>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="멤버십 이메일"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="password">비밀번호</FieldLabel>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="비밀번호를 입력하세요"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </Field>
            {error && <FieldError>{error}</FieldError>}
            <Field>
              <Button type="submit" disabled={loading} className={membershipButtonClass}>
                {loading ? "로그인 중..." : "로그인"}
              </Button>
            </Field>
            <FieldSeparator className="*:data-[slot=field-separator-content]:bg-card">관리자 전용</FieldSeparator>
            <Field>
              <Button type="button" variant="outline" onClick={() => handleRedirectLogin("admin")} disabled={loading}>
                관리자
              </Button>
            </Field>
            <Link href="/" className="text-center text-sm underline underline-offset-4">
              홈으로
            </Link>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}

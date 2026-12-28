# 주요 결정

## 메일 발송과 메일 목록

- 문의 메일은 백엔드 `POST /send-email`에서 Resend SDK로 보낸다. 보내는 주소는 `MAIL_FROM`(기본 `kwonsee <sky@kwonsee.com>`), 받는 주소는 `MAIL_TO`(기본 `sky@kwonsee.com`)이다. `sky@kwonsee.com`은 Cloudflare Email Routing으로 관리자 Gmail에 전달된다.
- 보낸 메일은 Supabase `mails` 테이블에 기록한다. 테이블은 RLS를 켜고 정책을 두지 않아, 백엔드의 `SUPABASE_SECRET_KEY`로만 읽고 쓴다.
- 기록할 저장소 설정이 없으면 메일을 보내기 전에 503으로 실패한다. 보낸 메일이 목록에서 빠지는 일을 막기 위해서다.
- 메일 목록(`GET /mail/list`)에는 방문자 이메일과 문의 내용이 있으므로, 로그인 토큰을 Supabase에서 확인하고 `ADMIN_EMAILS`에 있는 관리자만 볼 수 있게 한다.

## 백엔드 폴더 구조

- 기능별 코드는 `backend/spokes/`(titanic, seoul, launcher, admin) 아래에 두고, 여러 기능이 함께 쓰는 코드는 `backend/shared/`에 둔다.
- import는 `backend` 폴더를 기준으로 `spokes.…`, `shared.…`로 쓴다. 서버를 `backend` 폴더에서 `main:app`으로 실행하므로 `backend.`를 앞에 붙이면 켜지지 않는다.
- 경찰서 좌표와 그 좌표로 만든 파일(`police_station.csv`, `_police_station.csv`, `merge.csv`, `seoul_map.html`)은 공개 저장소에 올리지 않는다.

## 로그인 투 트랙

- 로그인은 멤버십(Google, Supabase 토큰)과 관리자(Cloudflare Zero Trust)로 나눈다.
- 멤버십은 회원 명단 `public.users`에 이메일이 있는 계정만 로그인할 수 있다. Google 로그인을 시도하면 Supabase 인증 계정이 저절로 생기므로 인증 계정 유무로는 판단하지 않는다. 명단에 없으면 백엔드가 403으로 거절하고 토큰을 내주지 않는다. 이메일 로그인도 같은 기준이다.
- 2팀이 아닌 회원의 권한은 `basic`이다. 로그인하면 홈으로 가고 라운지와 작업장에는 들어가지 못한다.
- 비밀번호는 Supabase Auth에만 저장한다. 로그인한 회원은 누구나 `/account/password`에서 바꾼다(`POST /workspace/password`). 바꾸면 Supabase가 다른 로그인을 끊으므로, 지금 쓰는 로그인 토큰으로 바꿔야 로그인이 유지된다.
- 관리자는 Cloudflare Zero Trust의 `kwonsee-admin` 앱(SaaS, OIDC)에서 이메일로 받은 일회용 PIN으로 확인한다. 주소 앞을 막는 방식만으로는 백엔드(`kwonsee.vercel.app`)가 관리자를 알 수 없으므로 OIDC를 쓴다. 백엔드가 `CF_ACCESS_ADMIN_EMAIL`과 같은지 한 번 더 확인한 뒤 `ADMIN_EMAILS`의 첫 번째 계정으로 Supabase 세션을 만들어, 그 뒤의 권한 확인과 로그인 연장은 멤버십과 같다. 설정은 `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`, `CF_ACCESS_ISSUER`, `CF_ACCESS_ADMIN_EMAIL`에 둔다.
- `www.kwonsee.com`은 Cloudflare 프록시를 거친다. 관리자만 쓰는 화면(`/admin/game`, `/admin/persona`, `/admin/report`, `/mail`)은 Zero Trust의 `kwonsee-studio` 앱(Self-hosted)이 주소 앞에서 한 번 더 막는다. 하위 주소도 함께 막힌다. 관리자 전용 화면을 새로 만들면 이 앱에 경로를 추가한다.
- 라운지(`/admin`)는 2팀 팀원도 쓰므로 `kwonsee-studio`에 넣지 않는다.
- `kwonsee-studio`는 화면 주소만 막는다. Vercel 기본 주소로 열거나 API를 직접 부르면 거치지 않으므로, 관리자 데이터는 반드시 백엔드에서 권한을 확인한다.
- `kwonsee-admin`과 `kwonsee-studio`는 이메일 PIN 다음에 MFA(휴대폰 인증 앱 또는 보안 키)를 한 번 더 요구하고, 24시간 동안 유지한다. 두 앱이 정책 하나를 함께 쓰므로 MFA는 정책이 아니라 앱마다 켠다. 기기는 Cloudflare App Launcher의 Account에서 등록하고, 잃어버리면 대시보드의 사용자 화면에서 지운 뒤 다시 등록한다.
- Cloudflare는 PIN이 틀려도 "That account does not have access"를 보여 준다. 이 문구가 나오면 정책을 고치기 전에 가장 최근 메일의 PIN을 넣었는지부터 확인한다.
- PIN을 받는 이메일(`CF_ACCESS_ADMIN_EMAIL`)은 2팀 회원이기도 해서, 멤버십으로 로그인하면 팀원 권한만 갖는다. 그래서 이 이메일은 `ADMIN_EMAILS`에 넣지 않는다.
- `ADMIN_EMAILS`의 계정은 멤버십 로그인(Google, 이메일·비밀번호)으로 들어오지 못한다. `public.users` 명단에 넣으면 이 제한이 풀리므로 넣지 않는다.

## 라운지와 작업장

- 작업장(작업실)의 백엔드 코드는 모두 `backend/spokes/workspace/teamroom`에 둔다. API 주소는 `/workspace/...` 그대로다.
- 로그인 토큰은 브라우저 저장소에 두지 않고 화면 메모리에만 둔다(새로고침하면 다시 로그인). 창이 열려 있으면 끝나기 5분 전에 `POST /login/refresh`로 연장한다. 백엔드가 401로 거절할 때만 로그아웃하고, 연결 문제(502)면 로그인을 유지하고 다시 시도한다.
- 라운지(`/admin`)는 관리자와 2팀 팀원이 함께 본다. 직원 페이지(메일, 주소록, 페르소나)는 관리자만 들어간다. 로그인하면 관리자는 라운지로, 2팀 팀원은 작업장(`/workshop`)으로 간다.
- 팀원이 고른 이름과 캐릭터는 `public.users`의 `workshop_name`, `workshop_character`에 저장한다. 명단과 주소록의 실명(`name`)은 바꾸지 않는다. 비어 있으면 `name`과 방의 기본 캐릭터를 쓴다.
- 저장(`POST /workspace/profile`)은 로그인 토큰의 이메일로 찾은 본인 행만 바꾼다.
- 방 배정은 `workspace_service.py`의 `WORKSHOP_SEATS`에 회원 번호로 적는다. 저장소가 공개라 실명은 코드에 쓰지 않는다.
- 작업장 접속 상태와 위치는 `workshop_presence` 테이블에 저장한다. 로그인한 팀원의 화면이 `POST /workspace/presence`로 3초마다(작업장 밖이나 숨겨진 탭에서는 30초마다) 알리고, 90초 동안 소식이 없으면 나간 것으로 본다. 테이블은 RLS를 켜고 정책을 두지 않아 백엔드로만 읽고 쓴다.
- 앉을 수 있는 의자·소파는 `workshop-scene.tsx`의 `SPOTS`에 좌표로 적는다. 앉았는지는 따로 저장하지 않고 `workshop_presence`의 위치가 그 좌표와 같은지로 판단한다.
- 캐릭터 위 직책은 `public.users`의 `workshop_job_title`에 저장한다. 비어 있으면 `WORKSHOP_SEATS`의 기본 직책을 쓴다.
- 중앙 회의실 채팅은 팀원이 회의실 안에 있으면 한 명이어도 열린다. 관리자는 캐릭터가 없으므로 팀원이 한 명이라도 회의실에 있으면 열리고, 채팅창에 관리자도 본다고 표시한다. 조건은 백엔드가 `workshop_presence`의 위치로 판단하고(`is_meeting_open`), 읽기와 쓰기(`/workspace/meeting-messages`)도 같은 조건으로 막는다. 대화는 `workshop_messages` 테이블에 저장하고(`member_id`가 비어 있으면 관리자) 최근 24시간의 50개까지만 보여 준다. 회의실에 있는 팀원마다(`is_in_meeting`) 테이블 위에 종이를 그린다. 메시지는 보낸 본인만 지울 수 있고 DB에서도 바로 지운다. 읽음 표시는 사람마다 마지막으로 읽은 메시지 번호 하나만 `workshop_message_reads`에 저장하며, 채팅창을 펼친 채 탭을 보고 있을 때만 읽은 것으로 남긴다. 올린 파일은 비공개 보관함 `workshop-files`에 두고(한 개 4MB까지, Vercel 요청 한도 때문) 백엔드를 거쳐서만 내려받으며, 메시지를 지우면 파일도 지운다. 이미지 여부는 백엔드가 파일 내용으로 판단한다.

# 게임 정보 통합 웹서비스
여러 사이트에 흩어진 게임 정보를 한곳에서 확인할 수 있는
웹서비스를 개발합니다.

## 주요 기능

첫 버전에 다음 네 영역을 모두 포함합니다.

1. 출시 예정 게임
   - 게임 소개와 플랫폼별 출시 일정
   - 확정·미정 구분과 공식 발표 링크

2. 할인 및 프로모션
   - 스토어별 가격, 할인율, 종료일
   - 구매 페이지 연결

3. 게임 대회
   - 대회와 경기 일정, 진행 상태
   - 공식 중계 연결

4. 게임 산업 이슈
   - 개발 발표, 기업 동향, 정책 및 사회적 이슈
   - 핵심 내용과 원문 링크

## 이용 방식

- 일반 방문자는 로그인 없이 정보를 탐색합니다.
- 관리자는 정보를 등록하고 수정합니다.
- 정보의 출처와 최종 확인 시점을 표시합니다.

## 개발 현황

- [x] 서비스 기획
- [ ] DB 설계
- [ ] 개발 환경 구성
- [ ] DB 구축과 서버 연결
- [ ] 사용자 및 관리자 화면 구현
- [ ] 배포와 테스트

## 기술 구성

- 데이터베이스: PostgreSQL 기준으로 설계
- 프론트엔드, 서버 및 배포 환경: 추후 확정

## Steam 출시일 자동 갱신

1. 게임 프로젝트의 Supabase SQL Editor에서 `server/upcoming-game-recommendations.sql` 전체를 실행합니다.
2. Supabase 비밀 키를 서버의 `server/.env` 또는 배포 환경 변수에 `SUPABASE_RELEASE_SYNC_SECRET_KEY`로 설정합니다. 공개 키는 기존 `SUPABASE_PUBLISHABLE_KEY`에 유지합니다.
3. 서버를 재시작합니다. 서버 시작 직후와 실행 중 약 24시간마다 Steam을 조회합니다.

한국 Steam 스토어에서 정확한 날짜를 제공하는 미정 추천작의 Steam 일정만 업데이트합니다. 연도만 공개된 경우 기존 표시를 유지합니다. 갱신된 날짜는 홈페이지를 새로고침하면 표시됩니다.

## 할인·프로모션

Steam 목록을 읽는 데 필요한 패키지를 설치하려면 `server` 폴더에서
`npm.cmd install`을 실행한 후 `npm.cmd start`로 서버를 시작합니다.

홈페이지를 열거나 할인 영역의 새로고침 버튼을 누르면 최신 목록을 요청합니다.
페이지를 계속 열어 둔 경우에는 약 24시간마다 확인하며, 종료된 상품은 다음 확인 때 다른 유효한 할인으로 교체됩니다.

## 게임 뉴스

서버를 시작하면 인벤 RSS에서 최신 기사 10개를 가져오고, 실행 중에는 약 24시간마다 갱신합니다. 갱신에 실패하면 마지막으로 가져온 목록을 보여줍니다. 서버 시작 후 RSS 수집이 한 번도 성공하지 않은 경우 기존 Supabase 뉴스가 예비 목록으로 표시됩니다. 페이지를 열어둔 경우에도 약 24시간마다 목록을 다시 불러옵니다.

## 종목별 대회와 오늘 경기

관심 종목을 선택하면 해당 종목의 대회와 오늘 경기, 제공되는 방송을 볼 수 있습니다.
운영자가 등록한 대회는 `public.esports_events`의 `featured_order`로 순서를 지정합니다.
기존 순서 제한을 풀려면 Supabase SQL Editor에서 `server/esports-events.sql`을 다시 실행합니다.

로그인한 회원은 기본 종목과 직접 등록한 종목을 합쳐 관심 종목을 최대 3개 선택합니다. 회원 화면에는 선택한 종목의 일정과 방송을 보여줍니다.
직접 등록 관리에서 회원당 최대 3개를 추가·수정·삭제할 수 있습니다. 경기 일정 링크(.ics 또는 Event JSON-LD 페이지)와 YouTube 주소를 선택 입력할 수 있습니다. 등록한 종목과 현재 선택은 `game_auth.esports_preferences`에 저장합니다.
경기별 YouTube 영상을 먼저 재생합니다. 방송사가 Twitch 또는 Kick 생중계 채널을 제공하면 해당 플레이어를 사용할 수 있습니다. 그 밖의 중계는 외부 시청 링크를 표시합니다.
직접 등록 시 한국 시간 기준 경기 시작 일시를 저장합니다. 같은 이름으로 제공되는 종목의 경기 일정도 함께 표시합니다.

`server/.env` 또는 서버 배포 환경 변수에 `PANDASCORE_API_TOKEN`을 설정합니다.
서버 시작 시와 한국 시간 자정에 당일 일정을 조회해 공유합니다. 진행 중 경기 목록은 요청 시 30초 동안 공유합니다.
로그인 여부와 경기 새로고침 버튼에 관계없이 같은 캐시를 사용합니다. 무료 요청량은 각 조회가 한 페이지이면 계속 조회할 때 하루 일정 조회 1회와 실시간 조회 시간당 최대 약 120회입니다.
조회 실패와 경기 없음은 각각 안내합니다.

YouTube 영상은 처음에 음소거로 자동 재생되며, 같은 브라우저에서 영상별 음량과 음소거 상태를 복원합니다.

## 회원 로그인 설정

1. Supabase SQL Editor에서 `server/game-auth.sql`을 실행합니다. 인증 데이터는 별도 스키마 `game_auth`에 보관합니다. Supabase Data API의 노출 스키마에는 추가하지 않습니다.
2. `server/.env`에 아래 환경 변수를 설정합니다. AUTH_DATABASE_URL은 위 스키마에 접근 가능한 PostgreSQL 직접 연결 문자열입니다. Supabase Connect의 Direct connection을 사용하고 비밀번호의 특수문자는 URL 인코딩합니다. 원격 DB는 TLS를 사용합니다.
3. Google Cloud의 웹 애플리케이션 OAuth 클라이언트와 네이버 개발자센터의 웹 애플리케이션에 각각 아래 콜백 주소를 등록합니다. 네이버 서비스 URL은 `http://localhost:5173`이며 회원 이메일을 제공 항목에 포함합니다.
4. `server`에서 `npm.cmd install`, `npm.cmd start`를 실행하고 `client`에서 `npm.cmd install`, `npm.cmd run dev`를 실행합니다. 브라우저에서 `http://localhost:5173`을 엽니다. 배포 시 사이트와 /api를 동일 출처로 제공하고 URL과 콜백을 실제 HTTPS 주소로 변경합니다.

```dotenv
BETTER_AUTH_URL=http://localhost:5173
BETTER_AUTH_SECRET=<32바이트 이상의 임의 비밀값>
AUTH_DATABASE_URL=<PostgreSQL 연결 문자열>
GOOGLE_CLIENT_ID=<구글 클라이언트 ID>
GOOGLE_CLIENT_SECRET=<구글 클라이언트 시크릿>
NAVER_CLIENT_ID=<네이버 클라이언트 ID>
NAVER_CLIENT_SECRET=<네이버 클라이언트 시크릿>
```

비밀값은 로컬에서 `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`로 생성합니다.

- 구글 콜백은 `http://localhost:5173/api/auth/callback/google`입니다.
- 네이버 콜백은 `http://localhost:5173/api/auth/callback/naver`입니다.
- 자체 가입은 이메일·비밀번호·닉네임을 사용합니다. 현재 이메일 소유 확인 메일은 발송하지 않으며 동일 이메일을 근거로 다른 로그인 수단을 자동 연결하지 않습니다.
- 현재 회원은 `GET /api/auth/get-session`에서 확인합니다. 이후 개인화 API에서도 서버가 세션의 사용자 ID를 확인해야 합니다.


## 계정 복구 메일

### Gmail API (개인 도메인 없이 운영)

1. Google Cloud Console의 프로젝트에서 Gmail API를 사용 설정합니다. Google Auth Platform에서 브랜딩과 대상(개인 Gmail은 External)을 설정하고 데이터 액세스에 `https://www.googleapis.com/auth/gmail.send`를 추가합니다. Testing 단계에서는 발신 Gmail을 테스트 사용자에 추가합니다. 실제 운영에는 게시 상태와 Google의 검증 요구사항을 확인하세요. External/Testing에서 이 권한으로 받은 갱신 토큰은 일반적으로 7일 후 만료되므로 운영 상태에서 다시 승인합니다.
2. Clients에서 **데스크톱 앱** OAuth 클라이언트를 생성하고 JSON 파일을 다운로드합니다. 기존 소셜 로그인용 웹 클라이언트와 별도로 생성합니다. JSON은 다운로드 폴더에 보관합니다.
3. 내 PC의 `server` 폴더에서 아래 명령을 실행합니다. 경로와 이메일을 실제 값으로 바꾼 뒤 출력된 주소를 같은 PC의 브라우저에서 열고 발신 Gmail로 메일 보내기를 승인합니다.

   ```powershell
   node setup-gmail.js "$env:USERPROFILE\Downloads\gmail-client.json" 운영용아이디@gmail.com
   ```

4. 도구가 `server/.env` 끝에 기록한 `RECOVERY_MAIL_PROVIDER=gmail`, `GMAIL_SENDER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`을 배포 서버의 비공개 환경변수에도 설정합니다. 토큰과 JSON을 Git에 올리지 마세요. `BETTER_AUTH_URL`을 회원이 접속하는 공개 HTTPS 사이트 주소로 설정하고 서버를 재시작하거나 재배포합니다.
5. GameInfo 이메일 가입 계정에서 비밀번호 찾기를 요청하고 수신함의 링크를 확인합니다. 링크는 15분간 유효하며 비밀번호 변경 시 기존 로그인 세션을 해제합니다. 아이디 찾기는 가입 닉네임과 메일 도메인이 일치하는 계정이 하나이면 해당 메일함으로 안내합니다.

기존 Resend 설정도 지원합니다. `RECOVERY_MAIL_PROVIDER=resend`(기본값), `RESEND_API_KEY`, `RECOVERY_EMAIL_FROM`으로 설정합니다.

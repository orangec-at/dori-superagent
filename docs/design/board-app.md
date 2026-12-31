# 도리 보드 새 앱 구조 설계 (Astryx)

**상태:** 초안 v2. 엔도 검토(`~/.dori/out/endo-board-app-structure-review-1219.md`)의 막음 5개, 고칠 것 5개, 참고 4개를 반영했다(반영표는 7장). 재일 님 go 전에는 코드를 짜지 않는다.

**기준과 순서:**
- 기준 커밋은 `a425ae2`(origin/main)이다. PR #151(땜질) 코드는 쓰지 않는다.
- 순서는 ① 이 문서 → ② 셸, 문서 탭, 계약 → ③ 탭 이식 → ④ 전환과 철거다.
- ②의 기준 그림은 디도 시안 `~/.dori/out/dido-board-app-mockup-1219/`이다(6장). 폰 390, 폴드 820, PC 1440을 라이트·다크로 그렸다.

## 0. 한눈에

```mermaid
flowchart LR
  subgraph 지금 구조
    B[브라우저] -->|GET /?tab=..| S[board.ts]
    S --> H[board-*-html.ts 25개 / 약 3,100줄<br/>HTML 문자열]
    S --> R[tabReads: DORI_HOME 파일]
    B -.섬.-> W[web/ React 18: 시트, 아이디어 편집기]
  end
  subgraph 새 구조
    B2[브라우저 /app/*] --> A[web/app React 19 + Astryx<br/>SPA 번들]
    A -->|GET /api/v1/*| D[DTO 계층<br/>표시 필드만]
    A -->|POST /api/v1/*| C[SPA 쓰기 계약]
    D --> R2[기존 읽기 함수]
    C --> WR[기존 write 검증 + *Post]
    A -.시트 편집은 링크.-> OLD[기존 React 18 시트 페이지]
  end
```

**원칙:**
- 옛 화면, 옛 JSON(`/api/board`, `/api/live`), 옛 폼과 카드 응답은 한 글자도 바꾸지 않는다.
- 새 앱은 `/app`과 `/api/v1`이라는 별도 계약 위에 선다.
- 응답은 내부 객체가 아니라 DTO로 보낸다.
- 전환은 되돌릴 수 있는 순서로만 한다.

## 1. 지금 보드 전수 목록

### 1.1 탭 20개와 쓰기 진입점

주소는 `GET /?tab=<key>`이다. 탭이 없거나 알 수 없으면 `work`로 간다. 탭 키 20개는 `TAB_LABELS`와 일치한다(엔도가 diff로 확인).

| key | 이름 | 데이터 출처 | 쓰기 진입점 (이식 체크리스트) |
|---|---|---|---|
| work | 작업 | `boardState`, `threadOf` | `/request`(공통 입력창), 대화 속 결정 카드 `/decide` |
| asks | 확인 필요 | `boardState.asks` | `/decide`, 일괄 답 |
| live | 지금 | `tabLive` → `liveState` + 게이트웨이 | |
| office | 사무실 | `tabLive`(office) + 대표실 안건·아바타·열람/답함 상태(`board-office-hq.ts`) | **writer의 `/` GET에서 `markOpened`**(열람 표시), 안건 카드 `/decide` |
| timeline | 드로우하타 일정 | `readTimelines` | |
| agent | 에이전트 | `boardState` | |
| proj | 프로젝트 | `boardState` + writer용 메신저 사본 | `/backlog`(추가, 우선순위, 드롭, 결정 답) |
| chan | 채널 | `pageSources(sources, writer)` | `/chan`, 옛 별칭 `/discord` |
| mission | 미션 | `boardState` | `/request`(미션 문맥) |
| pr | PR | `boardState` | |
| backlog | 백로그 | `boardState.projects[].backlog` | `/backlog` |
| map | 연결 | `readLinks` | |
| coupas | 쿠파스 | `readCoupas` | `/coupas`(게시 표시, 되돌리기) |
| sheets | 시트 | `sheetsView`(목록 + 선택 `s`의 snapshot/rev) | `/sheets`(새로 만들기, 저장, 진단 204) |
| docs | 문서 | `docsView` + `readPins`(고정 먼저, `rev`) + `AREAS`(갈래 단추) | `/api/v1/docs/pin`(고정, 풀기; 문서 내용은 CLI `dori doc add`만) |
| ideas | 아이디어 | `readIdeas` + `openingBody` | `/ideas`(카드, 본문 자동저장) |
| plan | 계획 | `readPlan` | `/plan`(추가, 셀 순환, 행 이동, 수정, 삭제) |
| ledger | 장부 | `ledgerView` | |
| vault | 옵시디언 | `vaultView`(reader 확인) | |
| machines | 머신 | `readMachines` | |

### 1.2 URL 파라미터 (`viewOf`, `board-list-html.ts`)

| 이름 | 뜻 | 주의 |
|---|---|---|
| tab | 탭 | 없거나 모르면 `work` |
| f | 작업 필터 `all\|mine\|working` | **vault에서 `f`는 폴더라 이름이 겹친다** |
| c | 열린 대화: 레인, `lead`, `bot:*`, `standing:*` | 다른 탭과 함께 열린다 |
| m | 미션 | 유효하면 일부 탭의 상세보다 우선한다 |
| p | 탭마다 뜻이 다르다: 프로젝트(proj, docs), 태그(ideas), 주 오프셋(plan) | |
| d | 열린 항목: chan, docs, ideas, plan, ledger, office(의제) | |
| k | 프로젝트 할 일 필터 `all\|mine\|blocked\|item\|lane` | |
| by | 사무실 `machine` 보기 | |
| s | 열린 시트 | |
| proj | 확인 필요의 프로젝트 하위 탭 | |
| sent | 서버 플래시(POST 303 뒤) | |
| vault `q` / `n` / `f` | 검색어 / 노트 경로 / 폴더 | |
| 해시 | `#end`, `#mtop`, `#tasks`, `#cp-…`, 문서 목차, 사무실 `#hq`, `#team-…` | 서버에 오지 않는다. 렌더 뒤 브라우저가 위치를 맞춘다 |

### 1.3 서버 주소 (`src/board.ts`)

| 주소 | 용도 | 권한 (현행) |
|---|---|---|
| GET `/` | 모든 탭 HTML | known host. 채널·메신저 본문은 writer만(`pageSources`), vault는 reader만. CSRF 토큰과 쿼터는 writer만 |
| POST `/decide` `/request` `/chan` `/discord` `/backlog` `/coupas` `/sheets` `/ideas` `/plan` | 쓰기. 폼 → 303. `Accept: application/json`이면 카드 JSON(`wantsCard`), 시트·아이디어는 revision 응답 | writer, same-origin, Fetch Metadata, CSRF, 폼 타입, 크기 |
| GET `/api/board`, `/api/live` | 원본 JSON | **writer 전용** |
| GET `/api/version?scope=` | 버전 폴링(`boardState`, 채널 stamp, `doc:`/`docs:`만 본다) | known host |
| GET `/docs/asset`, `/docs/frame`, `/docs/oui` | 문서 그림, 격리 프레임 | known host |
| GET `/coupas/{video,image}?id=`, `/avatar/*`, `/sw.js`, 매니페스트 2개, 아이콘, `/vendor/*`, 번들 | 정적 자원과 파일 | known host |

`knownHost`(loopback, `.ts.net`, 설정 호스트)는 입구 조건일 뿐 사용자 인증이 아니다.

## 2. 새 앱 구조

### 2.1 라우팅

경로는 `/app/<묶음>/<탭>/<항목?>`이다. `/app`의 기본 화면은 '지금 → 확인 필요'다. 옛 `/`의 기본값(`work`)과 다르므로 변환 표에서 둘을 구분한다.

```mermaid
flowchart TD
  app["/app → /app/now/asks"] --> now["/app/now/:tab"]
  app --> run["/app/run/:tab"]
  app --> pile["/app/pile/:tab"]
  app --> log["/app/log/:tab"]
  log --> doc["/app/log/docs/:id?p="]
```

**라우터:** 의존성을 늘리지 않고 `history` 위에 작은 `useRoute()`를 둔다. 뒤로·앞로 이동, 해시, 한국어·콜론·폴더 경로 인코딩을 지원한다.

**옛 주소 → 새 주소 변환 함수:** 1.2 표 전체를 다룬다.
- 탭이 없거나 알 수 없으면 `work`로 간다.
- `c`, `m`이 있으면 대화나 미션을 우선한다.
- vault `f`는 폴더로 읽는다.
- 해시는 그대로 넘긴다.

**변환 픽스처 테스트:** 위 경우를 모두 넣는다. 해시는 브라우저까지 도착해 렌더된 뒤 맞는 위치로 가는지 스크린샷으로 확인한다.

**알 수 없는 대화:** 호환 URL(`/?c=모름`)은 현행처럼 lead로 대체하고, API(`/api/v1/thread/모름`)는 명시적으로 404를 준다.

### 2.2 더블 사이드바 정보 구조

재일 님이 확인했다(묶음 그대로).

| 레일 묶음 | 둘째 사이드바 탭 |
|---|---|
| 지금 | 확인 필요, 지금, 사무실, 작업 |
| 돌아가는 것 | 미션, 에이전트, PR, 프로젝트, 채널, 머신 |
| 쌓인 일 | 백로그, 계획, 아이디어, 쿠파스, 시트 |
| 기록 | 문서, 장부, 드로우하타 일정, 연결, 옵시디언 |

**폭별 배치:**
- 1024px 이상: 레일, 탭 목록, (문서·아이디어 등의) 항목 목록, 본문.
- 768~1023px(폴드 820): 레일과 본문. 탭 목록은 접힌 상태로 시작한다.
- 767px 이하(폰 390): 상단 바와 `BottomSheet`(묶음 + 그 탭 목록).

**Astryx 구성:**
- `AppShell`의 `sideNav` 슬롯에 `[레일 | SideNav(collapsible) + SideNavItem]`을 넣는다. 배포 타입 예제에 맞춰 `NavItem`이 아니라 `SideNavItem`을 쓴다.
- `SideNav.collapsible`의 기본 동작은 0px가 아니라 좁은 레일로 접히는 것이다. 레일이 둘이 되지 않게, 접히면 제목을 숨기고 아이콘 없는 항목만 남는지 시안 단계에서 확인한다.
- 390, 820, 1280, 1916 폭에서 접기, 오버레이, 포커스 복귀를 확인한다.

**알려진 위험:** Astryx 0.7.29 릴리스 노트에 따르면 Android Chrome 133에서 메뉴·팝오버의 배치가 바뀔 때 화면이 멈춘다. 재일 님 폰이 해당하면 실제 기기로 확인하고, 재현되면 그 기기용 대체 UI를 미리 정한다.

**테마:**
- Astryx 색은 `light-dark()`라서 `color-scheme`을 따른다.
- 보드의 수동 테마(`<html data-theme>`)에 맞춰 `color-scheme`을 맞추는 규칙을 앱 CSS에 둔다.
- CSS·테마·폰트·포털이 CSP 안에서 실제로 적용되는지 셸 단계에서 확인한다. CSP는 일괄 완화하지 않는다.

### 2.3 데이터 계층

#### 권한 (막음 1: 현행 동작이 기준)

| 리소스 | 새 API | 받는 사람 | 근거 |
|---|---|---|---|
| 세션 | GET `/api/v1/session` → `{canRead, canWrite, csrf?, quotas?}` | known host. `csrf`와 `quotas`는 writer만 | `/`와 같다. '로그인 여부' 같은 필드는 두지 않는다 |
| 일반 읽기 (문서, 장부, 머신, 연결, 일정, 계획, 아이디어 목록, 확인 필요·작업 요약) | 탭별 GET | **writer**(기존 `/api/board`와 같은 수준). **표시 필드 DTO만** | lead 결정. JSON 읽기는 지금보다 넓히지 않는다. reader에게 열지는 나중에 따로 판단한다 |
| 보드 원본, 지금 원본 | `/api/board`, `/api/live` | **writer 그대로** | 바꾸지 않는다. 새 API는 이 둘을 감싸지 않는다 |
| 채널 본문, 프로젝트 메신저 사본, 대화 본문 | GET `/api/v1/chan/:d`, `/proj/:p/messages`, `/thread/:c` | **writer 전용** | `pageSources(sources, writer)` |
| 옵시디언 | GET `/api/v1/vault?q=&n=&f=` | **reader 전용** | `auth.reader` |

**모든 `/api/v1` 응답이 지킬 것:**
- same-origin과 `cache-control: no-store`를 붙여 프록시도 저장하지 않게 한다.
- 권한 실패(401·403)를 받으면 앱이 메모리 캐시를 비운다.
- 프록시를 신뢰하는 배포 경계(tailscale serve, Cloudflare Access)는 지금 그대로 둔다.

**통과 기준:** 아래 조합마다 응답 상태와 '응답에 없어야 할 필드'를 함께 검사한다.
- 입구만 통과한 요청
- tailnet 허용 로그인과 비허용 기기
- writer
- 유효·무효 Access
- 허용되지 않은 호스트

#### DTO (막음 2: 내부 객체를 직렬화하지 않는다)

`boardState`(`full`, `chat`, `hub`), `threadOf`(전체 `rows`), `vaultView.ready.ix`(전 노트 미리보기, `Map`), `sheetsView.open.file.sid`, 아이디어 저장 메타데이터는 응답에 넣지 않는다. 탭마다 `src/board-api-dto.ts`에 '표시 필드만 고르는 함수'를 두고, 한 응답에 선택하지 않은 본문이나 전체 채널·노트 내용을 담지 않는다.

**문서 DTO (한 계약):**
- **md:** `{meta, html, toc, scripts}`. `html`은 현행 `renderMd`와 목차 계약 그대로 서버가 렌더한 article 조각이다(lead 결정: 서버 HTML 조각, mermaid 그대로). md 원문은 내보내지 않는다.
- **html 아티팩트와 OpenUI:** `{meta, frame: "/docs/frame/<id>/"}`. 앱은 기존 `sandbox="allow-scripts"` 프레임과 그 전용 CSP로만 띄운다. **원본 HTML을 앱 DOM에 붙이지 않는다.**
- **통과 기준:** 문서 종류별 DTO, 프레임 격리, 렌더러 출력과 링크 정책, 선택하지 않은 본문과 저장 식별자의 부재를 픽스처로 검사한다.

**API가 명시할 선택 항목과 합성 데이터 (고칠 것 3):**
- 시트: `s` 목록과 선택한 snapshot·rev를 나눈다.
- 아이디어: `p`(태그), `d`(카드와 선택 본문).
- 계획: `p`(주), `d`(프로젝트).
- 장부 `d`, 채널 `d`, vault `q/n/f`.
- 사무실: 대표실 안건, 아바타, 열람·답함 상태를 합성한다.
- 프로젝트: writer용 메신저 사본을 붙인다.
- 백로그: `boardState.projects[].backlog`의 DTO로 충분하고 별도 엔드포인트는 두지 않는다.

#### 쓰기 계약 (막음 3: 기존 응답 보존)

- 기존 POST 경로의 폼 303 응답, `wantsCard()`의 카드 JSON(`{card,row?,gone,held,note,bad,v}`), 시트·아이디어 revision 응답은 **그대로 둔다**. 같은 `Accept` 분기를 더하지 않는다.
- SPA는 **별도 경로** `POST /api/v1/<kind>`를 쓰고, 응답 형식은 `{result, ...}`로 명시한다. 인증, Origin, Fetch Metadata, CSRF, 폼 타입, 크기 검증은 기존 `write()`의 공통 경로를 그대로 탄다(검증을 함수로 빼서 두 경로가 공유한다).
- 계약에 넣을 결과값:

| result | 뜻 | 앱 동작 |
|---|---|---|
| `sent` | lead에게 전달됨 | 완료 표시 |
| `queued` | 받은편지함에 대기 | 대기 표시 |
| `held` | 도착 여부를 모름 | **재전송 금지**, 확인 안내 |
| `failed` | 아무것도 큐에 없음 | 재시도 버튼 |
| `conflict` (409) | 시트·아이디어 동시 수정, 이미 닫힌 질문 | 최신본을 다시 받고 병합 안내 |
| `diag` (204) | 시트 진단 | 화면 변화 없음 |
| `created` | 새 시트·카드 | `goto`로 목적지 경로 |

- **사무실 열람 표시:** `/` GET 안의 `markOpened`를 SPA에서는 명시적 `POST /api/v1/office/opened`(writer와 쓰기 검증)로 한다. 사전 로드, HEAD, 버전 폴링은 상태를 바꾸지 않는다. 옛 `/` 동작은 그대로 둔다.
- **통과 기준:** 같은 픽스처로 옛 폼, 옛 JS, 새 앱을 모두 검증한다. 전송 결과마다 중복 전송을 막는지 확인하고, 시트·아이디어 저장 충돌도 검증한다.

### 2.4 상태 관리 (고칠 것 4)

- **서버 데이터:** `useResource(url, rule)` 훅 하나를 둔다. 리소스마다 갱신 규칙이 다르다.

| 리소스 | 갱신 규칙 |
|---|---|
| 보드 요약, 대화, 문서 | `/api/version?scope=` 폴링 |
| 시트, 아이디어, 계획, 장부, vault | 응답의 `rev`와 TTL. 현행 폴링이 이 리소스의 변경을 보지 않기 때문이다 |
| 지금, 사무실 | 주기 갱신(현행과 같다) |

- **훅이 지킬 것:**
  - 쓰기가 성공하면 관련 키의 캐시를 무효화한다.
  - URL이 바뀌면 늦게 온 응답은 버린다(요청에 세대 번호를 붙인다).
  - 탭이 숨겨졌거나 편집 중이면 갱신을 멈춘다.
  - 메모리 캐시는 50개까지만 두고 오래된 것부터 지운다.
- **화면 상태:** URL이 유일한 원천이다. 접힘 같은 취향만 localStorage에 둔다.
- **이탈 방지:** `beforeunload`만으로는 SPA 내부 이동을 막지 못한다. 시트·아이디어가 저장되지 않은 상태면 라우터가 이동을 막고 저장할지 묻는다. 이 동작을 테스트한다.
- 전역 상태 라이브러리는 넣지 않는다.

### 2.5 빌드, 배포, React (막음 4, 고칠 것 5)

**React 경계:**
- SPA 번들(`assets/board/app/`)은 React 19, 기존 시트 페이지와 아이디어 편집기는 React 18이다. **페이지와 번들 경계로 나눈다.**
- 두 버전은 잠금 파일에 함께 고정한다. 앱은 `react19`, `react-dom19` 별칭을 쓰고, `react`, `react-dom`, `react-dom/client`, `react/jsx-runtime`을 모두 빌드 플러그인으로 연결해 한 트리에 한 세트만 들어가게 한다. 번들에 React가 중복되지 않았는지 검사한다.
- 공존 기간에 새 앱의 '시트'는 기존 전용 편집 화면(`/?tab=sheets&s=`)으로 링크한다.
- 시트를 React 19로 옮기는 것은 별도 단계(3-7)다. 다음을 모두 통과해야 옮긴다: 실제 Bun 프로덕션 split 빌드, 편집·수식·복붙, 폰 터치와 키보드, 자동·수동 저장, 409, 이탈 후 재진입, 새로고침 뒤 같은 내용. 19에서 안 되면 18 편집 페이지를 롤백 뒤에도 남긴다.
- 버전 고정: `@astryxdesign/core@0.7.29`, `@stylexjs/stylex@0.19.2`, `react@19.1.10`(앱 별칭), `react@18`(기존 그대로).

**정적 파일:**
- **셸**(`/app`과 유효한 딥링크): HTML 한 장이고 `no-store`로 매번 재검증한다.
- **자산**(`/app/<name>-<hash>.(js|css)`): 정확한 파일과 MIME으로 내보내고, 없으면 404다. **해시가 들어간 이름만 immutable**로 둔다(`main.js`, `astryx.css` 같은 고정 이름은 빌드 단계에서 해시를 붙인다). 저장소의 `build:app`은 결정적이라 출력을 매번 통째로 다시 쓴다(CI가 커밋본과 같은지 검사한다). 오래 열린 앱이 옛 청크를 받을 수 있게 하는 직전 세대 보존은 배포 쪽(서버의 자산 디렉터리)에서 하고, gzip 캐시 키에 세대를 넣는다.
- **SPA 폴백에서 뺄 것:** `/docs/asset`, `/docs/frame`, `/docs/oui`, `/coupas/{video,image}`, `/sw.js`, 매니페스트 2개, 아이콘, `/avatar/*`, `/vendor/*`.

**`astryx.css`:**
- Bun CSS 번들러가 `@property` 규칙 65개 중 64개를 떨어뜨리므로 배포본을 그대로 복사한다(해시 이름으로).
- 사전 컴파일 CSS가 있다는 것과 실제 테마가 적용된다는 것은 별개라서 셸 스크린샷으로 확인한다.

**문서 스크립트:**
- `doc-mermaid.js` 등은 `DOMContentLoaded`나 처음 한 번만 DOM을 찾는 방식이라, SPA에서 문서를 이동하면 다시 돌지 않는다.
- 그래서 `window.boardDoc.mount(el)`과 `unmount(el)` 진입점을 추가해 명시적으로 초기화하고 해제한다. 옛 화면은 지금처럼 로드 시 자동으로 실행한다.
- 인쇄, 목차, 테마 프레임 동기화도 확인한다.

**CI:** `bun run ci`만으로는 앱 빌드와 보드 회귀를 보장하지 않는다. `.github/workflows/ci.yml`에 다음을 넣는다.
- clean checkout에서 `bun run build:app`
- 번들 중복 React 검사
- 보드 HTTP 스모크(`/app`, `/api/v1/*`의 권한별 상태와 없어야 할 필드)

### 2.6 전환과 철거 순서 (막음 5: 301 금지)

```mermaid
flowchart LR
  a[1. /app opt-in<br/>옛 화면 그대로] --> b[2. 탭별 같은 동작 확인<br/>앱 자산 배포·롤백<br/>설치형 보드 확인]
  b --> c[3. 새 링크 생성기·보드/문서 매니페스트 전환<br/>옛 경로는 롤백용으로 유지]
  c --> d[4. 설정 플래그로 임시 302 + no-store<br/>레거시 진입점 유지]
  d --> e[5. 최소 2주 관찰<br/>오류·저장 실패·옛 경로 사용량]
  e --> f[6. 승인 뒤 HTML 전용 코드만 삭제]
```

- **영구 리다이렉트(301)는 쓰지 않는다.** 필요해지면 6단계 뒤에 따로 판단한다.
- 4단계 플래그를 끄면 바로 옛 화면으로 돌아가야 한다. 통과 기준: 캐시가 남은 브라우저에서도 플래그를 끈 뒤 옛 화면이 열린다.
- `docUrl`과 `dori doc add`의 링크는 3단계에서 바꾼다.
- **삭제 전에 공통 부분부터 분리한다:**
  - `doc-frame.ts`가 쓰는 `esc`(`board-thread-html.ts`)
  - 읽기·버전 코드가 쓰는 `View`(`board-list-html.ts`)
  - 기존 JSON 카드 응답이 쓰는 `board-*-html.ts` 일부(`board-inline.ts`)
- 기존 계약 테스트는 이식한 뒤에도 남긴다.

## 3. 탭별 이식 순서와 확인

착수 순서는 엔도 추천을 따른다. 권한, DTO, URL·쓰기 계약을 먼저 만든다 → 셸과 문서 → 시트 저장 호환을 일찍 확인한다 → 읽기 탭 → 쓰기·편집 → 임시 전환 → 관찰과 철거.

| 단계 | 내용 | 확인 |
|---|---|---|
| ② 계약 | `/api/v1/session`, 권한 표, DTO 함수, URL 변환 함수, 쓰기 계약의 타입, 검증 공통화 | 권한 조합 × 없어야 할 필드 테스트, URL 변환 픽스처, 옛 폼·옛 JS 응답 회귀 테스트 |
| ② 셸 | 더블 사이드바(디도 시안 기준), 문서 탭(md 조각, html 프레임) | 스크린샷 390/820/1280/1916 × 라이트/다크, 접기·오버레이·포커스 복귀, CSP 위반 0, 번들 크기와 React 중복 검사 |
| ② 시트 조기 확인 | 시트 React 19 빌드를 별도 브랜치에서만 | 2.5 시트 통과 기준. 결과는 보고만 하고 병합하지 않는다 |
| 3-1 | 장부, 머신, 연결, 일정 | DTO 테스트와 스크린샷 |
| 3-2 | 채널, 옵시디언(권한 경계를 먼저 확인) | writer·reader가 아닌 요청 → 403과 캐시 비움. 메신저는 픽스처와 테스트 수신기로 확인 |
| 3-3 | 확인 필요, 작업, 대화(`/request`, `/decide`) | held·queued·failed 결과별 중복 방지, 테스트 수신기 도착 |
| 3-4 | 미션, 에이전트, PR, 프로젝트(+할 일 `/backlog`) | 레인 수와 상태가 옛 화면과 같은지 |
| 3-5 | 지금, 사무실(열람 표시 POST) | 게이트웨이 있음·없음, GET·HEAD·폴링이 상태를 바꾸지 않는지 |
| 3-6 | 백로그, 쿠파스, 계획 | 쓰기 결과별 테스트, 옛 화면 회귀 |
| 3-7 | 아이디어, 시트(React 19 이식은 통과 기준을 만족할 때만) | 이탈 방지, 409, 새로고침 뒤 같은 내용, 폰 터치 |
| ④ | 2.6의 3~6단계 | 플래그 롤백, 2주 지표, `bun run ci`와 앱 빌드·스모크가 녹색 |

**단계마다 지키는 것:**
- PR 하나에 단계 하나만 넣는다.
- 테스트는 기존 board 테스트와 같은 크기로 만든다.
- 스크린샷 8장을 PR에 붙인다.
- 옛 화면과 옛 응답은 건드리지 않는다.
- 운영 메신저에는 보내지 않는다.

## 4. 결정 기록

| 항목 | 결정 | 출처 |
|---|---|---|
| 4묶음 배정 | 2.2 표 그대로 | 재일 님 |
| 읽기 권한 | 현행 동작 유지. 옛 JSON과 새 `/api/v1` 일반 읽기는 writer 기준 + DTO, 메신저는 writer, vault는 reader | lead 결정과 엔도 막음 1 |
| 문서 본문 | 서버 HTML 조각(md), html은 격리 프레임 | lead 결정과 엔도 막음 2 |
| React | SPA 19와 시트 18을 번들 경계로 분리. 시트 이식은 실저장·터치 검증 뒤 | lead 결정과 엔도 막음 4 |
| Astryx | `0.7.29` 정확 고정 | lead 결정 |
| 전환 | 301 금지 → opt-in → 플래그로 임시 302(no-store) → 2주 → 삭제 | lead 결정과 엔도 막음 5 |

## 5. 열린 질문

1. 4단계 302 플래그를 어디에 둘지: `board.json`의 `appDefault: true`를 추천한다.
2. Android Chrome 133 해당 여부: 재일 님 폰 기종과 브라우저 버전을 확인해야 한다.

## 6. ② 기준 그림

디도 시안: `~/.dori/out/dido-board-app-mockup-1219/`
- `phone-390x844-{light,dark}.png`: 폰. 탐색 시트가 열린 상태.
- `fold-820x1000-{light,dark}.png`: 폴드. 둘째 사이드바가 접힌 상태.
- `pc-1440x900-{light,dark}.png`: PC. 펼친 상태.

②의 셸 스크린샷은 이 그림과 나란히 놓고 비교한다.

## 7. 엔도 검토 반영표

| 검토 항목 | 반영 위치 | 반영 내용 |
|---|---|---|
| 막음 1 읽기 권한 | 1.3, 2.3 권한 | known host는 인증이 아님을 명시. 옛 JSON은 writer, 메신저는 writer, vault는 reader, 일반 읽기는 DTO. `/session` 필드 정리, no-store, 캐시 비움, 조합별 테스트 |
| 막음 2 DTO | 2.3 DTO | 내부 필드 금지 목록, 탭별 DTO 함수, 문서 한 계약(md 조각과 html 프레임), 원본 HTML을 DOM에 붙이지 않음 |
| 막음 3 쓰기 호환 | 2.3 쓰기 계약 | 303·카드·에디터 응답 보존, `/api/v1` 별도 경로, held·queued·failed·409·204·created, 검증 공통화 |
| 막음 4 React | 2.5 React 경계, 3장 | SPA 19와 시트 18 분리, 별칭과 한 세트 연결, 중복 검사, 시트 이식 통과 기준 |
| 막음 5 전환 | 2.6 | 301 금지, opt-in → 링크 전환 → 플래그 302 → 2주 → 삭제, 공통 유틸 분리 |
| 고칠 것 1 URL | 1.2, 2.1 | `sent`, vault `q/n/f`, `p`·`k`·`c`·`m`의 뜻, 해시, 우선순위, 변환 픽스처 |
| 고칠 것 2 쓰기 진입점 | 1.1, 2.3, 3장 | 사무실 `markOpened`, `/request` 공통, 프로젝트 `/backlog`, 계획·아이디어·시트·쿠파스의 세부 쓰기, `/discord` 별칭 |
| 고칠 것 3 API 선택 항목 | 2.3 | 시트 snapshot·rev, 아이디어·계획·장부·채널·vault 파라미터, 사무실 합성, 프로젝트 메신저, 백로그는 기존 DTO, `/thread` 404 |
| 고칠 것 4 폴링 | 2.4 | 리소스별 rev·TTL, 쓰기 뒤 무효화, 늦은 응답 배제, 숨김·편집 중 멈춤, 캐시 상한, 이탈 방지 테스트 |
| 고칠 것 5 정적 파일 | 2.5 | 셸 no-store, 해시 자산만 immutable, 세대 관리, 폴백 제외 목록, 문서 스크립트 mount/unmount, CI에 빌드와 스모크 |
| 참고 1 탭 diff | 1.1 | 20/20 일치를 기록 |
| 참고 2 Astryx 확인 | 2.2, 2.5 | `SideNavItem`, 접기가 0px가 아님, 폭별 확인, CSS와 테마의 실제 적용, CSP 유지 |
| 참고 3 Android Chrome 133 | 2.2, 5장 | 실기기 확인과 대체 UI |
| 참고 4 착수 순서 | 3장 | 계약 → 셸·문서 → 시트 조기 확인 → 읽기 → 쓰기 → 전환 → 철거 |

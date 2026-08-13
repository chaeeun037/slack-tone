# slack-tone

내 Slack 말투를 학습(few-shot)해서 내 톤으로 메시지를 대신 써주는 CLI.
LLM 호출은 Claude Code(`claude -p`)로 처리 — 별도 API 키 없이 구독 인증으로 동작.

프로젝트가 만들어진 과정과 튜닝 시행착오는 [JOURNEY.md](./JOURNEY.md) 참고.

## 파이프라인

```
collect → filter → extract → gen
 수집      정제     스타일 추출  생성
```

## 1. Slack 앱 만들기 (User Token 발급)

1. https://api.slack.com/apps → Create New App → Blank app
2. 앱 이름 입력, 회사 워크스페이스 선택 후 생성
3. 좌측 **OAuth & Permissions** → Scopes 섹션의 **User Token Scopes**에 아래 추가 (Bot Token Scopes 아님 주의):
   - `channels:history`, `channels:read`
   - `groups:history`, `groups:read`
   - `im:history`, `im:read`
   - `mpim:history`, `mpim:read`
4. 페이지 상단 **Install to Workspace** → 승인
5. `xoxp-` 로 시작하는 **User OAuth Token** 복사

주의: Bot Token(xoxb)이 아니라 User Token(xoxp)이어야 함. 봇 토큰은 "내가 쓴 메시지"를 내 시점으로 못 긁음.

## 2. 실행

`.env.sample`을 복사해서 토큰 저장:

```bash
cp .env.sample .env   # SLACK_USER_TOKEN=xoxp-... 채우기
```

```bash
npm run collect    # 내 메시지 수집 → data/messages.json
npm run filter     # 템플릿/사적 대화 제거 (아래 3번 참고)
npm run extract    # 스타일 가이드 + few-shot 예시 생성 → data/style-profile.md
npm run gen "내일 미팅 30분 미뤄달라고 정중하게 요청"
npm run gen -- --external "결제 실패 건 고객 안내 메시지"
```

Node 20.6+ (`--env-file` 플래그 사용) 및 Claude Code 설치 필요 (`claude` 명령이 PATH에 있어야 함). npm 의존성은 0개.

## 3. filter — 수집 데이터 정제

수집된 메시지에는 스타일 오염원이 두 종류 섞여 있음:

- **템플릿 메시지**: 공지·리포트 등 반복 발송되는 정형 문구. 반복되는 만큼 샘플링에 과대 반영되어 스타일을 왜곡함
- **사적 대화**: 친한 동료와의 잡담 톤이 업무 메시지 스타일에 섞여 들어감

`filter.js`가 두 가지를 제거함:

1. `EXCLUDE_CHANNELS` 배열에 지정한 채널의 메시지 전체 제외 — 본인 워크스페이스의 잡담/친목 채널명으로 수정해서 사용
2. 앞 40자가 동일한 메시지가 3회 이상 반복되면 템플릿으로 간주하고 전부 제외 — 진짜 관용구까지 잘리면 `REPEAT_LIMIT`을 5로 상향

원본은 최초 실행 시 `data/messages.raw.json`으로 백업되므로 기준을 바꿔 재실행할 때는 raw를 messages.json으로 복원 후 다시 돌리면 됨.

수집된 채널 분포 확인:

```bash
node -e "
const m = JSON.parse(require('fs').readFileSync('data/messages.json'));
const c = {};
m.forEach(x => c[x.channel] = (c[x.channel]||0)+1);
Object.entries(c).sort((a,b)=>b[1]-a[1]).forEach(([k,v])=>console.log(v, k));
"
```

## 4. 품질 튜닝 포인트

생성 품질이 별로일 때 원인은 세 갈래 — 순서대로 의심할 것:

1. **프로파일이 틀림** → `data/style-profile.md` 직접 수정 (그냥 마크다운임, 재수집 불필요)
2. **예시가 안 좋음** → `data/examples.json`에서 어색한 예시를 빼고 대표성 있는 메시지로 교체
3. **데이터 편향** → 채널 분포 확인 후 한 채널이 절반 이상이면 재수집 고려

기타:

- `collect.js`의 `isUseful()` 필터 조정으로 수집 품질 변경 가능 (최소 길이, 노이즈 기준 등)
- extract는 매번 다른 400개를 샘플링하므로, 첫 결과가 애매하면 한 번 더 돌려 비교
- 예시 개수를 늘리면 재현도가 올라가지만 매 생성마다 컨텍스트가 커짐

## Claude Code 슬래시 커맨드

`.claude/commands/tone.md`를 `~/.claude/commands/`에 복사하면 어느 프로젝트에서든 사용 가능:

```
/tone 내일 미팅 30분 미뤄달라고 정중하게 요청
/tone [완성된 초안 붙여넣기]   ← 말투 변환 모드
```

커맨드 파일 안의 프로젝트 경로는 본인 환경에 맞게 수정. 초안에 큰따옴표가 들어가면 인자 파싱이 깨질 수 있으니 그런 경우엔 npm run gen을 직접 사용.

## 백로그 — 상황별 프리셋

현재는 사내/외부(`--external`) 2단 분기뿐인데, 실사용 시나리오는 더 세분화됨:

| 프리셋           | 상황                       | 톤 방향                                                    |
| ---------------- | -------------------------- | ---------------------------------------------------------- |
| `--announce`     | 전사/채널 공지             | 업무 격식체, 말투 개성 최소화, 구조적(제목·구분선)         |
| `--team`         | 팀 내부 캐주얼             | 현재 기본값보다 완화 강도 낮춤 (개성 80~100%)              |
| `--vendor`       | 앱 외주사 요청             | 정중하되 요구사항이 명확한 톤, 기한·범위 명시 유도         |
| `--partner-mail` | 외부 협업사(Adrop 등) 메일 | 메일 포맷(인사말·맺음말·서명), 격식 최상, 슬랙 관용구 제거 |

구현 방향:

- `--external` 불리언 분기를 `--preset <name>` 방식으로 교체
- 프리셋 정의는 코드가 아니라 `presets.json`으로 분리 — 프리셋마다 격식 수준, 말투 적용률(완화 변환 쌍), 포맷(슬랙/메일), 추가 지시문을 선언
- 프리셋 추가가 코드 수정 없이 JSON 한 블록 추가로 끝나는 구조
- 슬래시 커맨드도 `/tone-announce`, `/tone-mail` 식으로 프리셋별 등록하거나 첫 단어로 프리셋 지정

메일 프리셋은 데이터 관점 고민이 하나 있음: 학습 데이터가 전부 슬랙이라 메일 문체(인사말, 맺음말)는 데이터에 없음. 스타일 가이드의 어휘·리듬은 유지하되 메일 골격은 지시문으로 주입하는 하이브리드가 될 것.

## 알려진 한계

- 스레드 답글은 수집 안 됨 (`conversations.history`는 채널 최상위 메시지만 반환). 스레드 위주로 대화하는 팀이면 수집량이 체감보다 적게 나옴 — 필요 시 `conversations.replies` 추가 구현
- 전체 수집 상한(3,000개)은 채널 페이지네이션 단위로만 체크되어 실제 수집량은 상한을 초과할 수 있음
- 채널 수집 순서는 Slack API가 주는 순서 그대로라 통제되지 않음 — 특정 채널 우선이 필요하면 `collect.js`의 conversations 배열을 정렬

## 주의

- 수집한 메시지에는 동료들과의 대화 맥락이 섞여 있을 수 있음. `data/` 디렉토리는 절대 커밋하지 말 것 (.gitignore 포함됨)
- 회사 워크스페이스 데이터 반출 정책이 있다면 확인하고 쓸 것

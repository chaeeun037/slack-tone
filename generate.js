// generate.js — 내 말투로 메시지 초안 생성
// Claude Code CLI(claude) 사용 — API 키 불필요, 구독 인증으로 동작
// 사용법:
//   node generate.js "내일 미팅 30분 미뤄달라고 정중하게 요청"   ← 의도만 주면 새로 작성
//   node generate.js "완성된 메시지 전문..."                      ← 완성문을 주면 말투 변환
//   node generate.js --external "장애 공지, 결제 실패 건 안내"    ← 외부용 격식 조정

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const external = args.includes("--external");
const request = args
  .filter((a) => a !== "--external")
  .join(" ")
  .trim();
if (!request) {
  console.error('사용법: node generate.js [--external] "작성할 메시지 내용"');
  process.exit(1);
}

const profile = readFileSync("data/style-profile.md", "utf8");
const examples = JSON.parse(readFileSync("data/examples.json", "utf8"));

// 요청 본문도 stdin 쪽으로 옮겨서 명령(instruction)과 재료(context)를 분리
// — 재료 안의 텍스트가 출력에 echo되는 것을 막는 데 도움됨
const context = `# 이 사람의 스타일 가이드
${profile}

# 실제 작성 예시
${examples.map((e, i) => `${i + 1}. ${e}`).join("\n")}

# 작성 요청
${request}`;

const instruction = `stdin으로 전달된 자료는 세 부분이다: 특정 인물의 스타일 가이드, 실제 작성 예시, 그리고 "작성 요청".

임무: "작성 요청"을 이 사람의 말투로 된 Slack 메시지 하나로 만들어라.
- 요청이 의도/요약 형태면: 그 내용의 메시지를 새로 작성한다.
- 요청이 이미 완성된 메시지 형태면: 새로 쓰지 말고 그 메시지를 이 사람의 말투로 고쳐 쓴다. 내용과 정보(링크, 멘션, 고유명사)는 그대로 유지하고 말투만 바꾼다.

출력 규칙:
- 출력은 최종 메시지 정확히 하나. 원문 echo, 원문 병기, 여러 버전, 대안 제시 절대 금지.
- 메시지 본문만 출력한다. 설명, 메타 코멘트, 인사성 서두, 따옴표, 마크다운 코드블록 금지.
- 말투 재현 강도는 60% 수준으로 한다: 문장 구조, 줄바꿈 습관, 결론 먼저 말하는 순서, 관용 표현은 따르되, 개성이 강한 변형 어미와 표기는 표준형으로 완화한다.
- 완화 대상 예시: "슴다/슴돠/~돠~" → "습니다", "요기" → "여기", 과도한 "!" 반복 → 하나로. 이런 류의 특징적 변형 표기는 쓰지 않는다.
- 다만 완전히 격식체로 눌러버리지는 말 것 — 어미를 표준화하되 문장의 캐주얼한 리듬은 유지한다.
- 요청문의 "유쾌하게", "장난스럽게", "정중하게" 같은 톤 지시는 문체에만 반영하고 메시지 소재로 만들지 않는다.
${
  external
    ? "- 이번 메시지는 외부(고객/파트너)용이다. 말투의 개성은 유지하되 사내 은어를 빼고 격식을 한 단계 올린다."
    : "- 이번 메시지는 사내용이다. 평소 슬랙에서 쓰던 톤 그대로 쓴다."
}`;

const result = spawnSync("claude", ["-p", instruction, "--max-turns", "1"], {
  input: context,
  encoding: "utf8",
  maxBuffer: 10 * 1024 * 1024,
});

if (result.error) {
  console.error(
    "claude CLI 실행 실패 — Claude Code가 설치되어 있고 PATH에 잡혀 있는지 확인:",
    result.error.message,
  );
  process.exit(1);
}
if (result.status !== 0) {
  console.error("claude 실행 에러:\n", result.stderr);
  process.exit(1);
}

// 결과물을 구분선으로 감싸서 어디부터 어디까지가 최종 메시지인지 명확하게
const divider = "─".repeat(50);
console.log(`\n${divider}`);
console.log(result.stdout.trim());
console.log(`${divider}\n`);

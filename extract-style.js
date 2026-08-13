// extract-style.js — 수집한 메시지에서 스타일 가이드 + few-shot 예시 뽑기
// Claude Code CLI(claude) 사용 — API 키 불필요, 구독 인증으로 동작
// 산출물: data/style-profile.md, data/examples.json

import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const messages = JSON.parse(readFileSync("data/messages.json", "utf8"));
if (messages.length < 30) {
  console.error(`메시지가 ${messages.length}개뿐이라 스타일 추출 품질이 낮을 수 있어요 (권장 100개+)`);
}

// 길이대별로 골고루 샘플링 — 짧은 답장 습관과 긴 설명 습관을 둘 다 잡기 위함
function stratifiedSample(msgs, n) {
  // 개수 3등분이 아니라 절대 길이 기준 — 분포가 짧은 쪽에 쏠려 있어서 개수로 나누면
  // 긴 메시지(상위 5%)가 어느 버킷에서도 대표로 안 뽑힌다
  const buckets = [
    msgs.filter((m) => m.text.length < 30),
    msgs.filter((m) => m.text.length >= 30 && m.text.length < 140),
    msgs.filter((m) => m.text.length >= 140),
  ];
  const per = Math.ceil(n / 3);
  const pick = (arr, k) => [...arr].sort(() => Math.random() - 0.5).slice(0, k);
  return buckets.flatMap((b) => pick(b, per)).slice(0, n);
}

const analysisSet = stratifiedSample(messages, Math.min(400, messages.length));
const examples = stratifiedSample(messages, 30).map((m) => m.text);

const instruction = `stdin으로 전달된 것은 한 사람이 회사 Slack에서 실제로 작성한 메시지들이다.
이 사람의 글쓰기 스타일을 분석해서, 다른 AI가 이 사람처럼 메시지를 쓸 수 있도록 하는 "스타일 가이드"를 마크다운으로 작성해라.

반드시 포함할 항목:
- 존댓말/반말 사용 패턴 (상황별 차이가 보이면 그것도)
- 문장 길이와 줄바꿈 습관
- 자주 쓰는 어미, 말버릇, 관용 표현 (실제 예시 인용)
- 이모지/이모티콘/ㅋㅋ 등의 사용 빈도와 위치
- 결론을 먼저 말하는지, 배경부터 설명하는지 등 구조적 습관
- 요청/거절/사과/감사를 표현하는 방식
- 피해야 할 것 (이 사람이 절대 안 쓰는 표현 스타일)

출력은 스타일 가이드 마크다운만. 다른 설명이나 서두 없이.`;

const body = analysisSet.map((m, i) => `${i + 1}. ${m.text}`).join("\n");

console.log(`${analysisSet.length}개 메시지로 스타일 분석 중... (claude -p 실행, 1~2분 걸릴 수 있음)`);

const result = spawnSync("claude", ["-p", instruction, "--max-turns", "1"], {
  input: body,
  encoding: "utf8",
  maxBuffer: 50 * 1024 * 1024,
});

if (result.error) {
  console.error("claude CLI 실행 실패 — Claude Code가 설치되어 있고 PATH에 잡혀 있는지 확인:", result.error.message);
  process.exit(1);
}
if (result.status !== 0) {
  console.error("claude 실행 에러:\n", result.stderr);
  process.exit(1);
}

const profile = result.stdout.trim();
writeFileSync("data/style-profile.md", profile);
writeFileSync("data/examples.json", JSON.stringify(examples, null, 2));
console.log("저장 완료 → data/style-profile.md, data/examples.json");
console.log("\n--- 스타일 프로파일 미리보기 ---\n");
console.log(profile.slice(0, 1500));

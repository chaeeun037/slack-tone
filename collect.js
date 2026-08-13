// collect.js — 내가 쓴 Slack 메시지를 긁어서 data/messages.json 으로 저장
// 필요 env: SLACK_USER_TOKEN (xoxp-...)

const TOKEN = process.env.SLACK_USER_TOKEN;
if (!TOKEN) {
  console.error("SLACK_USER_TOKEN 환경변수가 필요해요 (xoxp- 로 시작하는 User OAuth Token)");
  process.exit(1);
}

const API = "https://slack.com/api";

async function slack(method, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${API}/${method}?${qs}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  const json = await res.json();
  if (!json.ok) {
    // rate limit 이면 잠깐 쉬고 재시도
    if (json.error === "ratelimited") {
      const retry = Number(res.headers.get("retry-after") || 30);
      console.log(`  rate limited — ${retry}s 대기`);
      await new Promise((r) => setTimeout(r, retry * 1000));
      return slack(method, params);
    }
    throw new Error(`${method} 실패: ${json.error}`);
  }
  return json;
}

// 노이즈 필터: 너무 짧은 리액션성 메시지, 링크만 있는 메시지 등 제거
function isUseful(text) {
  const t = text.trim();
  if (t.length < 8) return false;                        // "넵", "ㅇㅋ" 류
  if (/^<https?:[^>]+>$/.test(t)) return false;          // 링크만
  if (/^<@[A-Z0-9]+>$/.test(t)) return false;            // 멘션만
  if (/^:[a-z0-9_+-]+:$/.test(t)) return false;          // 이모지만
  return true;
}

// Slack 마크업 정리 (<@U123> → @멘션, <url|label> → label)
function clean(text) {
  return text
    .replace(/<@([A-Z0-9]+)>/g, "@멘션")
    .replace(/<(https?:[^|>]+)\|([^>]+)>/g, "$2")
    .replace(/<(https?:[^>]+)>/g, "(링크)")
    .replace(/<#[A-Z0-9]+\|([^>]+)>/g, "#$1");
}

const { user_id: ME } = await slack("auth.test");
console.log(`내 user id: ${ME}`);

// 내가 속한 대화 목록 (공개/비공개 채널 + DM)
const conversations = [];
let cursor;
do {
  const page = await slack("users.conversations", {
    types: "public_channel,private_channel,im,mpim",
    limit: 200,
    ...(cursor ? { cursor } : {}),
  });
  conversations.push(...page.channels);
  cursor = page.response_metadata?.next_cursor;
} while (cursor);
console.log(`대화 ${conversations.length}개 발견`);

const messages = [];
for (const ch of conversations) {
  let chCursor;
  let count = 0;
  do {
    const page = await slack("conversations.history", {
      channel: ch.id,
      limit: 200,
      ...(chCursor ? { cursor: chCursor } : {}),
    });
    for (const m of page.messages) {
      if (m.user === ME && m.type === "message" && !m.subtype && m.text && isUseful(m.text)) {
        messages.push({ text: clean(m.text), ts: m.ts, channel: ch.name || "DM" });
        count++;
      }
    }
    chCursor = page.response_metadata?.next_cursor;
    // tier-3 API라 과하게 두드리면 막힘 — 살짝 쉬어가기
    await new Promise((r) => setTimeout(r, 1200));
  } while (chCursor && messages.length < 3000); // 전체 상한
  if (count) console.log(`#${ch.name || "DM"}: ${count}개`);
}

const { writeFileSync, mkdirSync } = await import("node:fs");
mkdirSync("data", { recursive: true });
writeFileSync("data/messages.json", JSON.stringify(messages, null, 2));
console.log(`\n총 ${messages.length}개 저장 → data/messages.json`);

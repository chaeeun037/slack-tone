// filter.js
import { readFileSync, writeFileSync } from "node:fs";

const EXCLUDE_CHANNELS = ["DM", "잡담", "친목"]; // 사적 대화 채널명
const msgs = JSON.parse(readFileSync("data/messages.json", "utf8"));

// 1. 사적 채널 제외
let filtered = msgs.filter(
  (m) => !EXCLUDE_CHANNELS.includes(m.channel) && !m.channel.startsWith("mpdm-"),
);

// 2. 템플릿 제거: 앞 40자가 동일한 메시지가 5회 이상 반복되면 전부 제외
const prefixCount = {};
for (const m of filtered) {
  const key = m.text.slice(0, 40);
  prefixCount[key] = (prefixCount[key] || 0) + 1;
}
filtered = filtered.filter((m) => prefixCount[m.text.slice(0, 40)] < 5);

console.log(`${msgs.length} → ${filtered.length}개`);
writeFileSync("data/messages.json", JSON.stringify(filtered, null, 2));

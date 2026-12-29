// email/summary/daily 4단계: 요약 결과를 노션 데이터베이스에 기록
// 사용법: node notion_load.js <email.env> <rows.json>
// rows.json: [{ "tag":"[긴급]|-", "title":"말머리 뺀 제목", "sender":"...", "company":"...|-",
//              "date":"YYYY-MM-DD", "summary":"...", "ids":["Message-ID", ...] }]
// - 기록이 끝난 메일의 Message-ID는 processed_mails.json에 추가 (다음 실행 때 제외)
// - ids만 있고 title이 없는 항목(반송 알림 등 기록 제외 메일)은 노션에 넣지 않고 처리 완료로만 표시
// - 같은 날짜·같은 제목의 행이 이미 있으면 넣지 않음
// - NOTION_TOKEN은 출력하지 않음
const fs = require("fs");
const path = require("path");
const [envPath, rowsPath] = process.argv.slice(2);
const STATE = path.join(__dirname, "..", "processed_mails.json");

const env = {};
for (const l of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const h = { Authorization: "Bearer " + env.NOTION_TOKEN, "Notion-Version": "2022-06-28", "Content-Type": "application/json" };
const rt = (s) => [{ type: "text", text: { content: String(s || "-").slice(0, 2000) } }];
const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { ids: [] };
const saveState = () => { state.updated = new Date().toISOString(); fs.writeFileSync(STATE, JSON.stringify(state, null, 2)); };

(async () => {
  const rows = JSON.parse(fs.readFileSync(rowsPath, "utf8"));
  const db = await fetch(`https://api.notion.com/v1/databases/${env.NOTION_DATABASE_ID}`, { headers: h });
  const dbj = await db.json();
  if (!db.ok) { console.log("노션 연결 실패:", db.status, dbj.code, dbj.message); process.exit(1); }
  const need = { "중요도": "select", "이름": "title", "발신자": "rich_text", "회사명": "rich_text", "날짜": "date", "내용요약": "rich_text" };
  const bad = Object.entries(need).filter(([k, t]) => !dbj.properties[k] || dbj.properties[k].type !== t).map(([k, t]) => `${k}(${t})`);
  if (bad.length) { console.log("노션 데이터베이스 구조가 다름. 없거나 유형이 다른 열:", bad.join(", ")); process.exit(1); }

  const existing = new Set();
  for (const d of [...new Set(rows.filter((r) => r.title).map((r) => r.date))]) {
    const q = await fetch(`https://api.notion.com/v1/databases/${env.NOTION_DATABASE_ID}/query`, { method: "POST", headers: h, body: JSON.stringify({ filter: { property: "날짜", date: { equals: d } }, page_size: 100 }) });
    for (const p of (await q.json()).results || []) existing.add(d + "|" + p.properties["이름"].title.map((x) => x.plain_text).join(""));
  }

  let ok = 0, skip = 0, fail = 0, excluded = 0;
  for (const r of rows) {
    if (!r.title) { state.ids.push(...(r.ids || [])); excluded++; continue; }
    if (existing.has(r.date + "|" + r.title)) { skip++; state.ids.push(...(r.ids || [])); console.log("SKIP(이미 있음):", r.title.slice(0, 40)); continue; }
    const res = await fetch("https://api.notion.com/v1/pages", { method: "POST", headers: h, body: JSON.stringify({ parent: { database_id: env.NOTION_DATABASE_ID }, properties: {
      "중요도": { select: { name: r.tag || "-" } }, "이름": { title: rt(r.title) }, "발신자": { rich_text: rt(r.sender) },
      "회사명": { rich_text: rt(r.company || "-") }, "날짜": { date: { start: r.date } }, "내용요약": { rich_text: rt(r.summary) } } }) });
    if (res.ok) { ok++; state.ids.push(...(r.ids || [])); }
    else { fail++; const e = await res.json(); console.log("FAIL:", r.title.slice(0, 40), e.code, e.message); }
    await new Promise((s) => setTimeout(s, 350));
  }
  state.ids = [...new Set(state.ids)];
  saveState();
  console.log(`결과: 노션 기록 ${ok} / 이미 있어 건너뜀 ${skip} / 기록 제외(처리 완료 표시) ${excluded} / 실패 ${fail} / 전체 ${rows.length}`);
})();

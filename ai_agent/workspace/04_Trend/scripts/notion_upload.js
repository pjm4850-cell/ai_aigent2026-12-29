// 04_Trend: data/ 정리본(.md)을 노션 트렌드 DB에 기록하고 재조회로 검증한다.
// 사용법: node notion_upload.js <정리본.md> [기록 날짜 YYYY-MM-DD] [--single]
// - --single: 섹션별로 나누지 않고 정리본 전체를 DB 항목 1건(한 줄)으로 기록
// - 정리본 형식: "## 분류 | 키워드" 섹션, 바로 아래 "> 요약" 한 줄, 이어서 "- " 불릿
// - 노션 DB 속성: 키워드(title), 날짜(date), 내용(rich_text)
// - 같은 제목이 이미 있으면 건너뜀(중복 방지). 토큰·DB ID는 출력하지 않음.
const fs = require("fs");
const path = require("path");

const args = process.argv.slice(2);
const single = args.includes("--single");
const [mdPath, dateArg] = args.filter((a) => a !== "--single");
if (!mdPath) { console.error("사용법: node notion_upload.js <정리본.md> [YYYY-MM-DD]"); process.exit(1); }
const date = dateArg || (path.basename(mdPath).match(/^\d{4}-\d{2}-\d{2}/) || [])[0];
if (!date) { console.error("기록 날짜를 알 수 없습니다. 파일명 앞에 날짜를 붙이거나 인자로 넘겨 주세요."); process.exit(1); }

const envPath = path.join(__dirname, "..", "..", "..", "config", "trend.env");
const env = {};
for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = raw.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const H = { Authorization: "Bearer " + env.NOTION_TOKEN, "Notion-Version": "2022-06-28", "Content-Type": "application/json" };
const mask = (s) => String(s).split(env.NOTION_TOKEN).join("***").split(env.NOTION_DATABASE_ID).join("***");
const api = async (p, method = "GET", body) => {
  const r = await fetch("https://api.notion.com/v1/" + p, { method, headers: H, body: body && JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(mask(`${r.status} ${j.code}: ${j.message}`));
  return j;
};

// 정리본 파싱
let sections = [];
let cur = null;
let docTitle = "";
for (const line of fs.readFileSync(mdPath, "utf8").split(/\r?\n/)) {
  const t = line.match(/^#\s+(.+)$/);
  if (t && !docTitle) { docTitle = t[1].replace(/^\d{4}-\d{2}-\d{2}\s*/, "").replace(/\s*\(.*?\)\s*$/, "").trim(); continue; }
  const h = line.match(/^##\s+(.+?)\s*\|\s*(.+)$/);
  if (h) { cur = { cat: h[1].trim(), title: `[${h[1].trim()}] ${h[2].trim()}`, summary: "", bullets: [] }; sections.push(cur); continue; }
  if (!cur) continue;
  if (line.startsWith("> ") && !cur.summary) cur.summary = line.slice(2).trim();
  else if (line.startsWith("- ")) cur.bullets.push(line.slice(2).trim());
}
// --single: 전체를 1건으로 합침 (내용 = 분류별 요약 연결, 본문 = 분류 소제목 + 불릿)
if (single) {
  sections = [{
    title: docTitle,
    summary: sections.map((s) => `[${s.cat}] ${s.summary}`).join(" / "),
    bullets: sections.flatMap((s) => [`## ${s.title}`, ...s.bullets]),
  }];
}
const rt = (t) => [{ type: "text", text: { content: t.slice(0, 2000) } }];
const block = (b) => b.startsWith("## ")
  ? { object: "block", type: "heading_3", heading_3: { rich_text: rt(b.slice(3)) } }
  : { object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rt(b) } };
const titleOf = (p) => p.properties["키워드"].title.map((t) => t.plain_text).join("");
const textOf = (p) => p.properties["내용"].rich_text.map((t) => t.plain_text).join("");

(async () => {
  const existing = (await api(`databases/${env.NOTION_DATABASE_ID}/query`, "POST", { page_size: 100 })).results;
  const source = `출처 정리본: workspace/04_Trend/data/${path.basename(mdPath)}`;
  for (const s of sections) {
    if (existing.some((p) => titleOf(p) === s.title && p.properties["날짜"].date?.start === date)) {
      console.log(`SKIP(중복) | ${s.title}`); continue;
    }
    try {
      const page = await api("pages", "POST", {
        parent: { database_id: env.NOTION_DATABASE_ID },
        properties: { "키워드": { title: rt(s.title) }, "날짜": { date: { start: date } }, "내용": { rich_text: rt(s.summary) } },
        children: [
          ...s.bullets.map(block),
          { object: "block", type: "paragraph", paragraph: { rich_text: rt(source) } },
        ],
      });
      const back = await api("pages/" + page.id);
      const blocks = (await api(`blocks/${page.id}/children?page_size=100`)).results.length;
      const ok = titleOf(back) === s.title && back.properties["날짜"].date?.start === date && textOf(back) === s.summary
        && !back.archived && blocks === s.bullets.length + 1;
      console.log(`${ok ? "SUCCESS" : "PENDING"} | ${s.title} | 본문 ${blocks}/${s.bullets.length + 1}`);
    } catch (e) {
      console.log(`FAILED | ${s.title} | ${e.message}`);
    }
  }
  const total = (await api(`databases/${env.NOTION_DATABASE_ID}/query`, "POST", { page_size: 100 })).results.length;
  console.log(`DB 전체 항목: ${total}건`);
})();

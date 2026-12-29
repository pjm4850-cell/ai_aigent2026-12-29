// email/summary/daily 1~2단계: 구글·네이버 메일 열람 및 수집 (IMAP 읽기 전용, 읽음 표시 안 함)
// 사용법: node fetch_mail.js <email.env> <출력.json> [조회일수=3]
// - 조회 기간: 실행 시점 기준 최근 N일 ~ 실행 시점
// - processed_mails.json에 기록된(이미 노션에 정리한) 메일은 제외
// - 인증정보는 출력하지 않음
const fs = require("fs");
const path = require("path");
const { ImapFlow } = require("imapflow");
const { simpleParser } = require("mailparser");

const [envPath, outPath, daysArg] = process.argv.slice(2);
const days = Number(daysArg || 3);
const STATE = path.join(__dirname, "..", "processed_mails.json");

const env = {};
for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = raw.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const processed = new Set(fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")).ids : []);

const until = new Date();
const since = new Date(until.getTime() - days * 24 * 3600 * 1000);
const kst = (d) => new Date(d.getTime() + 9 * 3600 * 1000).toISOString().replace("T", " ").slice(0, 16);
const clean = (t) => (t || "").replace(/\[?https?:\/\/\S+\]?/g, "").replace(/[ \t ]+/g, " ").replace(/\n\s*\n+/g, "\n").trim().slice(0, 4000);

const accounts = [
  ["구글", "imap.gmail.com", env.GOOGLE_EMAIL, env.GOOGLE_PASSWORD],
  ["네이버", env.NAVER_IMAP_SERVER || "imap.naver.com", env.NAVER_EMAIL, env.NAVER_PASSWORD],
];

(async () => {
  const result = { range: { since: kst(since), until: kst(until) }, mails: [], errors: [], skippedProcessed: 0 };
  for (const [name, host, user, pass] of accounts) {
    if (!user || !pass) { result.errors.push(`${name}: email.env에 계정 정보 없음`); continue; }
    const client = new ImapFlow({ host, port: 993, secure: true, auth: { user, pass }, logger: false });
    try {
      await client.connect();
      const lock = await client.getMailboxLock("INBOX", { readOnly: true });
      try {
        const uids = await client.search({ since: new Date(since.getTime() - 24 * 3600 * 1000) }, { uid: true });
        for (const uid of uids) {
          const msg = await client.fetchOne(uid, { source: true, internalDate: true }, { uid: true });
          const p = await simpleParser(msg.source);
          const date = p.date || msg.internalDate;
          if (!date || date < since || date > until) continue;
          const id = p.messageId || `${name}-${uid}-${date.toISOString()}`;
          if (processed.has(id)) { result.skippedProcessed++; continue; }
          result.mails.push({
            id, account: name, date: kst(date),
            from: p.from ? p.from.text : "없음",
            subject: p.subject || "없음",
            attachments: (p.attachments || []).filter((a) => a.contentDisposition === "attachment").map((a) => a.filename),
            body: clean(p.text || (p.html ? p.html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, "").replace(/<[^>]+>/g, " ") : "")),
          });
        }
      } finally { lock.release(); }
      await client.logout();
    } catch (e) {
      result.errors.push(`${name}: ${e.name} ${e.responseText || e.message}`);
    }
  }
  result.mails.sort((a, b) => a.date.localeCompare(b.date));
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
  console.log(`조회 기간(KST): ${result.range.since} ~ ${result.range.until}`);
  console.log(`새 메일: ${result.mails.length}건 (구글 ${result.mails.filter((m) => m.account === "구글").length} / 네이버 ${result.mails.filter((m) => m.account === "네이버").length}), 이미 정리한 메일 제외: ${result.skippedProcessed}건`);
  if (result.errors.length) console.log("오류:\n- " + result.errors.join("\n- "));
})();

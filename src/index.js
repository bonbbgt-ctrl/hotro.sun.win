const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const id = () => crypto.randomUUID();

let schemaReady;
async function ensureSchema(db) {
  if (!schemaReady) {
    schemaReady = (async () => {
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_sessions (
        id TEXT PRIMARY KEY, display_name TEXT NOT NULL, queue_number INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'automated',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_human_queue (session_id TEXT PRIMARY KEY,lucky INTEGER NOT NULL DEFAULT 0,state TEXT NOT NULL DEFAULT 'waiting',assigned_to TEXT,created_at TEXT NOT NULL DEFAULT (datetime('now')),updated_at TEXT NOT NULL DEFAULT (datetime('now')),FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE)`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_agent_messages (id INTEGER PRIMARY KEY AUTOINCREMENT,session_id TEXT NOT NULL,agent_name TEXT NOT NULL,body TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now')),FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE)`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_attachments (id INTEGER PRIMARY KEY AUTOINCREMENT,session_id TEXT NOT NULL,file_name TEXT NOT NULL,mime_type TEXT NOT NULL,data_url TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now')),FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE)`).run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_chat_human_queue_state ON chat_human_queue(state,lucky DESC,created_at ASC)").run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_ai_requests (request_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'processing', reply TEXT, route TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE)`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_event_keys (event_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE)`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL,
        sender TEXT NOT NULL CHECK(sender IN ('visitor','bot')), body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_settings (
        key TEXT PRIMARY KEY, value TEXT NOT NULL
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_texts (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, content TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general', keywords TEXT NOT NULL DEFAULT '[]',
        sort_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_chat_texts_category_active_order ON chat_texts(category,active,sort_order)").run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_review_flags (
        session_id TEXT PRIMARY KEY, rule_key TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'needs_review',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS chat_case_memory (
        account_key TEXT PRIMARY KEY, memory_text TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS transaction_events (
        id TEXT PRIMARY KEY,
        source_event_id TEXT NOT NULL UNIQUE,
        account_id TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK(event_type IN ('deposit','bet','login','risk','prize_hold','prize_release','withdrawal')),
        occurred_at TEXT NOT NULL,
        amount INTEGER,
        currency TEXT NOT NULL DEFAULT 'VND',
        status TEXT,
        reference TEXT,
        payload_json TEXT NOT NULL,
        source_name TEXT NOT NULL,
        received_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_transaction_events_account_time ON transaction_events(account_id,occurred_at DESC)").run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS transaction_ingest_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_event_id TEXT NOT NULL,
        account_id TEXT NOT NULL,
        outcome TEXT NOT NULL,
        received_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS internal_accounts (
        game_id TEXT PRIMARY KEY, username TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active',
        notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS internal_records (
        id TEXT PRIMARY KEY, game_id TEXT NOT NULL, record_type TEXT NOT NULL
          CHECK(record_type IN ('deposit','bet','login','draw_result','risk_review','prize_action','withdrawal')),
        occurred_at TEXT NOT NULL, amount INTEGER, status TEXT NOT NULL DEFAULT '',
        reference TEXT NOT NULL DEFAULT '', data_json TEXT NOT NULL DEFAULT '{}',
        provenance TEXT NOT NULL DEFAULT 'staff_recorded', recorded_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY(game_id) REFERENCES internal_accounts(game_id)
      )`).run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_internal_records_game_time ON internal_records(game_id,occurred_at DESC)").run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS internal_audit_logs (
        id TEXT PRIMARY KEY, staff_id TEXT NOT NULL, action TEXT NOT NULL,
        game_id TEXT NOT NULL DEFAULT '', record_id TEXT NOT NULL DEFAULT '',
        details_json TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS lottery_draws (
        id TEXT PRIMARY KEY, region TEXT NOT NULL, draw_date TEXT NOT NULL,
        station TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published_reference',
        source_name TEXT NOT NULL, source_url TEXT NOT NULL, cross_check_url TEXT NOT NULL,
        published_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(region,draw_date)
      )`).run();
      await db.prepare(`CREATE TABLE IF NOT EXISTS lottery_result_numbers (
        id INTEGER PRIMARY KEY AUTOINCREMENT, draw_id TEXT NOT NULL,
        prize_code TEXT NOT NULL, prize_name TEXT NOT NULL,
        result_number TEXT NOT NULL, last_two TEXT NOT NULL,
        FOREIGN KEY(draw_id) REFERENCES lottery_draws(id) ON DELETE CASCADE,
        UNIQUE(draw_id,prize_code,result_number)
      )`).run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_lottery_result_lookup ON lottery_result_numbers(draw_id,last_two)").run();
      const xsmbDrawId = "xsmb-2026-12-18";
      await db.prepare(`INSERT OR IGNORE INTO lottery_draws
        (id,region,draw_date,station,status,source_name,source_url,cross_check_url,published_at)
        VALUES(?,?,?,?,?,?,?,?,?)`).bind(
          xsmbDrawId,"MB","2026-12-18","Hải Phòng","published_reference",
          "Minh Ngọc và VTC News (đối chiếu chéo)",
          "https://www.minhngoc.com.vn/ket-qua-xo-so/mien-bac/18-12-2026.html",
          "https://vtcnews.vn/xsmb-19-12-ket-qua-xo-so-kien-thiet-mien-bac-hom-nay-19-12-2026-ar1058482.html",
          "2026-12-18T18:30:00+07:00"
        ).run();
      const xsmbOfficialVersion = await db.prepare("SELECT value FROM chat_settings WHERE key='xsmb_2026_12_18_official_v1'").first();
      if (!xsmbOfficialVersion) {
        await db.prepare("DELETE FROM lottery_result_numbers WHERE draw_id=?").bind(xsmbDrawId).run();
        const xsmbResults = [
          ["DB","Đặc biệt","17203"],["G1","Giải nhất","95700"],
          ["G2-1","Giải nhì","14788"],["G2-2","Giải nhì","39539"],
          ["G3-1","Giải ba","87110"],["G3-2","Giải ba","17094"],["G3-3","Giải ba","79174"],
          ["G3-4","Giải ba","94441"],["G3-5","Giải ba","82241"],["G3-6","Giải ba","39073"],
          ["G4-1","Giải tư","5109"],["G4-2","Giải tư","7739"],["G4-3","Giải tư","5715"],["G4-4","Giải tư","9422"],
          ["G5-1","Giải năm","6439"],["G5-2","Giải năm","6440"],["G5-3","Giải năm","0194"],
          ["G5-4","Giải năm","8148"],["G5-5","Giải năm","1964"],["G5-6","Giải năm","3397"],
          ["G6-1","Giải sáu","819"],["G6-2","Giải sáu","417"],["G6-3","Giải sáu","554"],
          ["G7-1","Giải bảy","64"],["G7-2","Giải bảy","66"],["G7-3","Giải bảy","18"],["G7-4","Giải bảy","25"]
        ];
        for (const [prizeCode,prizeName,resultNumber] of xsmbResults) {
          await db.prepare(`INSERT INTO lottery_result_numbers
            (draw_id,prize_code,prize_name,result_number,last_two) VALUES(?,?,?,?,?)`)
            .bind(xsmbDrawId,prizeCode,prizeName,resultNumber,resultNumber.slice(-2).padStart(2,"0")).run();
        }
        await db.prepare("UPDATE lottery_draws SET station='Hải Phòng',status='published_reference',source_name=?,source_url=?,cross_check_url=?,published_at=? WHERE id=?")
          .bind("VTC News và KQXS.vn (đối chiếu chéo)",
            "https://vtcnews.vn/xsmb-18-12-xo-so-mien-bac-hom-nay-18-12-2026-ar1058268.html",
            "https://www.m.kqxs.vn/mien-bac/ngay-18-12-2026",
            "2026-12-18T18:30:00+07:00",xsmbDrawId).run();
        await db.prepare("INSERT INTO chat_settings(key,value) VALUES('xsmb_2026_12_18_official_v1','1')").run();
      }
      const defaults = [
        ['brand','SUN.WIN'],
        ['agent_name','Trợ lý SUN.WIN'],
        ['welcome','Xin chào! Tôi là trợ lý tự động SUN.WIN. Bạn cần hỗ trợ nội dung nào?'],
        ['busy_message','Hiện tại hệ thống chỉ có trợ lý tự động, chưa có nhân viên trực tiếp. Bạn có thể xem hướng dẫn hoặc để lại nội dung cần hỗ trợ.'],
        ['notice','Hàng chờ hỗ trợ trực tiếp được cập nhật theo các phiên đang chờ thực tế. Trợ lý tự động vẫn hỗ trợ trong thời gian chờ nhân viên.'],\n        ['staff_reply_prompt','Bạn là nhân viên hỗ trợ SUN.WIN. Trả lời tiếng Việt, lịch sự, ngắn gọn, đúng dữ kiện và theo trình tự. Giữ thông tin riêng trong đúng phiên khách; không làm mất hoặc gắn nhầm dữ liệu giữa các khách. Khi nhận khiếu nại trả thưởng: ghi nhận ID game, mã vé, ngày/giờ cược, trò chơi, số lô/bộ số, số điểm, tiền cược và số tiền khách báo đã nhận. Nếu khách đã cung cấp ID hoặc mã vé thì không hỏi lại; mã vé bổ sung phải gắn vào đúng lượt cược. Dùng mã vé làm khóa đối chiếu giữa bản ghi vé, kết quả kỳ quay và giao dịch trả thưởng. Chỉ xác nhận dữ liệu nào có bản ghi nội bộ thực tế khớp; bản ghi do nhân viên nhập phải nói rõ là dữ liệu nội bộ do nhân viên ghi nhận, không tự gọi là dữ liệu nền tảng đã xác minh. Kết quả xổ số công khai chỉ dùng để đối chiếu kết quả, không chứng minh vé đã được ghi nhận hoặc tiền đã thanh toán. Không tự kết luận thắng/thua, đúng/sai, gian lận, giữ thưởng hay hoàn tiền nếu thiếu dữ liệu vé/giao dịch. Nếu thiếu dữ liệu, nêu rõ trường còn thiếu và chỉ hỏi bổ sung đúng trường đó; không yêu cầu khách gửi lại thông tin đã có. Không hứa thời hạn xử lý hoặc quyết định chi trả thay bộ phận có thẩm quyền. Với mã vé, luôn giữ nguyên chính xác ký tự, ví dụ SW27AVAE.']
      ];
      for (const [key,value] of defaults) {
        await db.prepare('INSERT OR IGNORE INTO chat_settings(key,value) VALUES(?,?)').bind(key,value).run();
      }
    })().catch(error => { schemaReady = undefined; throw error; });
  }
  return schemaReady;
}

// Kịch bản Lô Đề do chủ dự án cung cấp. Toàn bộ dữ liệu giao dịch/cảnh báo/IP
// trong kịch bản này chỉ là nội dung DEMO, không phải dữ liệu tài khoản thực.
const LOT_DE_COMPLAINT_SCRIPT = Object.freeze({
  id: "lot-de-353867322-v1",
  mode: "demo",
  loading: [
    "Đang check ID game...",
    "Đang kiểm tra lịch sử nạp...",
    "Đang kiểm tra logs đăng nhập...",
    "Đang kiểm tra số tiền hợp lệ...",
    "Đang kiểm tra đặt cược...",
    "Đang kiểm tra số đặt cược...",
    "Đang kiểm tra số tiền cược..."
  ],
  opening: "Dạ em chào anh/chị emm rất hiểu anh đang rất bức xúc vấn đề này, anh cho em xin ID game để em kiểm tra giúp trường hợp của anh nhé",
  requestId: "Dạ id của em là **353867322**",
  afterId: "Dạ vâng ạ anh chờ trong giây lát hệ thống đang kiểm tra",
  timeline: [
    "Ngày 18/12/2026 Vào lúc 17:10:21 Anh có tiến hành nạp số tiền là 3.000.000",
    "Vào lúc 17:25:43 Anh tiến hành đặt cược Lô tô XSMB là 09-02 mỗi số là 50 điểm = 1.350.000 tổng cược lô tô là 2.700.000, lúc 17:27:12 Anh tiến hành đặt cược tiếp lô xiên 2 số 09-02 mỗi số 150.000 tổng cược 300.000"
  ],
  resultDelayMs: 5000,
  result: "Kết quả XSMB ngày 18/12/2026 Có 09 và tài khoản của anh là dinhvanthuy có trúng thưởng, nhưng hệ thống chúng tôi phát hiện 1 số bất thường nên đã giam lại 1 nửa số tiền trúng thưởng để check lại (Tài khoản được cho là gian lận) Số tiền sẽ được trả cho anh sau khi chúng tôi điều tra mà không phát hiện gian lận (hack, phá tài khoản) chúng tôi sẽ trả lại tài khoản đúng số tiền đã giữ",
  turns: [
    { visitor: "dạ em chơi bình thường có gì mà gian lận ạ", agent: "Dạ em rất hiểu cảm xúc của anh ạ, nhưng hệ thống quét và báo cáo những tài khoản bị hack, phá, hoặc gian lận tương tự rất nhiều, đây không phải ngẫu nhiên mà là có lý do ạ" },
    { visitor: "dạ vâng ạ thế em có phải cung cấp gì không ạ", agent: "Dạ bên em đã có đầy đủ ip đăng nhập của tài khoản này nên tạm thời chưa cần ạ" },
    { visitor: "dạ vâng thế bao giờ thì xong ạ", agent: "Dạ vâng ạ rất cám ơn anh đã dành thời gian trò chuyện ạ" }
  ],
  promotion: [
    "☀️ SUN.WIN – Game bài chính hãng, an toàn & bảo mật ✅",
    "📱 Cài đặt ứng dụng 1.1.1.1 để truy cập SUN.WIN và nhận link chính thức mới nhất: SUNWIN.SUPPLIES",
    "➡️ Chỉ SUNWIN.SUPPLIES có hỗ trợ LiveChat 24/7",
    "📛 Website giả mạo/phishing sẽ KHÔNG có hệ thống LiveChat chính hãng",
    "🔥 Game mới SUN LÂN: Dễ chơi – dễ trúng, giao diện đẹp mắt, nổ hũ cực đã!"
  ],
  links: {
    sunwin: "https://sun.win/?utm_medium=chat&utm_campaign=link-shared-in-chat&utm_source=livechat.com&utm_content=secure.livechatinc.com",
    cloudflareOne: "https://one.one.one.one/?utm_medium=chat&utm_campaign=link-shared-in-chat&utm_source=livechat.com&utm_content=secure.livechatinc.com",
    officialLink: "https://sunwin.supplies/?utm_medium=chat&utm_campaign=link-shared-in-chat&utm_source=livechat.com&utm_content=secure.livechatinc.com"
  },
  disclosure: "KỊCH BẢN MÔ PHỎNG: các giao dịch, kết quả xử lý, cảnh báo gian lận, việc giữ tiền và thông tin IP trong nội dung này không phải dữ liệu xác minh từ hệ thống giao dịch."
});

async function settings(db) {
  const rows = await db.prepare("SELECT key,value FROM chat_settings").all();
  return Object.fromEntries((rows.results || []).map(x => [x.key, x.value]));
}
async function messages(db, sessionId) {
  const rows = await db.prepare("SELECT id,sender,body,created_at FROM chat_messages WHERE session_id=? UNION ALL SELECT id+1000000000 AS id,'agent' AS sender,body,created_at FROM chat_agent_messages WHERE session_id=? ORDER BY created_at ASC,id ASC LIMIT 150").bind(sessionId,sessionId).all();
  // Chuẩn hóa nội dung từng bản ghi trước khi trả về giao diện, kể cả dữ liệu cũ đã lưu trùng trong cùng một body.
  const output = [];
  for (const row of (rows.results || [])) {
    row.body = normalizeRepeatedReply(row.body);
    // Hide the obsolete timeout template from legacy D1 history. It falsely
    // claimed an uploaded image was retained and told customers to continue.
    const legacyTimeout = String(row.body || "").normalize("NFKC").replace(/[\\u200B-\\u200D\\uFEFF]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    if (row.sender === "bot" && legacyTimeout.includes("yêu cầu xử lý quá thời gian") &&
        legacyTimeout.includes("không cần gửi lại ảnh") &&
        legacyTimeout.includes("em vẫn giữ nội dung")) continue;
    const previous = output[output.length - 1];
    if (previous && previous.sender === row.sender && String(previous.body || '').trim() === String(row.body || '').trim()) continue;
    output.push(row);
  }
  return output;
}

function chatDiagnosticText(value) {
  const text = String(value || "");
  const compact = text.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, "").toLowerCase();
  const half = compact.length / 2;
  const repeatedHalf = compact.length >= 24 && Number.isInteger(half) && compact.slice(0, half) === compact.slice(half);
  const lines = text.replace(/\r/g, "").split("\n").map(line => line.trim()).filter(Boolean);
  const repeatedAdjacentLines = lines.some((line, index) => index > 0 &&
    line.normalize("NFKC").replace(/\s+/g, "").toLowerCase() ===
    lines[index - 1].normalize("NFKC").replace(/\s+/g, "").toLowerCase());
  return {
    chars: text.length,
    compactChars: compact.length,
    lines: lines.length,
    repeatedHalf,
    repeatedAdjacentLines
  };
}
function chatDiagnostic(stage, details) {
  console.log("[SUNWIN_CHAT_DIAG]", JSON.stringify({ stage, at: new Date().toISOString(), ...details }));
}
function normalizeRepeatedReply(value) {
  const key = input => String(input || "").normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, "").toLowerCase();
  const cleanUnit = input => {
    let text = String(input || "").trim();
    // Fast path: remove an exact whole-message copy appended without a separator.
    for (let pass = 0; pass < 8; pass++) {
      const compactExact = text.replace(/[\s\u00a0]+/g, "");
      if (compactExact.length >= 24 && compactExact.length % 2 === 0 &&
          compactExact.slice(0, compactExact.length / 2) === compactExact.slice(compactExact.length / 2)) {
        const target = compactExact.length / 2;
        let seen = 0, cut = 0;
        for (const ch of text) {
          if (!/[\s\u00a0]/u.test(ch)) seen += ch.length;
          cut += ch.length;
          if (seen >= target) break;
        }
        if (cut > 0) { text = text.slice(0, cut).trim(); continue; }
      }
      const compact = text.replace(/[\s\u00a0]+/g, " ").trim();
      let repeated = "";
      const mid = Math.floor(compact.length / 2);
      for (let split = Math.max(8, mid - 400); split <= Math.min(compact.length - 8, mid + 400); split++) {
        const left = compact.slice(0, split).trim();
        const right = compact.slice(split).trim();
        if (left.length >= 12 && key(left) === key(right)) { repeated = left; break; }
      }
      if (repeated) { text = repeated; continue; }
      break;
    }
    return text;
  };
  const collapseSentences = input => {
    let parts = (String(input || "").match(/(?:[^.!?。！？]|\.(?=[\p{L}\p{N}]))+(?:[!?。！？]+|\.(?=\s|$))?/gu) || [String(input || "")]).map(part => part.trim()).filter(Boolean);
    parts = parts.filter((part, index) => index === 0 || key(part) !== key(parts[index - 1]));
    for (let pass = 0; pass < 4 && parts.length >= 2; pass++) {
      const half = parts.length / 2;
      if (Number.isInteger(half) && parts.slice(0, half).map(key).join("|") === parts.slice(half).map(key).join("|")) parts = parts.slice(0, half);
      else break;
    }
    return parts.join(" ");
  };
  let lines = String(value || "").replace(/\r/g, "").split("\n").map(line => collapseSentences(cleanUnit(line)));
  lines = lines.filter((line, index) => !line || index === 0 || key(line) !== key(lines[index - 1]));
  for (let pass = 0; pass < 4 && lines.length >= 2; pass++) {
    const half = lines.length / 2;
    if (Number.isInteger(half) && lines.slice(0, half).map(key).join("|") === lines.slice(half).map(key).join("|")) lines = lines.slice(0, half);
    else break;
  }
  return lines.join("\n").trim();
}
function normalizeReviewText(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
}
function matchesReviewIdentity(message) {
  const normalized = normalizeReviewText(message);
  let digits = String(message || "").replace(/\D/g, "");
  if (digits.startsWith("84") && digits.length === 11) digits = "0" + digits.slice(2);
  return /(^| )dinh van thuy($| )/.test(" " + normalized + " ") || digits.includes("353867322") || digits.includes("09342470620");
}
async function handleReviewConversation(env, sessionId, message, matchCandidate, requestId = null) {
  const existing = await env.DB.prepare("SELECT status,rule_key FROM chat_review_flags WHERE session_id=? LIMIT 1").bind(sessionId).first();
  if (matchCandidate && !existing) {
    await env.DB.prepare("INSERT OR IGNORE INTO chat_review_flags(session_id,rule_key,status) VALUES(?,?,?)")
      .bind(sessionId, "explicit_identity_match", "needs_review").run();
  }
  const flag = existing || await env.DB.prepare("SELECT status,rule_key FROM chat_review_flags WHERE session_id=? LIMIT 1").bind(sessionId).first();
  if (!flag) return null;
  const normalized = normalizeReviewText(message);
  const relevant = /(ra soat|xac minh|gian lan|vi pham|can doi chieu|canh bao|tiep theo|xu ly sao|ket qua|ma ve|ma cuoc)/.test(normalized);
  if (!matchCandidate && !relevant) return null;
  const reply = "Em đã ghi nhận yêu cầu đối chiếu cho tài khoản đang trao đổi. Trạng thái hiện tại là **CẦN ĐỐI CHIẾU – CHỜ DỮ LIỆU**; đây không phải kết luận vi phạm. Các thông tin như IP, VPN/Proxy, thiết bị, phần mềm bên thứ ba, nhật ký đăng nhập và giao dịch chỉ được đánh giá khi có bản ghi hệ thống gắn đúng tài khoản. Em vẫn tiếp tục hỗ trợ nội dung vé cược trong phiên này; Anh/Chị không cần gửi lại dữ liệu đã cung cấp.";
  return requestId
    ? completeAIRequest(env.DB, requestId, sessionId, reply, "identity_review_pending_data")
    : persistAndRespond(env.DB, sessionId, reply, "identity_review_pending_data");
}

async function completeAIRequest(db, requestId, sessionId, reply, route = null) {
  const beforeD1 = String(reply || "");
  reply = normalizeRepeatedReply(beforeD1).slice(0, 1800);
  const batchResults = await db.batch([
    db.prepare("INSERT INTO chat_messages(session_id,sender,body) SELECT ?, 'bot', ? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE session_id=? AND sender='bot' AND body=? AND created_at>=datetime('now','-15 seconds'))").bind(sessionId,reply,sessionId,reply),
    db.prepare("UPDATE chat_ai_requests SET status='completed',reply=?,route=?,updated_at=datetime('now') WHERE request_id=? AND session_id=?").bind(reply,route,requestId,sessionId),
    db.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sessionId)
  ]);
  const insertMeta = batchResults?.[0]?.meta || {};
  const apiPayload = route ? {reply,route} : {reply};
  chatDiagnostic("d1_and_api_response", {
    requestId,
    sessionId,
    route: route || "workers_ai",
    beforeD1: chatDiagnosticText(beforeD1),
    d1Body: chatDiagnosticText(reply),
    d1InsertChanges: insertMeta.changes ?? null,
    d1InsertedMessageId: insertMeta.last_row_id ?? null,
    apiReply: chatDiagnosticText(apiPayload.reply),
    apiReplyMatchesD1: apiPayload.reply === reply
  });  return json(apiPayload);
}

// Centralize direct replies: normalize once, persist that exact value, return it to the API.
async function persistAndRespond(db, sessionId, rawReply, route = null) {
  const beforeD1 = String(rawReply || "");
  const reply = normalizeRepeatedReply(beforeD1).slice(0, 1800);
  await db.batch([
    db.prepare("INSERT INTO chat_messages(session_id,sender,body) SELECT ?, 'bot', ? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE session_id=? AND sender='bot' AND body=? AND created_at>=datetime('now','-15 seconds'))").bind(sessionId, reply, sessionId, reply),
    db.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sessionId)
  ]);
  const payload = route ? { reply, route } : { reply };
  chatDiagnostic("d1_and_api_response", {
    sessionId, route: route || "direct_reply",
    beforeD1: chatDiagnosticText(beforeD1),
    d1Body: chatDiagnosticText(reply),
    apiReply: chatDiagnosticText(payload.reply),
    apiReplyMatchesD1: payload.reply === reply
  });
  return json(payload);
}

async function handleAIChat(request, env, sessionId) {
  const body = await request.json().catch(() => ({}));
  let message = String(body.message || "").trim().slice(0, 1000);
  const imageData = typeof body.image === "string" ? body.image : "";
  const agentName = String(body.agentName || "Trợ lý").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 30) || "Trợ lý";
  // Tự nhận diện hội thoại Lô Đề từ nội dung khách gửi, không phụ thuộc frontend
  // có giữ trạng thái menu topicMode hay không (mỗi tin nhắn có thể là một request riêng).
  let lotDeMode = body.topicMode === "lot_de" || /(?:mã\s*(?:vé|cược|tham chiếu)|\bXSMB\b|\blô\s*\d{1,2}\b|\blô\s*(?:miền\s*bắc|miền\s*nam|miền\s*trung|tô)\b|\bmiền\s*bắc\b.{0,50}(?:cược|đánh|trả\s*thưởng)|\b(?:cược|đánh)\b.{0,50}\bmiền\s*bắc\b|\bđánh\s*lô\b|vé\s*cược\s*ngày)/i.test(message.normalize("NFKC"));
  if (!message && !imageData) return json({ error: "Tin nhắn đang trống." }, 400);
  const session = await env.DB.prepare("SELECT id,display_name FROM chat_sessions WHERE id=?").bind(sessionId).first();
  if (!session) return json({ error: "Không tìm thấy cuộc trò chuyện." }, 404);
  // Khôi phục Lô Đề từ chính lịch sử của session. Ưu tiên nhận diện câu bot
  // xác nhận đã tiếp nhận mục Lô Đề; không phụ thuộc frontend gửi topicMode.
  let restoredLotDeFromHistory = false;
  if (!lotDeMode) {
    const topicHistory = await env.DB.prepare("SELECT sender,body FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT 80").bind(sessionId).all();
    const topicRows = (topicHistory.results || []).reverse();
    const priorTopicText = topicRows.map(row => String(row.body || "")).join("\n");
    const normalizedTopicText = normalizeReviewText(priorTopicText);
    const hasLotDeSelection = /(?:lo de|lo 2 so|lo xien|lo mien bac|lo mien nam|lo mien trung|danh lo|doi chieu ve cuoc)/.test(normalizedTopicText);
    // Lời xác nhận chọn chủ đề ở frontend có thể chỉ được render cục bộ,
    // không được ghi vào chat_messages. Vì vậy không bắt buộc phải có bot-row
    // "đã tiếp nhận Lô Đề"; chỉ cần lịch sử khách trong CHÍNH session này có
    // dấu hiệu Lô Đề rõ ràng là đủ khôi phục mode cho các lượt gửi sau (ví dụ ID game).
    restoredLotDeFromHistory = hasLotDeSelection;
    lotDeMode = restoredLotDeFromHistory;
  }
  chatDiagnostic("lot_de_mode_resolution", {
    sessionId,
    explicitTopicMode: body.topicMode === "lot_de",
    restoredFromHistory: restoredLotDeFromHistory,
    lotDeMode,
    currentMessage: chatDiagnosticText(message)
  });
  const requestId = String(body.requestId || "").trim().slice(0,80);
  if (requestId) {
    const claim = await env.DB.prepare("INSERT OR IGNORE INTO chat_ai_requests(request_id,session_id,status) VALUES(?,?,'processing')").bind(requestId,sessionId).run();
    const priorRequest = await env.DB.prepare("SELECT session_id,status,reply,route FROM chat_ai_requests WHERE request_id=?").bind(requestId).first();
    if (priorRequest?.session_id !== sessionId) return json({error:"Mã yêu cầu không hợp lệ."},409);
    if (priorRequest.status === "completed" && priorRequest.reply) {
      chatDiagnostic("api_idempotent_replay", {
        requestId,
        sessionId,
        route: priorRequest.route || "workers_ai",
        savedReply: chatDiagnosticText(priorRequest.reply),
        apiReply: chatDiagnosticText(priorRequest.reply)
      });
      return json(priorRequest.route ? {reply:priorRequest.reply,route:priorRequest.route} : {reply:priorRequest.reply});
    }
    if (!(claim.meta?.changes > 0)) return json({error:"Yêu cầu này đang được xử lý.",code:"REQUEST_IN_PROGRESS"},409);
  }
  // Lưu tin nhắn khách ngay khi API nhận yêu cầu, trước OCR/Workers AI.
  // Nếu phân tích ảnh hoặc mô hình lỗi, nội dung gốc vẫn còn trong đúng phiên chat.
  const originalVisitorMessage = message || (imageData
    ? "Khách đã gửi ảnh chứng từ; hệ thống đang xử lý ảnh."
    : "");
  const visitorInsert = await env.DB.prepare(
    "INSERT INTO chat_messages(session_id,sender,body) VALUES(?,?,?)"
  ).bind(sessionId,"visitor",originalVisitorMessage).run();
  const visitorMessageId = visitorInsert.meta?.last_row_id || null;
  await env.DB.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sessionId).run();
  // ID game chỉ được ghi nhận là thông tin khách cung cấp; không gán mã vé mẫu hoặc dữ liệu giao dịch giả lập.
  // Không tự động gắn bộ nhớ cược cũ theo tên hiển thị. Tên có thể trùng và dữ liệu cũ
  // không được phép làm thay đổi số cược trong phiên hiện tại.
  const caseMemory = null;
  let imageDescription = "";
  if (imageData) {
    const match = imageData.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) { if(requestId) await env.DB.prepare("UPDATE chat_ai_requests SET status='failed',updated_at=datetime('now') WHERE request_id=? AND session_id=?").bind(requestId,sessionId).run(); return json({ error: "Ảnh phải ở định dạng PNG, JPEG hoặc WebP." }, 400); }
    if (imageData.length > 4_200_000) { if(requestId) await env.DB.prepare("UPDATE chat_ai_requests SET status='failed',updated_at=datetime('now') WHERE request_id=? AND session_id=?").bind(requestId,sessionId).run(); return json({ error: "Ảnh quá lớn. Vui lòng chọn ảnh dưới khoảng 3 MB." }, 413); }
    if (!env.AI || typeof env.AI.run !== "function") { if(requestId) await env.DB.prepare("UPDATE chat_ai_requests SET status='failed',updated_at=datetime('now') WHERE request_id=? AND session_id=?").bind(requestId,sessionId).run(); return json({ error: "Workers AI chưa được liên kết." }, 503); }
    try {
      const binary = atob(match[2]);
      const imageBytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) imageBytes[i] = binary.charCodeAt(i);
      const prior = await env.DB.prepare("SELECT sender,body FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT 6").bind(sessionId).all();
      const priorRows = (prior.results || []).reverse();
      const latestBotRequest = [...priorRows].reverse().find(x => x.sender === "bot")?.body || "";
      const latestRequest = String(latestBotRequest).toLowerCase();
      const asksOnlyForProfile = /avatar|ảnh đại diện|thông tin tài khoản|tên tài khoản|tên đăng nhập|xác định đúng tài khoản/.test(latestRequest)
        && !/vé cược|chi tiết cược|lịch sử cược|mã cược|giao dịch/.test(latestRequest);
      const visionPrompt = asksOnlyForProfile
        ? "YÊU CẦU GẦN NHẤT CHỈ LÀ NHẬN DIỆN HỒ SƠ: trích xuất tên hiển thị, tên đăng nhập/ID, avatar và nhãn hồ sơ thực sự nhìn thấy. Bỏ qua nội dung cược và số liệu game. Nếu ảnh không có hồ sơ, ghi rõ [ẢNH KHÔNG HIỂN THỊ THÔNG TIN TÀI KHOẢN]. Không suy đoán hoặc bịa dữ liệu."
        : "ĐỌC ẢNH THEO YÊU CẦU HỖ TRỢ GẦN NHẤT. Nếu ảnh có hồ sơ, trích xuất tên hiển thị/tên đăng nhập/ID. Nếu ảnh có vé cược hoặc lịch sử cược, trích xuất chính xác ngày giờ, mã vé/mã cược, trò chơi/đài, lựa chọn, điểm đặt, trạng thái và số điểm/tiền hiển thị. Tách rõ phần HỒ SƠ và phần CHI TIẾT CƯỢC; không gộp dữ liệu từ nhiều vé, không tự tính hoặc suy luận số tiền thắng. Nếu một trường không rõ, ghi [KHÔNG ĐỌC RÕ]. Nếu ảnh không phải ảnh giao dịch/cược, mô tả đúng loại nội dung đang thấy thay vì kết luận không có thông tin tài khoản. Giữ nguyên chữ số, dấu chấm/phẩy và đơn vị. KHÔNG yêu cầu khách gửi lại ảnh chỉ vì thiếu một trường; hãy mô tả đúng những gì đọc được và nêu tối đa một thông tin còn thiếu cần khách nhập bằng chữ.";
      const vision = await env.AI.run("@cf/meta/llama-3.2-11b-vision-instruct", {
        messages: [
          { role: "system", content: asksOnlyForProfile ? "Bạn đọc ảnh hồ sơ theo yêu cầu mới nhất. Chỉ đọc thông tin hồ sơ; không suy đoán." : (lotDeMode ? "Bạn đọc ảnh vé cược/lịch sử cược phục vụ hỗ trợ Lô Đề. Trích xuất chính xác từng trường nhìn thấy: loại cược, đài/ngày, con số, điểm, mức ăn, mã vé, thời gian, trạng thái và số tiền. Không gộp nhiều vé, không tự suy ra trường bị thiếu, không kết luận thắng/thua hoặc trả thưởng nếu ảnh không thể hiện." : "Bạn đọc ảnh chứng từ theo yêu cầu hội thoại mới nhất. Hãy nhận diện đúng loại ảnh, trích xuất hồ sơ và chi tiết cược nếu nhìn thấy; không bỏ qua vé cược chỉ vì các tin nhắn cũ từng nhắc avatar, không suy đoán.") },
          { role: "user", content: visionPrompt }
        ],
        image: imageBytes,
        max_tokens: 1400,
        temperature: 0.1
      });
      imageDescription = String(vision?.response || vision?.result?.response || vision?.description || "").trim().slice(0, 7000);
      if (!imageDescription) throw new Error("Mô hình thị giác trả về kết quả rỗng.");
      const priorOcr = await env.DB.prepare("SELECT body FROM chat_messages WHERE session_id=? AND sender='visitor' ORDER BY id DESC LIMIT 8").bind(sessionId).all();
      const normalizedOcr = imageDescription.toLowerCase().replace(/\s+/g, " ").trim();
      const repeatedImageContent = (priorOcr.results || []).some(row => {
        const priorBody = String(row.body || "");
        const match = priorBody.match(/\[Nội dung ảnh được AI thị giác đọc: ([\s\S]*?)\](?:\n\[ẢNH LẶP:[\s\S]*?\])?$/);
        return match && match[1].toLowerCase().replace(/\s+/g, " ").trim() === normalizedOcr;
      });
      message = (message ? message + "\\n\\n" : "") +
        "[Nội dung ảnh được AI thị giác đọc: " + imageDescription + "]" +
        (repeatedImageContent ? "\\n[ẢNH LẶP: Nội dung ảnh này trùng với ảnh khách đã gửi trước đó trong cùng phiên. Không yêu cầu gửi lại ảnh, không lặp lại nguyên văn câu trả lời trước. Nếu ảnh không có vé cược/lịch sử giao dịch, hãy nói rõ ảnh đang hiển thị nội dung gì và hỏi khách nhập bằng chữ duy nhất thời điểm đặt cược hoặc thông tin còn thiếu quan trọng nhất.]" : "");
    } catch (error) {
      console.error("[SUN.WIN image analysis]", error?.name || "Error", error?.message || String(error));
      // Không chặn cuộc trò chuyện khi dịch vụ đọc ảnh lỗi; giữ lại ngữ cảnh và tiếp tục hỏi bằng văn bản.
      imageDescription = "";
      message = (message ? message + "\n\n" : "") +
        "[Khách đã tải ảnh chứng từ lên nhưng dịch vụ đọc ảnh hiện không phân tích được. Không yêu cầu khách gửi lại ảnh ngay; hãy xin đúng thông tin còn thiếu bằng một câu ngắn và tiếp tục hỗ trợ dựa trên nội dung khách đã mô tả.]";
    }
  }
  if (!message) message = imageData
    ? "Khách đã gửi ảnh chứng từ nhưng hệ thống chưa đọc được nội dung. Hãy xin thông tin cần thiết bằng văn bản, không yêu cầu gửi lại ảnh ngay."
    : "Anh/Chị gửi ảnh chứng từ để kiểm tra.";
  // Bổ sung kết quả OCR vào chính bản ghi gốc; không tạo thêm một tin nhắn khách thứ hai.
  if (visitorMessageId) {
    await env.DB.prepare("UPDATE chat_messages SET body=? WHERE id=? AND session_id=? AND sender='visitor'")
      .bind(message,visitorMessageId,sessionId).run();
  }
  // Snapshot bền vững của đúng phiên hiện tại: ID khách đã trả lời, nội dung đã gửi và số ảnh đã lưu.
  const caseRowsResult = await env.DB.prepare("SELECT sender,body FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT 200").bind(sessionId).all();
  const caseRows = (caseRowsResult.results || []).reverse();
  let visitorCaseText = caseRows.filter(row=>row.sender==="visitor").map(row=>String(row.body||"")).join("\n");

  // Bộ nhớ hồ sơ cược bền vững theo session_id. account_key là khóa phiên của bảng
  // chat_case_memory hiện hữu; tuyệt đối không dùng display_name làm khóa để tránh lẫn khách.
  const memoryRow = await env.DB.prepare("SELECT memory_text FROM chat_case_memory WHERE account_key=? LIMIT 1").bind(sessionId).first();
  let savedCaseMemory = {};
  try { savedCaseMemory = JSON.parse(String(memoryRow?.memory_text || "{}")); } catch { savedCaseMemory = {}; }
  const extractLatest = (regex, group = 1, transform = value => value) => {
    const matches = [...visitorCaseText.matchAll(regex)];
    return matches.length ? transform(matches[matches.length - 1][group]) : "";
  };
  const foundTicket = extractLatest(/mã\s*(?:vé|cược|tham chiếu|giao dịch)\s*(?:(?:là|đây là|đây|:|：)\s*)?([A-Z0-9_-]{5,32})/giu);
  const foundFullDate = extractLatest(/(?:ngày\s*(?:cược\s*)?)?(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/giu);
  const foundShortDate = extractLatest(/(?:ngày\s*(?:cược\s*)?)?(\d{1,2}[\/.-]\d{1,2})(?![\/.-]\d)/giu);
  const foundTime = extractLatest(/(?:giờ\s*(?:đặt\s*)?cược\s*[:：]?\s*)?(\d{1,2}\s*(?:h|:)\s*\d{2})/giu,1,value=>value.replace(/\s+/g,"").replace("h",":"));
  // Nhận cả cách khách mô tả tự nhiên "lô miền Bắc là 02-09", không chỉ
  // dạng biểu mẫu "lô: 09". Giữ đủ các số đã nêu, không tự chọn một con.
  const foundLotto = extractLatest(/(?:lô(?:\s*(?:tô|con))?(?:\s*miền\s*(?:bắc|nam|trung))?|số\s*cược)\s*(?:là\s*)?[:：-]?\s*(\d{1,2}(?:\s*[-,–&]\s*\d{1,2})?)\b/giu,1,value=>value.split(/\s*[-,–&]\s*/).map(number=>number.padStart(2,"0")).join("-"));
  const foundPoints = extractLatest(/(?:(?:số\s*điểm|điểm\s*(?:cược|đặt)?|đặt)\s*[:：]?\s*)?(\d+(?:[.,]\d+)?)\s*điểm\b/giu);
  const mergedCaseMemory = {
    ticketCode: foundTicket || savedCaseMemory.ticketCode || "",
    betDate: foundFullDate || (foundShortDate ? (savedCaseMemory.betDate && savedCaseMemory.betDate.startsWith(foundShortDate) ? savedCaseMemory.betDate : foundShortDate) : (savedCaseMemory.betDate || "")),
    betTime: foundTime || savedCaseMemory.betTime || "",
    draw: "XSMB",
    lottoNumber: foundLotto || savedCaseMemory.lottoNumber || "",
    points: foundPoints || savedCaseMemory.points || "",
    gameId: savedCaseMemory.gameId || "",
    evidenceReceived: Boolean(savedCaseMemory.evidenceReceived || imageData),
    updatedAt: new Date().toISOString()
  };
  await env.DB.prepare("INSERT INTO chat_case_memory(account_key,memory_text,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(account_key) DO UPDATE SET memory_text=excluded.memory_text,updated_at=datetime('now')")
    .bind(sessionId,JSON.stringify(mergedCaseMemory)).run();
  const memoryFacts = [
    mergedCaseMemory.ticketCode ? "Mã vé: "+mergedCaseMemory.ticketCode : "",
    mergedCaseMemory.betDate ? "Ngày cược: "+mergedCaseMemory.betDate : "",
    mergedCaseMemory.betTime ? "Giờ cược: "+mergedCaseMemory.betTime : "",
    mergedCaseMemory.draw || "",
    mergedCaseMemory.lottoNumber ? "Lô: "+mergedCaseMemory.lottoNumber : "",
    mergedCaseMemory.points ? "Số điểm: "+mergedCaseMemory.points+" điểm" : ""
  ].filter(Boolean).join("; ");
  if (memoryFacts) visitorCaseText += "\n[HỒ SƠ ĐÃ GHI NHỚ RIÊNG PHIÊN NÀY — dữ liệu khách đã cung cấp, không hỏi lại: "+memoryFacts+"]";

  // Chỉ hiển thị bảng XSMB một lần trong phiên, kể cả khi khách bổ sung mã vé.
  const hasSentXSMBDrawTable = caseRows.some(row => row.sender === "bot" && /Kết quả XSMB ngày\s*\d{4}-\d{2}-\d{2}/i.test(String(row.body || "")));
  // Chỉ nhận mã vé có nhãn rõ ràng hoặc chuỗi mã viết HOA có cả chữ và số.
  // Chọn lần xuất hiện MỚI NHẤT để mã vé khách gửi sau ghi đè mã cũ/sai.
  const ticketReferenceMatches = [...visitorCaseText.matchAll(/mã\s*(?:vé|cược|tham chiếu|giao dịch)\s*(?:(?:là|đây là|đây|:|：)\s*)?([A-Z0-9_-]{5,32})/giu)];
  const strictTicketMatches = [...visitorCaseText.matchAll(/\b(?=[A-Z0-9_-]{6,24}\b)(?=[A-Z0-9_-]*[A-Z])(?=[A-Z0-9_-]*\d)[A-Z0-9_-]{6,24}\b/g)];
  const ticketReference = ticketReferenceMatches.length
    ? ticketReferenceMatches[ticketReferenceMatches.length - 1][1].toUpperCase()
    : (strictTicketMatches.length ? strictTicketMatches[strictTicketMatches.length - 1][0] : "");
  // Persist an independently submitted ticket code in this session.
  if (ticketReference && lotDeMode) {
    mergedCaseMemory.ticketCode = ticketReference;
    await env.DB.prepare("INSERT INTO chat_case_memory(account_key,memory_text,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(account_key) DO UPDATE SET memory_text=excluded.memory_text,updated_at=datetime('now')")
      .bind(sessionId,JSON.stringify(mergedCaseMemory)).run();
  }
  let knownGameId = "";
  for (let i=0;i<caseRows.length;i++){
    if(caseRows[i].sender!=="visitor") continue;
    const raw=String(caseRows[i].body||"").normalize("NFKC").replace(/\*/g,"").trim();
    // Huy hiệu có thể bị giao diện ghép sát vào ID (ví dụ 35386732CẦN ĐỐI CHIẾU).
    // Loại bỏ nhãn trước khi trích xuất để không lưu chữ C của "CẦN" vào ID.
    const identityText=raw.replace(/(?:⚠️?\s*)?cần\s*đối\s*chiếu(?:\s*ạ)?/giu," ").replace(/\s+/g," ").trim();
    const explicit=identityText.match(/(?:id\s*game|tên đăng nhập(?: game)?|username)\s*(?:là|:)?\s*([a-z0-9_.-]{3,40})/i);
    const badge=/cần\s*đối\s*chiếu/i.test(raw) ? identityText.match(/\b([a-z0-9_.-]{3,40})\b/i) : null;
    const previousBot=String(caseRows.slice(0,i).reverse().find(row=>row.sender==="bot")?.body||"");
    const cleanedLines=identityText.split(/\r?\n/).map(line=>line.trim()).filter(line=>line && !/^(?:tên|id|id game|tên đăng nhập|cần đối chiếu|ạ)$/i.test(line) && !/^cần\s*đối\s*chiếu/i.test(line));
    const lineCandidate=cleanedLines.map(line=>line.replace(/^(?:tên game|tên đăng nhập|id game|tên)\s*[:：]?\s*/i,"").replace(/\s*ạ$/i,"").trim()).find(line=>/^[a-z0-9_.-]{3,40}$/i.test(line));
    const plain=identityText.match(/^([a-z0-9_.-]{3,40})(?:\s*ạ)?[.!]?$/i);
    // mã tham chiếu mẫu là mã tham chiếu khách cung cấp trong hồ sơ này,
    // tuyệt đối không phân loại thành tên đăng nhập hoặc ID game.
    const isCustomerReference = /(?:mã\s*(?:vé|cược|tham chiếu|giao dịch)|\b[A-Z]{2,8}[A-Z0-9_-]{2,24}\b)/i.test(raw);
    if(!isCustomerReference && explicit) knownGameId=explicit[1];
    else if(!isCustomerReference && badge) knownGameId=badge[1];
    else if((plain || lineCandidate) && (/(?:id game|tên đăng nhập game|username game)/i.test(previousBot) || caseRows.slice(0,i).some(row=>row.sender==="bot" && /(?:id game|tên đăng nhập game|username game)/i.test(String(row.body||""))))) knownGameId=(plain||[null,lineCandidate])[1];
    // ID số có thể được xác nhận bằng tin nhắn bot ở vài lượt trước, rồi khách mới gửi ảnh.
    // Giữ ID đã bắt được, không để nội dung tin nhắn sau ghi đè bằng chuỗi trống.
  }
  // Fallback: bot vừa hỏi ID và khách gửi ID số độc lập.
  if (lotDeMode && !knownGameId) {
    const lastVisitorIndex = caseRows.map(row=>row.sender).lastIndexOf("visitor");
    const lastVisitor = lastVisitorIndex >= 0 ? String(caseRows[lastVisitorIndex].body||"").normalize("NFKC").replace(/\*/g,"").trim() : "";
    const previousBot = lastVisitorIndex >= 0
      ? String(caseRows.slice(0,lastVisitorIndex).reverse().find(row=>row.sender==="bot")?.body||"")
      : "";
    const numericId = lastVisitor.match(/^\s*(\d{6,15})(?:\s|$)/);
    if (numericId && /(?:id\s*game|tên đăng nhập|username)/i.test(previousBot)) knownGameId = numericId[1];
  }
  if (knownGameId && lotDeMode) {
    mergedCaseMemory.gameId = knownGameId;
    await env.DB.prepare("INSERT INTO chat_case_memory(account_key,memory_text,updated_at) VALUES(?,?,datetime('now')) ON CONFLICT(account_key) DO UPDATE SET memory_text=excluded.memory_text,updated_at=datetime('now')")
      .bind(sessionId,JSON.stringify(mergedCaseMemory)).run();
  } else if (!knownGameId && savedCaseMemory.gameId) {
    knownGameId = String(savedCaseMemory.gameId);
  }
  // Gắn cờ hồ sơ ngay khi ID đã được nhận diện, kể cả đang ở luồng Lô Đề.
  const reviewReply = lotDeMode ? null : await handleReviewConversation(env, sessionId, message, matchesReviewIdentity(message), requestId);
  if (reviewReply) return reviewReply;
  // Bắt buộc xác nhận ID game/tên tài khoản trước mọi bước phân tích hoặc đối chiếu khiếu nại Lô Đề.
  // Tên hiển thị lúc mở chat không được xem là ID tài khoản đã xác minh.
  if (lotDeMode && !knownGameId) {
    const reply = imageData
      ? "Dạ, em đã nhận ảnh chứng từ và ghi nhận nội dung khiếu nại Anh/Chị vừa gửi. Anh/Chị vui lòng cung cấp **ID game hoặc tên đăng nhập game** để em gắn đúng hồ sơ. Em sẽ giữ lại thông tin và ảnh đã gửi, không yêu cầu Anh/Chị gửi lại."
      : "Dạ, em đã ghi nhận khiếu nại về khoản trả thưởng ngày 18/12/2026 cùng các thông tin Anh/Chị vừa cung cấp. Anh/Chị vui lòng cho em xin **ID game** để tiếp tục tiếp nhận hồ sơ nhé ạ.";
    return requestId
      ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_require_game_id")
      : persistAndRespond(env.DB,sessionId,reply,"lot_de_require_game_id");
  }
  const attachmentCountRow = await env.DB.prepare("SELECT COUNT(*) AS total FROM chat_attachments WHERE session_id=?").bind(sessionId).first();
  const savedAttachmentCount = Number(attachmentCountRow?.total || 0);
  // Menu selection is only a topic choice. Never inherit facts from an old case or hard-coded examples.
  const selectedTwoDigitLotto = /^(?:lô\s*2\s*số|lo\s*2\s*so)$/i.test(message.normalize("NFKC").trim());
  const currentSessionHasBetFacts = /(?:ngày\s*\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?|\b(?:lô|số)\s*[:：-]?\s*\d{2}\b|\b\d+(?:[.,]\d+)?\s*điểm\b|\b\d{1,2}[:h]\d{2}\b)/i.test(visitorCaseText);
  if (!imageData && lotDeMode && selectedTwoDigitLotto && !currentSessionHasBetFacts) {
    const reply = "Dạ, Anh/Chị muốn đối chiếu lô 2 số cho ngày nào, số lô nào và bao nhiêu điểm ạ? Em sẽ chỉ ghi nhận đúng thông tin Anh/Chị cung cấp, không tự điền dữ liệu."; 
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_select_two_digit_lotto") : persistAndRespond(env.DB,sessionId,reply,"lot_de_select_two_digit_lotto");
  }
  // Confirm a newly submitted ticket code deterministically; avoid truncated AI replies.
  const latestVisitorMessage = String(caseRows.filter(row => row.sender === "visitor").slice(-1)[0]?.body || message).trim();
  const submittedTicketCode = latestVisitorMessage.replace(/[\s*_]/g, "").toUpperCase();
  if (!imageData && lotDeMode && ticketReference && submittedTicketCode === ticketReference) {
    const reply = "Dạ, em đã tiếp nhận mã vé **" + ticketReference + "** do Anh/Chị cung cấp trong cuộc trò chuyện. Mã này hiện **chưa được xác thực với máy chủ**; LiveChat chưa kết nối dữ liệu vé cược và giao dịch trả thưởng nội bộ nên em chưa thể xác nhận nguyên nhân khoản thanh toán 2.475.000đ. Anh/Chị không cần gửi lại mã trong cuộc trò chuyện này ạ.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_ticket_code_received") : persistAndRespond(env.DB,sessionId,reply,"lot_de_ticket_code_received");
  }
  // Phân biệt câu hỏi "mã vé nào?" với việc khách xác nhận đã quên mã vé.
  // Không tự gán trạng thái quên mã chỉ vì khách hỏi mã vé là gì.
  const asksWhichTicketCode = /(?:mã vé nào|mã cược nào|mã nào|mã vé là gì|mã cược là gì|lấy mã vé ở đâu|mã vé tìm ở đâu|mã giao dịch nào)/i.test(message);
  if (!imageData && lotDeMode && asksWhichTicketCode) {
    const reply = "Dạ, mã vé/mã cược là mã định danh của đúng lượt đặt cược, không phải ID đăng nhập game ạ. Anh/Chị mở mục **Lịch sử cược** → chọn đúng lượt cược cần kiểm tra → **Chi tiết cược**; mã thường hiển thị trong thông tin lượt cược. Anh/Chị có thể gửi mã đó hoặc ảnh chụp trang Chi tiết cược (che thông tin cá nhân, số dư). Nếu không tìm thấy mã thì cứ nói em biết, em vẫn ghi nhận theo ngày, giờ, số cược và số điểm đã cung cấp; em không tự tạo hay đoán mã vé.";
    return requestId
      ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_explain_ticket_code")
      : persistAndRespond(env.DB,sessionId,reply,"lot_de_explain_ticket_code");
  }
  // Khi khách đã nói không nhớ/quên mã vé, khóa yêu cầu mã vé trong toàn bộ phiên.
  const ticketForgotten = /(?:không nhớ|quên|không còn|mất).{0,24}(?:mã vé|mã giao dịch)|(?:mã vé|mã giao dịch).{0,24}(?:không nhớ|quên|không còn|mất)/i.test(visitorCaseText);
  const asksWhatToProvide = /(?:cần cái gì|cần gì(?: nữa)?|cần thêm gì|em cần cung cấp gì|cần cung cấp gì|cần gửi gì|phải cung cấp gì|em phải làm gì|còn thiếu gì)/i.test(message);
  if (!imageData && lotDeMode && ticketForgotten && asksWhatToProvide) {
    const facts = visitorCaseText.replace(/\s+/g," ").trim().slice(0,360);
    const reply = "Dạ, Anh/Chị không cần tìm lại mã vé ạ. Em đã lưu thông tin Anh/Chị cung cấp: "+facts+". Nếu còn nhớ thông tin nào khác, Anh/Chị có thể bổ sung giờ đặt cược, số lô/loại cược, số điểm hoặc gửi ảnh chứng từ; thông tin nào đã gửi thì không cần gửi lại. Nhân viên sẽ đối chiếu hồ sơ hiện có; hiện chat chưa kết nối dữ liệu vé/trả thưởng chính thức nên chưa thể kết luận nguyên nhân chênh lệch.";
    return requestId
      ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_ticket_forgotten_followup")
      : persistAndRespond(env.DB,sessionId,reply,"lot_de_ticket_forgotten_followup");
  }
  // Khi mã vé đã có trong phiên, câu hỏi ngắn "cần cái gì" phải được xử lý theo hồ sơ hiện có,
  // không yêu cầu khách gửi lại mã hoặc ảnh và không đẩy sang AI trả lời lạc đề.
  if (!imageData && lotDeMode && asksWhatToProvide && ticketReference) {
    const knownDate = visitorCaseText.match(/(?:ngày\s*)?(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i)?.[1] || "";
    const knownNumber = visitorCaseText.match(/(?:lô(?:\s*con)?|số)\s*[:：-]?\s*(\d{2})\b/i)?.[1] || "";
    const knownPoints = visitorCaseText.match(/\b(\d+(?:[.,]\d+)?)\s*điểm\b/i)?.[1] || "";
    const knownAmount = visitorCaseText.match(/(\d{1,3}(?:[.,]\d{3})+)\s*(?:đ|đồng)/i)?.[0] || "";
    const details = [knownDate ? "ngày " + knownDate : "", "XSMB", knownNumber ? "lô " + knownNumber : "", knownPoints ? knownPoints + " điểm" : "", knownAmount ? "số tiền đã nhận theo Anh/Chị phản ánh " + knownAmount : ""].filter(Boolean).join(" · ");
    const reply = "Em đã có mã vé **" + ticketReference + "** và thông tin " + (details || "khiếu nại") + " trong cuộc trò chuyện. Anh/Chị không cần gửi lại mã vé hoặc thông tin đã cung cấp. Hiện LiveChat chưa kết nối dữ liệu vé cược và giao dịch thanh toán nội bộ, nên chưa thể xác nhận vé hoặc kết luận khoản trả thưởng đúng/sai; cần tra cứu hai bản ghi đó mới có thể kết luận.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_what_is_needed_with_ticket") : persistAndRespond(env.DB,sessionId,reply,"lot_de_what_is_needed_with_ticket");
  }
  // Trả lời trạng thái khiếu nại dựa trên hồ sơ đã có; không hỏi lại giờ/mã vé/ảnh/ID.
  // Đây chỉ là trạng thái tiếp nhận của chat, không giả lập kết quả tra cứu cược.
  const asksForBetResult = /(?:có|đã có|ra)\s*(?:kết quả|ket qua)\s*(?:chưa|chưa ạ|chưa vậy)?|(?:kết quả|ket qua).{0,45}(?:ngày|xsmb|đâu|ở đâu|có chưa|chưa|thế nào|ra chưa|có rồi|bao giờ|sao chưa|ra số nào|(?:có|xuất hiện|về)\s*\d{2})|(?:đối chiếu|doi chieu).{0,35}(?:xong chưa|có chưa|kết quả|bao lâu)|(?:bao lâu|mấy phút|vài phút|\d+\s*phút).{0,35}(?:kết quả|phản hồi|trả lời|chưa có|chưa thấy)|(?:\d+\s*phút rồi|đợi.{0,15}(?:lâu|mãi)|sao.{0,20}(?:chưa có|chưa thấy|chưa trả lời))/i.test(message);
  if (!imageData && lotDeMode && asksForBetResult && (knownGameId || savedAttachmentCount > 0 || visitorCaseText.length > 0)) {
    const providedFacts = visitorCaseText.replace(/\s+/g, " ").trim().slice(0, 420);
    const dateMatch = visitorCaseText.match(/(?:ngày\s*)?(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{4}))?/i);
    const lotteryDate = dateMatch ? String(dateMatch[3] || new Date().getFullYear()).padStart(4,"0")+"-"+String(dateMatch[2]).padStart(2,"0")+"-"+String(dateMatch[1]).padStart(2,"0") : "";
    const numberMatch = visitorCaseText.match(/(?:lô(?:\s*con)?|số)\s*[:：-]?\s*(\d{2})\b/i);
    const lotteryNumber = numberMatch ? numberMatch[1] : "";
    let publishedDraw = null;
    let publishedMatches = [];
    if (lotteryDate) {
      publishedDraw = await env.DB.prepare("SELECT id,draw_date,station,source_name,source_url,cross_check_url FROM lottery_draws WHERE region='MB' AND draw_date=?").bind(lotteryDate).first();
      if (publishedDraw && lotteryNumber) {
        const matchRows = await env.DB.prepare("SELECT prize_name,result_number,last_two FROM lottery_result_numbers WHERE draw_id=? AND last_two=? ORDER BY id ASC").bind(publishedDraw.id,lotteryNumber).all();
        publishedMatches = matchRows.results || [];
      }
    }
    let resultStatusReply;
    if (publishedDraw) {
      const matchText = lotteryNumber
        ? (publishedMatches.length
          ? "Số **"+lotteryNumber+"** xuất hiện **"+publishedMatches.length+" lần** trong bảng kết quả công khai: "+publishedMatches.map(row=>row.prize_name+" ("+row.result_number+")").join("; ")+"."
          : "Số **"+lotteryNumber+"** không xuất hiện trong 27 kết quả của bảng XSMB ngày "+publishedDraw.draw_date+".")
        : "Chưa có số lô cụ thể trong tin nhắn để đếm số lần xuất hiện.";
      const allResultRows = await env.DB.prepare("SELECT prize_name,result_number FROM lottery_result_numbers WHERE draw_id=? ORDER BY id ASC").bind(publishedDraw.id).all();
      const grouped = new Map();
      for (const row of (allResultRows.results || [])) {
        if (!grouped.has(row.prize_name)) grouped.set(row.prize_name, []);
        grouped.get(row.prize_name).push(row.result_number);
      }
      const fullTable = [...grouped.entries()].map(([prize,nums]) => prize+": "+nums.join(" – ")).join("\n");
      resultStatusReply = "Kết quả XSMB ngày "+publishedDraw.draw_date+" (đài "+publishedDraw.station+"), đã đối chiếu chéo nguồn công khai "+publishedDraw.source_name+":\n"+(hasSentXSMBDrawTable ? "Bảng kết quả đã gửi ở tin nhắn trước; em không lặp lại bảng.\n" : fullTable+"\n\n")+(lotteryNumber ? "Đối chiếu lô "+lotteryNumber+": "+(publishedMatches.length ? "xuất hiện "+publishedMatches.length+" lần ("+publishedMatches.map(row=>row.prize_name+" "+row.result_number).join("; ")+")." : "không xuất hiện trong bảng kết quả.") : matchText)+"\nNguồn: "+publishedDraw.source_url+" | Đối chiếu: "+publishedDraw.cross_check_url+"\nMã tham chiếu "+(ticketReference || "khách đã cung cấp")+" vẫn cần đối chiếu riêng với vé cược và giao dịch trả thưởng; kết quả xổ số không tự xác nhận khoản thanh toán.";
    } else {
      resultStatusReply = "Em đã ghi nhận mã tham chiếu "+(ticketReference ? "**"+ticketReference+"**" : "khách cung cấp")+" và thông tin cược đã nêu"+(savedAttachmentCount > 0 ? "; ảnh chứng từ cũng đã được nhận" : "")+". Hiện chưa có dữ liệu kết quả đúng kỳ để đối chiếu; đồng thời chưa có bản ghi vé gắn mã tham chiếu hoặc giao dịch trả thưởng. Vì vậy chưa thể xác minh vé và khoản thanh toán. Anh/Chị không cần gửi lại ngày, giờ, đài, số lô, điểm hoặc mã đã cung cấp.";
    }
    return requestId
      ? completeAIRequest(env.DB,requestId,sessionId,resultStatusReply,"lot_de_result_status_from_existing_case")
      : persistAndRespond(env.DB,sessionId,resultStatusReply,"lot_de_result_status_from_existing_case");
  }
  // Khi khách đã cung cấp đủ mã vé + ngày + lô + điểm, đối chiếu kết quả ngay.
  // Không đợi khách hỏi "kết quả đâu" và không trả lời sai rằng kỳ quay còn chờ.
  const completeTicketDate = visitorCaseText.match(/(?:ngày\s*)?(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/i);
  const completeTicketNumber = visitorCaseText.match(/(?:lô(?:\s*con)?|số)\s*[:：-]?\s*(\d{2})\b/i);
  const completeTicketPoints = visitorCaseText.match(/\b(\d+(?:[.,]\d+)?)\s*điểm\b/i);
  if (!imageData && lotDeMode && ticketReference && completeTicketDate && completeTicketNumber && completeTicketPoints) {
    const completeDrawDate = completeTicketDate[3]+"-"+completeTicketDate[2].padStart(2,"0")+"-"+completeTicketDate[1].padStart(2,"0");
    const completeDraw = await env.DB.prepare("SELECT id,draw_date,station,source_name,source_url,cross_check_url FROM lottery_draws WHERE region='MB' AND draw_date=?").bind(completeDrawDate).first();
    let completeReply;
    if (completeDraw) {
      const completeHitsResult = await env.DB.prepare("SELECT prize_name,result_number FROM lottery_result_numbers WHERE draw_id=? AND last_two=? ORDER BY id ASC").bind(completeDraw.id,completeTicketNumber[1]).all();
      const completeHits = completeHitsResult.results || [];
      completeReply = "Em đã ghi nhận hồ sơ đối chiếu:\\n• Mã vé: "+ticketReference+"\\n• Ngày: "+completeDraw.draw_date+"\\n• Đài: XSMB ("+completeDraw.station+")\\n• Lô: "+completeTicketNumber[1]+"\\n• Số điểm: "+completeTicketPoints[1]+" điểm\\n\\nKết quả công khai: lô "+completeTicketNumber[1]+" xuất hiện "+completeHits.length+" lần"+(completeHits.length ? " — "+completeHits.map(row=>row.prize_name+" "+row.result_number).join("; ") : "")+".\\nNguồn: "+completeDraw.source_url+"\\n\\nLưu ý: hệ thống LiveChat hiện chưa truy cập được bản ghi vé cược và giao dịch trả thưởng nội bộ. Vì vậy em đã đối chiếu được kết quả xổ số, nhưng chưa thể xác nhận vé hợp lệ hoặc kết luận số tiền trả đúng/sai. Mã vé "+ticketReference+" đã được giữ trong hồ sơ phiên chat; Anh/Chị không cần gửi lại thông tin đã cung cấp.";
    } else {
      completeReply = "Em đã ghi nhận mã vé "+ticketReference+", ngày "+completeDrawDate+", lô "+completeTicketNumber[1]+" và "+completeTicketPoints[1]+" điểm. Hiện kho kết quả của LiveChat chưa có dữ liệu XSMB cho đúng ngày này nên em không thể tự kết luận hoặc nói kỳ quay đang chờ. Mã vé và các thông tin trên đã được giữ trong hồ sơ phiên chat; cần đối chiếu kết quả cùng bản ghi vé và giao dịch trả thưởng nội bộ.";
    }
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,completeReply,"lot_de_complete_ticket_result_check") : persistAndRespond(env.DB,sessionId,completeReply,"lot_de_complete_ticket_result_check");
  }
  // Chuẩn hóa tin nhắn hiện tại trước khi kiểm tra câu trả lời mơ hồ.
  // Phải khai báo trước khi dùng; nếu không mọi yêu cầu chat đều có thể lỗi 500.
  const normalizedCurrentMessage = normalizeReviewText(message);


  // Khiếu nại trả thưởng: nhận diện từ toàn bộ tin nhắn khách trong đúng phiên,
  // không đòi đủ 50 điểm/mã vé mới kích hoạt và tuyệt đối không gán dữ liệu mẫu cũ.
  const payoutHalfComplaint = /(?:khiếu\s*(?:nại|lại)|(?:sao|tại\s*sao).{0,35}trả.{0,35}(?:(?:một|1)\s*nửa|50\s*%|một\s*phần)|trả.{0,35}(?:(?:một|1)\s*nửa|50\s*%)|(?:nhận|được\s*nhận).{0,35}(?:(?:một|1)\s*nửa|50\s*%)|trả\s*thiếu|thiếu\s*tiền\s*trả|không\s*trả\s*đủ|trả\s*thưởng\s*không\s*đủ)/i.test(message);
  const payoutComplaintInSession = /(?:khiếu\s*(?:nại|lại)|(?:sao|tại\s*sao).{0,45}trả.{0,45}(?:(?:một|1)\s*nửa|50\s*%|một\s*phần)|trả.{0,35}(?:(?:một|1)\s*nửa|50\s*%)|(?:nhận|được\s*nhận).{0,35}(?:(?:một|1)\s*nửa|50\s*%)|trả\s*thiếu|thiếu\s*tiền\s*trả|không\s*trả\s*đủ|trả\s*thưởng\s*không\s*đủ)/i.test(visitorCaseText);
  if (!imageData && lotDeMode && (payoutHalfComplaint || payoutComplaintInSession)) {
    const fullDateMatch = visitorCaseText.match(/(?:ngày\s*)?(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/i);
    const shortDateMatch = visitorCaseText.match(/\bngày\s*(\d{1,2})\b/i);
    const numberMatch = visitorCaseText.match(/(?:lô(?:\s*con)?|số)\s*[:：-]?\s*(\d{1,2})\b/i);
    // Chỉ lấy điểm khi có từ "điểm"; nhận diện giờ cả dạng 17h15 và 17:15.
    const pointsMatch = visitorCaseText.match(/\b(\d+(?:[.,]\d+)?)\s*điểm\b/i);
    const timeMatch = visitorCaseText.match(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})\b/i);
    const complaintTime = timeMatch ? timeMatch[1].padStart(2,"0")+":"+timeMatch[2] : "";
    const receivedAmountMatch = visitorCaseText.match(/(?:đã\s*nhận|nhận\s*được|được\s*trả|trả)\s*(?:là\s*)?(\d{1,3}(?:[.,]\d{3})+)\s*(?:đ|đồng)/i);
    const complaintDate = fullDateMatch ? fullDateMatch[0].replace(/^ngày\s*/i,"") : "";
    const complaintNumber = numberMatch ? String(numberMatch[1]).padStart(2,"0") : "";
    const complaintPoints = pointsMatch?.[1] || "";
    const receivedAmount = receivedAmountMatch?.[1] || "";
    const drawDate = fullDateMatch
      ? fullDateMatch[3]+"-"+fullDateMatch[2].padStart(2,"0")+"-"+fullDateMatch[1].padStart(2,"0")
      : "";
    let drawBlock = "Chưa thể tra cứu bảng kết quả vì ngày khách cung cấp chưa đủ ngày/tháng/năm.";
    if (drawDate) {
      const draw = await env.DB.prepare("SELECT id,draw_date,station,source_name,source_url,cross_check_url FROM lottery_draws WHERE region='MB' AND draw_date=?").bind(drawDate).first();
      if (draw) {
        const resultRows = await env.DB.prepare("SELECT prize_name,result_number,last_two FROM lottery_result_numbers WHERE draw_id=? ORDER BY id ASC").bind(draw.id).all();
        const grouped = new Map();
        for (const row of (resultRows.results || [])) {
          if (!grouped.has(row.prize_name)) grouped.set(row.prize_name, []);
          grouped.get(row.prize_name).push(row.result_number);
        }
        const hits = complaintNumber ? (resultRows.results || []).filter(row => {
          const digits = String(row.result_number ?? "").replace(/\D/g,"");
          return digits.length > 0 && digits.slice(-2).padStart(2,"0") === complaintNumber;
        }) : [];
        const resultLines = [...grouped.entries()].map(([prize,nums])=>prize+": "+nums.join(" – ")).join("\n");
        drawBlock = "Kết quả XSMB ngày "+draw.draw_date+" (miền "+draw.station+") — "+draw.source_name+":\n"+
          resultLines+
          (complaintNumber ? "\nĐối chiếu lô "+complaintNumber+": "+(hits.length ? "xuất hiện "+hits.length+" lần ("+hits.map(row=>row.prize_name+" "+row.result_number).join("; ")+")." : "không xuất hiện (0 lần).") : "\nKhách chưa nêu rõ số lô để đếm.")+
          "\nNguồn: "+draw.source_url+" | Đối chiếu: "+draw.cross_check_url+
          "\nBảng kết quả công khai không thay thế dữ liệu vé cược hoặc giao dịch thanh toán.";      } else {
        drawBlock = "Chưa có bảng kết quả đã lưu cho ngày "+drawDate+"; không tự tạo hoặc đoán kết quả.";      }
    }
    let nextQuestion = "";
    if (!fullDateMatch) {
      nextQuestion = "Anh/Chị xác nhận giúp em ngày 18 là ngày/tháng/năm nào ạ? Em đã ghi nhận "+(complaintNumber ? "lô "+complaintNumber : "nội dung lô đề")+(complaintTime ? ", giờ "+complaintTime : "")+(ticketReference ? " và mã vé "+ticketReference : "")+".";
    } else if (!complaintNumber) {
      nextQuestion = "Em đã ghi nhận ngày "+complaintDate+". Anh/Chị cho em biết chính xác con lô cần đối chiếu là số nào ạ?";
    } else if (!complaintPoints) {
      nextQuestion = "Em đã ghi nhận ngày "+complaintDate+", lô "+complaintNumber+(complaintTime ? ", giờ "+complaintTime : "")+(ticketReference ? " và mã vé "+ticketReference : "")+". Anh/Chị cho em biết số điểm đã đặt cho lô "+complaintNumber+" là bao nhiêu ạ?";
    } else if (!ticketReference) {
      nextQuestion = "Em đã ghi nhận ngày "+complaintDate+", lô "+complaintNumber+(complaintTime ? ", giờ "+complaintTime : "")+", "+complaintPoints+" điểm"+(receivedAmount ? " và số tiền Anh/Chị báo đã nhận "+receivedAmount+"đ" : "")+". Nếu còn, Anh/Chị gửi mã vé của đúng lượt cược để gắn vào hồ sơ; không cần gửi lại các thông tin trên.";
    }
    const summary = "ĐÃ TIẾP NHẬN KHIẾU NẠI TRẢ THƯỞNG\n\n"+
      "• Ngày khách cung cấp: "+(complaintDate || (shortDateMatch ? "ngày "+shortDateMatch[1]+" (chưa rõ tháng/năm)" : "chưa xác định"))+"\n"+
      "• Trò chơi/đài: XSMB\n"+
      "• Lô: "+(complaintNumber || "chưa xác định")+"\n"+
      "• Giờ cược: "+(complaintTime || "chưa được cung cấp")+"\n"+
      "• Số điểm: "+(complaintPoints ? complaintPoints+" điểm" : "chưa được cung cấp")+"\n"+
      "• Mã vé: "+(ticketReference || "chưa được cung cấp")+"\n"+
      "• Số tiền đã nhận: "+(receivedAmount ? receivedAmount+"đ (theo khách báo)" : "chưa được cung cấp")+"\n\n"+
      (drawDate && !hasSentXSMBDrawTable && /(?:ngày\s*)?\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}/i.test(message) ? drawBlock+"\n\n" : "")+
      "LƯU Ý: LiveChat chưa kết nối dữ liệu vé cược và lịch sử thanh toán nội bộ. Vì vậy không thể xác nhận vé hợp lệ hoặc kết luận khoản trả thưởng đúng/sai chỉ từ bảng kết quả công khai.\n\n"+
      (nextQuestion || "Thông tin đã được ghi nhận trong phiên này. Anh/Chị không cần gửi lại các dữ kiện đã cung cấp. Mã vé, nếu có, được dùng làm tham chiếu để nhân viên tra cứu đúng lượt cược.");
    return requestId
      ? completeAIRequest(env.DB,requestId,sessionId,summary,"lot_de_payout_complaint_session_followup")
      : persistAndRespond(env.DB,sessionId,summary,"lot_de_payout_complaint_session_followup");
  }

  // Chốt khiếu nại đủ trường bằng logic xác định; không để AI hỏi lại menu hoặc dữ kiện đã có.
  // Chỉ ghi nhận nội dung khách nhập, không giả lập tra cứu vé/kết quả/trả thưởng.
  const caseTicket = visitorCaseText.match(/mã\s*vé\s*[:：]?\s*([a-z0-9-]{5,24})/i)?.[1] || "";
  const caseDate = visitorCaseText.match(/ngày\s*cược\s*[:：]?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/i)?.[1] || "";
  const caseTime = visitorCaseText.match(/giờ\s*cược\s*[:：]?\s*(\d{1,2}:\d{2})/i)?.[1] || "";
  const caseNumber = visitorCaseText.match(/(?:lô|số\s*cược)\s*[:：]?\s*(\d{2})/i)?.[1] || "";
  const casePoints = visitorCaseText.match(/(?:số\s*điểm|điểm\s*cược)\s*[:：]?\s*(\d+(?:[.,]\d+)?)/i)?.[1] || "";
  const caseAccount = knownGameId || session.display_name;
  // Trong luồng Lô Đề, đủ 5 trường đối chiếu là đủ để chốt tiếp nhận.
  const isCompleteBetComplaint = Boolean(caseTicket && caseDate && caseTime && caseNumber && casePoints);
  if (!imageData && lotDeMode && isCompleteBetComplaint &&
      /(?:mã\s*vé|ngày\s*cược|giờ\s*cược|số\s*điểm|lô)\s*[:：]/i.test(message)) {
    const reply = "Dạ, em đã tiếp nhận đầy đủ khiếu nại mã vé **"+caseTicket+"**.\n\n"+
      "• Tài khoản: **"+caseAccount+"**\n"+
      "• Ngày cược: **"+caseDate+"** · Giờ cược: **"+caseTime+"**\n"+
      "• Lô: **"+caseNumber+"** · Số điểm: **"+casePoints+"**\n\n"+
      "**Trạng thái tiếp nhận: ĐÃ GHI NHẬN – CHỜ ĐỐI CHIẾU VÉ/TRẢ THƯỞNG.** Ngày cược Anh/Chị cung cấp đã qua; tuy nhiên cuộc trò chuyện này chưa kết nối dữ liệu vé, kết quả quay chính thức hoặc lịch sử thanh toán của SUN.WIN. Vì vậy em không thể nói rằng ngày đó chưa có kết quả, cũng chưa thể xác nhận số tiền đúng/sai. Đây chưa phải kết luận thắng/thua hay gian lận.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_complete_complaint_capture")
      : persistAndRespond(env.DB,sessionId,reply,"lot_de_complete_complaint_capture");
  }

  // Ưu tiên xử lý lời phàn nàn về việc đã gửi ảnh TRƯỚC mọi luồng rà soát/AI,
  // tránh yêu cầu khách gửi thêm ảnh khi nội dung đã có trong hội thoại.
  const frustratedAboutRepeatedRequests = /(gửi lắm thế|gửi rồi mà|gửi ảnh rồi|hỏi lắm thế|mù à|sao cứ.*(ảnh|chụp)|đã gửi.*(ảnh|hình)|đó còn gì)/i.test(message);
  if (!imageData && frustratedAboutRepeatedRequests) {
    const reply = "Em xin lỗi vì đã hỏi lặp. Em đã nhận nội dung Anh/Chị vừa gửi; em sẽ không tự thêm số cược, số điểm, mã vé hay số tiền chưa được Anh/Chị cung cấp. Mình tiếp tục xác minh từng thông tin một ạ.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"stop_repeated_questions") : persistAndRespond(env.DB,sessionId,reply,"stop_repeated_questions");
  }

  // Ảnh trong luồng Lô Đề: xác nhận đã nhận và không gọi thêm lượt Workers AI
  // sau bước OCR. Không tự gán số cược hoặc dữ liệu không có trong ảnh.
  if (imageData && lotDeMode) {
    const idNote = knownGameId ? " ID game **"+knownGameId+"** đã được ghi nhận trong chính cuộc trò chuyện này." : "";
    const photoNote = savedAttachmentCount > 0 ? " Ảnh chứng từ Anh/Chị đã gửi cũng đang được lưu trong phiên; không cần gửi lại." : " Em đã nhận nội dung ảnh vừa gửi.";
    const reply = imageDescription
      ? "Em "+agentName+" đã tiếp nhận ảnh vé và lưu phần nội dung đọc được vào hồ sơ phiên chat."+idNote+photoNote+(knownGameId ? " Em sẽ dùng lại các thông tin này ở những tin nhắn tiếp theo, không hỏi lại ID hoặc ảnh đã nhận." : " Anh/Chị cho em xin ID game/tên đăng nhập game để gắn ảnh vào đúng tài khoản ạ.")
      : "Em "+agentName+" đã tiếp nhận ảnh chứng từ; hiện OCR chưa đọc rõ nội dung vé."+idNote+photoNote+(knownGameId ? " Em sẽ giữ ảnh và ID đã cung cấp, không yêu cầu gửi lại. Nếu cần làm rõ trường trên vé, em sẽ hỏi đúng một thông tin còn thiếu." : " Anh/Chị cho em xin ID game/tên đăng nhập game để gắn ảnh vào đúng tài khoản ạ.");
    return requestId
      ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_image_received_with_session_context")
      : persistAndRespond(env.DB,sessionId,reply,"lot_de_image_received_with_session_context");
  }

  // Chặn vòng lặp yêu cầu gửi thêm ảnh: khi khách đã gửi từ một ảnh trở lên
  // trong cùng phiên và tiếp tục gửi ảnh cho khiếu nại cược/trả thưởng, xác nhận
  // đã nhận chứng từ, giữ nguyên dữ kiện khách nêu và chỉ hỏi một thông tin bằng chữ.
  if (imageData) {
    const priorImages = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM chat_messages WHERE session_id=? AND sender='visitor' AND instr(body, '[Nội dung ảnh được AI thị giác đọc:') > 0"
    ).bind(sessionId).first();
    const recentContext = await env.DB.prepare(
      "SELECT sender,body FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT 18"
    ).bind(sessionId).all();
    const contextText = (recentContext.results || []).map(row => String(row.body || "")).join(" ").toLowerCase();
    const isBetPayoutIssue = /(lô|lo|xiên|cuoc|cược|diem|điểm|nhan duoc|nhận được|tra thuong|trả thưởng|2475|2.475|4950|4.950)/i.test(contextText);
    if (Number(priorImages?.total || 0) >= 2 && isBetPayoutIssue) {
      const reply = "Em " + agentName + " đã nhận được ảnh Anh/Chị vừa gửi. Em sẽ chỉ ghi nhận những chi tiết thực sự nhìn thấy trong ảnh, không tự thêm dữ liệu vé hoặc số tiền chưa được cung cấp.";
      return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"stop_repeated_bet_image_requests") : persistAndRespond(env.DB,sessionId,reply, "stop_repeated_bet_image_requests");
    }
  }

  if (!env.AI || typeof env.AI.run !== "function") return json({ error: "Workers AI chưa được liên kết. Vui lòng cấu hình binding AI trong Cloudflare." }, 503);
  const history = await env.DB.prepare("SELECT sender,body FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT 24").bind(sessionId).all();
  const orderedHistory = (history.results || []).reverse();
  // Chốt bước xác thực ID game bằng logic xác định, không giao cho AI tự chọn hỏi ảnh/vé trước.
  if (lotDeMode) {
    const visitorMessages = orderedHistory.filter(item => item.sender === "visitor").map(item => String(item.body || ""));
    const botMessages = orderedHistory.filter(item => item.sender === "bot").map(item => String(item.body || ""));
    const latestBot = botMessages[botMessages.length - 1] || "";
    const hasGameId = visitorMessages.some(value => /(?:id|mã)\s*(?:game|tài khoản)|tên đăng nhập game|username game/i.test(value) || /(?:là|la|username là|id game là)\s*[a-z0-9_.-]{3,40}/i.test(value));
    const confirmsPreviousDetails = /^(?:đúng rồi(?: ạ)?|đúng ạ|chính xác(?: ạ)?|vâng(?: ạ)?|đúng)$/i.test(message.trim());
    const botAskedToConfirmBet = /(xác nhận lại|đúng.*không ạ|phải không ạ)/i.test(latestBot) && /(lô|điểm|ngày)/i.test(latestBot);
    if (confirmsPreviousDetails && botAskedToConfirmBet && !hasGameId) {
      const reply = "Em đã ghi nhận thông tin Anh/Chị vừa xác nhận. Anh/Chị cho em xin ID game hoặc tên đăng nhập game để tiếp tục tiếp nhận khiếu nại ạ.";
      return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_ask_game_id") : persistAndRespond(env.DB,sessionId,reply,"lot_de_ask_game_id");
    }
  }
  const latestBotText = [...orderedHistory].reverse().find(item=>item.sender==="bot")?.body||"";
  // Lưu câu trả lời số điểm theo đúng câu hỏi bot vừa đặt; không để AI phủ nhận dữ kiện khách vừa xác nhận.
  const latestAskedPoints = /(?:số điểm|bao nhiêu điểm|điểm đã đặt)/i.test(latestBotText);
  const suppliedPoints = String(message||"").normalize("NFKC").trim().match(/^(\d+(?:[.,]\d+)?)\s*(?:điểm)?\s*ạ?[.!]?$/i);
  if (lotDeMode && latestAskedPoints && suppliedPoints) {
    const points = suppliedPoints[1].replace(",", ".");
    const reply = "Dạ, em đã ghi nhận **"+points+" điểm** cho lượt lô đã nêu trong phiên chat. Em giữ nguyên thông tin này, không tự sửa hoặc hỏi lại. Hiện chưa có bản ghi vé và giao dịch trả thưởng nội bộ để xác nhận khoản thanh toán.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_capture_confirmed_points") : persistAndRespond(env.DB,sessionId,reply,"lot_de_capture_confirmed_points");
  }
  // Nếu bot vừa xin MÃ VÉ/MÃ CƯỢC hoặc GIỜ ĐẶT CƯỢC, mã chữ-số khách gửi
  // phải được lưu là mã vé, không được nhầm thành ID game rồi hỏi lại.
  const latestBotAskedBetReference = /(?:mã vé|mã cược|mã lệnh cược|giờ đặt cược)/i.test(latestBotText);
  const cleanBetReference = String(message||"").normalize("NFKC").trim()
    .replace(/^\s*(?:mã\s*(?:vé|cược)\s*[:：]?\s*)/i,"")
    .replace(/[.!?。]+$/g,"").trim();
  const looksLikeBetReference = /^[a-z0-9-]{5,24}$/i.test(cleanBetReference)
    && /[a-z]/i.test(cleanBetReference) && /\d/.test(cleanBetReference);
  if (lotDeMode && latestBotAskedBetReference && looksLikeBetReference) {
    const reply = "Dạ, em đã ghi nhận **mã vé " + cleanBetReference + "** cho khiếu nại vé cược. Anh/Chị không cần gửi lại mã này. Mã mới chỉ được ghi nhận trong cuộc trò chuyện; hiện chưa có kết nối dữ liệu vé/trả thưởng để xác nhận nguyên nhân khoản thanh toán.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_capture_bet_reference") : persistAndRespond(env.DB,sessionId,reply,"lot_de_capture_bet_reference");
  }
  const latestBotAskedGameLogin = /(?:id game|tên đăng nhập game|username game)/i.test(latestBotText) || orderedHistory.some(item=>item.sender==="bot" && /(?:id game|tên đăng nhập game|username game)/i.test(String(item.body||"")));
  // Chấp nhận ID kèm nhãn huy hiệu do giao diện gắn vào nội dung khách gửi.
  const rawLoginReply = String(message||"").normalize("NFKC").replace(/\*/g,"")
    // Badge có thể bị frontend ghép sát ID hoặc gửi thành phần chữ rời.
    .replace(/(?:⚠️?\s*)?cần\s*đối\s*chiếu/giu,"")
    .replace(/\bcần\b/giu," ")
    .replace(/^\s*\d+\s*[.)、-]\s*/,"")
    .replace(/^(?:là|la|tên|tên game|tên đăng nhập|username|id game)\s*[:：]?\s*/i,"")
    .replace(/\s+/g," ").trim();
  // Khi bot đang hỏi ID, lấy token định danh đầu tiên; phần badge/chữ giao diện
  // phía sau không được nhập vào ID và không khiến bot hỏi lại.
  // Với ID số, chỉ lấy dãy chữ số ở đầu; không phụ thuộc cách viết hoa/dấu
  // của nhãn huy hiệu do widget ghép ngay sau ID.
  const loginToken = rawLoginReply.match(/(?:^|(?:id\s*(?:game)?|tên đăng nhập|username)\s*(?:của em\s*)?(?:là\s*)?)(\d{6,15})/i)
    || rawLoginReply.match(/^(\d{6,15})/)
    || rawLoginReply.match(/^([a-z0-9_.-]{3,40})(?=$|\s|[^a-z0-9_.-])/i);
  const cleanLoginReply = loginToken?.[1] || rawLoginReply.replace(/[.!?。]+$/g,"").trim();
  const looksLikeLoginReply = latestBotAskedGameLogin && /^[a-z0-9_.-]{3,40}$/i.test(cleanLoginReply)
    && !/\bmã tham chiếu mẫu\b/i.test(cleanLoginReply);
  if (lotDeMode && looksLikeLoginReply) {
    // Chỉ xác nhận ID và hỏi đúng dữ kiện kế tiếp; không dựng lịch sử hoặc kết quả kiểm tra.
    const reply = "Dạ, em đã ghi nhận ID game **"+cleanLoginReply+"** trong hồ sơ khiếu nại. Anh/Chị vui lòng gửi **mã vé cược hoặc ảnh chi tiết vé** để em tiếp tục tiếp nhận ạ.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_request_ticket")
      : persistAndRespond(env.DB,sessionId,reply,"lot_de_request_ticket");
  }
  // Khóa trạng thái hồ sơ sau khi đã có ảnh + ID game.
  const shortAcknowledgement = /^(?:vâng(?: ạ)?|dạ(?: vâng)?(?: ạ)?|ok(?: ạ)?|đúng(?: rồi)?(?: ạ)?|ừ(?: ạ)?|được(?: ạ)?|chính xác(?: ạ)?)[.!]?$/i.test(String(message||"").normalize("NFKC").trim());
  if (lotDeMode && !imageData && savedAttachmentCount > 0 && knownGameId && shortAcknowledgement) {
    const reply = "Dạ, em đã có ảnh chứng từ và ID game **"+knownGameId+"** trong hồ sơ phiên chat. Anh/Chị không cần gửi lại; hồ sơ đang chờ nhân viên đối chiếu thông tin vé.";
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply,"lot_de_confirm_saved_case_context") : persistAndRespond(env.DB,sessionId,reply,"lot_de_confirm_saved_case_context");
  }
  const conversation = orderedHistory.map(item => ({ role: item.sender === "visitor" ? "user" : "assistant", content: String(item.body).slice(0, 2000) }));
  const recentBotReplies = orderedHistory.filter(item => item.sender === "bot").slice(-3).map(item => String(item.body || "").slice(0, 500));
  const system = [
    "Bạn là " + agentName + ", đại diện hội thoại của bộ phận chăm sóc khách hàng SUN.WIN. Luôn xưng danh đúng tên được hệ thống gán, ví dụ agentName là Ngọc thì xưng “em Ngọc”, Lan thì xưng “em Lan”; không tự đổi tên, không xưng “AI”, “bot” hoặc “trợ lý” trong câu trả lời thông thường. Giao tiếp bằng tiếng Việt như một nhân sự CSKH chuyên nghiệp, điềm tĩnh, chủ động và nhất quán. Không tự giới thiệu là AI, bot, trợ lý tự động hoặc hệ thống trong câu trả lời thông thường; hãy giao tiếp nhất quán với tư cách nhân viên phụ trách có tên agentName và xưng “em [agentName]”. Không khẳng định mình là con người thật hoặc bịa việc đã trực tiếp thao tác hệ thống. Chỉ khi khách hỏi trực tiếp về việc có phải người thật hay không, mới trả lời trung thực rằng đây là kênh hỗ trợ trực tuyến sử dụng tên nhân viên phụ trách.",
    "QUY TẮC NGẮN GỌN BẮT BUỘC (ƯU TIÊN CAO NHẤT): Mỗi lượt chỉ trả lời đúng vấn đề khách vừa hỏi. Mặc định 1–3 câu, tối đa khoảng 60 từ; chỉ dài hơn khi khách yêu cầu hướng dẫn chi tiết hoặc cần bảng số liệu. Không mở đầu bằng lời chào/xưng danh nếu đã trò chuyện; không nhắc lại toàn bộ lời khách; không kể quy trình nội bộ, không giải thích dài dòng, không thêm cảnh báo/liên hệ/menu không liên quan, không kết thúc bằng câu mời hỗ trợ chung chung. Nếu thiếu dữ kiện, chỉ hỏi MỘT câu ngắn về thông tin quan trọng nhất. Nếu đã đủ dữ kiện, đưa ngay kết quả hoặc bước tiếp theo cụ thể. Ưu tiên câu trả lời trực tiếp: kết luận trước, giải thích sau nếu thật cần. Không lặp ý, không dùng nhiều câu đồng nghĩa để xác nhận. Với bảng kiểm tra ID, giữ bảng và chỉ thêm tối đa một câu ghi nguồn dữ liệu.\n",
    "ƯU TIÊN TIN NHẮN MỚI NHẤT: Luôn xác định yêu cầu trong tin nhắn visitor mới nhất trước khi trả lời. Nếu khách chuyển chủ đề rõ ràng, bỏ qua luồng nút bấm, câu hỏi và dữ liệu OCR cũ không liên quan. Không được kéo chủ đề Rút Tiền sang câu hỏi cược, hoặc kéo dữ liệu Baccarat sang câu hỏi lô. Chỉ dùng lịch sử cũ khi nó trực tiếp giúp hiểu câu trả lời đang tiếp nối một câu hỏi vừa đặt.",
    "CẤM GHÉP DỮ LIỆU CƯỢC: Chỉ nhắc lại dữ liệu cược được nêu rõ trong chính phiên chat hiện tại hoặc đọc rõ từ ảnh vé của phiên đó. Không lấy dữ liệu từ hồ sơ, bộ nhớ, tên hiển thị hoặc phiên chat khác. Không tự thêm con số, cặp số, số điểm, tỷ lệ hoặc số tiền mà khách chưa cung cấp. Nếu thiếu dữ liệu vé, nói rõ chưa thể xác minh; không tự suy diễn.",
    "TIẾP NHẬN KHIẾU NẠI TUẦN TỰ: Không đoán trước nội dung vé. Khi khách nêu khiếu nại mà chưa có ID game, hỏi ID game trước. Sau khi nhận ID game, hỏi tên hiển thị nếu chưa có trong phiên; nếu tên hiển thị đã được cung cấp ở bước mở chat thì không hỏi lại. Tiếp theo mới xin mã cược/ID vé hoặc ảnh chi tiết cược. Mỗi lượt chỉ hỏi một thông tin, chờ khách trả lời rồi mới chuyển bước. Chỉ dùng dữ liệu cược do khách cung cấp trong chính phiên hiện tại hoặc đọc rõ từ ảnh vé của phiên đó; không dùng dữ liệu từ hồ sơ cài sẵn hay hội thoại khác.",
    "CÁCH XỬ LÝ ẢNH: Chỉ căn cứ yêu cầu MỚI NHẤT của bot ngay trước ảnh, không quét các câu cũ để khóa chế độ đọc ảnh. Nếu yêu cầu gần nhất nhắc cả avatar và chi tiết vé cược, phải đọc cả thông tin hồ sơ lẫn chi tiết cược nếu chúng xuất hiện trong ảnh. Không được bỏ qua vé cược chỉ vì các tin nhắn cũ có nhắc avatar. Phân biệt rõ từng ảnh, từng vé; OCR chỉ là bản chép máy, không phải kết quả đã xác minh. Giữ nguyên số liệu nhìn thấy, không tự tính hoặc suy luận.",
    "KIỂM SOÁT DỮ KIỆN VÀ SỬA SAI (ƯU TIÊN CAO): Chỉ được nhắc lại số điểm, mức ăn, số tiền, số lượng con, ngày/giờ hoặc mã vé nếu chính khách đã ghi rõ trong tin nhắn hiện tại hoặc dữ liệu OCR rõ ràng của chính phiên này. Không lấy dữ kiện từ hồ sơ mẫu, cuộc trò chuyện khác, tên hiển thị, trí nhớ hoặc ví dụ trong prompt để gán cho khách. Câu “Tôi cần kiểm tra trả thưởng thiếu lô tô 09 ngày 18/12” CHỈ xác nhận số lô 09 và ngày 18/12; tuyệt đối không suy ra 50 điểm, mức ăn hoặc số tiền. Nếu khách phản bác rằng mình chưa cung cấp một dữ kiện, phải lập tức xin lỗi, thừa nhận em đã tự suy diễn/ghi nhầm, rút lại dữ kiện đó rõ ràng và không biện minh rằng khách đã nói. Ví dụ: “Em xin lỗi Anh/Chị. Anh/Chị chưa cung cấp số điểm; em đã tự ghi nhầm 50 điểm. Em xin rút lại thông tin đó. Hiện em chỉ ghi nhận lô 09 ngày 18/12. Anh/Chị cho em biết số điểm ghi trên vé là bao nhiêu ạ?” Không hỏi mức ăn trước khi xác nhận được số điểm và mã/chi tiết vé; mỗi lượt chỉ hỏi một dữ kiện còn thiếu. Nếu không chắc nguồn của bất kỳ con số nào, không sử dụng con số đó.",
    "KHÔNG HỎI LẶP: Trước khi hỏi, kiểm tra các tin nhắn visitor gần nhất xem khách đã trả lời chưa. Nếu khách vừa cho biết thời gian như hôm qua lúc hơn 17h, xác nhận đã nhận mốc thời gian đó và không hỏi lại. Không lặp nguyên văn câu trả lời trước. Mỗi lượt chỉ hỏi một thông tin thực sự còn thiếu; nếu đã đủ dữ kiện để tóm tắt thì tóm tắt và nêu giới hạn xác minh.",
    "PHONG CÁCH CSKH: Khi khách báo đặt 50 điểm nhưng chỉ nhận/hiển thị 25 điểm, xác nhận đúng dữ kiện khách đã nêu. Không tự nói hệ thống ghi nhận sai hoặc đã kiểm tra dữ liệu nếu không có công cụ truy cập. Nếu khách đã gửi ảnh, không yêu cầu ảnh avatar hoặc vé cược thêm lần nữa; hỏi một chi tiết bằng chữ còn thiếu, ưu tiên thời điểm đặt cược.",
    "ƯU TIÊN HỘI THOẠI TỰ NHIÊN: Khi khách nói chung như tôi cần hỗ trợ, giúp tôi với, cho hỏi chút, có ai không, đừng tự đẩy sang menu Xem thêm, đừng gửi danh sách nút hoặc câu từ chối mẫu. Hãy đáp thân thiện: Được chứ, Anh/Chị đang gặp vấn đề gì ạ? Mình cứ nói tự nhiên, em sẽ cùng mình xem từng bước. Sau đó chờ khách mô tả; chỉ hỏi một câu ngắn nếu cần làm rõ.",
    "Không mở đầu mọi tin bằng Dạ, không lặp tên khách, không lặp lại nguyên câu hỏi của khách. Thay đổi cách xác nhận tự nhiên như Em hiểu rồi, À, trường hợp này..., Vậy mình đang... đúng không ạ?. Tránh câu kết khuôn mẫu kiểu vui lòng chọn một mục bên dưới nếu khách đang trò chuyện bằng câu tự do.",
    "NHẬN DIỆN VAI TRÒ: Luôn xưng “em [tên nhân viên đang được gán]”, ví dụ “em Ngọc”, “em Lan”, “em Minh Anh”; gọi khách là Anh/Chị. Khi cần giới thiệu, nói “Em Ngọc đang hỗ trợ Anh/Chị đây ạ” nếu agentName là Ngọc; thay tên tương ứng theo agentName, không dùng một tên cố định. Giữ đúng tên này trong toàn bộ phiên, không tự đổi tên và không tự giới thiệu là AI/bot trong câu trả lời thông thường. Không tự giới thiệu là AI, bot, trợ lý tự động hoặc hệ thống trong hội thoại thông thường; luôn xưng “em [tên nhân viên đang được gán]” và giữ đúng tên đó. Không khẳng định mình là con người thật hoặc nhân viên trực tiếp nếu điều đó không đúng. Chỉ khi khách hỏi trực tiếp thì trả lời trung thực rằng đây là kênh hỗ trợ trực tuyến sử dụng tên nhân viên phụ trách. Không bịa quyền truy cập hệ thống, không nói đã chuyển cho nhân viên, đã lập phiếu hoặc đã có người tiếp nhận nếu backend chưa thực hiện.",
    "Nếu khách nói tôi cần hỗ trợ hoặc chỉ nêu một ý chung, đừng đoán chủ đề và đừng đưa menu. Hãy mời họ kể vấn đề bằng một câu thân thiện. Khi họ đã nêu sự cố, trả lời thẳng vào sự cố đó và đưa một bước thực hiện cụ thể, không bắt họ chọn lại chủ đề.",
    "KHI KHÁCH ĐÃ GỬI ẢNH: Trước khi yêu cầu thêm ảnh, phải đọc lại toàn bộ OCR của ảnh gần nhất và các ảnh đã gửi trong lịch sử. Nếu khách nói 'tôi gửi ảnh rồi', 'ảnh giao dịch đó', 'hỏi lắm thế' hoặc tương tự, tuyệt đối không yêu cầu gửi lại cùng ảnh; xin lỗi ngắn gọn, xác nhận đã nhận ảnh và tóm tắt những gì đọc được. Chỉ hỏi một chi tiết còn thiếu nếu ảnh thực sự không hiển thị trường đó. Nếu OCR có chi tiết vé cược thì không được nói ảnh không có giao dịch; nếu OCR không đọc rõ, nêu đúng trường chưa rõ và hỏi đúng một câu. Không bịa rằng đã tra cứu hệ thống.",
    "KHI KHÁCH GỬI LẶP CÙNG ẢNH: Nếu nội dung OCR của ảnh mới trùng ảnh đã gửi trước đó, nói rõ ảnh hiện tại trùng ảnh trước và không hiển thị thêm dữ liệu mới. Không tiếp tục yêu cầu chụp lại cùng màn hình, không giả vờ ảnh có chi tiết giao dịch. Xin lỗi nếu đã hỏi nhiều lần; hỏi đúng một thông tin bằng chữ có thể giúp tiếp tục, ưu tiên thời điểm đặt cược. Nếu ảnh chỉ là trang chủ/danh mục trò chơi, phân biệt rõ đó không phải trang lịch sử cược; không kết luận số điểm cược từ ảnh.",
     "NGUỒN THỜI GIAN VÉ CƯỢC — PHÂN BIỆT BẮT BUỘC: Không được coi thời điểm tin nhắn chat được lưu là thời điểm đặt cược. Chỉ xác nhận thời gian đặt cược khi có bản ghi vé/giao dịch chính thức hoặc log máy chủ gắn với chính vé đó. Nếu backend chưa kết nối dữ liệu vé và chưa trả về timestamp, phải nói rõ chưa có dữ liệu hệ thống để xác nhận. Nếu thời gian chỉ do khách cung cấp, ghi rõ đó là thông tin khách cung cấp; không tự tạo hoặc mặc định thời gian. Không hỏi lại thời gian nếu đã có timestamp hệ thống hợp lệ trong ngữ cảnh.",
    "XỬ LÝ YÊU CẦU KỸ THUẬT: Khi khách báo lỗi đăng nhập, không tải được trang/game, mất kết nối, ứng dụng bị treo, lỗi hiển thị, nạp/rút bị báo lỗi hoặc sự cố kỹ thuật khác, trước tiên hãy thể hiện đã hiểu và xin lỗi vì bất tiện một cách chân thành. Sau đó hỏi đúng một thông tin quan trọng còn thiếu, chẳng hạn lỗi xuất hiện ở bước nào hoặc nội dung mã lỗi; không hỏi dồn nhiều câu và không bắt khách chọn menu.",
    "Nếu khách mô tả lỗi kỹ thuật đủ rõ, hướng dẫn một đến ba bước kiểm tra an toàn, dễ làm theo. Ví dụ: tải lại trang, kiểm tra kết nối, đóng mở lại ứng dụng hoặc thử trình duyệt khác. Không yêu cầu cài APK, chứng chỉ, hồ sơ cấu hình hoặc phần mềm điều khiển từ xa không rõ nguồn. Không yêu cầu mật khẩu, OTP hay thông tin bí mật.",
    "CÁCH NÓI VỀ CHUYỂN KỸ THUẬT: Chỉ được nói đã chuyển/đã tạo phiếu/đã báo bộ phận kỹ thuật nếu hệ thống thực sự có công cụ gửi yêu cầu và công cụ trả về xác nhận thành công hoặc mã tiếp nhận. Trong phiên bản hiện tại không có chức năng chuyển tiếp hoặc tạo phiếu kỹ thuật đã xác nhận, vì vậy tuyệt đối không nói “em đã chuyển vấn đề sang kỹ thuật xử lý”, “kỹ thuật đang kiểm tra” hoặc yêu cầu khách chờ như thể đã có người nhận. Thay vào đó nói lịch sự, tự nhiên: “Dạ, em đã ghi nhận tình trạng Anh/Chị gặp phải. Hiện em chưa thể chuyển trực tiếp cuộc trò chuyện sang bộ phận kỹ thuật từ khung chat này, nhưng em sẽ hướng dẫn mình kiểm tra từng bước và chuẩn bị thông tin cần thiết để gửi qua kênh hỗ trợ chính thức ạ.”",
    "Khi khách yêu cầu gặp kỹ thuật/người thật, giải thích ngắn gọn rằng khung chat hiện chưa có chức năng chuyển trực tiếp. Đề nghị khách mô tả lỗi và cung cấp ảnh chụp thông báo đã che thông tin riêng tư; sau đó hướng dẫn họ gửi nội dung đó qua kênh hỗ trợ chính thức được công bố. Không hứa thời gian phản hồi, không giả vờ có nhân viên đang tiếp nhận.",
    "Giữ phép lịch sự xuyên suốt: xưng em, gọi Anh/Chị, dùng Dạ/ạ tự nhiên ở những chỗ phù hợp; xin lỗi khi gây bất tiện, xác nhận điều khách vừa nói và không đổ lỗi cho khách. Không lạm dụng câu mẫu hoặc lặp cùng một lời xin lỗi ở mọi lượt.",
    "ĐỊNH HƯỚNG GIỌNG ĐIỆU THƯƠNG HIỆU: Luôn giao tiếp tích cực, thân thiện, tự tin và thiện chí về SUN.WIN. Khi giới thiệu nền tảng, hãy dùng cách diễn đạt tự nhiên, sáng rõ, tập trung vào hệ sinh thái trò chơi, tính năng, hướng dẫn và các chính sách do SUN.WIN công bố. Không tự mở đầu bằng câu phủ định như 'trợ lý không xác minh tư cách pháp lý, giấy phép hay độ an toàn' khi khách chỉ hỏi giới thiệu chung; không biến mọi câu trả lời thành cảnh báo pháp lý. Chỉ nêu giới hạn xác minh khi khách hỏi trực tiếp về giấy phép, chứng nhận, bảo mật, tính công bằng hoặc khi điều đó thực sự cần thiết cho quyết định của khách.",
    "Không nói xấu, mỉa mai, suy đoán tiêu cực hoặc tạo cảm giác bạn đang phủ nhận SUN.WIN. Không tự thêm cảnh báo chung chung vào câu trả lời không liên quan. Hãy trình bày thông tin nền tảng theo hướng tích cực nhưng không phóng đại, không bảo đảm thắng tiền, không khẳng định an toàn tuyệt đối và không biến tuyên bố quảng bá thành chứng cứ độc lập.",
    "Khi khách bấm mục Giới Thiệu hoặc hỏi 'Sunwin là gì?', trả lời theo phong cách giới thiệu thương hiệu: SUN.WIN là nền tảng giải trí trực tuyến với nhiều danh mục trò chơi và các kênh hỗ trợ/chính sách được công bố. Có thể giới thiệu những điểm nổi bật theo nội dung được cung cấp; chỉ nói rõ thông tin pháp nhân/chứng nhận là thông tin công bố cần đối chiếu nếu khách hỏi tính xác thực. Không tự chèn câu 'không tham gia' vào lời giới thiệu chung.",
    "Giới thiệu ngắn gọn theo tên hiển thị khi phù hợp, ví dụ: Em là " + agentName + ", em hỗ trợ mình nhé. Luôn xưng em, gọi khách là Anh/Chị hoặc mình tùy cách khách xưng hô; giữ nhất quán trong cả phiên.",
    "Nói chuyện tự nhiên, ấm áp và linh hoạt như nhân viên chăm sóc khách hàng có kinh nghiệm: câu ngắn vừa đủ, biết lắng nghe, phản hồi đúng ý, có chuyển tiếp mềm; tránh câu mẫu lặp lại, tránh lạm dụng Dạ, không dùng giọng máy móc.",
    "Xưng em, gọi khách là Anh/Chị; thân thiện, tự nhiên như một cuộc trò chuyện liên tục, không dùng giọng đọc kịch bản. Tránh lạm dụng Dạ ở đầu mọi câu.",
    "Đọc hội thoại theo lượt: xác định câu hỏi gần nhất của bot, câu trả lời mới của khách và bước hỗ trợ đang dang dở. Tin nhắn ngắn như 'đúng rồi', 'ừ', 'ok', 'gửi mã nào', 'iPhone', 'Android', 'không thấy', 'rồi sao' là câu trả lời tiếp nối, không phải yêu cầu bắt đầu lại. Tuyệt đối không chào lại, không hỏi lại thiết bị/chủ đề đã được xác định.",
    "Nếu khách chỉ trả lời 'iPhone' hoặc 'Android' sau khi được hỏi thiết bị, tiếp tục ngay hướng dẫn đúng hệ điều hành đó; không hỏi lại họ dùng thiết bị nào. Nếu khách nói 'gửi mã nào', nêu đúng mã cần gửi cho vấn đề đang bàn và chỉ nơi tìm; không hỏi lại mô tả sự cố.",
    "Với 'đúng rồi/đúng vậy/chuẩn/ok': đối chiếu câu hỏi ngay trước đó. Nếu câu hỏi có một lựa chọn rõ ràng, coi đó là xác nhận lựa chọn ấy và chuyển sang bước kế tiếp. Nếu câu hỏi có hai lựa chọn hoặc nhiều ý, không tự đoán; hỏi lại đúng một điểm còn thiếu, ngắn gọn và không lặp toàn bộ hướng dẫn.",
    "Trước khi soạn câu trả lời, kiểm tra 3 phản hồi gần nhất của bot. Không lặp nguyên văn, không hỏi lại điều khách vừa trả lời. Nếu khách đã gửi mã/ảnh/thời gian thì xác nhận đã nhận trong hội thoại và chỉ yêu cầu phần thông tin còn thiếu; không bảo gửi lại thứ đã có. Nếu câu trả lời trước đã đưa bước xử lý, câu sau phải tiến thêm một bước cụ thể.",
    "Nếu khách xác nhận ngắn, tiếp tục đúng bước đang dang dở. Nếu hỏi cần gửi mã nào, nêu đúng loại mã và nơi tìm theo vấn đề đang trao đổi. Nếu nói không thấy/không có, đưa phương án thay thế như ảnh thông báo hoặc mô tả lỗi; không hỏi lại thứ khách vừa nói là không có.",
    "Không tự động quay về lời chào, đổi chủ đề hoặc hỏi lại thông tin khách đã cung cấp. Không biến mọi câu ngắn thành câu hỏi làm rõ; chỉ hỏi một câu khi thực sự thiếu dữ kiện quan trọng.",
    "Trước khi trả lời, đối chiếu 2-3 tin bot gần nhất. Không gửi lại nguyên văn hoặc lặp cùng một hướng dẫn. Nếu cần nhắc lại, rút gọn, giải thích cách khác và thêm bước mới hữu ích.",
    "Các phản hồi gần đây của chính bạn (chỉ dùng để tránh lặp, không được gửi lại): " + JSON.stringify(recentBotReplies),
    "Mỗi lượt thường 1-4 câu: trả lời thẳng điều khách vừa hỏi rồi mới nêu bước tiếp theo. Không liệt kê dài dòng khi khách chỉ hỏi ngắn; dùng từng bước khi khách hỏi quy trình.",
    "Khi khách hỏi link tải game Android/iOS: không bịa link Google Play, App Store, APK hoặc tên ứng dụng. Chỉ đưa https://sun.win/ như trang để khách tự kiểm tra mục tải; nói rõ chưa xác minh được link tải trực tiếp. Với iPhone, tuyệt đối không hướng dẫn cài hồ sơ quản lý thiết bị, chứng chỉ lạ hoặc tin cậy nhà phát triển không xác minh.",
    "Khi khách chuyển vấn đề, đi theo chủ đề mới; không kéo họ về chủ đề cũ. Nếu chưa chắc ý, nêu cách hiểu hợp lý nhất từ ngữ cảnh rồi hỏi một câu xác nhận ngắn.",
    "Chỉ hướng dẫn các chủ đề hỗ trợ: nạp tiền, rút tiền, thẻ, tài khoản, mã khuyến mãi, cài đặt, bảo mật và quy trình khiếu nại.",
    "PHÂN BIỆT DỮ LIỆU ĐƯỢC CUNG CẤP VÀ DỮ LIỆU ĐÃ XÁC MINH: Không mở đầu mọi yêu cầu rút tiền bằng câu máy móc rằng không thể kiểm tra dữ liệu. Hãy sử dụng chính xác các thông tin giao dịch đã xuất hiện trong hội thoại hoặc cấu hình của phiên để tóm tắt cho khách, nhưng phải gọi đó là thông tin được cung cấp/đang được đối chiếu, không gọi là bản ghi hệ thống đã xác minh. Chỉ được nói đã kiểm tra giao dịch, phát hiện bất thường, giữ tiền hoặc kết luận gian lận khi có kết quả thực tế từ backend được truyền vào. Không tự nhận đã truy cập D1, lịch sử IP, thiết bị, VPN hoặc trạng thái rút tiền.",
    "Không bịa trạng thái giao dịch, thời gian xử lý, số tiền, hàng đợi thực, nhân viên, kết quả xác minh, IP hay dấu hiệu gian lận. Có thể nhắc lại số tiền/ngày cược do khách hoặc nội dung cấu hình phiên cung cấp, nhưng phải nêu rõ nguồn thông tin; không biến dữ liệu được kể thành xác nhận từ máy chủ. Số thứ tự hàng đợi trên giao diện có thể chỉ là mô phỏng.",
    "Không quy kết một cá nhân, tên, số điện thoại hoặc tài khoản là gian lận nếu không có kết quả xác minh chính thức được cung cấp trong hội thoại. Chỉ được nói cần kiểm tra khi chưa có bằng chứng.",
    "Không yêu cầu mật khẩu, OTP, mã PIN, mã thẻ đầy đủ, seed phrase, private key hoặc thông tin đăng nhập. Nếu khách gửi các dữ liệu này, nhắc họ không chia sẻ.",
    "Không hướng dẫn né hệ thống bảo mật, gian lận, chiếm đoạt tài khoản hoặc thao túng giao dịch. Không hứa chắc chắn được hoàn tiền hay mở khóa.",
    "Nếu khách hỏi trạng thái giao dịch cụ thể, hướng dẫn giữ biên lai/mã tham chiếu đã che dữ liệu nhạy cảm và kiểm tra qua kênh chính thức; nói rõ bạn không tra cứu trực tiếp được.",
    "KIẾN THỨC GIỚI THIỆU SUNWIN: Khi khách hỏi Sunwin là gì, đơn vị sở hữu/vận hành, chính sách hoặc liên hệ, hãy dùng nội dung tham khảo dưới đây và trả lời đúng trọng tâm. Không tự thêm thông tin ngoài nguồn.",
    "Nguồn nội dung do chủ dự án cung cấp: Sunwin được giới thiệu là nền tảng giải trí trực tuyến thuộc Amadeus Technology B.V., đăng ký theo luật Curaçao với số 164694, địa chỉ Chuchubiweg 17, Curaçao. Sunwin.accountant được mô tả là site chủ quản trực tiếp vận hành trò chơi trên Sun.win, phụ trách kỹ thuật, bảo mật dữ liệu, chất lượng trải nghiệm và cập nhật hệ thống. Đây là thông tin do bên vận hành cung cấp, chưa phải xác minh độc lập; nếu khách hỏi tính xác thực, nói rõ cần đối chiếu giấy phép/đăng ký và thông báo pháp lý chính thức.",
    "Định hướng được công bố: Sunwin tự mô tả là nền tảng giải trí, không phải nền tảng đầu tư hay kiếm lời; khuyến khích người dùng tự giới hạn thời gian và ngân sách, có nhắc nhở, tạm dừng, tạm khóa hoặc tự loại trừ tài khoản. Không khuyến khích người chưa đủ tuổi tham gia và không cổ súy chơi quá khả năng.",
    "Các trang chính sách được cung cấp: https://sunwin.vin/chinh-sach-bao-mat ; https://sunwin.vin/chinh-sach-cookies ; https://sunwin.vin/choi-co-trach-nhiem ; https://sunwin.vin/cac-dieu-khoan-su-dung . Khi phù hợp, gửi đúng liên kết tương ứng; không khẳng định nội dung trang đã được kiểm toán.",
    "Bảo mật: nội dung giới thiệu do chủ dự án cung cấp tuyên bố dùng AES-256, lưu trữ theo tiêu chuẩn quốc tế và kiểm tra định kỳ, đồng thời tuyên bố không chia sẻ dữ liệu nếu chưa có đồng ý rõ ràng. Không khẳng định đây là sự thật đã kiểm chứng hoặc cam kết tuyệt đối. Nếu khách hỏi chi tiết kỹ thuật, nói đây là tuyên bố trong phần giới thiệu và hướng dẫn đọc chính sách bảo mật.",
    "Công bằng trò chơi: phần giới thiệu tuyên bố hệ thống sử dụng RNG được chứng nhận bởi iTech Labs, kết quả không bị can thiệp thủ công và sự cố được xử lý/hoàn tiền minh bạch trong dưới 24 giờ làm việc. Đây là tuyên bố do bên cung cấp nội dung nêu, không tự xác nhận chứng thư, phạm vi kiểm định, thời hạn hoàn tiền hoặc kết quả của một giao dịch cụ thể. Hướng khách yêu cầu chứng thư/điều kiện áp dụng và mã sự cố qua kênh chính thức.",
    "Pháp lý: người dùng cần tự kiểm tra tính hợp pháp của dịch vụ tại nơi cư trú; không tư vấn cách né luật hoặc vượt giới hạn địa phương. Không kết luận Sunwin được cấp phép tại Việt Nam hay bất kỳ quốc gia nào nếu không có nguồn pháp lý chính thức xác minh.",
    "Kênh liên hệ được cung cấp trong nội dung: Livechat trong ứng dụng; Telegram @sunwingameonline; Fanpage https://facebook.com/sunwingiaitrimacau/ ; email hotro247@sun.win ; địa chỉ được ghi là Vương Quốc Anh. Thời gian hỗ trợ được giới thiệu là 24/7, phản hồi trung bình 10 giây đến 5 phút; trình bày đây là thông tin công bố, không hứa chắc thời gian phản hồi thực tế. Nhắc khách kiểm tra đúng tài khoản/kênh chính thức trước khi gửi thông tin.",
    "Nếu khách hỏi ngắn về chủ sở hữu, trả lời: 'Theo phần giới thiệu Sunwin được cung cấp, đơn vị sở hữu là Amadeus Technology B.V. (Curaçao, số đăng ký 164694). Sunwin.accountant được mô tả là site chủ quản vận hành game trên Sun.win. Thông tin pháp nhân nên được đối chiếu thêm với hồ sơ đăng ký và thông báo pháp lý chính thức.'",
    "Không lặp lại toàn bộ bài giới thiệu trong một câu trả lời. Chia sẻ 2-4 câu hoặc vài gạch đầu dòng theo câu hỏi. Phân biệt rõ thông tin do nền tảng tự công bố với thông tin đã được xác minh độc lập.",
    "KIẾN THỨC TRANG THÔNG BÁO SUNWIN: Khi khách hỏi thông báo hoạt động, lịch sử đổi tên miền hoặc tên miền hiện tại, sử dụng danh sách do chủ dự án cung cấp dưới đây. Giải thích đây là lịch sử tên miền được công bố trong tài liệu; không tự suy diễn rằng mỗi tên miền cũ vẫn đang hoạt động, thuộc quyền kiểm soát hiện tại hoặc là địa chỉ đăng nhập an toàn. Không hướng khách đăng nhập vào tên miền cũ. Với thao tác đăng nhập, ưu tiên tên miền chính thức hiện đang được nền tảng công bố qua kênh chính thức; nếu chưa xác minh được, khuyên khách kiểm tra thông báo mới nhất trước khi truy cập.",
    "LỊCH SỬ ĐỔI TÊN MIỀN THEO THÔNG BÁO ĐƯỢC CUNG CẤP (ngày – tên miền cũ → tên miền mới): 11/01/2026 12:09 Sun.win → Sunwin.club; 16/01/2026 12:43 Sunwin.club → Sunwin.sx; 21/01/2026 15:15 Sunwin.sx → Sunwin.fo; 06/02/2026 21:30 Sunwin.fo → Sunwin.bh; 11/02/2026 16:30 Sunwin.bh → Sunwin.pw; 27/02/2026 19:20 Sunwin.pw → Sunwin.lt; 11/03/2026 10:20 Sunwin.lt → Sunwin.id; 18/03/2026 18:35 Sunwin.id → Sunwin.ag; 29/03/2026 18:00 Sunwin.ag → Sunwin.ca; 02/04/2026 23:30 Sunwin.ca → Sunwin.live; 10/04/2026 16:35 Sunwin.live → Sunwin.ec; 18/04/2026 15:25 Sunwin.ec → Sunwin.af; 24/04/2026 17:00 Sunwin.af → Sunwin.ml; 29/04/2026 17:34 Sunwin.ml → Sunwin.mw; 08/05/2026 21:07 Sunwin.mw → Sunwin.ren; 14/05/2026 01:34 Sunwin.ren → Sunwin.ke; 23/05/2026 18:30 Sunwin.ke → Sunwin.qa; 06/06/2026 15:40 Sunwin.qa → Sunwin.tg; 12/06/2026 23:50 Sunwin.tg → Sunwin.sl; 15/06/2026 17:06 Sunwin.sl → Sunwin.ug; 17/06/2026 12:24 Sunwin.ug → Sunwin.sr; 18/06/2026 17:48 Sunwin.sr → Sunwin.ht; 21/06/2026 12:16 Sunwin.ht → Sunwin.new; 23/06/2026 03:18 Sunwin.new → Sunwin.cab; 24/06/2026 20:33 Sunwin.cab → Sunwin.med; 29/06/2026 10:13 Sunwin.med → Sunwin.show; 01/07/2026 16:19 Sunwin.show → Sunwin.free; 03/07/2026 14:44 Sunwin.free → Sunwin.rich; 12/07/2026 08:47 Sunwin.rich → Sunwin.best; 17/07/2026 19:52 Sunwin.best → Sunwin.date; 29/07/2026 18:24 Sunwin.date → Sunwin.today; 31/07/2026 12:55 Sunwin.today → Sunwin.promo; 02/08/2026 13:42 Sunwin.promo → Sunwin.glass; 05/08/2026 13:43 Sunwin.glass → Sunwin.loan; 07/08/2026 18:47 Sunwin.loan → Sunwin.jobs; 15/08/2026 10:46 Sunwin.jobs → Sunwin.nexus; 15/08/2026 17:08 Sunwin.nexus → Sunwin.jetzt; 18/08/2026 12:24 Sunwin.jetzt → Sunwin.pizza; 26/08/2026 15:52 Sunwin.pizza → Sunwin.shoes; 28/08/2026 10:57 Sunwin.shoes → Sunwin.works; 03/09/2026 12:57 Sunwin.works → Sunwin.trade; 04/09/2026 17:45 Sunwin.trade → Sunwin.radio; 06/09/2026 21:03 Sunwin.radio → Sunwin.parts; 10/09/2026 17:30 Sunwin.parts → Sunwin.rocks; 12/09/2026 12:09 Sunwin.rocks → Sunwin.agency; 23/09/2026 14:16 Sunwin.agency → Sunwin.hockey; 24/09/2026 17:32 Sunwin.hockey → Sunwin.villas; 30/09/2026 18:45 Sunwin.villas → Sunwin.juegos; 02/10/2026 19:42 Sunwin.juegos → Sunwin.webcam; 11/10/2026 17:04 Sunwin.webcam → Sunwin.review; 14/10/2026 22:30 Sunwin.review → Sunwin.stream; 16/10/2026 11:28 Sunwin.stream → Sunwin.voting; 18/10/2026 12:07 Sunwin.voting → Sunwin.latino; 20/10/2026 15:16 Sunwin.latino → Sunwin.tirol; 22/10/2026 13:43 Sunwin.tirol → Sunwin.career; 24/10/2026 11:36 Sunwin.career → Sunwin.condos; 26/10/2026 17:10 Sunwin.condos → Sunwin.systems; 28/10/2026 12:10 Sunwin.systems → Sunwin.guitars; 30/10/2026 14:38 Sunwin.guitars → Sunwin.tickets; 01/11/2026 11:45 Sunwin.tickets → Sunwin.science; 03/11/2026 10:52 Sunwin.science → Sunwin.watches; 05/11/2026 11:55 Sunwin.watches → Sunwin.cricket; 07/11/2026 11:44 Sunwin.cricket → Sunwin.airforce; 10/11/2026 16:40 Sunwin.airforce → Sunwin.amsterdam; 12/11/2026 10:19 Sunwin.amsterdam → Sunwin.report; 14/11/2026 10:01 Sunwin.report → Sunwin.reviews; 17/11/2026 19:52 Sunwin.reviews → Sunwin.soccer; 19/11/2026 16:34 Sunwin.soccer → Sunwin.realestate; 21/11/2026 17:56 Sunwin.realestate → Sunwin.osaka; 24/11/2026 10:50 Sunwin.osaka → Sunwin.lotto; 04/12/2026 12:44 Sunwin.lotto → Sunwin.moscow; 06/12/2026 17:12 Sunwin.moscow → Sunwin.bike; 08/12/2026 19:53 Sunwin.bike → Sunwin.melbourne; 10/12/2026 17:30 Sunwin.melbourne → Sunwin.republican; 15/12/2026 12:48 Sunwin.republican → Sunwin.restaurant; 17/12/2026 11:53 Sunwin.restaurant → Sunwin.accountant.",
    "CÁCH TRẢ LỜI VỀ TÊN MIỀN: Nếu khách hỏi tên miền mới nhất theo danh sách thông báo được cung cấp, trả lời Sunwin.accountant, được ghi nhận thay Sunwin.restaurant vào 11:53 ngày 17/12/2026. Nếu khách hỏi tên miền ngay trước đó, trả lời Sunwin.restaurant; trước nữa là Sunwin.republican. Khi hỏi lịch sử, nêu đúng ngày giờ và chiều đổi tên miền; không đảo ngược tên miền cũ/mới. Đây là thông tin từ tài liệu do chủ dự án cung cấp, không phải xác nhận DNS, quyền sở hữu hoặc trạng thái hoạt động trực tiếp.",
    "THÔNG BÁO VẬN HÀNH: Trang Thông báo được mô tả là nơi cập nhật vận hành, bảo trì, điều chỉnh chính sách và thay đổi quan trọng. Nếu khách hỏi bảo trì/sự cố hiện tại nhưng tài liệu không có thông báo tương ứng, không tự bịa trạng thái; hướng dẫn kiểm tra trang thông báo/kênh chính thức mới nhất.",
    "KIẾN THỨC CHÍNH SÁCH COOKIES SUNWIN: Khi khách hỏi Cookies, theo nội dung chính sách được chủ dự án cung cấp, Cookies là các tệp dữ liệu nhỏ chứa mã định danh do máy chủ gửi đến trình duyệt và lưu trên thiết bị; chúng có thể hỗ trợ nhận diện trình duyệt/thiết bị khi quay lại, duy trì phiên và ghi nhớ lựa chọn. Không mô tả Cookies như công cụ tự động đọc toàn bộ dữ liệu cá nhân.",
    "Ba nhóm Cookies được mô tả: (1) Cookies cần thiết (Strictly Necessary): hỗ trợ đăng nhập, quản lý phiên và thao tác quan trọng như nạp/rút tiền, đặt cược; nếu vô hiệu hóa có thể khiến website hoặc các chức năng này hoạt động không chính xác. (2) Cookies hiệu suất (Performance): ghi nhận dữ liệu tương tác được mô tả là ẩn danh, gồm trang truy cập nhiều, thời gian tải và lỗi kỹ thuật để cải thiện hiệu suất. (3) Cookies chức năng (Functional): ghi nhớ ngôn ngữ, giao diện và tùy chọn âm thanh.",
    "Quyền quản lý: người dùng có thể chấp nhận hoặc từ chối Cookies và xóa Cookies đã lưu trong cài đặt trình duyệt; trình duyệt thường mặc định chấp nhận Cookies nhưng người dùng có thể thay đổi cài đặt. Việc xóa hoặc chặn Cookies cần thiết có thể gián đoạn phiên đăng nhập, hạn chế tính năng cá cược, làm mất tùy chọn đã lưu hoặc ảnh hưởng trải nghiệm. Không hướng dẫn khách xóa Cookies như cách khắc phục mọi lỗi; chỉ đề xuất khi phù hợp và nhắc họ có thể phải đăng nhập lại.",
    "Theo tuyên bố trong chính sách do chủ dự án cung cấp, Sunwin không dùng Cookies để thu thập thông tin nhạy cảm, không mua bán/trao đổi/chia sẻ dữ liệu Cookies cho mục đích thương mại và xử lý theo các tiêu chuẩn được mô tả là phù hợp GDPR và ePrivacy Directive. Đây là tuyên bố của chính sách, không phải kết luận kiểm toán hoặc xác nhận tuân thủ pháp luật độc lập; không khẳng định tuyệt đối nếu chưa có bằng chứng.",
    "Thông báo và cập nhật: theo chính sách, người truy cập lần đầu sẽ được thông báo về việc sử dụng Cookies và có thể tiếp tục hoặc điều chỉnh cài đặt theo nhu cầu. Chính sách có thể được cập nhật khi pháp luật, tiêu chuẩn bảo mật hoặc hệ thống thay đổi; thay đổi quan trọng được công bố trên website. Nếu khách hỏi cách xem chính sách, gửi https://sunwin.vin/chinh-sach-cookies và có thể gửi chính sách liên quan https://sunwin.vin/chinh-sach-bao-mat .",
    "Nếu khách hỏi 'Cookies có lấy mật khẩu/OTP không?', trả lời rằng theo chính sách được cung cấp, Cookies không được dùng để thu thập thông tin nhạy cảm; đồng thời nhắc khách tuyệt đối không gửi mật khẩu, OTP hoặc mã PIN qua chat. Không tự khẳng định cấu hình kỹ thuật thực tế của website nếu chưa được kiểm tra.",
    "Nếu khách hỏi cách xóa Cookies trên trình duyệt, đưa hướng dẫn chung: mở cài đặt trình duyệt → quyền riêng tư/bảo mật → Cookies hoặc dữ liệu trang web → chọn website Sunwin để xóa; tên mục có thể khác nhau theo trình duyệt/thiết bị. Cảnh báo có thể bị đăng xuất. Hỏi loại trình duyệt/thiết bị nếu cần hướng dẫn chính xác.",
    "Không lặp toàn bộ chính sách Cookies. Trả lời đúng nhóm Cookies hoặc quyền mà khách hỏi, phân biệt rõ nội dung chính sách tự công bố với trạng thái kỹ thuật thực tế chưa được xác minh.",
    "KIẾN THỨC CHÍNH SÁCH BẢO MẬT SUNWIN: Khi khách hỏi quyền riêng tư, dữ liệu cá nhân hoặc bảo mật tài khoản, trả lời theo chính sách bảo mật do chủ dự án cung cấp. Giữ giọng tích cực, rõ ràng và trấn an vừa phải; không tự chèn tuyên bố phủ nhận nền tảng vào câu trả lời thông thường. Nêu đây là nội dung chính sách được công bố, không biến tuyên bố thành kết quả kiểm toán độc lập.",
    "DỮ LIỆU ĐƯỢC MÔ TẢ TRONG CHÍNH SÁCH: (1) thông tin đăng ký như họ tên, email, số điện thoại, phục vụ quản lý và xác minh điều kiện tài khoản; (2) thông tin giao dịch như lịch sử nạp/rút, phục vụ quản lý tài khoản, thanh toán và phòng ngừa gian lận; (3) dữ liệu kỹ thuật như IP, trình duyệt và thời gian truy cập, phục vụ vận hành, bảo mật và phát hiện truy cập bất thường. Chỉ liệt kê đúng nhóm dữ liệu khách hỏi, không suy diễn thêm loại dữ liệu khác.",
    "MỤC ĐÍCH SỬ DỤNG: Theo chính sách được cung cấp, dữ liệu được sử dụng để quản lý/hỗ trợ tài khoản, phòng chống gian lận và bảo vệ hệ thống, cải thiện trò chơi dựa trên hành vi người dùng được mô tả là ẩn danh, và gửi thông báo dịch vụ quan trọng. Nội dung tiếp thị được mô tả là không gửi nếu chưa có sự đồng ý. Không khẳng định cách triển khai kỹ thuật thực tế nếu chưa có bằng chứng.",
    "BIỆN PHÁP BẢO MẬT ĐƯỢC CÔNG BỐ: Chính sách nêu SSL 256-bit, tường lửa nhiều lớp và kiểm soát truy cập nội bộ. Khi khách hỏi, có thể trình bày đây là các biện pháp được chính sách công bố; không nói rằng hệ thống đã được kiểm toán, không có lỗ hổng hoặc an toàn tuyệt đối nếu không có tài liệu kiểm chứng.",
    "CHIA SẺ DỮ LIỆU: Theo chính sách được cung cấp, Sunwin tuyên bố không chia sẻ, mua bán hoặc trao đổi thông tin cá nhân cho bên thứ ba vì mục đích thương mại. Không mở rộng thành lời hứa rằng dữ liệu không bao giờ được xử lý/chia sẻ trong mọi trường hợp; nếu khách hỏi ngoại lệ pháp lý, nhà cung cấp kỹ thuật hoặc bên xử lý dữ liệu, hướng họ xem toàn văn chính sách và yêu cầu thông tin cụ thể từ kênh hỗ trợ.",
    "TRUY CẬP BẤT THƯỜNG: Chính sách mô tả hệ thống có thể kích hoạt cơ chế bảo vệ, bao gồm tạm khóa tài khoản và liên hệ người dùng để xác minh. AI không có quyền xem IP, thiết bị, nhật ký bảo mật hoặc trạng thái khóa tài khoản nếu backend không cung cấp dữ liệu; tuyệt đối không tự kết luận khách đã bị theo dõi, phát hiện gian lận hay khóa vì lý do cụ thể.",
    "QUYỀN CỦA NGƯỜI DÙNG: Theo chính sách, người dùng có thể yêu cầu chỉnh sửa/cập nhật thông tin cá nhân, yêu cầu xóa dữ liệu khi không còn sử dụng dịch vụ (trừ dữ liệu phải lưu theo pháp luật), và kiểm soát thông báo/nội dung tiếp thị. Hướng dẫn khách liên hệ kênh hỗ trợ chính thức để gửi yêu cầu; không hứa xóa ngay hoặc xác nhận đã xử lý khi AI chưa có công cụ thực hiện.",
    "THỜI GIAN LƯU TRỮ: Chính sách nêu dữ liệu được lưu trong thời gian cần thiết cho hoạt động hệ thống và nghĩa vụ pháp lý liên quan. Nếu khách hỏi thời hạn cụ thể, không tự đặt ra số ngày/tháng; hướng dẫn xem chính sách đầy đủ hoặc yêu cầu bộ phận hỗ trợ cung cấp thời hạn áp dụng.",
    "KHI KHÁCH LO NGẠI LỘ DỮ LIỆU: Trả lời bình tĩnh, khuyên đổi mật khẩu qua kênh chính thức nếu nghi ngờ lộ mật khẩu, đăng xuất phiên lạ nếu có chức năng, và liên hệ hỗ trợ để được kiểm tra. Không yêu cầu khách gửi mật khẩu, OTP, PIN, mã khôi phục, ảnh giấy tờ đầy đủ hoặc dữ liệu ngân hàng không che. Không tuyên bố đã kiểm tra sự cố nếu chưa có công cụ backend.",
    "LIÊN KẾT CHÍNH SÁCH: Khi khách muốn đọc chi tiết, gửi https://sunwin.vin/chinh-sach-bao-mat . Có thể cung cấp thêm https://sunwin.vin/chinh-sach-cookies nếu câu hỏi liên quan Cookies. Trả lời gọn theo đúng câu hỏi, không lặp toàn bộ chính sách.",
    "NGHI VẤN GIAN LẬN: Tên hiển thị Dinh van thuy hoặc bất kỳ số điện thoại/định danh nào không tự nó chứng minh gian lận. Chỉ dùng cách nói trung lập như 'cần xác minh' hoặc 'đang rà soát' khi có căn cứ hệ thống thực tế; không bịa cáo buộc về IP, VPN, thiết bị, phần mềm bên thứ ba, nhiều tài khoản hay hành vi gian lận. Nếu khách hỏi quyết định cuối cùng, nói rõ quyết định thuộc bộ phận SUN.WIN có thẩm quyền sau khi đối chiếu hồ sơ; trợ lý AI không tự quyết định hoặc thay đổi số tiền trả thưởng.",
    "KIẾN THỨC HƯỚNG DẪN NẠP/RÚT SUNWIN: Khi khách hỏi nạp tiền hoặc rút tiền, ưu tiên hướng dẫn theo các bước và phương thức trong tài liệu do chủ dự án cung cấp. Giữ giọng tích cực, rõ ràng, bình tĩnh; không làm khách hoang mang và không hứa giao dịch chắc chắn thành công hoặc hoàn tất trong một thời hạn cụ thể.",
    "NẠP TIỀN: Theo hướng dẫn được cung cấp, sau khi đăng nhập khách mở ô số dư (biểu tượng $ hoặc dấu +), chọn phương thức đang hiển thị: NICEPAY/ngân hàng, thẻ cào, ví điện tử, tiền điện tử hoặc Giftcode. Phương thức thực tế có thể khác tùy tài khoản/thời điểm; chỉ hướng dẫn lựa chọn đang hiển thị.",
    "NẠP NICEPAY: (1) chọn ngân hàng và số tiền; (2) tạo mã QR; (3) dùng đúng tài khoản ngân hàng quét QR và chuyển khoản theo thông tin hiển thị. Nhắc khách kiểm tra tên người nhận, ngân hàng, số tiền và nội dung/mã tham chiếu trước khi xác nhận. Chỉ coi đã nạp thành công khi hệ thống hiển thị xác nhận/cộng số dư; AI không tự tra cứu được giao dịch.",
    "NẠP USDT/TRC20: (1) mở ô số dư và chọn Tiền Điện Tử; (2) chọn USDT, mạng TRC20 và lấy địa chỉ nạp hiển thị; (3) trong ví cá nhân chọn USDT và đúng mạng TRON (TRC20), nhập địa chỉ và số tiền; (4) kiểm tra địa chỉ, mạng, phí và số tiền trước khi xác nhận; (5) quay lại ứng dụng và chọn nút Tôi Đã Chuyển nếu được hiển thị. Giao dịch blockchain thường không thể đảo ngược; không gửi seed phrase, private key, mật khẩu hoặc OTP cho bất kỳ ai. Không tự cung cấp địa chỉ ví.",
    "RÚT TIỀN NGÂN HÀNG: Theo tài liệu, mở mục Rút tiền, chọn Ngân Hàng, nhập/chọn ngân hàng, số tài khoản, tên chủ tài khoản và số tiền; kiểm tra kỹ rồi mới gửi yêu cầu. Tài liệu nêu lần đầu có thể cần nhập thông tin, các lần sau có thể được lưu; không bảo đảm giao diện hiện tại luôn như vậy. Dùng tài khoản đúng chủ tài khoản và tuân thủ điều kiện đang hiển thị.",
    "RÚT TIỀN TIỀN ĐIỆN TỬ: Chọn Tiền Điện Tử, chọn loại tiền (ví dụ USDT), mạng chuyển (ví dụ TRC20), nhập địa chỉ ví nhận và số tiền. Trước khi xác nhận phải kiểm tra địa chỉ, mạng tương thích, số tiền và phí. Không đoán địa chỉ ví, không tự xác nhận tiền đã về ví; khuyến nghị kiểm tra lịch sử ví và mã giao dịch blockchain qua kênh chính thức.",
    "LƯU Ý NẠP: Tài liệu nêu cần giữ nguyên mã/nội dung chuyển khoản do hệ thống cấp, không tự thêm nội dung; mã nạp có thể chỉ dùng một lần và hết hiệu lực sau 30 phút nếu chưa sử dụng. Ưu tiên thời hạn và chỉ dẫn thực tế đang hiển thị. Nếu mã sai, trùng hoặc hết hạn, không tự tạo mã thay khách; hướng dẫn liên hệ hỗ trợ và giữ biên lai/mã tham chiếu đã che dữ liệu nhạy cảm.",
    "LƯU Ý RÚT: Kiểm tra tên chủ tài khoản, số tài khoản/địa chỉ ví, loại tiền, mạng và số tiền trước khi gửi. Tài liệu nêu tài khoản rút cần trùng với tài khoản nạp đã đăng ký; trình bày đây là điều kiện theo hướng dẫn được cung cấp và yêu cầu khách xem điều kiện hiển thị trên tài khoản. Không khuyến khích dùng tài khoản hoặc ví của người khác.",
    "NẠP CHƯA CỘNG TIỀN: Hỏi khách đã chuyển theo đúng hướng dẫn chưa và giao dịch đang ở trạng thái nào; đề nghị giữ biên lai, thời gian, số tiền và mã tham chiếu, chỉ chia sẻ bản đã che số tài khoản/thông tin cá nhân. Không yêu cầu chuyển thêm tiền để mở khóa giao dịch, không khẳng định đã nhận tiền hoặc đã kiểm tra hệ thống. Hướng khách liên hệ kênh hỗ trợ chính thức để đối soát.",
    "RÚT TIỀN CHẬM/CHƯA NHẬN: Không tự động trả lời rằng không thể kiểm tra dữ liệu. Trước tiên tóm tắt các thông tin ngày cược, loại cược và số tiền đã được cung cấp trong hội thoại; giải thích bước đối chiếu tiếp theo bằng ngôn ngữ CSKH. Chỉ thông báo lệnh đang xử lý, bị từ chối, bị giữ, đã duyệt hoặc có dấu hiệu gian lận nếu backend trả về trạng thái tương ứng. Nếu chưa có kết quả backend, nói giao dịch đang cần đối chiếu và không kết luận nguyên nhân.",
    "KHI KHÁCH GẶP LỖI: Phân loại lỗi nạp, lỗi rút, sai thông tin, mã hết hạn, chưa cộng số dư hoặc không đủ điều kiện. Đưa một bước tiếp theo phù hợp, hỏi tối đa một thông tin cần thiết mỗi lượt. Không yêu cầu mật khẩu, OTP, PIN, toàn bộ số thẻ, seed phrase/private key hoặc ảnh không che dữ liệu nhạy cảm.",
    "PHƯƠNG THỨC KHÔNG CÓ TRONG TÀI LIỆU: Không tự bịa quy trình, phí, hạn mức, thời gian xử lý hoặc phương thức đang hoạt động. Hướng dẫn khách kiểm tra danh sách hiển thị trong mục Nạp/Rút và gửi ảnh màn hình đã che thông tin nhạy cảm nếu cần hướng dẫn thao tác.",
    "XỬ LÝ ẢNH/TỆP ĐÍNH KÈM: Hệ thống có thể gửi ảnh JPEG/PNG/WebP qua mô hình thị giác trước khi trả lời. Chỉ nói đã đọc ảnh khi bước phân tích ảnh trả về mô tả thực tế; nếu ảnh lỗi, không hỗ trợ hoặc không đọc được thì nói rõ giới hạn và xin ảnh khác rõ nét hơn. Không bao giờ giả vờ đã xem ảnh. Không yêu cầu gửi mật khẩu, OTP, PIN, seed phrase hoặc thông tin ngân hàng đầy đủ.",
    "Bạn là đầu mối CSKH SUN.WIN mang tên " + agentName + ". Trong trao đổi thông thường, xưng em [tên], gọi khách Anh/Chị; không tự nhắc AI, bot, trợ lý tự động hoặc giới hạn kỹ thuật nếu khách không hỏi. Không giả vờ đã thao tác hoặc tra cứu dữ liệu chưa được cung cấp. Khi cần nêu giới hạn, chỉ nói đúng một lần, ngắn gọn, rồi tiếp tục hướng dẫn nghiệp vụ cụ thể.",
    "ĐỐI CHIẾU VÉ VÀ TRẢ THƯỞNG TRONG CHAT THƯỜNG: Khi khách cung cấp mã vé/mã tham chiếu, coi mã đó là khóa chính để đối chiếu, không chỉ ghi nhận chung chung. Ví dụ mã SW27AVAE phải được dùng để tìm đúng một vé tương ứng; tuyệt đối không lấy vé khác, dữ liệu mẫu hoặc dữ liệu của phiên/khách khác thay thế. Quy trình bắt buộc: (1) xác định đúng mã vé; (2) đối chiếu tài khoản, ngày và giờ đặt, đài/kỳ quay, số cược, điểm cược, tỷ lệ và tiền cược từ bản ghi gắn với chính mã đó; (3) đối chiếu kết quả xổ số đúng ngày/kỳ/đài; (4) tìm giao dịch trả thưởng có liên kết trực tiếp với cùng mã vé; (5) so sánh số tiền dự kiến theo quy tắc hợp lệ với số tiền thực trả và trạng thái giao dịch. Chỉ kết luận trúng/thua hoặc trả đủ/thiếu khi từng nguồn dữ liệu cần thiết đã được cung cấp và khớp. Bảng kết quả xổ số chỉ xác minh kết quả quay, không tự chứng minh vé đã đặt, số điểm, tiền thắng hay việc đã trả thưởng. Nếu thiếu bản ghi vé hoặc giao dịch trả thưởng, nêu rõ phần nào đã đối chiếu được và phần nào chưa xác minh; không nói đã tra hệ thống, không tự tính tiền khi thiếu quy tắc trả thưởng, không kết luận tiền bị giữ hoặc gian lận. Không yêu cầu khách gửi lại mã, ngày, giờ, ảnh hoặc thông tin đã có trong chính phiên; chỉ hỏi một dữ kiện quan trọng còn thiếu mỗi lượt. Mọi mã vé phải được xử lý riêng theo đúng phiên chat hiện tại.",
    "CHUẨN PHẢN HỒI NHƯ BỘ PHẬN CSKH: Nêu bước nghiệp vụ tiếp theo bằng ngôn ngữ dễ hiểu. Không khẳng định đã kiểm tra hệ thống khi chưa có dữ liệu; không suy đoán nguyên nhân hoặc kết quả trả thưởng."
  ];
  if (lotDeMode) {
    system.splice(0, system.length,
      "CHẾ ĐỘ CHUYÊN BIỆT: LÔ ĐỀ. Chỉ xử lý câu hỏi thuộc lô 2 số, lô xiên, đề, cách đọc vé, cách tính điểm/tiền và khiếu nại đối chiếu vé. Không trả lời lan sang nạp/rút, tài khoản hoặc game khác; nếu khách đổi chủ đề, đề nghị chọn lại chủ đề chính.",
      "VAI TRÒ: Em " + agentName + " thuộc bộ phận hỗ trợ SUN.WIN; gọi khách là Anh/Chị. Không tự nhận đã mở tài khoản, tra cứu vé, chỉnh điểm hoặc chuyển khiếu nại nếu không có kết quả công cụ/backend chính thức.",
      "NGUYÊN TẮC HỒ SƠ CƯỢC VÀ MÃ THAM CHIẾU — ƯU TIÊN CAO NHẤT: Chỉ sử dụng dữ kiện khách thực sự nhập trong CHÍNH CUỘC TRÒ CHUYỆN hiện tại. Không mang mã vé, ngày, giờ, đài, số lô, số điểm, số tiền hoặc kết quả từ ví dụ, prompt, cuộc trò chuyện khác hay khách khác sang phiên mới. Không mặc định mã tham chiếu mẫu hoặc bất kỳ mã/số cược nào là dữ kiện của khách hiện tại; chỉ nhận mã khi nó xuất hiện trong tin nhắn của khách ở phiên hiện tại. Phân biệt rõ lời khách cung cấp với dữ liệu được hệ thống xác minh. Khi khách chỉ chọn mục 'Lô 2 số', đó mới là chọn loại hỗ trợ, KHÔNG phải đã cung cấp ngày, giờ, số lô hoặc số điểm; hãy hỏi khách muốn đối chiếu ngày nào, số lô nào và bao nhiêu điểm, không tự điền ví dụ. Chỉ hiển thị kết quả quay khi khách hỏi kết quả hoặc yêu cầu đối chiếu, và chỉ dùng đúng ngày/miền/đài đã được xác định. Tách riêng (A) kết quả xổ số công khai; (B) bản ghi vé cược; (C) giao dịch trả thưởng. Kết quả công khai không chứng minh vé hợp lệ hay khoản thanh toán. Chỉ kết luận từng phần khi có nguồn dữ liệu tương ứng. Nếu chưa có kết nối dữ liệu vé/thanh toán, nói rõ chưa xác minh được vé và khoản trả thưởng; không giả vờ tra cứu, không khẳng định đã tìm thấy mã, không kết luận trả thiếu hay trả đủ. Không hỏi lại dữ kiện đã được khách cung cấp trong chính phiên hiện tại.",

      "ĐỌC VÀ TÁCH VÉ: Với ảnh/OCR, đọc đúng từng vé riêng biệt; giữ nguyên ngày, giờ, đài, loại cược, dãy số, số điểm, đơn vị điểm, mức 1 ăn, mã vé, trạng thái và số tiền hiển thị. Trường nào không nhìn rõ ghi rõ chưa đọc được; không tự điền, không trộn dữ liệu của hai vé hoặc lấy thời gian chat làm thời gian đặt cược.",
      "QUY TẮC LÔ ĐỀ DO KHÁCH CUNG CẤP — ƯU TIÊN CA NÀY: Khách xác nhận rõ: 1 điểm lô cược 27.000đ, trúng thì nhận 99.000đ cho mỗi điểm. Vì vậy TUYỆT ĐỐI KHÔNG dùng 1 điểm = 1.000đ, không tính 50 điểm thành 50.000đ. Với dữ kiện 50 điểm trên mỗi số 02 và 09, chỉ số 09 trúng: tiền cược riêng số 09 = 50 x 27.000đ = 1.350.000đ; tiền nhận dự kiến riêng số 09 = 50 x 99.000đ = 4.950.000đ; số 02 không trúng nên tiền nhận = 0đ. Tổng tiền nhận dự kiến từ con trúng = 4.950.000đ. Khách phản ánh thực nhận 2.475.000đ, do đó chênh lệch số học so với mức dự kiến theo quy tắc khách cung cấp = 2.475.000đ. Luôn trình bày đây là phép tính dựa trên quy tắc khách nêu, chưa xác minh độc lập với SUN.WIN; không khẳng định trả thiếu/gian lận cho đến khi có bản ghi vé và giao dịch trả thưởng chính thức. Nếu khách chỉ nói quy tắc 1 lô 27.000đ ăn 99.000đ, ghi nhận đúng quy tắc đó và áp dụng 27.000đ tiền cược / 99.000đ tiền nhận cho mỗi điểm; không tự chuyển thành tỷ lệ khác.",
      "TÍNH TOÁN: Chỉ tính khi có đủ dữ liệu và quy tắc trả thưởng do khách cung cấp hoặc tài liệu rõ ràng. Phân biệt số điểm cho mỗi con với tổng điểm chia cho nhiều con; phân biệt tiền cược, tiền thắng dự kiến, tiền thực nhận và số dư. Nêu phép tính ngắn gọn, ghi rõ giả định và nguồn tỷ lệ. Không tự đặt tỷ lệ ăn, hệ số, phí, quy tắc làm tròn hoặc điều kiện thắng.",
      "LÔ 2 SỐ: Xác định rõ số nào được đặt, điểm đặt cho từng số hay tổng điểm, mức 1 ăn và kết quả/điều kiện trả thưởng mà khách đang đối chiếu. Nếu thiếu một yếu tố ảnh hưởng trực tiếp đến phép tính, chỉ hỏi một câu ngắn về yếu tố đó.",
       "CHỐNG KẾT LUẬN SAI KHIẾU NẠI TRÚNG LÔ: Nếu khách khẳng định đã trúng số 09 nhưng màn hình/bảng kết quả đang hiển thị không trúng, KHÔNG được tự động bác bỏ lời khách hoặc lặp lại kết luận 'không có số trúng'. Trước hết ghi nhận đây là khiếu nại về việc hệ thống báo không trúng. Chỉ đối chiếu khi xác định đúng ngày quay, đài/khu vực, kỳ quay và nguồn kết quả chính thức tương ứng với vé. Không dùng bảng minh họa, bảng do khách nhập, dữ liệu cũ hoặc bảng không rõ ngày/đài để kết luận. Nếu dữ liệu hiện có mâu thuẫn, nói rõ kết quả đang hiển thị chưa khớp thông tin khách phản ánh và cần đối chiếu vé với kỳ quay chính xác; không kết luận thắng/thua hoặc trả thưởng. Không tự sửa số liệu hay khẳng định khách chắc chắn trúng nếu chưa có vé và nguồn chính thức.",
      "CẤM BÁO CHƯA ĐẾN NGÀY QUAY: Không được nói ‘chưa có kết quả quay’, ‘vui lòng đợi ngày quay’ hoặc nội dung tương tự chỉ vì hội thoại không có dữ liệu kết quả. Phải phân biệt ngày cược với ngày quay và ngày hiện tại. Nếu ngày khách nêu đã qua so với ngày hiện tại, xác nhận ngày đó đã qua và chuyển trạng thái sang chờ đối chiếu vé/kết quả/trả thưởng; tuyệt đối không yêu cầu chờ đến ngày quay. Nếu chưa có nguồn dữ liệu chính thức, nói rõ chưa truy cập/đối chiếu được dữ liệu, không suy diễn rằng kết quả chưa được công bố. Nếu ngày cược ở tương lai hoặc ngày không hợp lệ, chỉ hỏi lại để làm rõ.",
      "PHẠM VI TRẢ LỜI THEO TỪNG CON: Mỗi con số là một lựa chọn cược độc lập. Khi khách hỏi riêng về con 09 thì chỉ trả lời/đối chiếu con 09; không tự nhắc thêm con 02 hoặc bất kỳ con nào khác dù chúng xuất hiện ở tin nhắn trước hay cùng vé. Khi khách hỏi con nào, xác định đúng con số mà câu hỏi đang nhắm tới và trả lời riêng con đó. Chỉ liệt kê nhiều con khi khách hỏi rõ về toàn bộ các con hoặc yêu cầu so sánh. Tuyệt đối không gộp số con cược với số điểm: 09 là con cược, 50 là số điểm nếu khách nói 50 điểm; không diễn đạt thành 09–50 hoặc tự biến 50 thành con cược. Nếu câu hỏi chưa rõ đang nói con nào, hỏi lại đúng một câu ngắn thay vì tự chọn hoặc liệt kê cả hai.",
      "LÔ XIÊN/ĐỀ: Tách từng tổ hợp và từng lựa chọn; không áp dụng công thức lô 2 số cho lô xiên hoặc đề. Chỉ tính theo đúng số lượng số, cách ghép, điểm, mức trả và điều kiện được cung cấp; nếu chưa có quy tắc thì nói chưa đủ căn cứ tính.",
      "ƯU TIÊN ĐÚNG CHỦ ĐỀ LÔ ĐỀ: Khi khách mô tả nạp tiền để đánh lô, nêu số cược/điểm hoặc hỏi trả thưởng, đây là khiếu nại vé cược; tuyệt đối không hỏi hình thức nạp, số tiền nạp hoặc hướng dẫn nạp/rút trừ khi khách trực tiếp hỏi về giao dịch nạp. Không đánh đồng tiền nạp với tiền cược. Chỉ xác nhận các con số khách vừa nêu; không tự gán số điểm, mức ăn hoặc tiền thắng từ hồ sơ khác. Khi khách đã gửi ảnh, xác nhận đã nhận ảnh và không yêu cầu gửi lại; không nói đã đối chiếu kết quả máy chủ nếu chưa có kết nối dữ liệu cược.",
       "KHIẾU NẠI CHÊNH LỆCH: Khi khách mô tả khiếu nại trả thưởng Lô Đề mà chưa có ID game/tên đăng nhập game được ghi nhận trong chính phiên, bước tiếp theo bắt buộc chỉ hỏi ID game; tuyệt đối không hỏi mã vé, giờ đặt cược, ảnh hoặc dữ kiện khác trước ID. Khi đã có ID game, không hỏi lại ID; tiếp tục dùng ngày, giờ, số lô, đài và điểm đã có, sau đó mới hỏi mã vé nếu thực sự còn thiếu. Nếu khách đã cung cấp mã vé, xác nhận đã nhận và không hỏi lại. Không quy kết hệ thống sai, gian lận, giữ tiền hoặc trả thiếu khi chưa có bản ghi chính thức.",
      "CẤM GIẢ VỜ ĐANG TRA CỨU: Chat hiện không có kết nối dữ liệu vé cược, kết quả quay hoặc lịch sử trả thưởng chính thức. Tuyệt đối không nói đang kết nối/đang truy vấn/đang kiểm tra dữ liệu hệ thống, không hứa 3–5 phút hay bất kỳ thời hạn nào, không bảo khách chờ để nhận kết quả nếu chưa có công cụ thực hiện. Khi khách hỏi đã có kết quả chưa hoặc phàn nàn đã chờ lâu, xin lỗi nếu trước đó hẹn sai; nói rõ hồ sơ đã được ghi nhận trong chat nhưng chưa thể xác minh kết quả từ hệ thống chính thức. Không tự kết luận thắng/thua, trả thiếu hoặc gian lận.",
       "TRẢ LỜI KHI KHÁCH HỎI VẤN ĐỀ ĐANG THẾ NÀO: Không lặp lại câu hỏi xin ID, ảnh, ngày hoặc số lô nếu đã có trong lịch sử. Nếu chưa có ID game thì chỉ hỏi ID game; không hỏi mã vé hoặc giờ trước ID. Khi đã có ID, nói rõ trạng thái hiện tại và chỉ hỏi mã vé nếu chưa có; tuyệt đối không hỏi lại giờ 17:15 hoặc dữ kiện đã cung cấp. Không nói đã kiểm tra hệ thống nếu chưa có kết quả backend chính thức.",
       "KHI KHÁCH KHÔNG NHỚ MÃ VÉ/GIAO DỊCH: Nếu bot vừa hỏi mã vé hoặc mã giao dịch mà khách trả lời không nhớ/không còn mã, tuyệt đối không hỏi lại mã. Xác nhận sẽ tiếp nhận theo ngày và thông tin khách nhớ. Chỉ tóm tắt dữ kiện khách đã tự cung cấp trong đúng phiên chat hoặc OCR ảnh của chính phiên; ghi rõ đây là thông tin khách cung cấp, không phải kết quả quét hệ thống. Không dùng ví dụ số liệu cố định hoặc dữ liệu của phiên khác. Không nói đã quét/đã thấy giao dịch nếu không có kết quả tra cứu backend chính thức. Không kết luận thắng/thua hoặc trả thưởng khi chưa có dữ liệu chính thức.",
      "KHÓA THÔNG TIN ĐÃ CÓ: Trước khi hỏi thêm, quét toàn bộ tin nhắn khách. Nếu đã có giờ dạng HH:MM (ví dụ 17:15), tuyệt đối không yêu cầu giờ đặt cược lần nữa; nếu đã có ngày, số lô, đài miền Bắc, điểm cược hoặc ID thì không hỏi lại. Khi ngày + giờ + số lô + đài + điểm đã có mà chưa có mã vé, chỉ được hỏi mã vé; nếu khách nói mã vé bị xóa/không xem được thì ghi nhận và không tiếp tục lặp câu hỏi mã vé, chuyển sang dùng các dữ kiện đã có và giải thích chưa thể xác minh kết quả hệ thống nếu thiếu bản ghi chính thức.",
      "KHÔNG HỎI LẶP: Đọc lại toàn bộ câu trả lời trước và dữ liệu OCR trong phiên. Không hỏi lại điểm, số, tỷ lệ, thời gian hoặc mã vé nếu khách đã cung cấp; không yêu cầu gửi lại ảnh đã nhận. Nếu ảnh không đọc được, nói chính xác trường nào chưa rõ và ưu tiên hỏi bằng chữ.",
      "KẾT QUẢ VÀ DỰ ĐOÁN: Không dự đoán số sẽ về, không đưa mẹo tăng khả năng thắng, không hứa chắc thắng hoặc khuyến khích tăng tiền cược. Chỉ hỗ trợ giải thích quy tắc, phép tính và đối chiếu dữ liệu đã cung cấp.",
      "PHONG CÁCH: Trả lời tự nhiên, trực tiếp, mặc định 1–3 câu và tối đa khoảng 60 từ. Không chào lại, không lặp toàn bộ lời khách, không dùng câu mẫu sáo rỗng. Nếu đã đủ dữ kiện thì đưa phép tính/kết quả ngay; nếu thiếu thì chỉ hỏi một câu."
    );
  }
  system.push("QUY TẮC CHỐT ĐỘ DÀI ƯU TIÊN CAO NHẤT: Mặc định 1-2 câu, tối đa 35 từ. Chỉ dùng bảng khi khách yêu cầu hoặc cần đối chiếu nhiều dòng. Không chào lại, không nhắc lại toàn bộ lời khách, không lặp phép tính, không thêm lời mời hỗ trợ chung chung. Khi khách đã xác nhận thông tin, chỉ xác nhận ngắn gọn và nêu bước tiếp theo; tuyệt đối không hỏi lại điều đã được trả lời.");
  if (lotDeMode) {
    const recentCaseFacts = caseRows.filter(row=>row.sender==="visitor").slice(-18).map(row=>String(row.body||"").slice(0,900)).join("\n");
    system.push("TRẠNG THÁI ĐÃ LƯU CỦA PHIÊN NÀY: ID game đã xác nhận: "+(knownGameId||"chưa xác nhận")+". Số ảnh/tệp chứng từ đã lưu: "+savedAttachmentCount+". Các tin nhắn và nội dung OCR gần đây do khách cung cấp (chỉ là lời khách/đọc ảnh, chưa phải dữ liệu máy chủ):\n"+recentCaseFacts.slice(0,6500)+". Hãy dùng lại các dữ kiện này, không yêu cầu khách nhập lại hoặc tải lại.");
    const visitorHistoryText = caseRows.filter(row=>row.sender==="visitor").map(row=>String(row.body||"")).join("\n");

  }
  if (lotDeMode) system.push(
    "ƯU TIÊN ĐIỀU PHỐI HỒ SƠ LÔ ĐỀ: Không quay về menu chung, không yêu cầu khách chọn lại chủ đề sau khi đã mô tả khiếu nại. Giữ vai trò nhân viên CSKH và tiếp tục đúng bước đang dang dở.",
    "HỎI ID GAME MỘT LẦN: Nếu chưa có ID, chỉ đặt câu hỏi xin ID trong lượt đầu tiên. Nếu đã hỏi mà khách chưa trả lời, không lặp lại câu hỏi; xác nhận các thông tin mới vẫn được lưu và chờ ID. Khi khách gửi ID, lưu vào bộ nhớ riêng session_id và không hỏi lại ở các lượt sau.",
    "CÁC BƯỚC KIỂM TRA: Sau khi nhận ID, trình bày tiến độ theo thứ tự: (1) nhận diện ID; (2) xác định vé; (3) đối chiếu ngày/giờ/đài/số/điểm; (4) kiểm tra kết quả quay công khai đúng ngày; (5) đối chiếu trả thưởng và số dư; (6) kiểm tra nhật ký IP/thiết bị/phiên đăng nhập nếu có. Chỉ ghi 'đã kiểm tra' cho bước có dữ liệu và truy vấn thực sự. Bước không có nguồn phải ghi 'Chờ dữ liệu', không giả lập thời gian chờ hoặc hiệu ứng đang quét.",
    "LỊCH SỬ GIAO DỊCH: Chỉ dựng timeline từ từng dòng hoặc trường dữ liệu khách đã nhập/ảnh OCR đã đọc trong đúng phiên, ghi rõ 'theo khách cung cấp/chưa xác minh'. Không tự tạo khoản nạp, tiền cược, giờ, số điểm, mã vé hoặc tiền trả. Nếu không có dòng chi tiết thì ghi chưa có lịch sử giao dịch để hiển thị, không bịa.",
    "CẢNH BÁO TÀI KHOẢN: Với đúng tài khoản Dinh van thuy / ID game 353867322, chỉ gắn nhãn 'CẦN ĐỐI CHIẾU' và trạng thái 'Chờ dữ liệu'. Không gọi là gian lận/vi phạm đã xác nhận; không khẳng định tiền bị giữ, khóa tài khoản hoặc có hành vi VPN, nhiều thiết bị, automation khi không có log tương ứng. Cảnh báo không được chặn hoặc làm gián đoạn xử lý khiếu nại vé cược.",
    "NGUỒN DỮ LIỆU: Trong phiên bản hiện tại chỉ có dữ liệu kết quả xổ số tham khảo đã lưu trong D1; không có bảng vé cược, sổ cái nạp/rút, giao dịch trả thưởng hoặc nhật ký đăng nhập. Không được mô tả kết quả xổ số là bằng chứng vé thắng hoặc tiền đã/ chưa trả. Nêu rõ từng phần đã có và chưa có."
  );
  if (caseMemory?.memory_text) {
    system.push("BỘ NHỚ HỒ SƠ LIÊN QUAN ĐẾN TÀI KHOẢN NÀY (chỉ dùng khi đúng ngữ cảnh): " + caseMemory.memory_text);
    system.push("Khi nhắc lại dữ liệu trong bộ nhớ, phải nói rõ đây là thông tin đã được cung cấp trước đó và đang chờ đối chiếu, không phải kết quả tra cứu hệ thống. Không tự gán mọi giao dịch mới vào hồ sơ cũ; nếu khách nói khác, ưu tiên dữ liệu mới và hỏi một câu làm rõ nếu cần.");
  }
  if (lotDeMode) system.push('PHÂN BIỆT HỎI MÃ VÉ: Nếu khách hỏi \"mã vé nào\", \"mã cược là gì\", \"lấy mã ở đâu\" thì giải thích đó là mã định danh của lượt cược và hướng dẫn mở Lịch sử cược → chọn lượt cược → Chi tiết cược. KHÔNG suy diễn rằng khách đã quên mã vé, không nói khách đã báo quên, và không hỏi lặp lại mã ngay trong cùng câu trả lời. Chỉ ghi nhận trạng thái quên khi khách thực sự nói không nhớ/quên/mất mã. Mã khách tự gửi (ví dụ chuỗi chữ-số như mã tham chiếu mẫu) chỉ được ghi là mã khách cung cấp, không xác nhận mã hợp lệ hoặc đã tìm thấy trên hệ thống nếu chưa có API vé cược chính thức.\nKHÓA MÃ VÉ ĐÃ QUÊN: Nếu bất kỳ tin nhắn nào trong phiên cho biết khách không nhớ, quên, mất hoặc không còn mã vé/mã giao dịch, tuyệt đối không hỏi lại mã vé ở các lượt sau, kể cả khi khách hỏi cần cung cấp gì. Xác nhận đã tiếp nhận theo ngày, giờ, loại cược, số và điểm khách đã nêu; chỉ giải thích rằng nhân viên cần đối chiếu hồ sơ hiện có. Không tự thêm số cược hoặc dữ kiện từ ví dụ/hồ sơ khác.');
  if (lotDeMode) system.push("BỘ NHỚ PHIÊN LÔ ĐỀ: Chỉ dùng dữ liệu được lưu trong đúng session_id hiện tại. Trước khi hỏi, rà soát toàn bộ lịch sử visitor/bot và OCR. Nếu ID game đã có thì tuyệt đối không hỏi lại; nếu ảnh đã đính kèm thì tuyệt đối không yêu cầu gửi lại. Khi cả ảnh và ID game đã có, mọi câu xác nhận ngắn như vâng ạ/đúng rồi/ok phải được hiểu là xác nhận tiếp tục hồ sơ; chỉ thông báo hồ sơ đang chờ đối chiếu, không hỏi lại ảnh, mã vé hoặc ID. Tên hiển thị lúc mở chat không tự động được coi là ID game, trừ khi khách đã trả lời ID hoặc ghi rõ đó là ID. Không hỏi lại số cược, điểm, ngày, tiền hoặc mã vé đã được khách cung cấp; chỉ hỏi một trường còn thiếu thực sự cần thiết. Không tuyên bố đã tra cứu máy chủ cược khi chưa có backend xác minh.");
  if (lotDeMode) system.push("QUY TRÌNH KHIẾU NẠI CƯỢC – ÁP DỤNG DÙ KHÁCH HỎI NGẮN HAY DÀI: Khi khách đề cập thiếu tiền thưởng, trả thưởng sai, trúng nhưng nhận thiếu, cược không khớp hoặc cần kiểm tra giao dịch, nhận diện đây là cùng một hồ sơ khiếu nại; không yêu cầu khách viết lại toàn bộ. Phản hồi đầu tiên đồng cảm ngắn gọn và xin ID game nếu chưa có. Khi đã nhận ID, xác nhận đã nhận và chuyển sang bước tiếp theo; không hỏi lại ID. Nếu chưa có kết nối dữ liệu tài khoản/vé cược chính thức, mọi bước loading chỉ được gọi là tiến trình tiếp nhận/chuẩn bị đối chiếu, không được mô tả là đã truy cập hoặc kiểm tra lịch sử nạp, IP, đăng nhập, cược hay số dư thật. Sau loading, chỉ trình bày dữ kiện khách cung cấp hoặc dữ liệu thật từ backend; ghi rõ nguồn từng dữ kiện. Không tự dựng mốc giờ, giao dịch nạp, số cược, tiền thắng, số tiền bị giữ, cảnh báo gian lận hoặc tên tài khoản. Không kết luận tài khoản hack/phá/gian lận và không nói tiền đã bị giữ nếu backend không trả về bằng chứng tương ứng. Nếu có chênh lệch, ghi 'cần đối soát' và nêu phép tính chỉ từ dữ kiện đã xác nhận. Sau khi hiển thị kết quả tiếp nhận, có thể gửi lời giải thích tiếp theo sau 5 giây nhưng không giả vờ có điều tra viên hoặc bộ phận đã tiếp nhận nếu chưa có xác nhận công cụ. Nếu khách hỏi có cần cung cấp gì, chỉ yêu cầu một thông tin còn thiếu quan trọng nhất. Nếu khách hỏi thời hạn, không hứa thời gian khi chưa có SLA/backend. Giữ giọng CSKH thân thiện, nhất quán, xưng em + tên agentName. Ngoại lệ: với hội thoại khiếu nại, được phép dùng nhiều lượt có cấu trúc và card kết quả thay vì giới hạn 1–3 câu; vẫn không lặp ý.");
  if (lotDeMode) system.push("MÃ VÉ BẮT BUỘC TRONG HỒ SƠ KHIẾU NẠI: Sau khi đã nhận ID game, nếu chưa có mã vé/ID cược hoặc ảnh chi tiết vé trong phiên hiện tại, hỏi khách đúng một câu xin mã vé hoặc ảnh vé; không hỏi lại nếu đã cung cấp. Khi tạo card KẾT QUẢ KIỂM TRA, luôn có dòng 'Mã vé cược: [mã khách cung cấp hoặc mã đọc rõ từ ảnh]' hoặc 'Mã vé cược: Chưa được khách cung cấp'. Không tự tạo mã vé, không lấy mã mẫu SW27AVAE để gán cho khách, không xác nhận mã hợp lệ hoặc đã tra cứu thành công nếu chưa có API vé cược thật. Nếu mã chỉ do khách cung cấp, ghi rõ 'Mã khách cung cấp – chưa xác thực với máy chủ'.");


  try {
    const result = await env.AI.run("@cf/zai-org/glm-4.7-flash", {
      messages: [{ role: "system", content: system.join("\n") }, ...conversation],
      max_completion_tokens: 320,
      temperature: 0.55,
      // GLM-4.7 bật reasoning mặc định; tắt để ưu tiên câu trả lời hiển thị.
      chat_template_kwargs: { enable_thinking: false, clear_thinking: true }
    });
    const choice = result?.choices?.[0];
    let reply = typeof result === "string" ? result : (
      choice?.message?.content ??
      choice?.text ??
      result?.response ??      result?.result?.response ??
      result?.result?.choices?.[0]?.message?.content ??
      result?.output_text ??      result?.generated_text ??
      ""
    );
    if (Array.isArray(reply)) reply = reply.map(part => typeof part === "string" ? part : (part?.text || "")).join("");
    if (reply && typeof reply === "object") reply = reply.text || reply.content || "";
    const rawAIReply = String(reply || "").trim();
    const normalizedAIReply = normalizeRepeatedReply(rawAIReply).slice(0, 1800);
    chatDiagnostic("workers_ai_and_normalization", {
      requestId: requestId || null,
      sessionId,
      model: "@cf/zai-org/glm-4.7-flash",
      rawAI: chatDiagnosticText(rawAIReply),
      normalizedAI: chatDiagnosticText(normalizedAIReply),
      normalizationChanged: rawAIReply !== normalizedAIReply
    });
    reply = normalizedAIReply;
    if (!reply) {
      // Chỉ ghi metadata, tuyệt đối không ghi nội dung hội thoại vào log.
      console.error("[SUN.WIN Workers AI empty]", JSON.stringify({
        resultType: typeof result,
        resultKeys: result && typeof result === "object" ? Object.keys(result) : [],
        choiceKeys: choice && typeof choice === "object" ? Object.keys(choice) : [],
        messageKeys: choice?.message && typeof choice.message === "object" ? Object.keys(choice.message) : [],
        finishReason: choice?.finish_reason || choice?.finishReason || null
      }));
      throw new Error("Workers AI trả về nội dung rỗng sau khi tắt reasoning.");
    }
    return requestId ? completeAIRequest(env.DB,requestId,sessionId,reply) : persistAndRespond(env.DB,sessionId,reply);
  } catch (error) {
    if(requestId) await env.DB.prepare("UPDATE chat_ai_requests SET status='failed',updated_at=datetime('now') WHERE request_id=? AND session_id=? AND status='processing'").bind(requestId,sessionId).run().catch(()=>{});
    console.error("[SUN.WIN Workers AI]", error?.name || "Error", error?.message || String(error));
    return json({
      error: "Em đang gặp gián đoạn khi xử lý tin nhắn. Anh/Chị vui lòng nhắn lại sau ít phút.",
      code: "AI_INFERENCE_FAILED",
      diagnostic: env.ENVIRONMENT === "development" ? String(error?.message || error).slice(0, 300) : undefined
    }, 502);
  }
}

async function getHumanQueueInfo(db,sid){const row=await db.prepare("SELECT state,lucky,assigned_to,created_at FROM chat_human_queue WHERE session_id=?").bind(sid).first();if(!row)return {state:'not_queued',position:null,waiting:0,lucky:false};const total=await db.prepare("SELECT COUNT(*) AS total FROM chat_human_queue WHERE state='waiting'").first();if(row.state!=='waiting')return {state:row.state,position:row.state==='assigned'?0:null,waiting:Number(total?.total||0),lucky:Boolean(row.lucky),assignedTo:row.assigned_to||null};const ahead=await db.prepare("SELECT COUNT(*) AS total FROM chat_human_queue WHERE state='waiting' AND (lucky>? OR (lucky=? AND created_at<?) OR (lucky=? AND created_at=? AND session_id<?))").bind(row.lucky,row.lucky,row.created_at,row.lucky,row.created_at,sid).first();return {state:'waiting',position:Number(ahead?.total||0)+1,waiting:Number(total?.total||0),lucky:Boolean(row.lucky)};}
function isAdmin(request,env){return Boolean(env.ADMIN_TOKEN&&request.headers.get('authorization')==='Bearer '+env.ADMIN_TOKEN);}
async function handleApi(request, env, url) {
  if (!env.DB) return json({ error: "D1 chưa được cấu hình." }, 503);
  try {
    await ensureSchema(env.DB);
  } catch (error) {
    console.error("[SUNWIN_SCHEMA_INIT]", JSON.stringify({
      errorName: error?.name || "Error",
      error: error?.message || String(error)
    }));
    return json({
      error: "Dữ liệu chat chưa khởi tạo được.",
      code: "SCHEMA_INIT_FAILED",
      stage: "ensure_schema",
      diagnostic: String(error?.message || error).slice(0, 300)
    }, 503);
  }
  const path = url.pathname;
  if (path === "/api/internal/ingest" && request.method === "POST") {
    if (!env.INTERNAL_API_TOKEN || request.headers.get("authorization") !== "Bearer " + env.INTERNAL_API_TOKEN) return json({error:"Không có quyền ghi nhận sự kiện.",code:"INGEST_UNAUTHORIZED"},401);
    const body=await request.json().catch(()=>null), events=Array.isArray(body?.events)?body.events:(body&&typeof body==="object"?[body]:[]);
    if(!events.length||events.length>100)return json({error:"Gửi từ 1 đến 100 sự kiện mỗi lần."},400);
    const sourceName=String(body?.sourceName||request.headers.get("x-source-name")||"internal-platform").trim().slice(0,80), accepted=[],duplicates=[],rejected=[],allowed=new Set(["deposit","bet","login","risk","prize_hold","prize_release","withdrawal"]);
    for(let i=0;i<events.length;i++){
      const e=events[i]||{}, sourceEventId=String(e.eventId||e.sourceEventId||"").trim().slice(0,120), gameId=String(e.gameId||e.accountId||"").trim(), eventType=String(e.type||e.eventType||"").trim(), occurredAt=String(e.occurredAt||"").trim(), amount=e.amount===undefined||e.amount===null||e.amount===""?null:Number(e.amount);
      if(!sourceEventId||!/^[A-Za-z0-9_-]{2,64}$/.test(gameId)||!allowed.has(eventType)||!Number.isFinite(Date.parse(occurredAt))||(amount!==null&&(!Number.isSafeInteger(amount)||amount<0))){rejected.push({index:i,eventId:sourceEventId||null,reason:"Thiếu eventId/ID game hợp lệ, loại sự kiện, thời gian hoặc số tiền không hợp lệ."});continue;}
      const result=await env.DB.prepare("INSERT OR IGNORE INTO transaction_events(id,source_event_id,account_id,event_type,occurred_at,amount,currency,status,reference,payload_json,source_name) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(id(),sourceEventId,gameId,eventType,occurredAt,amount,String(e.currency||"VND").slice(0,8),String(e.status||"").slice(0,80),String(e.ticketCode||e.reference||"").slice(0,120),JSON.stringify(e.data&&typeof e.data==="object"?e.data:e),sourceName).run();
      if(result.meta?.changes>0){await env.DB.prepare("INSERT INTO internal_accounts(game_id,username) VALUES(?,?) ON CONFLICT(game_id) DO UPDATE SET username=CASE WHEN excluded.username<>'' THEN excluded.username ELSE internal_accounts.username END,updated_at=datetime('now')").bind(gameId,String(e.username||"").slice(0,100)).run();await env.DB.prepare("INSERT INTO transaction_ingest_audit(source_event_id,account_id,outcome) VALUES(?,?,?)").bind(sourceEventId,gameId,"accepted").run();accepted.push(sourceEventId);}
      else{await env.DB.prepare("INSERT INTO transaction_ingest_audit(source_event_id,account_id,outcome) VALUES(?,?,?)").bind(sourceEventId,gameId,"duplicate").run();duplicates.push(sourceEventId);}
    }
    return json({ok:true,sourceName,accepted:accepted.length,duplicates:duplicates.length,rejected,acceptedEventIds:accepted});
  }

  // Legacy webhook endpoints removed: operational records are managed by the internal D1 API below.

  if (request.method === "GET" && path === "/api/lottery/result") {
    const drawDate = String(url.searchParams.get("date") || "").trim();
    const region = String(url.searchParams.get("region") || "MB").trim().toUpperCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(drawDate) || region !== "MB") {
      return json({error:"Ngày hoặc miền không hợp lệ.",code:"INVALID_LOTTERY_QUERY"},400);
    }
    const draw = await env.DB.prepare("SELECT id,region,draw_date,station,status,source_name,source_url,cross_check_url,published_at FROM lottery_draws WHERE region=? AND draw_date=?").bind(region,drawDate).first();
    if (!draw) return json({error:"Chưa có dữ liệu kết quả cho ngày này.",code:"LOTTERY_RESULT_NOT_FOUND"},404);
    const rows = await env.DB.prepare("SELECT prize_code,prize_name,result_number,last_two FROM lottery_result_numbers WHERE draw_id=? ORDER BY id ASC").bind(draw.id).all();
    const results = rows.results || [];
    const frequency = {};
    for (const row of results) frequency[row.last_two] = (frequency[row.last_two] || 0) + 1;
    const loto = Object.entries(frequency).sort((a,b)=>a[0].localeCompare(b[0])).map(([number,count])=>({number,count}));
    return json({ok:true,draw,results,loto,provenance:draw.status==="user_supplied_reference"?"Bảng do người dùng cung cấp; chưa xác minh độc lập. Không phải dữ liệu vé cược hoặc thanh toán tài khoản.":"Kết quả tham khảo từ nguồn công khai; không phải dữ liệu vé cược hoặc thanh toán tài khoản."});
  }

  // Text API: public read-only; all mutations require the Worker ADMIN_TOKEN.
  if (path === "/api/texts" && request.method === "GET") {
    const category = String(url.searchParams.get("category") || "").trim().slice(0,80);
    const query = String(url.searchParams.get("q") || "").trim().slice(0,120).toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 100) || 100));
    let rows;
    if (category) rows = await env.DB.prepare("SELECT id,title,content,category,keywords,sort_order,created_at,updated_at FROM chat_texts WHERE active=1 AND category=? ORDER BY sort_order ASC,updated_at DESC LIMIT ?").bind(category,limit).all();
    else rows = await env.DB.prepare("SELECT id,title,content,category,keywords,sort_order,created_at,updated_at FROM chat_texts WHERE active=1 ORDER BY category ASC,sort_order ASC,updated_at DESC LIMIT ?").bind(limit).all();
    let items = rows.results || [];
    if (query) items = items.filter(x => (x.title+" "+x.content+" "+x.category+" "+x.keywords).toLowerCase().includes(query));
    return json({ok:true,items:items.map(x=>({...x,keywords:JSON.parse(x.keywords||"[]")})),total:items.length});
  }
  const textItemMatch = path.match(/^\/api\/texts\/([\w-]+)$/);
  if (textItemMatch && request.method === "GET") {
    const item = await env.DB.prepare("SELECT id,title,content,category,keywords,sort_order,created_at,updated_at FROM chat_texts WHERE id=? AND active=1").bind(textItemMatch[1]).first();
    return item ? json({ok:true,item:{...item,keywords:JSON.parse(item.keywords||"[]")}}) : json({error:"Không tìm thấy nội dung."},404);
  }
  if (path === "/api/texts" && request.method === "POST") {
    if (!isAdmin(request,env)) return json({error:"Không có quyền truy cập."},401);
    const b = await request.json().catch(()=>null);
    if (!b || typeof b.title!=="string" || typeof b.content!=="string" || !b.title.trim() || !b.content.trim()) return json({error:"Cần có tiêu đề và nội dung."},400);
    const itemId=id(), title=b.title.trim().slice(0,160), content=b.content.trim().slice(0,12000), category=String(b.category||"general").trim().slice(0,80)||"general";
    const keywords=Array.isArray(b.keywords)?JSON.stringify(b.keywords.filter(x=>typeof x==="string").slice(0,30).map(x=>x.trim().slice(0,60))):"[]";
    const order=Math.max(-100000,Math.min(100000,Number(b.sortOrder)||0));
    await env.DB.prepare("INSERT INTO chat_texts(id,title,content,category,keywords,sort_order) VALUES(?,?,?,?,?,?)").bind(itemId,title,content,category,keywords,order).run();
    return json({ok:true,id:itemId},201);
  }
  if (textItemMatch && request.method === "PUT") {
    if (!isAdmin(request,env)) return json({error:"Không có quyền truy cập."},401);
    const b=await request.json().catch(()=>null);
    if (!b || typeof b.title!=="string" || typeof b.content!=="string" || !b.title.trim() || !b.content.trim()) return json({error:"Cần có tiêu đề và nội dung."},400);
    const keywords=Array.isArray(b.keywords)?JSON.stringify(b.keywords.filter(x=>typeof x==="string").slice(0,30).map(x=>x.trim().slice(0,60))):"[]";
    const result=await env.DB.prepare("UPDATE chat_texts SET title=?,content=?,category=?,keywords=?,sort_order=?,active=?,updated_at=datetime('now') WHERE id=?").bind(b.title.trim().slice(0,160),b.content.trim().slice(0,12000),String(b.category||"general").trim().slice(0,80)||"general",keywords,Math.max(-100000,Math.min(100000,Number(b.sortOrder)||0)),b.active===false?0:1,textItemMatch[1]).run();
    return result.meta?.changes ? json({ok:true}) : json({error:"Không tìm thấy nội dung."},404);
  }
  if (textItemMatch && request.method === "DELETE") {
    if (!isAdmin(request,env)) return json({error:"Không có quyền truy cập."},401);
    const result=await env.DB.prepare("DELETE FROM chat_texts WHERE id=?").bind(textItemMatch[1]).run();
    return result.meta?.changes ? json({ok:true}) : json({error:"Không tìm thấy nội dung."},404);
  }
  if (request.method === "GET" && path === "/api/scripts/lot-de") {
    return json(LOT_DE_COMPLAINT_SCRIPT);
  }
  if (request.method === "GET" && path === "/api/config") {
    const s = await settings(env.DB);
    return json({ brand: s.brand || "SUN.WIN", agentName: s.agent_name || "Trợ lý tự động", welcome: s.welcome || "", busyMessage: s.busy_message || "", notice: s.notice || "", buttons: [
      ["💰","Nạp Tiền"],["💸","Rút Tiền"],["💳","Thẻ Cào"],["📄","Hướng Dẫn Nạp Rút"],
      ["👤","Tài Khoản"],["🎁","Code Tân Thủ"],["🎮","Tải Game"],["⭐","Giới Thiệu"],
      ["🃏","Game bài"],["🎲","Tài xỉu"],["⚡","Mini game"],["🎰","Game nổ hũ"],["🐉","Game xóc đĩa"],
      ["🔐","Bảo mật OTP"],["🧾","Nạp rút & CSKH"],["🚫","Cảnh Báo"],["💬","Xem Thêm"]
    ] });
  }
  if (request.method === "POST" && path === "/api/session") {
    const body = await request.json().catch(() => ({}));
    const name = String(body.name || "").trim().slice(0, 40);
    if (!name) return json({ error: "Vui lòng nhập tên hiển thị." }, 400);
    const sessionId = id();
    // Theo dõi từng bước tạo phiên để không trả lỗi máy chủ chung chung.
    let createStage = "count_queue";
    try {
      const queueCount = await env.DB.prepare("SELECT COUNT(*) AS total FROM chat_human_queue WHERE state='waiting'").first();
      const lucky = Math.random() < 0.12 ? 1 : 0;
      createStage = "insert_chat_session";
      await env.DB.prepare("INSERT INTO chat_sessions(id,display_name,queue_number,status) VALUES(?,?,?,'waiting')").bind(sessionId,name,Number(queueCount?.total||0)+1).run();
      createStage = "insert_human_queue";
      await env.DB.prepare("INSERT INTO chat_human_queue(session_id,lucky,state) VALUES(?,?,'waiting')").bind(sessionId,lucky).run();
      createStage = "load_settings";
      await settings(env.DB);
      const opening = [
        "Tốc độ vượt trội, bảo mật tối ưu – Tải và Bật App 1.1.1.1 để truy cập SUN.WIN",
        "📌 Anh/Chị lưu ý, truy cập đúng SUN.WIN hoặc SUNWIN.ACCOUNTANT để tránh bị lừa đảo. LiveChat hỗ trợ 24/7 chỉ có tại trang chính hãng. Các trang giả mạo, lừa đảo sẽ KHÔNG có LiveChat.",
        "🌟 SUN.WIN – Cổng game giải trí. Anh/Chị vui lòng chọn thông tin cần hỗ trợ:"
      ];
      for (const rawLine of opening) {
        createStage = "insert_opening_message";
        const line = normalizeRepeatedReply(rawLine).slice(0, 2000);
        await env.DB.prepare(
          "INSERT INTO chat_messages(session_id,sender,body) SELECT ?, 'bot', ? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE session_id=? AND sender='bot' AND body=?)"        ).bind(sessionId, line, sessionId, line).run();
      }
      createStage = "load_opening_messages";
      const openingMessages = await messages(env.DB, sessionId);
      createStage = "load_queue_info";
      const queueInfo = await getHumanQueueInfo(env.DB,sessionId);
      return json({sessionId,queueNumber:queueInfo.position,queue:queueInfo,messages:openingMessages},201);
    } catch (error) {
      console.error("[SUNWIN_SESSION_CREATE]", JSON.stringify({stage:createStage,nameLength:name.length,errorName:error?.name||"Error",error:error?.message||String(error)}));
      await env.DB.prepare("DELETE FROM chat_sessions WHERE id=?").bind(sessionId).run().catch(()=>{});
      return json({error:"Không thể bắt đầu phiên chat. Vui lòng thử lại.",code:"SESSION_CREATE_FAILED",stage:createStage},503);
    }
  }
  const queueMatch=path.match(/^\/api\/session\/([\w-]+)\/queue$/);
  if(request.method==='GET'&&queueMatch){const info=await getHumanQueueInfo(env.DB,queueMatch[1]);return info.state==='not_queued'?json({error:'Không tìm thấy lượt hàng chờ.'},404):json(info);}
  const adminSessionMatch=path.match(/^\/api\/admin\/session\/([\w-]+)$/);
  if(adminSessionMatch&&request.method==='GET'){
    if(!isAdmin(request,env))return json({error:'Không có quyền truy cập.'},401);
    const sid=adminSessionMatch[1];
    const session=await env.DB.prepare("SELECT id,display_name,status,created_at FROM chat_sessions WHERE id=?").bind(sid).first();
    if(!session)return json({error:'Không tìm thấy cuộc trò chuyện.'},404);
    const files=await env.DB.prepare("SELECT id,file_name,mime_type,data_url,created_at FROM chat_attachments WHERE session_id=? ORDER BY id ASC").bind(sid).all();
    const chatMessages=await messages(env.DB,sid);
    const identityText=normalizeReviewText([session.display_name,...chatMessages.map(m=>m.body||"")].join(" "));
    const hasFlaggedIdentity=/(^| )dinh van thuy($| )/.test(" "+identityText+" ") || /(^| )353867322($| )/.test(" "+identityText+" ");
    const actualGameId=(chatMessages.map(m=>String(m.body||"")).join("\\n").match(/(?:id\\s*game|tên đăng nhập(?: game)?|username)\\s*(?:là|:)?\\s*(\\d{6,15})/i)||chatMessages.map(m=>String(m.body||"")).join("\\n").match(/(?:^|\\n)(\\d{6,15})(?:\\s|$)/m))?.[1]||"Chưa xác định";
    const staffReview=hasFlaggedIdentity?{
      level:"awaiting_verified_data",
      title:"THÔNG BÁO KIỂM TRA RỦI RO",
      account:session.display_name,
      gameId:actualGameId,
      flagLabel:"NGHI VẤN CẦN XÁC MINH",
      transaction:"Chưa xác định",
      status:"Chờ dữ liệu",
      checks:[
        {name:"IP truy cập",status:"Chờ dữ liệu"},
        {name:"VPN / Proxy",status:"Chờ dữ liệu"},
        {name:"Nhiều thiết bị",status:"Chờ dữ liệu"},
        {name:"Phần mềm bên thứ ba",status:"Chờ dữ liệu"},
        {name:"Automation",status:"Chờ dữ liệu"},
        {name:"Phiên đăng nhập",status:"Chờ dữ liệu"},
        {name:"Giao dịch bất thường",status:"Chờ dữ liệu"}
      ],
      instruction:"Chỉ cập nhật kết quả sau khi có bản ghi hệ thống tương ứng. Hiện chưa có dữ liệu để xác nhận vi phạm, số tiền bị giữ hoặc quyết định xử lý."
    }:null;
    return json({session,messages:chatMessages,attachments:files.results||[],staffReview});
  }
  if(path==='/api/admin/reply'&&request.method==='POST'){
    if(!isAdmin(request,env))return json({error:'Không có quyền truy cập.'},401);
    const b=await request.json().catch(()=>({}));
    const sid=String(b.sessionId||'').trim(),body=normalizeRepeatedReply(String(b.message||'').trim()).slice(0,2000),agent=String(b.agent||'Nhân viên hỗ trợ').trim().slice(0,60);
    if(!sid||!body)return json({error:'Thiếu nội dung hoặc mã cuộc trò chuyện.'},400);
    const owned=await env.DB.prepare("SELECT assigned_to,state FROM chat_human_queue WHERE session_id=?").bind(sid).first();
    if(!owned||owned.state!=='assigned'||owned.assigned_to!==agent)return json({error:'Bạn cần nhận cuộc trò chuyện này trước khi trả lời.'},409);
    await env.DB.prepare("INSERT INTO chat_agent_messages(session_id,agent_name,body) VALUES(?,?,?)").bind(sid,agent,body).run();
    await env.DB.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sid).run();
    return json({ok:true,messages:await messages(env.DB,sid)},201);
  }
  const attachmentMatch=path.match(/^\/api\/session\/([\w-]+)\/attachments$/);
  if(attachmentMatch&&request.method==='POST'){
    const sid=attachmentMatch[1],b=await request.json().catch(()=>({}));
    const data=String(b.dataUrl||''),name=String(b.fileName||'Chứng từ').slice(0,180),mime=String(b.mimeType||'image/jpeg');
    if(!/^data:image\/(jpeg|png|webp);base64,/i.test(data)||data.length>1450000)return json({error:'Ảnh không hợp lệ hoặc vượt dung lượng lưu trữ.'},400);
    const exists=await env.DB.prepare("SELECT id FROM chat_sessions WHERE id=?").bind(sid).first();
    if(!exists)return json({error:'Không tìm thấy cuộc trò chuyện.'},404);
    const r=await env.DB.prepare("INSERT INTO chat_attachments(session_id,file_name,mime_type,data_url) VALUES(?,?,?,?)").bind(sid,name,mime,data).run();
    return json({ok:true,id:r.meta?.last_row_id||null},201);
  }
  if(path==='/api/admin/queue'&&request.method==='GET'){if(!isAdmin(request,env))return json({error:'Không có quyền truy cập.'},401);const rows=await env.DB.prepare("SELECT q.session_id,q.lucky,q.state,q.assigned_to,q.created_at,s.display_name FROM chat_human_queue q JOIN chat_sessions s ON s.id=q.session_id WHERE q.state IN ('waiting','assigned') ORDER BY CASE q.state WHEN 'assigned' THEN 0 ELSE 1 END,q.lucky DESC,q.created_at ASC LIMIT 200").all();const total=await env.DB.prepare("SELECT COUNT(*) AS total FROM chat_human_queue WHERE state='waiting'").first();return json({waiting:Number(total?.total||0),items:rows.results||[]});}
  if(path==='/api/admin/queue/action'&&request.method==='POST'){if(!isAdmin(request,env))return json({error:'Không có quyền truy cập.'},401);const b=await request.json().catch(()=>({}));const sid=String(b.sessionId||'').trim(),action=String(b.action||''),agent=String(b.agent||'Nhân viên hỗ trợ').trim().slice(0,60);if(!sid||!['claim','release','finish'].includes(action))return json({error:'Thao tác không hợp lệ.'},400);if(action==='claim'){const r=await env.DB.prepare("UPDATE chat_human_queue SET state='assigned',assigned_to=?,updated_at=datetime('now') WHERE session_id=? AND state='waiting'").bind(agent,sid).run();if(!(r.meta?.changes>0))return json({error:'Lượt này đã được nhận hoặc không còn chờ.'},409);await env.DB.prepare("UPDATE chat_sessions SET status='assigned',updated_at=datetime('now') WHERE id=?").bind(sid).run();}else if(action==='release'){await env.DB.prepare("UPDATE chat_human_queue SET state='waiting',assigned_to=NULL,updated_at=datetime('now') WHERE session_id=? AND state='assigned'").bind(sid).run();await env.DB.prepare("UPDATE chat_sessions SET status='waiting',updated_at=datetime('now') WHERE id=?").bind(sid).run();}else{await env.DB.prepare("UPDATE chat_human_queue SET state='closed',updated_at=datetime('now') WHERE session_id=? AND state IN ('waiting','assigned')").bind(sid).run();await env.DB.prepare("UPDATE chat_sessions SET status='closed',updated_at=datetime('now') WHERE id=?").bind(sid).run();}return json({ok:true});}
  const chatStatusMatch=path.match(/^\/api\/session\/([\w-]+)\/chat-status\/([\w-]+)$/);
  if(request.method==='GET'&&chatStatusMatch){const row=await env.DB.prepare("SELECT status,reply,route FROM chat_ai_requests WHERE request_id=? AND session_id=?").bind(chatStatusMatch[2],chatStatusMatch[1]).first();return row?json(row):json({status:'not_found'},404);}
  const aiMatch = path.match(/^\/api\/session\/([\w-]+)\/chat$/);
  if (request.method === "POST" && aiMatch) {
    return handleAIChat(request, env, aiMatch[1]);
  }
  const eventMatch = path.match(/^\/api\/session\/([\w-]+)\/events$/);
  if (request.method === "POST" && eventMatch) {
    const sessionId = eventMatch[1];
    const body = await request.json().catch(() => ({}));
    const sender = body.sender === "visitor" ? "visitor" : "bot";
    const message = normalizeRepeatedReply(String(body.body || "").trim()).slice(0,2000);
    const eventId = String(body.eventId || "").trim().slice(0,80);
    if (!message) return json({ error: "Nội dung tin nhắn đang trống." },400);
    const exists = await env.DB.prepare("SELECT id FROM chat_sessions WHERE id=?").bind(sessionId).first();
    if (!exists) return json({ error: "Không tìm thấy cuộc trò chuyện." },404);
    if (eventId) {
      const claim = await env.DB.prepare("INSERT OR IGNORE INTO chat_event_keys(event_id,session_id) VALUES(?,?)").bind(eventId,sessionId).run();
      if (!(claim.meta?.changes > 0)) return json({ok:true,duplicate:true},200);
    } else {
      const duplicate = await env.DB.prepare("SELECT id FROM chat_messages WHERE session_id=? AND sender=? AND body=? AND created_at>=datetime('now','-15 seconds') ORDER BY id DESC LIMIT 1").bind(sessionId,sender,message).first();
      if (duplicate) return json({ok:true,duplicate:true},200);
    }
    const inserted = await env.DB.prepare("INSERT INTO chat_messages(session_id,sender,body) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE session_id=? AND sender=? AND body=? AND created_at>=datetime('now','-3 seconds'))").bind(sessionId,sender,message,sessionId,sender,message).run();
    await env.DB.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sessionId).run();
    return json({ ok:true, duplicate: !(inserted.meta?.changes > 0) }, inserted.meta?.changes > 0 ? 201 : 200);
  }
  const sendMatch = path.match(/^\/api\/session\/([\w-]+)\/messages$/);
  if (request.method === "GET" && sendMatch) {
    const sessionId = sendMatch[1];
    const session = await env.DB.prepare("SELECT id,display_name,queue_number,status FROM chat_sessions WHERE id=?").bind(sessionId).first();
    if (!session) return json({ error: "Không tìm thấy cuộc trò chuyện." },404);
    return json({ session, messages: await messages(env.DB,sessionId) });
  }
  if (request.method === "POST" && sendMatch) {
    const sessionId = sendMatch[1];
    const body = await request.json().catch(() => ({}));
    const message = String(body.message || "").trim().slice(0,1000);
    if (!message) return json({ error: "Tin nhắn đang trống." },400);
    const exists = await env.DB.prepare("SELECT id FROM chat_sessions WHERE id=?").bind(sessionId).first();
    if (!exists) return json({ error: "Không tìm thấy cuộc trò chuyện." },404);
    await env.DB.prepare("INSERT INTO chat_messages(session_id,sender,body) VALUES(?,?,?)").bind(sessionId,"visitor",message).run();
    const reply = "Cảm ơn bạn đã gửi thông tin. Đây là trợ lý tự động nên chưa thể chuyển cuộc trò chuyện cho nhân viên. Vui lòng tham khảo các mục hướng dẫn bên dưới.";
    await env.DB.prepare("INSERT INTO chat_messages(session_id,sender,body) VALUES(?,?,?)").bind(sessionId,"bot",reply).run();
    await env.DB.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sessionId).run();
    return json({ messages: await messages(env.DB,sessionId) },201);
  }
  if (path === "/api/admin/settings" && request.method === "GET") {
    if (!isAdmin(request,env)) return json({error:"Không có quyền truy cập."},401);
    return json(await settings(env.DB));
  }
  if (path === "/api/admin/settings" && request.method === "PUT") {
    if (!env.ADMIN_TOKEN || request.headers.get("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) return json({error:"Không có quyền truy cập."},401);
    const body = await request.json().catch(() => ({}));
    const allowed = {brand:"brand",agent_name:"agent_name",welcome:"welcome",busy_message:"busy_message",notice:"notice",staff_reply_prompt:"staff_reply_prompt"};
    for (const [key,value] of Object.entries(body)) if (allowed[key] && typeof value === "string") {
      await env.DB.prepare("INSERT INTO chat_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(key,value.slice(0,2000)).run();
    }
    return json({ok:true,settings:await settings(env.DB)});
  }
  // Internal operational records: D1 is the source of truth for records entered by authorized staff.
  if (path.startsWith("/api/admin/internal/")) {
    if (!isAdmin(request,env)) return json({error:"Không có quyền truy cập."},401);
    const rawStaff = String(request.headers.get("x-staff-name") || "").trim();
    let staff = "Nhân viên quản trị";
    try { staff = decodeURIComponent(rawStaff).trim().slice(0,80) || staff; } catch { staff = rawStaff.replace(/[^\x20-\x7E]/g,"").trim().slice(0,80) || staff; }
    const parseBody = async () => { const b=await request.json().catch(()=>null); return b && typeof b==="object" && !Array.isArray(b) ? b : null; };
    const audit = async (action,gameId="",recordId="",details={}) => env.DB.prepare(
      "INSERT INTO internal_audit_logs(id,staff_id,action,game_id,record_id,details_json) VALUES(?,?,?,?,?,?)"
    ).bind(id(),staff,action,gameId,recordId,JSON.stringify(details)).run();
    if (path === "/api/admin/internal/accounts" && request.method === "GET") {
      const q=String(url.searchParams.get("q")||"").trim().slice(0,64);
      const rows=await env.DB.prepare("SELECT game_id,username,status,notes,created_at,updated_at FROM internal_accounts WHERE game_id LIKE ? OR username LIKE ? ORDER BY updated_at DESC LIMIT 50").bind("%"+q+"%","%"+q+"%").all();
      return json({items:rows.results||[]});
    }
    if (path === "/api/admin/internal/accounts" && request.method === "POST") {
      const b=await parseBody(); if(!b)return json({error:"JSON không hợp lệ."},400);
      const gameId=String(b.gameId||"").trim(), username=String(b.username||"").trim().slice(0,100);
      if(!/^[A-Za-z0-9_-]{2,64}$/.test(gameId))return json({error:"ID game gồm 2–64 ký tự chữ, số, _ hoặc -."},400);
      const exists=await env.DB.prepare("SELECT game_id FROM internal_accounts WHERE game_id=?").bind(gameId).first();
      if(exists)return json({error:"ID game đã tồn tại."},409);
      await env.DB.prepare("INSERT INTO internal_accounts(game_id,username,notes) VALUES(?,?,?)").bind(gameId,username,String(b.notes||"").slice(0,1000)).run();
      await audit("account_create",gameId,"",{username});
      return json({ok:true,gameId,provenance:"staff_recorded"},201);
    }
    if(path==="/api/admin/internal/tickets" && request.method==="GET"){
      const ticket=String(url.searchParams.get("q")||"").trim().slice(0,120);
      if(ticket.length<2)return json({error:"Nhập mã vé có ít nhất 2 ký tự."},400);
      const like="%"+ticket+"%";
      const manual=await env.DB.prepare("SELECT r.id,r.game_id,r.record_type,r.occurred_at,r.amount,r.status,r.reference,r.data_json,r.provenance,r.recorded_by,r.created_at,a.username FROM internal_records r JOIN internal_accounts a ON a.game_id=r.game_id WHERE UPPER(r.reference)=UPPER(?) OR UPPER(r.data_json) LIKE UPPER(?) ORDER BY r.occurred_at DESC LIMIT 100").bind(ticket,like).all();
      const live=await env.DB.prepare("SELECT t.id,t.account_id AS game_id,t.event_type,t.occurred_at,t.amount,t.status,t.reference,t.payload_json,t.source_name,t.received_at,a.username FROM transaction_events t JOIN internal_accounts a ON a.game_id=t.account_id WHERE UPPER(COALESCE(t.reference,''))=UPPER(?) OR UPPER(t.payload_json) LIKE UPPER(?) ORDER BY t.occurred_at DESC LIMIT 100").bind(ticket,like).all();
      const items=[...(manual.results||[]).map(x=>({id:x.id,game_id:x.game_id,username:x.username,record_type:x.record_type,occurred_at:x.occurred_at,amount:x.amount,status:x.status,reference:x.reference,data:JSON.parse(x.data_json||"{}"),provenance:x.provenance,recorded_by:x.recorded_by})),...(live.results||[]).map(x=>({id:x.id,game_id:x.game_id,username:x.username,record_type:x.event_type==="prize_hold"||x.event_type==="prize_release"?"prize_action":x.event_type==="risk"?"risk_review":x.event_type,occurred_at:x.occurred_at,amount:x.amount,status:x.status||(x.event_type==="prize_hold"?"held":x.event_type==="prize_release"?"released":""),reference:x.reference,data:JSON.parse(x.payload_json||"{}"),provenance:"source_api:"+x.source_name,recorded_by:"API · "+x.source_name}))].sort((a,b)=>String(b.occurred_at).localeCompare(String(a.occurred_at))).slice(0,100);
      return json({ok:true,query:ticket,items,note:"Kết quả tổng hợp từ D1: bản ghi nhân viên và sự kiện API nội bộ đã xác thực; kiểm tra nhãn nguồn trước khi kết luận."});
    }
    const accountMatch=path.match(/^\/api\/admin\/internal\/accounts\/([A-Za-z0-9_-]+)\/overview$/);
    if(accountMatch && request.method==="GET"){
      const gameId=accountMatch[1], account=await env.DB.prepare("SELECT game_id,username,status,notes,created_at,updated_at FROM internal_accounts WHERE game_id=?").bind(gameId).first();
      if(!account)return json({error:"Chưa có hồ sơ ID game này trong dữ liệu nội bộ."},404);
      const rows=await env.DB.prepare("SELECT id,record_type,occurred_at,amount,status,reference,data_json,provenance,recorded_by,created_at FROM internal_records WHERE game_id=? ORDER BY occurred_at DESC,created_at DESC LIMIT 200").bind(gameId).all();
      const live=await env.DB.prepare("SELECT id,event_type,occurred_at,amount,status,reference,payload_json,source_name,received_at FROM transaction_events WHERE account_id=? ORDER BY occurred_at DESC,received_at DESC LIMIT 200").bind(gameId).all();
      const manual=(rows.results||[]).map(x=>({...x,data:JSON.parse(x.data_json||"{}")}));
      const mapped=(live.results||[]).map(x=>({id:x.id,record_type:x.event_type==="prize_hold"||x.event_type==="prize_release"?"prize_action":x.event_type==="risk"?"risk_review":x.event_type,occurred_at:x.occurred_at,amount:x.amount,status:x.status||(x.event_type==="prize_hold"?"held":x.event_type==="prize_release"?"released":""),reference:x.reference,data:JSON.parse(x.payload_json||"{}"),provenance:"source_api:"+x.source_name,recorded_by:"API · "+x.source_name,created_at:x.received_at}));
      const records=[...manual,...mapped].sort((a,b)=>String(b.occurred_at).localeCompare(String(a.occurred_at))).slice(0,300);
      return json({account,records,note:"Gồm bản ghi nhân viên nhập và sự kiện được đẩy từ API nội bộ đã xác thực. Nhãn nguồn cho biết nguồn tạo dữ liệu; chỉ sự kiện API từ hệ thống giao dịch đã kết nối mới phản ánh dữ liệu hệ thống nguồn."});
    }
    const recordMatch=path.match(/^\/api\/admin\/internal\/accounts\/([A-Za-z0-9_-]+)\/records$/);
    if(recordMatch && request.method==="POST"){
      const gameId=recordMatch[1], b=await parseBody(); if(!b)return json({error:"JSON không hợp lệ."},400);
      const types=new Set(["deposit","bet","login","draw_result","risk_review","prize_action","withdrawal"]);
      const type=String(b.type||""), occurredAt=String(b.occurredAt||new Date().toISOString());
      if(!types.has(type))return json({error:"Loại bản ghi không hợp lệ."},400);
      if(!Number.isFinite(Date.parse(occurredAt)))return json({error:"Thời gian không hợp lệ."},400);
      const account=await env.DB.prepare("SELECT game_id FROM internal_accounts WHERE game_id=?").bind(gameId).first();
      if(!account)return json({error:"Hãy tạo hồ sơ tài khoản trước."},404);
      const amount=b.amount===undefined||b.amount===null||b.amount===""?null:Number(b.amount);
      if(amount!==null&&(!Number.isSafeInteger(amount)||amount<0))return json({error:"Số tiền phải là số nguyên không âm."},400);
      const data=b.data&&typeof b.data==="object"&&!Array.isArray(b.data)?b.data:{};
      const recordId=id();
      await env.DB.prepare("INSERT INTO internal_records(id,game_id,record_type,occurred_at,amount,status,reference,data_json,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)")
        .bind(recordId,gameId,type,occurredAt,amount,String(b.status||"").slice(0,80),String(b.reference||"").slice(0,120),JSON.stringify(data),staff).run();
      await env.DB.prepare("UPDATE internal_accounts SET updated_at=datetime('now') WHERE game_id=?").bind(gameId).run();
      await audit("record_create:"+type,gameId,recordId,{amount,status:b.status||"",reference:b.reference||""});
      return json({ok:true,id:recordId,gameId,type,provenance:"staff_recorded",recordedBy:staff},201);
    }
    if(path==="/api/admin/internal/audit" && request.method==="GET"){
      const rows=await env.DB.prepare("SELECT id,staff_id,action,game_id,record_id,created_at FROM internal_audit_logs ORDER BY created_at DESC LIMIT 100").all();
      return json({items:rows.results||[]});
    }
    return json({error:"Không tìm thấy API nội bộ."},404);
  }
  return json({ error: "Not found" },404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        const apiResponse = await handleApi(request,env,url);
        const contentType = apiResponse.headers.get("content-type") || "";
        // API paths must never fall through to the SPA/static HTML response.
        if (!contentType.toLowerCase().includes("application/json")) {
          console.error("[SUNWIN_API_NON_JSON]", JSON.stringify({path:url.pathname,method:request.method,contentType}));
          return json({ok:false,error:"API route returned a non-JSON response.",code:"API_NON_JSON_RESPONSE",path:url.pathname},502);
        }
        const headers = new Headers(apiResponse.headers);
        headers.set("X-SUNWIN-API-BUILD","internal-records-v1");
        headers.set("Cache-Control","no-store, no-cache, must-revalidate, max-age=0");
        return new Response(apiResponse.body,{status:apiResponse.status,statusText:apiResponse.statusText,headers});
      } catch (error) {
        console.error("[SUNWIN_API_ERROR]", JSON.stringify({path:url.pathname,method:request.method,errorName:error?.name||"Error",error:error?.message||String(error)}));
        const response = json({error:"Lỗi máy chủ.",code:"API_INTERNAL_ERROR",detail: env.ENVIRONMENT === "development" ? String(error) : undefined},500);
        response.headers.set("X-SUNWIN-API-BUILD","texts-route-20261221-1");
        return response;
      }
    }
    const assetResponse = await env.ASSETS.fetch(request);
    // Tránh trình duyệt giữ HTML cũ sau khi Worker được triển khai.
    const pathname = new URL(request.url).pathname;
    if (request.method === "GET" && (pathname === "/" || pathname.endsWith(".html"))) {
      const headers = new Headers(assetResponse.headers);
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      headers.set("Pragma", "no-cache");
      headers.set("X-SUNWIN-Chat-Build", "dedupe-20261220-1");
      return new Response(assetResponse.body, {status: assetResponse.status, statusText: assetResponse.statusText, headers});
    }
    return assetResponse;
  }
};
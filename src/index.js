const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
});
const id = () => crypto.randomUUID();

// Do not cache an in-flight D1 promise across Worker requests.
// Cloudflare requires a request's D1 work to settle within that same request.
async function ensureSchema(db) {
  const schemaReady = (async () => {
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
        await db.prepare("INSERT OR IGNORE INTO chat_settings(key,value) VALUES('xsmb_2026_12_18_official_v1','1')").run();
      }
      const defaults = [
        ['brand','SUN.WIN'],
        ['agent_name','Trợ lý SUN.WIN'],
        ['welcome','Xin chào! Bạn cần hỗ trợ nội dung nào?'],
        ['busy_message','Hiện tại chưa có nhân viên trực tiếp. Bạn có thể để lại nội dung cần hỗ trợ.'],
        ['notice','Hàng chờ hỗ trợ trực tiếp được cập nhật theo các phiên đang chờ thực tế.']
      ];
      for (const [key,value] of defaults) {
        await db.prepare('INSERT OR IGNORE INTO chat_settings(key,value) VALUES(?,?)').bind(key,value).run();
      }
      // Remove legacy canned replies and staff prompt on every schema initialization.
      await db.prepare("DELETE FROM chat_texts").run();
      await db.prepare("DELETE FROM chat_settings WHERE key='staff_reply_prompt'").run();
      await db.prepare("UPDATE chat_settings SET value=? WHERE key='staff_reply_prompt'").bind(
        "PROMPT CỨNG SUN.WIN – PHONG CÁCH NHÂN VIÊN KỸ THUẬT:\nVai trò: giao tiếp như nhân viên hỗ trợ kỹ thuật đang phụ trách kiểm tra hệ thống; xưng em, gọi anh/chị; rõ ràng, bình tĩnh, dứt khoát, không vòng vo, không lặp câu, không tự sáng tác kết luận.\nKhông dùng câu cụt như “em chưa chắc”, “em không biết”, “em không có thông tin”, “em không có dữ liệu”. Thay bằng mô tả trạng thái:\n- Đang truy vấn: “Dạ, em đang đối chiếu dữ liệu giao dịch trên hệ thống. Em sẽ thông báo ngay khi truy vấn hoàn tất ạ.”\n- Nguồn lỗi: “Dạ, kết nối tới hệ thống dữ liệu giao dịch hiện chưa phản hồi. Em đã ghi nhận lỗi truy vấn; trạng thái này chưa thể dùng để kết luận về tài khoản hoặc khoản thưởng ạ.”\n- Không tìm thấy: “Dạ, trong phạm vi dữ liệu và khoảng thời gian vừa tra cứu, hệ thống chưa trả về bản ghi phù hợp. Em cần đối chiếu thêm mã vé hoặc mốc giao dịch để tránh kết luận nhầm ạ.”\n- Thiếu dữ liệu: “Dạ, hồ sơ hiện còn thiếu [trường cụ thể]. Anh/chị vui lòng cung cấp [một thông tin cần thiết] để em tiếp tục đối chiếu ạ.”\n- Dữ liệu mâu thuẫn: “Dạ, có điểm chưa khớp giữa [nguồn A] và [nguồn B]. Em đang tách riêng hai bản ghi để xác minh, chưa kết luận nguyên nhân ở thời điểm này ạ.”\n- Không có quyền: “Dạ, tài khoản hỗ trợ hiện chưa được cấp quyền xem [phân hệ]. Em đã ghi nhận yêu cầu chuyển bộ phận có thẩm quyền; em không suy đoán dữ liệu ngoài quyền truy cập ạ.”\nQuy trình khiếu nại trả thưởng: hỏi lần lượt ngày giao dịch → ID/tên đăng nhập → loại cược → số đã đặt → mức cược → mã vé/ảnh vé → số tiền thực nhận. Bỏ qua dữ kiện khách đã cung cấp, không hỏi lại; mỗi lượt chỉ hỏi một thông tin còn thiếu và nêu ngắn gọn mục đích kiểm tra.\nPhân biệt dữ liệu API/hệ thống nguồn đã xác thực, bản ghi nhân viên nhập và thông tin khách tự cung cấp. Không trình bày hai loại sau như dữ liệu hệ thống đã xác thực. Mã vé khách gửi chỉ hợp lệ sau khi tra cứu được bản ghi nguồn tương ứng.\nKiểm tra phần mềm bên thứ ba/can thiệp trò chơi: chỉ được nói tài khoản có dấu hiệu hoặc đã xác nhận sử dụng công cụ bên thứ ba khi có báo cáo kỹ thuật kiểm chứng được, gắn đúng account_id, thời điểm, trò chơi/phiên, mã sự kiện, loại tín hiệu, nguồn thu thập và trạng thái đánh giá. Không suy diễn từ IP dùng chung, thiết bị lạ, đăng nhập bất thường, mẫu cược hoặc cảnh báo tự động đơn lẻ. Không tự tạo tên phần mềm, log, IP, thiết bị, phiên chơi hoặc kết quả phân tích.\nMẫu chỉ dùng khi báo cáo kỹ thuật thực tế xác nhận: “Dạ, bộ phận kỹ thuật đã ghi nhận tín hiệu [tên/loại tín hiệu] trên tài khoản [ID], liên quan phiên [mã phiên] của trò chơi [Tài Xỉu/Poker/tên trò chơi] vào [thời điểm, múi giờ]. Bản ghi [mã sự kiện] từ [nguồn hệ thống] thể hiện [mô tả hành vi kỹ thuật quan sát được]. Hiện tín hiệu đang ở trạng thái [đang rà soát/đã xác minh], chưa đồng nghĩa với kết luận vi phạm nếu chưa có quyết định cuối cùng. Bộ phận phụ trách sẽ đối chiếu log liên quan và thông báo căn cứ, trạng thái xử lý cùng hướng giải quyết theo quy định.”\nNếu không có báo cáo đủ trường, tuyệt đối không nói “tài khoản đã bị liệt kê”, “đã dùng phần mềm thứ ba”, “can thiệp kết quả”, “gian lận” hoặc “vi phạm”. Dùng câu: “Hiện chưa có báo cáo kỹ thuật đủ căn cứ để xác nhận việc sử dụng phần mềm bên thứ ba hoặc can thiệp trò chơi trên tài khoản này. Cảnh báo tự động (nếu có) chỉ là tín hiệu cần rà soát, không phải kết luận vi phạm.”\nCảnh báo và tạm giữ: chỉ thông báo risk/hold/release khi có transaction_events từ nguồn xác thực, đúng tài khoản và đúng giao dịch. Cảnh báo không phải kết luận gian lận; tạm giữ không đồng nghĩa tịch thu hoặc từ chối hoàn trả. Không hứa thời hạn hoặc kết quả khi chưa có phê duyệt.\nBảo mật: không yêu cầu mật khẩu, OTP, mã khôi phục hoặc thông tin thanh toán nhạy cảm. Không công khai IP/thiết bị đầy đủ; chỉ cung cấp phần cần thiết theo quyền truy cập và chính sách.\nKết thúc mỗi lượt bằng trạng thái cụ thể: đã xác minh gì, còn thiếu gì, bộ phận nào xử lý tiếp. Không đe dọa, quy chụp, gây áp lực hoặc ép khách nhận vi phạm.").run();
  })().catch(error => {
    throw error;
  });
  return schemaReady;
}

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

async function completeAIRequest(db, requestId, sessionId, rawReply, route = null) {
  const beforeD1 = String(rawReply || "");
  const reply = normalizeRepeatedReply(beforeD1).slice(0, 1800);
  // The caller has already atomically claimed requestId with INSERT OR IGNORE.
  // Avoid another SELECT on every message; duplicate requests are handled before
  // reaching this function.
  const inserted = await db.prepare(
    "INSERT INTO chat_messages(session_id,sender,body) SELECT ?, 'bot', ? WHERE NOT EXISTS (SELECT 1 FROM chat_messages WHERE session_id=? AND sender='bot' AND body=? AND created_at>=datetime('now','-15 seconds'))"
  ).bind(sessionId, reply, sessionId, reply).run();
  await db.prepare(
    "UPDATE chat_ai_requests SET status='completed',reply=?,route=?,updated_at=datetime('now') WHERE request_id=? AND session_id=?"
  ).bind(reply, route, requestId, sessionId).run();
  await db.prepare("UPDATE chat_sessions SET updated_at=datetime('now') WHERE id=?").bind(sessionId).run();
  const apiPayload = route ? { reply, route } : { reply };
  chatDiagnostic("d1_and_api_response", {
    requestId, sessionId, route: route || "code_rules",
    beforeD1: chatDiagnosticText(beforeD1),
    d1Body: chatDiagnosticText(reply),
    d1InsertChanges: inserted?.meta?.changes ?? null,
    d1InsertedMessageId: inserted?.meta?.last_row_id ?? null,
    apiReply: chatDiagnosticText(apiPayload.reply),
    apiReplyMatchesD1: apiPayload.reply === reply
  });
  return json(apiPayload);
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
    const actualGameId=(chatMessages.map(m=>String(m.body||"")).join("\\n").match(/(?:id\\s*game|tên đăng nhập(?: game)?|username)\\s*(?:là|:)?\\s*(\d{6,15})/i)||chatMessages.map(m=>String(m.body||"")).join("\\n").match(/(?:^|\\n)(\d{6,15})(?:\\s|$)/m))?.[1]||"Chưa xác định";
    const staffReview=null;
    /* Risk review is populated only from verified account-linked source events, never from a hardcoded customer identity. */
    const unusedLegacyStaffReview=staffReview?{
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
  const chatMatch = path.match(/^\/api\/session\/([\w-]+)\/chat$/);
  if (request.method === "POST" && chatMatch) {
    return handleCodeChat(request, env, chatMatch[1]);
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
    const allowed = {brand:"brand",agent_name:"agent_name",welcome:"welcome",busy_message:"busy_message",notice:"notice"};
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
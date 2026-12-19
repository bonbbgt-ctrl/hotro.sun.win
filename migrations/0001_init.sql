CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  queue_number INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'automated',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  sender TEXT NOT NULL CHECK(sender IN ('visitor','bot')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO chat_settings(key,value) VALUES
 ('brand','SUN.WIN'),
 ('agent_name','Trợ lý SUN.WIN'),
 ('welcome','Xin chào! Tôi là trợ lý tự động SUN.WIN. Bạn cần hỗ trợ nội dung nào?'),
 ('busy_message','Hiện tại hệ thống chỉ có trợ lý tự động, chưa có nhân viên trực tiếp. Bạn có thể xem hướng dẫn hoặc để lại nội dung cần hỗ trợ.'),
 ('notice','Đây là kênh hỗ trợ tự động. Hàng đợi hiển thị chỉ mang tính mô phỏng, không phải thứ tự phục vụ thực tế.');

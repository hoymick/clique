import { DurableObject } from "cloudflare:workers";
import { marketChat } from "./market-chat.mjs";
import { supporterStore, supportRequest } from "./support.mjs";

export class ProposalSupport extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = supporterStore(ctx.storage.sql);
  }
  count() {
    return this.store.count();
  }
  takeChatSlot() {
    const sql = this.ctx.storage.sql;
    const day = new Date().toISOString().slice(0, 10);
    sql.exec("CREATE TABLE IF NOT EXISTS chat_quota (id INTEGER PRIMARY KEY, day TEXT NOT NULL, used INTEGER NOT NULL)");
    const result = sql.exec(
      "INSERT INTO chat_quota VALUES (1, ?, 1) ON CONFLICT(id) DO UPDATE SET day = excluded.day, used = CASE WHEN chat_quota.day = excluded.day THEN chat_quota.used + 1 ELSE 1 END WHERE chat_quota.day != excluded.day OR chat_quota.used < 100 RETURNING used",
      day,
    );
    return result.toArray().length === 1;
  }
  record(key) {
    return this.store.record(key);
  }
}

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/market-chat") return marketChat(request, env);
    return path.startsWith("/api/")
      ? supportRequest(request, env)
      : env.ASSETS.fetch(request);
  },
};

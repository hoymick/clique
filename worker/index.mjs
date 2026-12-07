import { DurableObject } from "cloudflare:workers";
import { supporterStore, supportRequest } from "./support.mjs";

export class ProposalSupport extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = supporterStore(ctx.storage.sql);
  }
  count() {
    return this.store.count();
  }
  record(key) {
    return this.store.record(key);
  }
}

export default {
  fetch(request, env) {
    return new URL(request.url).pathname.startsWith("/api/")
      ? supportRequest(request, env)
      : env.ASSETS.fetch(request);
  },
};

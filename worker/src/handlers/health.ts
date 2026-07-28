import type { Db } from "mongodb";
import type { Env } from "../env";
import { json } from "../http";

export async function handleHealth(db: Db, env: Env): Promise<Response> {
  const start = Date.now();
  await db.command({ ping: 1 });
  return json(
    { ok: true, mongo: "connected", latencyMs: Date.now() - start },
    env
  );
}

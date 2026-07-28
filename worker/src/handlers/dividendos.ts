import type { Db, Filter, Document } from "mongodb";
import type { Env } from "../env";
import { json } from "../http";

const MAX_LIMIT = 2000;
const DEFAULT_LIMIT = 500;

export async function handleDividendos(
  db: Db,
  env: Env,
  url: URL
): Promise<Response> {
  const filter: Filter<Document> = {};

  const ticker = url.searchParams.get("ticker");
  if (ticker) filter.ticker = ticker.toUpperCase();

  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from || to) {
    filter.date = {};
    if (from) (filter.date as Document).$gte = new Date(from);
    if (to) (filter.date as Document).$lte = new Date(to);
  }

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Number(url.searchParams.get("limit")) || DEFAULT_LIMIT)
  );

  const items = await db
    .collection("dividendos")
    .find(filter)
    .sort({ date: -1 })
    .limit(limit)
    .toArray();

  return json({ count: items.length, items }, env);
}

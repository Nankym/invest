import type { Db, Filter, Document } from "mongodb";
import type { Env } from "../env";
import { json } from "../http";

const MAX_LIMIT = 2000;
const DEFAULT_LIMIT = 500;

export async function handleMovimentos(
  db: Db,
  env: Env,
  url: URL
): Promise<Response> {
  const filter: Filter<Document> = {};

  const ticker = url.searchParams.get("ticker");
  if (ticker) filter.ticker = ticker.toUpperCase();

  const category = url.searchParams.get("category");
  if (category) filter.category = category;

  const type = url.searchParams.get("type");
  if (type) filter.type = type;

  const sold = url.searchParams.get("sold");
  if (sold === "true" || sold === "false") filter.sold = sold === "true";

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
    .collection("movimentos")
    .find(filter)
    .sort({ date: -1 })
    .limit(limit)
    .toArray();

  return json({ count: items.length, items }, env);
}

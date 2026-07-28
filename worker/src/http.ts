import type { Env } from "./env";

export function corsHeaders(env: Env): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function json(data: unknown, env: Env, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(env),
    },
  });
}

/** Converte total_value para BRL usando usd_rate quando presente. */
export const VALUE_BRL_EXPR = {
  $cond: [
    { $ne: ["$usd_rate", null] },
    { $multiply: ["$total_value", "$usd_rate"] },
    "$total_value",
  ],
};

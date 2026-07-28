import type { Env } from "./env";
import { withDb } from "./db";
import { AuthError, requireUser } from "./auth";
import { corsHeaders, json } from "./http";
import { handleHealth } from "./handlers/health";
import { handleMovimentos } from "./handlers/movimentos";
import { handleDividendos } from "./handlers/dividendos";
import { handleResumo } from "./handlers/resumo";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }

    if (request.method !== "GET") {
      return json({ error: "Método não suportado" }, env, 405);
    }

    const url = new URL(request.url);

    try {
      // /api/health não requer autenticação: só confirma conectividade com
      // o Mongo, sem expor dados financeiros.
      if (url.pathname === "/api/health") {
        return await withDb(env, (db) => handleHealth(db, env));
      }

      if (url.pathname === "/api/resumo") {
        return await withDb(env, async (db) => {
          await requireUser(request, env, db);
          return handleResumo(db, env);
        });
      }

      if (url.pathname === "/api/movimentos") {
        return await withDb(env, async (db) => {
          await requireUser(request, env, db);
          return handleMovimentos(db, env, url);
        });
      }

      if (url.pathname === "/api/dividendos") {
        return await withDb(env, async (db) => {
          await requireUser(request, env, db);
          return handleDividendos(db, env, url);
        });
      }

      return json({ error: "Não encontrado" }, env, 404);
    } catch (err) {
      if (err instanceof AuthError) {
        return json({ error: err.message }, env, err.status);
      }
      console.error(err);
      return json({ error: "Erro interno" }, env, 500);
    }
  },
} satisfies ExportedHandler<Env>;

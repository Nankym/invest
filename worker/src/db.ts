import { MongoClient, type Db } from "mongodb";
import type { Env } from "./env";

/**
 * Workers não permitem reutilizar um socket/pool de conexão entre requisições
 * diferentes ("Cannot perform I/O on behalf of a different request"), então
 * abrimos e fechamos uma conexão por requisição. Para o volume de um
 * dashboard pessoal isso é suficiente; se a latência incomodar, a evolução
 * natural é mover a conexão para um Durable Object.
 */
export async function withDb<T>(
  env: Env,
  fn: (db: Db) => Promise<T>
): Promise<T> {
  const client = new MongoClient(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 8000,
    connectTimeoutMS: 8000,
    monitorCommands: false,
  });

  try {
    await client.connect();
    return await fn(client.db(env.MONGODB_DB_NAME));
  } finally {
    await client.close();
  }
}

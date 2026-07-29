import pg from "pg";
import pgvector from "pgvector/pg";
import { env } from "../config.js";

export const EMBEDDING_DIMENSIONS = 1024; // matches voyage-3.5's default output_dimension

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  onConnect: async (client) => {
    await pgvector.registerTypes(client);
  },
});

export async function ensureLogChunksSchema() {
  // Run on a plain client, not the pool: the pool's onConnect registers the
  // vector type on every new connection, which fails until this extension exists.
  const setupClient = new pg.Client({ connectionString: env.DATABASE_URL });
  await setupClient.connect();
  await setupClient.query("CREATE EXTENSION IF NOT EXISTS vector");
  await setupClient.end();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS log_chunks (
      id serial PRIMARY KEY,
      content text NOT NULL,
      embedding vector(${EMBEDDING_DIMENSIONS}) NOT NULL
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS log_chunks_embedding_hnsw_idx
    ON log_chunks USING hnsw (embedding vector_cosine_ops)
  `);
}

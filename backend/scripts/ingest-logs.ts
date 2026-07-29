import { readFile } from "node:fs/promises";
import pgvector from "pgvector/pg";
import { pool, ensureLogChunksSchema } from "../src/lib/db.js";
import { voyage, EMBEDDING_MODEL } from "../src/lib/voyage.js";

const filePath = process.argv[2] ?? "data/sample-logs.log";

async function main() {
  await ensureLogChunksSchema();

  const raw = await readFile(filePath, "utf-8");
  const chunks = raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  console.log(`Embedding ${chunks.length} chunks from ${filePath}...`);
  const response = await voyage.embed({
    input: chunks,
    model: EMBEDDING_MODEL,
    inputType: "document",
  });

  const embeddings = response.data ?? [];
  if (embeddings.length !== chunks.length) {
    throw new Error(
      `Expected ${chunks.length} embeddings back, got ${embeddings.length}`
    );
  }

  for (let i = 0; i < chunks.length; i++) {
    const embedding = embeddings[i]?.embedding;
    if (!embedding) {
      throw new Error(`Missing embedding for chunk ${i}: ${chunks[i]}`);
    }
    await pool.query("INSERT INTO log_chunks (content, embedding) VALUES ($1, $2)", [
      chunks[i],
      pgvector.toSql(embedding),
    ]);
  }

  console.log(`Inserted ${chunks.length} chunks into log_chunks.`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

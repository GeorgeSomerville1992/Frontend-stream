import express from "express";
import cors from "cors";
import { env } from "./config.js";
import { chatRouter } from "./routes/chat.js";
import { ensureLogChunksSchema } from "./lib/db.js";

const app = express();
app.use(cors({ origin: env.ALLOWED_ORIGIN }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", chatRouter);

await ensureLogChunksSchema();

app.listen(env.PORT, () => {
  console.log(`Server listening on http://localhost:${env.PORT}`);
});

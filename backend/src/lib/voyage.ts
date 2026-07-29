import { VoyageAIClient } from "voyageai";
import { env } from "../config.js";

export const voyage = new VoyageAIClient({ apiKey: env.VOYAGE_API_KEY });

export const EMBEDDING_MODEL = "voyage-3.5";

import { Pinecone } from "@pinecone-database/pinecone";
import { PineconeStore } from "@langchain/pinecone";
import { config } from "../config.js";
import { embeddings } from "../ai/model.js";
import { getPrismaClient } from "./prisma.js";

export const pinecone = new Pinecone({ apiKey: config.PINECONE_API_KEY });
export const pineconeIndex = pinecone.index(config.PINECONE_INDEX);

let storePromise: Promise<PineconeStore> | undefined;
let ensurePromise: Promise<void> | undefined;

export function ensurePineconeIndex(): Promise<void> {
  ensurePromise ??= (async () => {
    let indexes = await pinecone.listIndexes();
    let created = false;
    if (!indexes.indexes?.some((index) => index.name === config.PINECONE_INDEX)) {
      console.info(`Pinecone index ${config.PINECONE_INDEX} does not exist; creating it.`);
      try {
        await pinecone.createIndex({
          name: config.PINECONE_INDEX,
          dimension: config.EMBEDDING_DIMENSION,
          metric: "cosine",
          spec: { serverless: { cloud: config.PINECONE_CLOUD, region: config.PINECONE_REGION } },
        });
        created = true;
      } catch (error) {
        // A parallel backend instance may have created the same index after our list call.
        indexes = await pinecone.listIndexes();
        if (!indexes.indexes?.some((index) => index.name === config.PINECONE_INDEX)) throw error;
      }
    }

    const deadline = Date.now() + 120_000;
    while (true) {
      const description = await pinecone.describeIndex(config.PINECONE_INDEX);
      if (description.status?.ready) {
        if (description.dimension !== config.EMBEDDING_DIMENSION) {
          throw new Error(`Pinecone index ${config.PINECONE_INDEX} has dimension ${description.dimension}; configured embeddings require ${config.EMBEDDING_DIMENSION}.`);
        }
        if (description.metric !== "cosine") {
          throw new Error(`Pinecone index ${config.PINECONE_INDEX} uses metric ${description.metric}; expected cosine.`);
        }
        if (created) await getPrismaClient().indexedDocument.deleteMany();
        console.info(`Pinecone index ${config.PINECONE_INDEX} is ready (${description.dimension} dimensions, cosine).`);
        return;
      }
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for Pinecone index ${config.PINECONE_INDEX} to become ready.`);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  })();
  return ensurePromise;
}

export function getVectorStore(): Promise<PineconeStore> {
  storePromise ??= ensurePineconeIndex().then(() => PineconeStore.fromExistingIndex(embeddings, { pineconeIndex }));
  return storePromise;
}

import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Category } from "../contracts.js";
import { getPrismaClient } from "../db/prisma.js";
import { indexPdf, removeIndexedPdf } from "./knowledge.js";

const sampleDirectory = fileURLToPath(new URL("../../samples/", import.meta.url));
const categories: Record<string, Category> = {
  fertiliser_subsidy_circular_2026: "policy",
  paddy_cultivation_guide: "cultivation_guide",
  minneriya_field_records_2026: "farm_record",
};

export async function indexSampleDocuments() {
  const db = getPrismaClient();
  const files = (await readdir(sampleDirectory)).filter((file) => file.toLowerCase().endsWith(".pdf")).sort();
  let indexed = 0;
  let skipped = 0;

  for (const filename of files) {
    const category = categories[filename.replace(/\.pdf$/i, "")];
    if (!category) {
      console.warn(`Skipping sample PDF without a configured category: ${filename}`);
      continue;
    }
    const bytes = await readFile(new URL(`../../samples/${encodeURIComponent(filename)}`, import.meta.url));
    const contentHash = createHash("sha256").update(bytes).digest("hex");
    const previous = await db.indexedDocument.findUnique({ where: { filename } });
    if (previous?.contentHash === contentHash && previous.category === category) {
      skipped += 1;
      continue;
    }

    const result = await indexPdf(filename, bytes, category);
    if (previous && previous.docId !== result.doc_id) await removeIndexedPdf(previous.docId);
    await db.indexedDocument.upsert({
      where: { filename },
      create: { filename, contentHash, docId: result.doc_id, category, pages: result.pages, chunks: result.chunks },
      update: { contentHash, docId: result.doc_id, category, pages: result.pages, chunks: result.chunks, indexedAt: new Date() },
    });
    indexed += 1;
    console.info(`Indexed sample PDF ${filename}: ${result.pages} pages, ${result.chunks} chunks.`);
  }

  console.info(`Sample PDF indexing complete: ${indexed} indexed, ${skipped} unchanged.`);
}

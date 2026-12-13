import { createHash } from "node:crypto";
import path from "node:path";
import { Document } from "@langchain/core/documents";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { config } from "../config.js";
import type { Category } from "../contracts.js";
import { getVectorStore } from "../db/pinecone.js";
import { pinecone } from "../db/pinecone.js";
import { pineconeIndex } from "../db/pinecone.js";

export type SearchHit = {
  id: string;
  source: string;
  page: number;
  category: Category;
  text: string;
  score: number;
  rerank_score: number | null;
};

function docId(filename: string, bytes: Buffer): string {
  const stem = path.parse(filename).name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 6);
  return `${stem}-${hash}`;
}

export async function extractPdfPages(bytes: Buffer, metadata: Record<string, unknown>) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
  const pages: Document[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map((item) => "str" in item ? item.str : "").join(" ").trim();
    if (text) pages.push(new Document({ pageContent: text, metadata: { ...metadata, page: pageNumber } }));
  }
  return pages;
}

export async function indexPdf(filename: string, bytes: Buffer, category: Category) {
  const id = docId(filename, bytes);
  const pages = await extractPdfPages(bytes, { doc_id: id, source: filename, category });
  if (!pages.length) throw Object.assign(new Error("No text could be extracted. Is this a scanned PDF?"), { status: 422 });

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: config.CHUNK_SIZE,
    chunkOverlap: config.CHUNK_OVERLAP,
  });
  const chunks = await splitter.splitDocuments(pages);
  chunks.forEach((chunk, number) => {
    chunk.metadata.chunk_id = number;
    chunk.id = `${id}-${number}`;
  });

  const store = await getVectorStore();
  await store.addDocuments(chunks, { ids: chunks.map((chunk) => chunk.id!) });
  return { doc_id: id, filename, category, pages: pages.length, chunks: chunks.length };
}

export async function removeIndexedPdf(docId: string) {
  await pineconeIndex.deleteMany({ filter: { doc_id: { $eq: docId } } });
}

export async function searchChunks(query: string, k = config.SEARCH_K, category?: Category | null, doRerank = true): Promise<SearchHit[]> {
  const store = await getVectorStore();
  const useReranker = doRerank && config.RERANKER === "pinecone";
  const candidateCount = useReranker ? Math.max(config.RERANK_CANDIDATES, k) : k;
  const filter = category ? { category: { $eq: category } } : undefined;
  const hits = await store.similaritySearchWithScore(query, candidateCount, filter);
  const mapped: SearchHit[] = hits.map(([doc, score]) => ({
    id: doc.id || "",
    source: String(doc.metadata.source || ""),
    page: Number(doc.metadata.page || 0),
    category: doc.metadata.category as Category,
    text: doc.pageContent,
    score,
    rerank_score: null,
  }));
  if (!useReranker || !mapped.length) return mapped.slice(0, k);

  try {
    const result = await pinecone.inference.rerank({
      model: config.RERANK_MODEL,
      query,
      documents: mapped.map((hit) => hit.text),
      topN: Math.min(k, mapped.length),
      returnDocuments: false,
    });
    return result.data.map((ranked: { index: number; score: number }) => ({ ...mapped[ranked.index]!, rerank_score: ranked.score }));
  } catch (error) {
    console.warn("Pinecone rerank failed; keeping vector order", error);
    return mapped.slice(0, k);
  }
}

export async function searchKnowledge(query: string, k = config.SEARCH_K, category?: Category | null, rerank = true) {
  return { hits: await searchChunks(query, k, category, rerank) };
}

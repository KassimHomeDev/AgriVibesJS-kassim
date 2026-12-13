CREATE TABLE "indexed_documents" (
  "filename" VARCHAR(255) NOT NULL,
  "content_hash" VARCHAR(64) NOT NULL,
  "doc_id" VARCHAR(100) NOT NULL,
  "category" VARCHAR(40) NOT NULL,
  "pages" INTEGER NOT NULL,
  "chunks" INTEGER NOT NULL,
  "indexed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "indexed_documents_pkey" PRIMARY KEY ("filename")
);

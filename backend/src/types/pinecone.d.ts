declare module "@pinecone-database/pinecone" {
  export class Pinecone {
    constructor(options: { apiKey: string });
    listIndexes(): Promise<{ indexes?: Array<{ name?: string }> }>;
    describeIndex(name: string): Promise<{ name?: string; dimension?: number; metric?: string; status?: { ready?: boolean }; spec?: { serverless?: { cloud?: string; region?: string } } }>;
    createIndex(options: { name: string; dimension: number; metric: string; spec: { serverless: { cloud: string; region: string } } }): Promise<unknown>;
    index(name: string): any;
    inference: {
      rerank(options: {
        model: string;
        query: string;
        documents: string[];
        topN: number;
        returnDocuments: boolean;
      }): Promise<{ data: Array<{ index: number; score: number }> }>;
    };
  }
}

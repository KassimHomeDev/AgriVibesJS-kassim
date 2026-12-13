import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { routeErrorHandler, router } from "./routes.js";

export const app = express();

app.disable("x-powered-by");
app.use(cors({ origin: config.corsOrigins, methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization"] }));
app.use(express.json({ limit: "1mb" }));
app.use(router);
app.use(routeErrorHandler);

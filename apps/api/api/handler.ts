import type { IncomingMessage, ServerResponse } from "node:http";
import { finished } from "node:stream/promises";
import { waitUntil } from "@vercel/functions";
import { createConfiguredServer } from "../src/index.js";

let server: ReturnType<typeof initialize> | undefined;

async function initialize() {
  const { app } = await createConfiguredServer(waitUntil);
  try {
    await app.ready();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}

export default async function handler(request: IncomingMessage, response: ServerResponse) {
  server ??= initialize().catch((error: unknown) => {
    server = undefined;
    throw error;
  });
  let app;
  try {
    app = await server;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error(/^(CONFIGURATION_INVALID:[A-Z_,]+|STORAGE_SCHEMA_INCOMPLETE|STORAGE_UNAVAILABLE)$/.test(message)
      ? message : "API_STARTUP_FAILED");
    response.writeHead(503, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ error: "API_UNAVAILABLE" }));
    return;
  }
  const delivered = finished(response).catch(() => {});
  app.server.emit("request", request, response);
  await delivered;
}

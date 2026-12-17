import { cp, mkdir } from "node:fs/promises";

await cp(new URL("../../../content/problems/", import.meta.url),
  new URL("../vercel-content/problems/", import.meta.url), { recursive: true });
await mkdir(new URL("../public/", import.meta.url), { recursive: true });

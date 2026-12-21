import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  RtingsError,
  buildComparison,
  fetchBatchPrices,
  fetchReview,
  normalizePricing,
  normalizeReview,
  resolveProductInput,
  searchProducts,
} from "./lib/rtings.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "public");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function getCookieFromRequest(req) {
  const headerCookie = req.headers["x-rtings-cookie"];
  if (typeof headerCookie === "string" && headerCookie.trim()) {
    return headerCookie.trim();
  }
  return (process.env.RTINGS_COOKIE || "").trim();
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      throw new RtingsError("Request body is too large.", 413);
    }
    chunks.push(chunk);
  }

  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) {
    throw new RtingsError("Request body is empty.", 400);
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw new RtingsError("Request body must be valid JSON.", 400);
  }
}

async function resolveCompareSide(side, label, cookie) {
  if (typeof side === "string") {
    return resolveProductInput(side, { cookie });
  }
  if (side && typeof side === "object") {
    if (side.productId != null && String(side.productId).trim() !== "") {
      return {
        productId: String(side.productId).trim(),
        silo: String(side.silo || "tv").trim() || "tv",
      };
    }
    if (side.query != null && String(side.query).trim() !== "") {
      return resolveProductInput(String(side.query), { cookie });
    }
  }
  throw new RtingsError(`Please provide a model number or product for ${label}.`, 400);
}

async function serveStatic(res, pathname) {
  const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const resolved = path.resolve(PUBLIC_DIR, relativePath);
  const publicPrefix = `${path.resolve(PUBLIC_DIR)}${path.sep}`;

  if (resolved !== path.resolve(PUBLIC_DIR) && !resolved.startsWith(publicPrefix)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }

  try {
    const data = await readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300",
    });
    res.end(data);
  } catch (err) {
    if (err?.code === "ENOENT" || err?.code === "EISDIR") {
      sendJson(res, 404, { error: "Not found." });
      return;
    }
    throw err;
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const requestUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
      const pathname = decodeURIComponent(requestUrl.pathname);
      const method = req.method || "GET";

      if (pathname === "/api/search" && method === "GET") {
        const query = (requestUrl.searchParams.get("q") || "").trim();
        const count = Number(requestUrl.searchParams.get("count") || 8);
        const cookie = getCookieFromRequest(req);
        if (!query) {
          sendJson(res, 200, { query: "", results: [] });
          return;
        }
        const results = await searchProducts(query, { count, cookie });
        sendJson(res, 200, { query, results });
        return;
      }

      if (pathname === "/api/compare" && method === "POST") {
        const body = await readJsonBody(req);
        const cookie = getCookieFromRequest(req);

        const [resolvedA, resolvedB] = await Promise.all([
          resolveCompareSide(body?.a, "Model 1", cookie),
          resolveCompareSide(body?.b, "Model 2", cookie),
        ]);

        const [rawA, rawB] = await Promise.all([
          fetchReview(resolvedA.productId, { silo: resolvedA.silo, cookie }),
          fetchReview(resolvedB.productId, { silo: resolvedB.silo, cookie }),
        ]);

        const normA = normalizeReview(rawA);
        const normB = normalizeReview(rawB);

        let pricingA = normalizePricing(normA.product, null);
        let pricingB = normalizePricing(normB.product, null);
        try {
          const priceMap = await fetchBatchPrices(
            [normA.product.id, normB.product.id],
            { countryId: "2", cookie }
          );
          pricingA = normalizePricing(
            normA.product,
            priceMap.get(normA.product.id)
          );
          pricingB = normalizePricing(
            normB.product,
            priceMap.get(normB.product.id)
          );
        } catch (priceErr) {
          console.warn("Pricing fetch skipped:", priceErr?.message || priceErr);
        }

        const comparison = buildComparison(normA, normB, {
          pricingA,
          pricingB,
        });
        sendJson(res, 200, comparison);
        return;
      }

      if (pathname.startsWith("/api/")) {
        sendJson(res, 404, { error: "API endpoint not found." });
        return;
      }

      if (method === "GET" || method === "HEAD") {
        await serveStatic(res, pathname);
        return;
      }

      sendJson(res, 405, { error: "Method not allowed." });
    } catch (err) {
      if (err instanceof RtingsError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      console.error("Server error:", err?.message || err);
      sendJson(res, 500, { error: "Internal server error." });
    }
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, () => {
    console.log(`RTINGS Compare running at http://localhost:${port}`);
  });
}

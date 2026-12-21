import {
  computeOverallRating,
  getScoreTier,
  scoreReviewText,
} from "./text-scorer.mjs";

const RTINGS_ORIGIN = "https://www.rtings.com";
const SEARCH_ENDPOINT = `${RTINGS_ORIGIN}/api/v2/safe/app/search__search_results`;
const REVIEW_ENDPOINT = `${RTINGS_ORIGIN}/api/v2/safe/app/side_by_side__review`;
const PRICE_BATCH_ENDPOINT = `${RTINGS_ORIGIN}/api/v2/safe/app/price_box__batch_prices`;
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0";

export class RtingsError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "RtingsError";
    this.status = status;
  }
}

function buildHeaders({ referer = `${RTINGS_ORIGIN}/`, cookie = "" } = {}) {
  const headers = {
    "Content-Type": "application/json",
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    Origin: RTINGS_ORIGIN,
    Referer: referer,
    "User-Agent": USER_AGENT,
  };
  const trimmedCookie = typeof cookie === "string" ? cookie.trim() : "";
  if (trimmedCookie) {
    headers.Cookie = trimmedCookie;
  }
  return headers;
}

function extractSilo(urlPath) {
  if (typeof urlPath !== "string") return "";
  const match = urlPath.match(/^\/([^/?#]+)/);
  return match ? match[1].toLowerCase() : "";
}

function toAbsoluteUrl(urlPath) {
  if (!urlPath || typeof urlPath !== "string") return "";
  if (/^https?:\/\//i.test(urlPath)) return urlPath;
  return `${RTINGS_ORIGIN}${urlPath.startsWith("/") ? "" : "/"}${urlPath}`;
}

function isLockedValue(renderedValue) {
  return (
    typeof renderedValue === "string" &&
    (renderedValue.includes("e-blurred") || renderedValue.includes("e-locked"))
  );
}

function isPrimaryReviewResult(item) {
  if (item?.kind !== "page") return false;
  const url = String(item?.url || "");
  if (url.includes("/settings")) return false;
  return url.includes("/reviews/");
}

function rankSearchResult(item) {
  const url = String(item?.url || "");
  if (isPrimaryReviewResult(item)) return 3;
  if (item?.kind === "page" && !url.includes("/settings")) return 2;
  if (item?.kind === "page") return 1;
  return 0;
}

function compareByOrder(a, b) {
  const orderA = Number.isFinite(Number(a?.order)) ? Number(a.order) : 0;
  const orderB = Number.isFinite(Number(b?.order)) ? Number(b.order) : 0;
  if (orderA !== orderB) return orderA - orderB;
  return String(a?.name || "").localeCompare(String(b?.name || ""));
}

async function postRtings(endpoint, body, options) {
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: buildHeaders(options),
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new RtingsError(
      `Failed to reach RTINGS API: ${err?.message || "network error"}`,
      502
    );
  }

  if (!response.ok) {
    throw new RtingsError(
      `RTINGS API returned HTTP ${response.status} ${response.statusText}`.trim(),
      response.status === 404 ? 404 : 502
    );
  }

  let json;
  try {
    json = await response.json();
  } catch {
    throw new RtingsError("RTINGS API returned invalid JSON.", 502);
  }

  if (Array.isArray(json?.errors) && json.errors.length > 0 && !json?.data) {
    const msg = json.errors[0]?.message || "GraphQL error from RTINGS API.";
    throw new RtingsError(`RTINGS API error: ${msg}`, 502);
  }

  return json;
}

export async function searchProducts(query, { count = 8, cookie = "" } = {}) {
  const trimmed = String(query || "").trim();
  if (!trimmed) return [];

  const limit = Math.max(1, Math.min(25, Number(count) || 8));
  const upstreamCount = Math.max(limit * 2, 10);

  const json = await postRtings(
    SEARCH_ENDPOINT,
    {
      variables: {
        query: trimmed,
        type: "quick",
        is_admin: false,
        count: upstreamCount,
        silo_url_part: null,
      },
    },
    { referer: `${RTINGS_ORIGIN}/`, cookie }
  );

  const rawResults = json?.data?.search_results?.results;
  if (!Array.isArray(rawResults)) return [];

  const byProductId = new Map();
  rawResults.forEach((item, index) => {
    if (item?.product_id == null || item.product_id === "") return;
    const productId = String(item.product_id);
    const rank = rankSearchResult(item);
    const existing = byProductId.get(productId);
    if (!existing || rank > existing.rank) {
      byProductId.set(productId, {
        item,
        rank,
        order: existing ? existing.order : index,
      });
    }
  });

  return [...byProductId.values()]
    .sort((a, b) => a.order - b.order)
    .slice(0, limit)
    .map(({ item }) => {
      const url = typeof item.url === "string" ? item.url : "";
      const silo = extractSilo(url);
      return {
        productId: String(item.product_id),
        title: String(item.title || `Product ${item.product_id}`),
        url,
        reviewUrl: toAbsoluteUrl(url),
        thumbnail: item.thumbnail || null,
        silo,
      };
    });
}

export async function resolveProductInput(input, { cookie = "" } = {}) {
  const trimmed = String(input || "").trim();
  if (!trimmed) {
    throw new RtingsError("Please enter a model number, product name, or ID.", 400);
  }

  if (/^\d+$/.test(trimmed)) {
    return {
      productId: trimmed,
      silo: "tv",
      matchedTitle: null,
    };
  }

  const results = await searchProducts(trimmed, { count: 6, cookie });
  if (results.length === 0) {
    throw new RtingsError(`No RTINGS product found for "${trimmed}".`, 404);
  }

  const top = results[0];
  return {
    productId: top.productId,
    silo: top.silo || "tv",
    matchedTitle: top.title,
  };
}

export async function fetchReview(productId, { silo = "tv", cookie = "" } = {}) {
  const id = String(productId || "").trim();
  if (!id) {
    throw new RtingsError("Missing product ID.", 400);
  }

  const safeSilo = String(silo || "tv").trim().replace(/^\/+|\/+$/g, "") || "tv";
  const urlPath = `/${safeSilo}/tools/compare`;

  const json = await postRtings(
    REVIEW_ENDPOINT,
    {
      variables: { product_id: id },
      share_token: null,
      url_path: urlPath,
    },
    { referer: `${RTINGS_ORIGIN}${urlPath}`, cookie }
  );

  const review = json?.data?.review;
  if (!review || !review.product) {
    throw new RtingsError(`No RTINGS review found for product ID "${id}".`, 404);
  }

  return review;
}

function normalizeTestResult(test, result) {
  const renderedValue = result?.rendered_value ?? null;
  const score =
    typeof result?.score === "number" && Number.isFinite(result.score)
      ? result.score
      : null;

  return {
    id: String(test.id),
    originalId: String(test.original_id ?? test.id),
    name: String(test.name || "Untitled"),
    kind: String(test.kind || "unknown"),
    order: Number.isFinite(Number(test.order)) ? Number(test.order) : 0,
    status: result?.status ?? null,
    renderedValue,
    isLocked: isLockedValue(renderedValue),
    unblurred: Boolean(result?.unblurred),
    score,
    linkedDescription: result?.linked_description ?? null,
    assetThumbUrl: result?.asset_thumb_url ?? null,
    assetUrl: result?.asset_url ?? null,
  };
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function attachScoreFields(officialScore, textEval) {
  const estimatedScore = textEval?.score ?? null;
  const effectiveScore = officialScore ?? estimatedScore;
  const isEstimated = officialScore === null && estimatedScore !== null;
  const tier = getScoreTier(effectiveScore);
  return {
    estimatedScore,
    effectiveScore,
    isEstimated,
    scoreLabel: tier.label,
    scoreLevel: tier.level,
    matchedTerms: textEval?.matchedTerms || [],
  };
}

function extractPriceBrackets(recommendations) {
  if (!Array.isArray(recommendations)) return [];
  const seen = new Map();
  for (const entry of recommendations) {
    const label = String(entry?.recommendation?.short_name || "").trim();
    const match = label.match(/under\s+\$([\d,]+)/i);
    if (!match) continue;
    const cap = Number(match[1].replace(/,/g, ""));
    if (!Number.isFinite(cap) || cap <= 0) continue;
    if (!seen.has(cap)) {
      seen.set(cap, label);
    }
  }
  return [...seen.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, label]) => label);
}

export async function fetchBatchPrices(
  productIds,
  { countryId = "2", cookie = "" } = {}
) {
  const uniqueIds = [
    ...new Set(
      (productIds || [])
        .map((id) => String(id ?? "").trim())
        .filter(Boolean)
    ),
  ];
  const resultMap = new Map();
  if (uniqueIds.length === 0) return resultMap;

  const attributes = uniqueIds.flatMap((id) => [
    { product_id: id, country_id: String(countryId), group: "product_skus" },
    { product_id: id, country_id: String(countryId), group: "product_stores" },
  ]);

  const json = await postRtings(
    PRICE_BATCH_ENDPOINT,
    {
      variables: {
        attributes,
        page_id: null,
      },
    },
    { referer: `${RTINGS_ORIGIN}/tv/tools/compare`, cookie }
  );

  const batch = json?.data?.batch_prices;
  if (!Array.isArray(batch)) return resultMap;

  uniqueIds.forEach((id, index) => {
    const skuPrices = batch[index * 2];
    const storePrices = batch[index * 2 + 1];
    resultMap.set(id, {
      skuPrices: Array.isArray(skuPrices) ? skuPrices : [],
      storePrices: Array.isArray(storePrices) ? storePrices : [],
    });
  });

  return resultMap;
}

function toValidPrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

export function normalizePricing(
  product,
  rawPriceData,
  { currency = "USD" } = {}
) {
  const variantSkus = Array.isArray(product?.variantSkus)
    ? product.variantSkus
    : [];
  const skuMetaById = new Map();
  variantSkus.forEach((sku, index) => {
    if (sku?.id != null) {
      skuMetaById.set(String(sku.id), { ...sku, index });
    }
  });

  const reviewedSkuId =
    product?.reviewedSkuId != null && String(product.reviewedSkuId).trim() !== ""
      ? String(product.reviewedSkuId)
      : null;
  const reviewedMeta = reviewedSkuId ? skuMetaById.get(reviewedSkuId) : null;
  const reviewedVariation = reviewedMeta?.variation || null;

  // Deduplicate skuPrices by skuId keeping lowest positive price
  const skuOffersMap = new Map();
  for (const item of rawPriceData?.skuPrices || []) {
    const price = toValidPrice(item?.price);
    if (price === null || item?.sku_id == null) continue;
    const skuId = String(item.sku_id);
    const meta = skuMetaById.get(skuId);
    const offer = {
      skuId,
      skuName: meta?.name || "",
      variation: meta?.variation || "",
      isReviewed: reviewedSkuId !== null && skuId === reviewedSkuId,
      price,
      store: item?.ecommerce?.name || null,
      availability: item?.availability || null,
      url: item?.tracking?.url || null,
      orderIndex: meta ? meta.index : Number.MAX_SAFE_INTEGER,
    };
    const existing = skuOffersMap.get(skuId);
    if (!existing || price < existing.price) {
      skuOffersMap.set(skuId, offer);
    }
  }

  const skuOffers = [...skuOffersMap.values()]
    .sort((a, b) => {
      if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
      return a.price - b.price;
    })
    .map(({ orderIndex, ...rest }) => rest);

  // Store offers sorted lowest price first
  const storeOffers = (rawPriceData?.storePrices || [])
    .map((item) => {
      const price = toValidPrice(item?.price);
      if (price === null) return null;
      return {
        skuId: item?.sku_id != null ? String(item.sku_id) : null,
        price,
        store: item?.ecommerce?.name || null,
        availability: item?.availability || null,
        url: item?.tracking?.url || null,
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.price - b.price);

  // Determine reviewed price: prefer lowest storeOffer for reviewedSkuId, else matching skuOffer
  let reviewedOffer = null;
  if (reviewedSkuId) {
    reviewedOffer =
      storeOffers.find((o) => o.skuId === reviewedSkuId) ||
      skuOffers.find((o) => o.skuId === reviewedSkuId) ||
      null;
  }
  const reviewedPrice = reviewedOffer ? reviewedOffer.price : null;

  const allNumericOffers = [...skuOffers, ...storeOffers];
  let minOffer = null;
  let maxPrice = null;
  for (const offer of allNumericOffers) {
    if (!minOffer || offer.price < minOffer.price) {
      minOffer = offer;
    }
    if (maxPrice === null || offer.price > maxPrice) {
      maxPrice = offer.price;
    }
  }

  const minPrice = minOffer ? minOffer.price : null;
  const typicalOffer = reviewedOffer || minOffer || null;
  const typicalPrice = typicalOffer ? typicalOffer.price : null;
  const typicalStore = typicalOffer ? typicalOffer.store : null;

  const fallbackBracket =
    Array.isArray(product?.priceBrackets) && product.priceBrackets.length > 0
      ? product.priceBrackets[0]
      : null;

  return {
    currency,
    typicalPrice,
    typicalStore,
    reviewedPrice,
    reviewedVariation,
    minPrice,
    maxPrice,
    fallbackBracket,
    skuOffers,
    storeOffers,
  };
}

export function normalizeReview(review) {
  const productRaw = review?.product || {};
  const silo =
    productRaw.silo__url_part || extractSilo(productRaw.product_page__url) || "";
  const reviewUrl = toAbsoluteUrl(productRaw.product_page__url);

  const product = {
    id: String(productRaw.id ?? ""),
    fullname: String(productRaw.fullname || `Product ${productRaw.id ?? ""}`),
    fullUrlPart: String(productRaw.full_url_part || ""),
    silo,
    reviewUrl,
    image: productRaw.image || null,
    reviewedSkuId:
      productRaw.reviewed_sku_id != null
        ? String(productRaw.reviewed_sku_id)
        : null,
    priceBrackets: extractPriceBrackets(productRaw.public_product_recommendations),
    variantSkus: Array.isArray(productRaw.variant_skus)
      ? productRaw.variant_skus.map((sku) => ({
          id: String(sku.id ?? ""),
          name: String(sku.name || ""),
          variation: sku.variation ? String(sku.variation) : "",
        }))
      : [],
    updatedAt: review?.updated_at || null,
    testBenchName: review?.test_bench?.name || null,
    userHasAccess: Boolean(review?.user_has_access),
    isFreeProduct: Boolean(review?.is_free_product),
  };

  // Scores: join score_sets with product_score_sets by score_set.id === pss.score_set_id
  const scoreSetResults = new Map();
  if (Array.isArray(review?.product_score_sets)) {
    for (const pss of review.product_score_sets) {
      if (pss?.score_set_id != null) {
        scoreSetResults.set(String(pss.score_set_id), pss);
      }
    }
  }

  const allScores = Array.isArray(review?.score_sets)
    ? [...review.score_sets].sort(compareByOrder).map((ss) => {
        const pss = scoreSetResults.get(String(ss.id));
        const numericScore =
          typeof pss?.score === "number" && Number.isFinite(pss.score)
            ? pss.score
            : null;
        const textEval = scoreReviewText(pss?.linked_description);
        return {
          id: String(ss.id),
          originalId: String(ss.original_id ?? ss.id),
          name: String(ss.name || "Untitled"),
          kind: String(ss.kind || "performance"),
          order: Number.isFinite(Number(ss.order)) ? Number(ss.order) : 0,
          isUnscored: Boolean(ss.is_unscored),
          score: numericScore,
          ...attachScoreFields(numericScore, textEval),
          suitable: typeof pss?.suitable === "boolean" ? pss.suitable : null,
          unblurred: Boolean(pss?.unblurred),
          linkedDescription: pss?.linked_description ?? null,
        };
      })
    : [];

  const usageScores = allScores.filter((s) => s.kind === "usage");
  const performanceScores = allScores.filter((s) => s.kind !== "usage");

  // Pros & Cons
  const summaries = Array.isArray(review?.summaries)
    ? [...review.summaries].sort(compareByOrder)
    : [];
  const pros = summaries
    .filter((s) => s.priority === 1 && s.blurb)
    .map((s) => ({
      id: String(s.id ?? ""),
      title: s.title || null,
      blurb: String(s.blurb),
    }));
  const cons = summaries
    .filter((s) => s.priority === -1 && s.blurb)
    .map((s) => ({
      id: String(s.id ?? ""),
      title: s.title || null,
      blurb: String(s.blurb),
    }));

  // 3-level test hierarchy: category -> group -> leaf items
  const tests = Array.isArray(review?.test_bench?.tests)
    ? review.test_bench.tests.filter((t) => t && t.published !== false)
    : [];

  const resultsByTestId = new Map();
  if (Array.isArray(review?.test_results)) {
    for (const tr of review.test_results) {
      if (tr?.test_id != null) {
        resultsByTestId.set(String(tr.test_id), tr);
      }
    }
  }

  const childrenByParent = new Map();
  const roots = [];
  for (const test of tests) {
    if (!test.parent_id) {
      roots.push(test);
    } else {
      const parentKey = String(test.parent_id);
      if (!childrenByParent.has(parentKey)) {
        childrenByParent.set(parentKey, []);
      }
      childrenByParent.get(parentKey).push(test);
    }
  }

  const shouldIncludeLeaf = (test, result) => {
    const val = result?.rendered_value;
    if (test.kind === "video" && typeof val === "string" && val.startsWith("rtings::")) {
      return false;
    }
    if (test.kind === "video" && !val && !result?.asset_thumb_url && !result?.linked_description) {
      return false;
    }
    return true;
  };

  const categories = roots.sort(compareByOrder).map((cat) => {
    const catResult = resultsByTestId.get(String(cat.id));
    const groupNodes = (childrenByParent.get(String(cat.id)) || []).sort(compareByOrder);

    const groups = groupNodes.map((group) => {
      const groupResult = resultsByTestId.get(String(group.id));
      const groupNorm = normalizeTestResult(group, groupResult);
      const groupTextEval = scoreReviewText(groupResult?.linked_description);
      const leafNodes = (childrenByParent.get(String(group.id)) || []).sort(compareByOrder);

      const items = leafNodes
        .filter((leaf) => shouldIncludeLeaf(leaf, resultsByTestId.get(String(leaf.id))))
        .map((leaf) => normalizeTestResult(leaf, resultsByTestId.get(String(leaf.id))));

      return {
        ...groupNorm,
        ...attachScoreFields(groupNorm.score, groupTextEval),
        items,
      };
    });

    const catNorm = normalizeTestResult(cat, catResult);
    const groupScores = groups
      .map((g) => g.effectiveScore)
      .filter((s) => typeof s === "number" && Number.isFinite(s));
    const catEstimated = groupScores.length
      ? round1(groupScores.reduce((sum, v) => sum + v, 0) / groupScores.length)
      : null;
    const catEffective = catNorm.score ?? catEstimated;
    const catTier = getScoreTier(catEffective);

    return {
      ...catNorm,
      estimatedScore: catEstimated,
      effectiveScore: catEffective,
      isEstimated: catNorm.score === null && catEstimated !== null,
      scoreLabel: catTier.label,
      scoreLevel: catTier.level,
      groups,
    };
  });

  const overallRating = computeOverallRating({
    usageScores,
    performanceScores,
    categories,
  });

  return {
    product,
    overallRating,
    usageScores,
    performanceScores,
    pros,
    cons,
    categories,
  };
}

function alignmentKey(entry) {
  if (entry?.originalId) return `orig:${entry.originalId}`;
  return `name:${String(entry?.name || "").trim().toLowerCase()}`;
}

function alignByKey(listA, listB) {
  const entries = [];
  const byOrig = new Map();
  const byName = new Map();

  const register = (entry, item) => {
    if (item?.originalId) byOrig.set(String(item.originalId), entry);
    const normName = String(item?.name || "").trim().toLowerCase();
    if (normName && !byName.has(normName)) byName.set(normName, entry);
  };

  const findEntry = (item) => {
    if (item?.originalId && byOrig.has(String(item.originalId))) {
      return byOrig.get(String(item.originalId));
    }
    const normName = String(item?.name || "").trim().toLowerCase();
    if (normName && byName.has(normName)) {
      return byName.get(normName);
    }
    return null;
  };

  for (const item of listA || []) {
    const entry = {
      key: alignmentKey(item),
      originalId: item.originalId || null,
      name: item.name,
      order: item.order ?? 0,
      a: item,
      b: null,
    };
    entries.push(entry);
    register(entry, item);
  }

  for (const item of listB || []) {
    const existing = findEntry(item);
    if (existing) {
      existing.b = item;
      if (!existing.name && item.name) existing.name = item.name;
      if (item.originalId && !byOrig.has(String(item.originalId))) {
        byOrig.set(String(item.originalId), existing);
      }
    } else {
      const entry = {
        key: alignmentKey(item),
        originalId: item.originalId || null,
        name: item.name,
        order: item.order ?? 0,
        a: null,
        b: item,
      };
      entries.push(entry);
      register(entry, item);
    }
  }

  return entries;
}

function alignScoreList(listA, listB) {
  return alignByKey(listA, listB).map((entry) => ({
    key: entry.key,
    originalId: entry.originalId,
    name: entry.name,
    isUnscored: Boolean(entry.a?.isUnscored ?? entry.b?.isUnscored),
    a: entry.a,
    b: entry.b,
  }));
}

function alignCategories(catsA, catsB) {
  return alignByKey(catsA, catsB).map((catEntry) => {
    const alignedGroups = alignByKey(
      catEntry.a?.groups || [],
      catEntry.b?.groups || []
    ).map((groupEntry) => {
      const alignedItems = alignByKey(
        groupEntry.a?.items || [],
        groupEntry.b?.items || []
      ).map((itemEntry) => ({
        key: itemEntry.key,
        originalId: itemEntry.originalId,
        name: itemEntry.name,
        kind: itemEntry.a?.kind || itemEntry.b?.kind || "unknown",
        a: itemEntry.a,
        b: itemEntry.b,
      }));

      return {
        key: groupEntry.key,
        originalId: groupEntry.originalId,
        name: groupEntry.name,
        kind: groupEntry.a?.kind || groupEntry.b?.kind || "group",
        a: groupEntry.a
          ? {
              renderedValue: groupEntry.a.renderedValue,
              isLocked: groupEntry.a.isLocked,
              score: groupEntry.a.score,
              estimatedScore: groupEntry.a.estimatedScore ?? null,
              effectiveScore: groupEntry.a.effectiveScore ?? null,
              isEstimated: Boolean(groupEntry.a.isEstimated),
              scoreLabel: groupEntry.a.scoreLabel ?? null,
              scoreLevel: groupEntry.a.scoreLevel ?? null,
              matchedTerms: groupEntry.a.matchedTerms || [],
              linkedDescription: groupEntry.a.linkedDescription,
              assetThumbUrl: groupEntry.a.assetThumbUrl,
              assetUrl: groupEntry.a.assetUrl,
            }
          : null,
        b: groupEntry.b
          ? {
              renderedValue: groupEntry.b.renderedValue,
              isLocked: groupEntry.b.isLocked,
              score: groupEntry.b.score,
              estimatedScore: groupEntry.b.estimatedScore ?? null,
              effectiveScore: groupEntry.b.effectiveScore ?? null,
              isEstimated: Boolean(groupEntry.b.isEstimated),
              scoreLabel: groupEntry.b.scoreLabel ?? null,
              scoreLevel: groupEntry.b.scoreLevel ?? null,
              matchedTerms: groupEntry.b.matchedTerms || [],
              linkedDescription: groupEntry.b.linkedDescription,
              assetThumbUrl: groupEntry.b.assetThumbUrl,
              assetUrl: groupEntry.b.assetUrl,
            }
          : null,
        items: alignedItems,
      };
    });

    const summarizeCategory = (cat) => {
      if (!cat) return null;
      return {
        effectiveScore: cat.effectiveScore ?? null,
        isEstimated: Boolean(cat.isEstimated),
        scoreLabel: cat.scoreLabel ?? null,
        scoreLevel: cat.scoreLevel ?? null,
      };
    };

    return {
      key: catEntry.key,
      originalId: catEntry.originalId,
      name: catEntry.name,
      aSummary: summarizeCategory(catEntry.a),
      bSummary: summarizeCategory(catEntry.b),
      groups: alignedGroups,
    };
  });
}

export function buildComparison(
  revA,
  revB,
  { pricingA = null, pricingB = null } = {}
) {
  const sameSilo = Boolean(
    revA?.product?.silo &&
      revB?.product?.silo &&
      revA.product.silo === revB.product.silo
  );

  let rtingsCompareUrl = null;
  if (
    sameSilo &&
    revA.product.fullUrlPart &&
    revB.product.fullUrlPart &&
    revA.product.id &&
    revB.product.id
  ) {
    rtingsCompareUrl = `${RTINGS_ORIGIN}/${revA.product.silo}/tools/compare/${revA.product.fullUrlPart}-vs-${revB.product.fullUrlPart}/${revA.product.id}/${revB.product.id}`;
  }

  return {
    sameSilo,
    rtingsCompareUrl,
    products: {
      a: revA.product,
      b: revB.product,
    },
    pricing: {
      a: pricingA,
      b: pricingB,
    },
    overallRatings: {
      a: revA.overallRating || null,
      b: revB.overallRating || null,
    },
    usageScores: alignScoreList(revA.usageScores, revB.usageScores),
    performanceScores: alignScoreList(
      revA.performanceScores,
      revB.performanceScores
    ),
    pros: {
      a: revA.pros,
      b: revB.pros,
    },
    cons: {
      a: revA.cons,
      b: revB.cons,
    },
    categories: alignCategories(revA.categories, revB.categories),
  };
}

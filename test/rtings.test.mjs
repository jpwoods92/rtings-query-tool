import test from "node:test";
import assert from "node:assert/strict";
import {
  buildComparison,
  normalizePricing,
  normalizeReview,
} from "../lib/rtings.mjs";
import {
  computeOverallRating,
  getScoreTier,
  scoreReviewText,
} from "../lib/text-scorer.mjs";

function makeFixtureReview({
  id,
  fullname,
  fullUrlPart,
  silo = "tv",
  benchName = "2.4",
  usageScoreId,
  usageOrigId = "1",
  usageScore = 8.4,
  perfScoreId,
  perfOrigId = "101",
  perfScore = null,
  catId,
  catOrigId = "10",
  groupId,
  groupOrigId = "20",
  itemId,
  itemOrigId = "30",
  itemRenderedValue = "1,250 cd/m\u00b2",
  itemScore = 8.9,
}) {
  return {
    id: `rev-${id}`,
    updated_at: "2026-11-17T12:00:00.000-05:00",
    user_has_access: usageScore !== null,
    is_free_product: false,
    test_bench: {
      id: `tb-${benchName}`,
      name: benchName,
      tests: [
        {
          id: catId,
          original_id: catOrigId,
          kind: "category",
          name: "Brightness",
          parent_id: null,
          order: 1,
          published: true,
        },
        {
          id: groupId,
          original_id: groupOrigId,
          kind: "group",
          name: "HDR Brightness",
          parent_id: catId,
          order: 1,
          published: true,
        },
        {
          id: itemId,
          original_id: itemOrigId,
          kind: "number",
          name: "Peak 10% Window",
          parent_id: groupId,
          order: 1,
          published: true,
        },
        {
          id: `${itemId}-vid`,
          original_id: "999",
          kind: "video",
          name: "Internal Video",
          parent_id: groupId,
          order: 2,
          published: true,
        },
      ],
    },
    score_sets: [
      {
        id: usageScoreId,
        original_id: usageOrigId,
        name: "Mixed Usage",
        order: 10,
        kind: "usage",
        is_unscored: false,
      },
      {
        id: perfScoreId,
        original_id: perfOrigId,
        name: "Brightness",
        order: 100,
        kind: "performance",
        is_unscored: false,
      },
    ],
    product_score_sets: [
      {
        id: `pss-${usageScoreId}`,
        score_set_id: usageScoreId,
        score_set__original_id: usageOrigId,
        score: usageScore,
        suitable: true,
        unblurred: usageScore !== null,
        linked_description: `${fullname} mixed usage verdict.`,
      },
      {
        id: `pss-${perfScoreId}`,
        score_set_id: perfScoreId,
        score_set__original_id: perfOrigId,
        score: perfScore,
        suitable: null,
        unblurred: perfScore !== null,
        linked_description: `${fullname} brightness verdict.`,
      },
    ],
    summaries: [
      { id: "s1", priority: 1, order: 0, blurb: `<p>${fullname} pro.</p>` },
      { id: "s2", priority: -1, order: 1, blurb: `<p>${fullname} con.</p>` },
    ],
    test_results: [
      {
        id: `tr-${groupId}`,
        test_id: groupId,
        rendered_value: null,
        unblurred: false,
        linked_description: `<p>${fullname} HDR write-up.</p>`,
        score: null,
      },
      {
        id: `tr-${itemId}`,
        test_id: itemId,
        rendered_value: itemRenderedValue,
        unblurred: !String(itemRenderedValue || "").includes("e-blurred"),
        linked_description: null,
        score: itemScore,
      },
      {
        id: `tr-${itemId}-vid`,
        test_id: `${itemId}-vid`,
        rendered_value: "rtings::assets/products/abc/video.mpd",
        unblurred: true,
        linked_description: null,
        score: null,
      },
    ],
    product: {
      id,
      fullname,
      full_url_part: fullUrlPart,
      silo__url_part: silo,
      product_page__url: `/${silo}/reviews/lg/${fullUrlPart}`,
      image: `https://i.rtings.com/${fullUrlPart}.jpg`,
      variant_skus: [{ id: "1", name: `SKU-${id}`, variation: '65"' }],
    },
  };
}

test("normalizeReview splits scores, pros/cons, and detects locked values", () => {
  const norm = normalizeReview(
    makeFixtureReview({
      id: "100",
      fullname: "Test TV A",
      fullUrlPart: "test-tv-a",
      usageScoreId: "u1",
      perfScoreId: "p1",
      catId: "c1",
      groupId: "g1",
      itemId: "i1",
      itemRenderedValue: '<span class="e-blurred">Lock</span> cd/m\u00b2',
      itemScore: null,
    })
  );

  assert.equal(norm.product.id, "100");
  assert.equal(norm.product.reviewUrl, "https://www.rtings.com/tv/reviews/lg/test-tv-a");
  assert.equal(norm.usageScores.length, 1);
  assert.equal(norm.performanceScores.length, 1);
  assert.equal(norm.pros.length, 1);
  assert.equal(norm.cons.length, 1);
  assert.equal(norm.categories.length, 1);
  assert.equal(norm.categories[0].groups[0].items.length, 1); // video filtered out
  assert.equal(norm.categories[0].groups[0].items[0].isLocked, true);
});

test("buildComparison aligns scores and tests by original_id across differing IDs", () => {
  const revA = normalizeReview(
    makeFixtureReview({
      id: "132977",
      fullname: "LG C6 OLED 2026",
      fullUrlPart: "lg-c6-oled-2026",
      benchName: "2.4",
      usageScoreId: "41073",
      perfScoreId: "41063",
      usageScore: 8.8,
      perfScore: 8.1,
      catId: "56355",
      groupId: "56356",
      itemId: "56365",
      itemRenderedValue: "1,350 cd/m\u00b2",
      itemScore: 8.7,
    })
  );

  const revB = normalizeReview(
    makeFixtureReview({
      id: "136668",
      fullname: "LG B6 OLED 2026",
      fullUrlPart: "lg-b6-oled-2026",
      benchName: "2.3",
      usageScoreId: "99073",
      perfScoreId: "99063",
      usageScore: 8.2,
      perfScore: 7.4,
      catId: "88355",
      groupId: "88356",
      itemId: "88365",
      itemRenderedValue: "980 cd/m\u00b2",
      itemScore: 7.5,
    })
  );

  const comp = buildComparison(revA, revB);
  assert.equal(comp.sameSilo, true);
  assert.equal(
    comp.rtingsCompareUrl,
    "https://www.rtings.com/tv/tools/compare/lg-c6-oled-2026-vs-lg-b6-oled-2026/132977/136668"
  );
  assert.equal(comp.usageScores.length, 1);
  assert.equal(comp.usageScores[0].a.score, 8.8);
  assert.equal(comp.usageScores[0].b.score, 8.2);
  assert.equal(comp.categories.length, 1);
  assert.equal(comp.categories[0].groups.length, 1);
  assert.equal(comp.categories[0].groups[0].items.length, 1);
  assert.equal(comp.categories[0].groups[0].items[0].a.renderedValue, "1,350 cd/m\u00b2");
  assert.equal(comp.categories[0].groups[0].items[0].b.renderedValue, "980 cd/m\u00b2");
});

test("buildComparison handles mismatched silos without compare URL", () => {
  const revA = normalizeReview(
    makeFixtureReview({
      id: "132977",
      fullname: "LG C6 OLED",
      fullUrlPart: "lg-c6-oled",
      silo: "tv",
      usageScoreId: "u1",
      perfScoreId: "p1",
      catId: "c1",
      groupId: "g1",
      itemId: "i1",
    })
  );
  const revB = normalizeReview(
    makeFixtureReview({
      id: "33024",
      fullname: "Sony WH-1000XM5",
      fullUrlPart: "wh-1000xm5-wireless",
      silo: "headphones",
      usageScoreId: "u2",
      perfScoreId: "p2",
      catId: "c2",
      groupId: "g2",
      itemId: "i2",
    })
  );

  const comp = buildComparison(revA, revB);
  assert.equal(comp.sameSilo, false);
  assert.equal(comp.rtingsCompareUrl, null);
});

test("scoreReviewText orders RTINGS sentiment tiers properly", () => {
  const sFantastic = scoreReviewText("The TV is fantastic for movies.").score;
  const sExcellent = scoreReviewText("The TV has excellent peak brightness.").score;
  const sGreat = scoreReviewText("The TV is great for gaming.").score;
  const sGood = scoreReviewText("The TV is good for sports.").score;
  const sDecent = scoreReviewText("The TV has decent contrast.").score;
  const sOkay = scoreReviewText("The TV is okay for mixed usage.").score;
  const sMediocre = scoreReviewText("The TV is mediocre in a bright room.").score;
  const sJustOkay = scoreReviewText("Reflection handling is just okay.").score;
  const sSubPar = scoreReviewText("Brightness is sub-par for HDR.").score;
  const sDisappointing = scoreReviewText("Motion handling is disappointing.").score;
  const sPoor = scoreReviewText("The TV has poor peak brightness.").score;
  const sBad = scoreReviewText("The TV is bad for bright rooms.").score;
  const sTerrible = scoreReviewText("The speakers sound terrible.").score;

  assert.ok(sFantastic > sGreat);
  assert.ok(sExcellent > sGreat);
  assert.ok(sGreat > sGood);
  assert.ok(sGood > sDecent);
  assert.ok(sDecent > sOkay);
  assert.ok(sOkay > sJustOkay);
  assert.ok(sOkay > sMediocre);
  assert.ok(sMediocre > sSubPar);
  assert.ok(sMediocre > sDisappointing);
  assert.ok(sMediocre > sPoor);
  assert.ok(sPoor > sBad);
  assert.ok(sBad > sTerrible);
});

test("scoreReviewText handles negations, intensifiers, Note disclaimers, and neutral text", () => {
  const notIdeal = scoreReviewText("These headphones aren't ideal for wireless gaming.");
  assert.ok(notIdeal.score < 5.0, `Expected < 5.0, got ${notIdeal.score}`);

  const notGood = scoreReviewText("It is not good in a dark room.");
  assert.ok(notGood.score < 5.0, `Expected < 5.0, got ${notGood.score}`);
  assert.ok(!notGood.matchedTerms.includes("good"));

  const noBlooming = scoreReviewText("There is no blooming around bright highlights.");
  assert.ok(noBlooming.score >= 8.0, `Expected >= 8.0, got ${noBlooming.score}`);

  const poor = scoreReviewText("It has poor contrast.");
  const veryPoor = scoreReviewText("It has very poor contrast.");
  assert.ok(veryPoor.score < poor.score);
  assert.ok(!veryPoor.matchedTerms.includes("poor"));

  const withNote = scoreReviewText(
    "<p>Note: We're improving our tests, which can be poor during development.</p><p>The LG C6 has excellent processing.</p>"
  );
  assert.ok(withNote.score >= 8.0, `Expected >= 8.0 after skipping Note, got ${withNote.score}`);

  const neutral = scoreReviewText("USB-C cable, 3.5mm audio cable, manuals, carrying case.");
  assert.equal(neutral.score, null);
  assert.equal(neutral.label, null);
  assert.deepEqual(neutral.matchedTerms, []);
});

test("normalizeReview & buildComparison prefer official scores and estimate locked ones", () => {
  const revOfficial = normalizeReview(
    makeFixtureReview({
      id: "201",
      fullname: "Official TV",
      fullUrlPart: "official-tv",
      usageScoreId: "u1",
      perfScoreId: "p1",
      usageScore: 9.1,
      perfScore: null, // locked performance score, estimated from text
      catId: "c1",
      groupId: "g1",
      itemId: "i1",
    })
  );

  // Override descriptions to test exact fallback behavior
  assert.equal(revOfficial.usageScores[0].effectiveScore, 9.1);
  assert.equal(revOfficial.usageScores[0].isEstimated, false);
  assert.equal(getScoreTier(9.1).label, "Excellent");

  const revTextOnly = normalizeReview({
    ...makeFixtureReview({
      id: "202",
      fullname: "Text Scored TV",
      fullUrlPart: "text-scored-tv",
      usageScoreId: "u2",
      perfScoreId: "p2",
      usageScore: null,
      perfScore: null,
      catId: "c2",
      groupId: "g2",
      itemId: "i2",
    }),
    product_score_sets: [
      {
        id: "pss-u2",
        score_set_id: "u2",
        score: null,
        linked_description: "The TV is excellent for mixed usage.",
      },
      {
        id: "pss-p2",
        score_set_id: "p2",
        score: null,
        linked_description: "The TV has poor brightness.",
      },
    ],
  });

  assert.equal(revTextOnly.usageScores[0].isEstimated, true);
  assert.ok(revTextOnly.usageScores[0].effectiveScore >= 8.0);
  assert.equal(revTextOnly.performanceScores[0].isEstimated, true);
  assert.ok(revTextOnly.performanceScores[0].effectiveScore <= 4.0);
  assert.equal(revTextOnly.overallRating.isEstimated, true);
  assert.ok(typeof revTextOnly.overallRating.score === "number");

  const comp = buildComparison(revOfficial, revTextOnly);
  assert.ok(comp.overallRatings.a.score !== null);
  assert.ok(comp.overallRatings.b.score !== null);
  assert.ok(comp.categories[0].aSummary !== null);
  assert.ok(comp.categories[0].bSummary !== null);

  const fallbackOverall = computeOverallRating({
    usageScores: [],
    performanceScores: [],
    categories: [{ estimatedScore: 7.2 }, { estimatedScore: 6.4 }],
  });
  assert.equal(fallbackOverall.score, 6.8);
  assert.equal(fallbackOverall.isEstimated, true);
});

test("normalizePricing summarizes reviewed price, range, variants, and retailers", () => {
  const product = {
    id: "132977",
    reviewedSkuId: "16574",
    priceBrackets: ["Under $1,500", "Under $2,000"],
    variantSkus: [
      { id: "16571", name: "OLED42C6PUA", variation: '42"' },
      { id: "16572", name: "OLED48C6PUA", variation: '48"' },
      { id: "16574", name: "OLED65C6PUA", variation: '65"' },
    ],
  };

  const pricing = normalizePricing(product, {
    skuPrices: [
      {
        sku_id: "16574",
        price: 1289.99,
        availability: "amazon",
        ecommerce: { name: "Amazon" },
        tracking: { url: "https://www.amazon.com/dp/example65" },
      },
      {
        sku_id: "16571",
        price: 1099.99,
        availability: "amazon",
        ecommerce: { name: "Amazon" },
        tracking: { url: "https://www.amazon.com/dp/example42" },
      },
      {
        sku_id: "16572",
        price: 848.99,
        availability: "third_party",
        ecommerce: { name: "Amazon" },
        tracking: { url: "https://www.amazon.com/dp/example48" },
      },
    ],
    storePrices: [
      {
        sku_id: "16574",
        price: 1499.99,
        availability: "in_stock",
        ecommerce: { name: "Best Buy" },
        tracking: { url: "https://www.bestbuy.com/example" },
      },
      {
        sku_id: "16574",
        price: 1289.99,
        availability: "amazon",
        ecommerce: { name: "Amazon" },
        tracking: { url: "https://www.amazon.com/dp/example65" },
      },
      {
        sku_id: "16574",
        price: null,
        availability: "no_link",
        ecommerce: { name: "Target" },
        tracking: { url: "https://www.target.com/search" },
      },
    ],
  });

  assert.equal(pricing.currency, "USD");
  assert.equal(pricing.reviewedPrice, 1289.99);
  assert.equal(pricing.reviewedVariation, '65"');
  assert.equal(pricing.typicalPrice, 1289.99);
  assert.equal(pricing.typicalStore, "Amazon");
  assert.equal(pricing.minPrice, 848.99);
  assert.equal(pricing.maxPrice, 1499.99);
  assert.equal(pricing.skuOffers.length, 3);
  assert.deepEqual(
    pricing.skuOffers.map((o) => o.variation),
    ['42"', '48"', '65"']
  );
  assert.equal(pricing.skuOffers[2].isReviewed, true);
  assert.equal(pricing.storeOffers.length, 2); // null Target price excluded
  assert.equal(pricing.storeOffers[0].store, "Amazon");
  assert.equal(pricing.storeOffers[1].store, "Best Buy");
});

test("normalizePricing falls back to Under $ bracket when live prices are missing and buildComparison passes pricing", () => {
  const product = {
    id: "999",
    reviewedSkuId: null,
    priceBrackets: ["Under $1,500", "Under $2,000"],
    variantSkus: [],
  };
  const fallbackPricing = normalizePricing(product, {
    skuPrices: [{ sku_id: "1", price: null, ecommerce: { name: "Amazon" } }],
    storePrices: [],
  });

  assert.equal(fallbackPricing.typicalPrice, null);
  assert.equal(fallbackPricing.fallbackBracket, "Under $1,500");

  const revA = normalizeReview(
    makeFixtureReview({
      id: "1",
      fullname: "TV A",
      fullUrlPart: "tv-a",
      usageScoreId: "u1",
      perfScoreId: "p1",
      catId: "c1",
      groupId: "g1",
      itemId: "i1",
    })
  );
  const revB = normalizeReview(
    makeFixtureReview({
      id: "2",
      fullname: "TV B",
      fullUrlPart: "tv-b",
      usageScoreId: "u2",
      perfScoreId: "p2",
      catId: "c2",
      groupId: "g2",
      itemId: "i2",
    })
  );

  const comp = buildComparison(revA, revB, {
    pricingA: fallbackPricing,
    pricingB: null,
  });
  assert.equal(comp.pricing.a.fallbackBracket, "Under $1,500");
  assert.equal(comp.pricing.b, null);
});

test("scoreReviewText scores fair/remarkable/fully compatible/no noticeable phrases accurately", () => {
  const boseFreq = scoreReviewText(
    "Their frequency response consistency is fair. People with small heads may experience voices sounding unevenly distant and harsh."
  );
  const sonyFreq = scoreReviewText(
    "The Sony WH-1000XM6 have mediocre frequency response consistency."
  );
  assert.ok(
    boseFreq.score >= 5.0 && boseFreq.score <= 5.8,
    `Expected Bose fair score in [5.0, 5.8], got ${boseFreq.score}`
  );
  assert.ok(boseFreq.score > sonyFreq.score);

  const remarkable = scoreReviewText(
    "These over-ears have remarkable noise isolation in common scenarios."
  );
  assert.ok(remarkable.score >= 8.5, `Expected >= 8.5, got ${remarkable.score}`);

  const fullyCompat = scoreReviewText(
    "The LG C6 is fully compatible with everything the PS5 offers."
  );
  assert.ok(fullyCompat.score >= 8.0, `Expected >= 8.0, got ${fullyCompat.score}`);

  const noArtifacts = scoreReviewText(
    "There are no noticeable transition artifacts on this TV."
  );
  assert.ok(noArtifacts.score >= 8.0, `Expected >= 8.0, got ${noArtifacts.score}`);

  const inTheBox = scoreReviewText(
    "Bose QuietComfort Ultra Headphones (2nd Gen), 3.5 mm audio cable, USB-C cable, carrying case."
  );
  assert.equal(inTheBox.score, null);
});

const COOKIE_STORAGE_KEY = "rtings_compare_cookie";
const RTINGS_ORIGIN = "https://www.rtings.com";
const MIN_MODELS = 2;
const MAX_MODELS = 5;
const ALLOWED_TAGS = new Set([
  "P",
  "UL",
  "OL",
  "LI",
  "STRONG",
  "B",
  "EM",
  "I",
  "BR",
  "A",
  "SPAN",
]);

const state = {
  slots: [
    { value: "", selection: null },
    { value: "", selection: null },
  ],
  comparison: null,
  filterText: "",
  hideAllLocked: false,
};

const els = {
  settingsToggle: document.getElementById("settingsToggle"),
  settingsPanel: document.getElementById("settingsPanel"),
  cookieInput: document.getElementById("cookieInput"),
  saveCookieBtn: document.getElementById("saveCookieBtn"),
  clearCookieBtn: document.getElementById("clearCookieBtn"),
  cookieStatusBadge: document.getElementById("cookieStatusBadge"),
  compareForm: document.getElementById("compareForm"),
  modelInputs: document.getElementById("modelInputs"),
  addModelBtn: document.getElementById("addModelBtn"),
  swapBtn: document.getElementById("swapBtn"),
  compareBtn: document.getElementById("compareBtn"),
  statusBanner: document.getElementById("statusBanner"),
  statusText: document.getElementById("statusText"),
  errorBanner: document.getElementById("errorBanner"),
  results: document.getElementById("results"),
};

function getStoredCookie() {
  try {
    return localStorage.getItem(COOKIE_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function setStoredCookie(val) {
  try {
    if (val) {
      localStorage.setItem(COOKIE_STORAGE_KEY, val);
    } else {
      localStorage.removeItem(COOKIE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions)
  }
  updateCookieUI();
}

function updateCookieUI() {
  const hasCookie = Boolean(getStoredCookie().trim());
  els.cookieStatusBadge.textContent = hasCookie ? "Cookie saved" : "Not set";
  els.cookieStatusBadge.className = hasCookie
    ? "badge badge-success"
    : "badge badge-muted";
}

function requestHeaders(extra = {}) {
  const headers = { ...extra };
  const cookie = getStoredCookie().trim();
  if (cookie) {
    headers["X-Rtings-Cookie"] = cookie;
  }
  return headers;
}

function safeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) {
    return `${RTINGS_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeNodeInto(sourceNode, targetParent, doc) {
  for (const child of sourceNode.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      targetParent.appendChild(doc.createTextNode(child.textContent || ""));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    const tag = child.tagName.toUpperCase();
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT") {
      continue;
    }

    if (
      tag === "SPAN" &&
      (child.classList.contains("e-blurred") || child.classList.contains("e-locked"))
    ) {
      const pill = doc.createElement("span");
      pill.className = "locked-pill";
      pill.textContent = "Locked";
      targetParent.appendChild(pill);
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      sanitizeNodeInto(child, targetParent, doc);
      continue;
    }

    const el = doc.createElement(tag.toLowerCase());
    if (tag === "A") {
      const safeHref = safeExternalUrl(child.getAttribute("href"));
      if (safeHref) {
        el.setAttribute("href", safeHref);
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      } else {
        sanitizeNodeInto(child, targetParent, doc);
        continue;
      }
    }

    sanitizeNodeInto(child, el, doc);
    targetParent.appendChild(el);
  }
}

export function sanitizeRtingsHtml(html) {
  if (!html || typeof html !== "string") return document.createDocumentFragment();
  const parser = new DOMParser();
  const parsed = parser.parseFromString(html, "text/html");
  const frag = document.createDocumentFragment();
  sanitizeNodeInto(parsed.body, frag, document);
  return frag;
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined && text !== null) el.textContent = text;
  return el;
}

function wrapScroll(node) {
  const wrap = createEl("div", "compare-scroll");
  wrap.appendChild(node);
  return wrap;
}

function formatDate(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function setLoading(isLoading, message = "Fetching RTINGS comparison data\u2026") {
  els.statusText.textContent = message;
  els.statusBanner.hidden = !isLoading;
  els.compareBtn.disabled = isLoading;
}

function showError(message) {
  els.errorBanner.textContent = message;
  els.errorBanner.hidden = false;
}

function clearError() {
  els.errorBanner.hidden = true;
  els.errorBanner.textContent = "";
}

function updateSelectedHint(slot, hintEl) {
  const sel = slot.selection;
  if (sel) {
    const label = sel.silo ? `${sel.silo.toUpperCase()} \u00b7 ` : "";
    hintEl.textContent = `Selected: ${label}${sel.title} (#${sel.productId})`;
    hintEl.hidden = false;
  } else {
    hintEl.hidden = true;
    hintEl.textContent = "";
  }
}

function setupAutocomplete(slot, inputEl, dropdownEl, hintEl) {
  let timer = null;
  let activeIndex = -1;
  let items = [];
  let latestQuery = "";

  const close = () => {
    dropdownEl.hidden = true;
    dropdownEl.innerHTML = "";
    inputEl.setAttribute("aria-expanded", "false");
    activeIndex = -1;
    items = [];
  };

  const renderItems = (results) => {
    dropdownEl.innerHTML = "";
    items = results;
    activeIndex = -1;

    if (!results.length) {
      close();
      return;
    }

    results.forEach((item, index) => {
      const li = document.createElement("li");
      li.className = "autocomplete-item";
      li.setAttribute("role", "option");

      if (item.thumbnail) {
        const img = document.createElement("img");
        img.className = "autocomplete-thumb";
        img.src = item.thumbnail;
        img.alt = "";
        img.loading = "lazy";
        li.appendChild(img);
      }

      const meta = createEl("div", "autocomplete-meta");
      meta.appendChild(createEl("span", "autocomplete-title", item.title));
      const subParts = [];
      if (item.silo) subParts.push(item.silo.toUpperCase());
      subParts.push(`ID ${item.productId}`);
      meta.appendChild(createEl("span", "autocomplete-sub", subParts.join(" \u00b7 ")));
      li.appendChild(meta);

      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        pick(index);
      });

      dropdownEl.appendChild(li);
    });

    dropdownEl.hidden = false;
    inputEl.setAttribute("aria-expanded", "true");
  };

  const pick = (index) => {
    const item = items[index];
    if (!item) return;
    slot.selection = item;
    slot.value = item.title;
    inputEl.value = item.title;
    updateSelectedHint(slot, hintEl);
    close();
  };

  const updateActive = (nextIndex) => {
    const nodes = dropdownEl.querySelectorAll(".autocomplete-item");
    if (!nodes.length) return;
    nodes.forEach((n) => n.classList.remove("is-active"));
    activeIndex = (nextIndex + nodes.length) % nodes.length;
    nodes[activeIndex].classList.add("is-active");
    nodes[activeIndex].scrollIntoView({ block: "nearest" });
  };

  inputEl.addEventListener("input", () => {
    slot.value = inputEl.value;
    slot.selection = null;
    updateSelectedHint(slot, hintEl);

    const q = inputEl.value.trim();
    latestQuery = q;
    clearTimeout(timer);

    if (q.length < 2 || /^\d+$/.test(q)) {
      close();
      return;
    }

    timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(q)}&count=6`,
          { headers: requestHeaders() }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (latestQuery !== q) return;
        renderItems(Array.isArray(data.results) ? data.results : []);
      } catch {
        // Ignore transient autocomplete errors
      }
    }, 250);
  });

  inputEl.addEventListener("keydown", (e) => {
    if (dropdownEl.hidden) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      updateActive(activeIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      updateActive(activeIndex - 1);
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      pick(activeIndex);
    } else if (e.key === "Escape") {
      close();
    }
  });

  inputEl.addEventListener("blur", () => {
    setTimeout(close, 120);
  });
}

function getSlotPlaceholder(index) {
  const examples = [
    "e.g. OLED65C6PUA, LG C4, or 132977",
    "e.g. LG B6 OLED, QN65S90D, or 136668",
    "e.g. TCL QM9K, Sony Bravia 9...",
    "e.g. Samsung S95D, Hisense U8N...",
    "e.g. LG G5 OLED, WH-1000XM6...",
  ];
  return examples[index] || "Model number, name, or ID";
}

function renderModelInputs() {
  els.modelInputs.innerHTML = "";
  const canRemove = state.slots.length > MIN_MODELS;

  state.slots.forEach((slot, index) => {
    const group = createEl("div", "input-group autocomplete-wrap");
    const slotHeader = createEl("div", "slot-header");

    const inputId = `modelInput${index}`;
    const dropdownId = `dropdown${index}`;

    const label = createEl("label", "field-label", `Model ${index + 1}`);
    label.setAttribute("for", inputId);
    slotHeader.appendChild(label);

    if (canRemove) {
      const removeBtn = createEl("button", "slot-remove-btn", "\u00d7");
      removeBtn.type = "button";
      removeBtn.title = `Remove Model ${index + 1}`;
      removeBtn.setAttribute("aria-label", `Remove Model ${index + 1}`);
      removeBtn.addEventListener("click", () => {
        state.slots.splice(index, 1);
        renderModelInputs();
      });
      slotHeader.appendChild(removeBtn);
    }

    group.appendChild(slotHeader);

    const input = document.createElement("input");
    input.id = inputId;
    input.type = "text";
    input.className = "input";
    input.placeholder = getSlotPlaceholder(index);
    input.value = slot.value;
    input.required = true;
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    input.setAttribute("aria-controls", dropdownId);
    group.appendChild(input);

    const dropdown = createEl("ul", "autocomplete-list");
    dropdown.id = dropdownId;
    dropdown.setAttribute("role", "listbox");
    dropdown.hidden = true;
    group.appendChild(dropdown);

    const hint = createEl("span", "selected-hint");
    hint.hidden = true;
    updateSelectedHint(slot, hint);
    group.appendChild(hint);

    setupAutocomplete(slot, input, dropdown, hint);
    els.modelInputs.appendChild(group);
  });

  els.addModelBtn.disabled = state.slots.length >= MAX_MODELS;
  els.addModelBtn.textContent =
    state.slots.length >= MAX_MODELS ? `Max ${MAX_MODELS} models` : "+ Add model";
}

function buildPayloadItem(slot) {
  if (slot.selection && slot.selection.productId) {
    return {
      productId: slot.selection.productId,
      silo: slot.selection.silo || "tv",
    };
  }
  return { query: slot.value.trim() };
}

function syncUrlParams(comp) {
  const url = new URL(window.location.href);
  const ids = (comp?.items || []).map((it) => it?.product?.id).filter(Boolean);
  if (ids.length >= MIN_MODELS) {
    url.searchParams.delete("a");
    url.searchParams.delete("b");
    url.searchParams.set("m", ids.join(","));
    window.history.replaceState({}, "", url.toString());
  }
}

async function runComparison(itemsPayload) {
  clearError();
  setLoading(
    true,
    `Fetching RTINGS comparison data for ${itemsPayload.length} products\u2026`
  );
  try {
    const res = await fetch("/api/compare", {
      method: "POST",
      headers: requestHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ items: itemsPayload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed with HTTP ${res.status}.`);
    }

    state.comparison = data;
    state.filterText = "";
    state.hideAllLocked = false;
    syncUrlParams(data);
    renderComparison(data);
  } catch (err) {
    showError(err?.message || "Failed to load comparison from RTINGS.");
  } finally {
    setLoading(false);
  }
}

function tierClass(level) {
  if (level === "high") return "tier-high";
  if (level === "mid") return "tier-mid";
  if (level === "low") return "tier-low";
  return "";
}

function buildMatchedTermsTooltip(data) {
  if (!data?.isEstimated) return "";
  if (Array.isArray(data.matchedTerms) && data.matchedTerms.length > 0) {
    return `Estimated from text: ${data.matchedTerms.map((t) => `"${t}"`).join(", ")}`;
  }
  return "Estimated from review text";
}

function getEffectiveScore(data) {
  if (!data) return null;
  if (typeof data.effectiveScore === "number") return data.effectiveScore;
  if (typeof data.score === "number") return data.score;
  return null;
}

function getWinnerIndices(numericValues) {
  const winners = new Set();
  const valid = numericValues.filter(
    (v) => typeof v === "number" && Number.isFinite(v)
  );
  if (valid.length < 2) return winners;
  const max = Math.max(...valid);
  const min = Math.min(...valid);
  if (max <= min) return winners;
  numericValues.forEach((v, idx) => {
    if (v === max) winners.add(idx);
  });
  return winners;
}

function getLowestPriceBadges(items) {
  const prices = items.map((it) =>
    typeof it?.pricing?.typicalPrice === "number" ? it.pricing.typicalPrice : null
  );
  const valid = prices.filter((p) => p !== null);
  if (valid.length < 2) return items.map(() => null);
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  if (max - min < 1) return items.map(() => null);

  return prices.map((p) => {
    if (p === null || Math.abs(p - min) >= 0.01) return null;
    if (valid.length === 2) {
      const currency = items[0]?.pricing?.currency || "USD";
      return `~${formatPrice(max - min, currency)} less`;
    }
    return "Lowest price";
  });
}

function renderOverallRatingBlock(overallRating, isWinner) {
  if (!overallRating || typeof overallRating.score !== "number") return null;

  const classes = ["overall-rating"];
  if (overallRating.level) classes.push(tierClass(overallRating.level));
  if (isWinner) classes.push("is-winner");
  const block = createEl("div", classes.join(" "));

  const topRow = createEl("div", "overall-score-row");
  const numWrap = createEl("div", "overall-score-num-wrap");
  numWrap.appendChild(createEl("span", "overall-score-num", overallRating.score.toFixed(1)));
  numWrap.appendChild(createEl("span", "overall-score-denom", "/ 10"));
  topRow.appendChild(numWrap);

  const meta = createEl("div", "overall-score-meta");
  if (overallRating.label) {
    meta.appendChild(
      createEl("span", `badge tier-badge ${tierClass(overallRating.level)}`, overallRating.label)
    );
  }
  meta.appendChild(
    createEl(
      "span",
      "est-pill",
      overallRating.isEstimated ? "Est. from text" : "Official"
    )
  );
  if (isWinner) {
    meta.appendChild(createEl("span", "badge badge-success", "Higher rated"));
  }
  topRow.appendChild(meta);
  block.appendChild(topRow);

  const track = createEl("div", "score-bar-track overall-bar-track");
  const fill = createEl("div", `score-bar-fill ${tierClass(overallRating.level)}`);
  fill.style.width = `${Math.max(0, Math.min(100, (overallRating.score / 10) * 100))}%`;
  track.appendChild(fill);
  block.appendChild(track);

  const parts = [];
  if (typeof overallRating.usageAverage === "number") {
    parts.push(`Usage ${overallRating.usageAverage.toFixed(1)}`);
  }
  if (typeof overallRating.performanceAverage === "number") {
    parts.push(`Perf ${overallRating.performanceAverage.toFixed(1)}`);
  }
  if (overallRating.sectionsScored > 0) {
    parts.push(`${overallRating.sectionsScored} sections`);
  }
  if (parts.length > 0) {
    block.appendChild(createEl("div", "overall-breakdown", parts.join(" \u00b7 ")));
  }

  return block;
}

function formatPrice(amount, currency = "USD") {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "";
  const isWhole = amount >= 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  }).format(isWhole ? Math.round(amount) : amount);
}

function renderPricingBlock(pricing, badgeText) {
  const box = createEl("div", "price-box");

  if (pricing && typeof pricing.typicalPrice === "number") {
    const currency = pricing.currency || "USD";
    const headlineRow = createEl("div", "price-headline-row");
    headlineRow.appendChild(
      createEl("span", "price-amount", `~${formatPrice(pricing.typicalPrice, currency)}`)
    );

    const contextParts = [];
    if (pricing.reviewedPrice != null && pricing.reviewedVariation) {
      contextParts.push(`${pricing.reviewedVariation} reviewed`);
    }
    if (pricing.typicalStore) {
      contextParts.push(pricing.typicalStore);
    }
    if (contextParts.length > 0) {
      headlineRow.appendChild(
        createEl("span", "price-context", contextParts.join(" \u00b7 "))
      );
    }

    if (badgeText) {
      headlineRow.appendChild(createEl("span", "price-savings-badge", badgeText));
    }
    box.appendChild(headlineRow);

    if (
      typeof pricing.minPrice === "number" &&
      typeof pricing.maxPrice === "number" &&
      Math.round(pricing.minPrice) !== Math.round(pricing.maxPrice)
    ) {
      box.appendChild(
        createEl(
          "div",
          "price-range",
          `Range: ${formatPrice(pricing.minPrice, currency)} \u2013 ${formatPrice(pricing.maxPrice, currency)} across variants`
        )
      );
    }

    const skuOffers = Array.isArray(pricing.skuOffers) ? pricing.skuOffers : [];
    const storeOffers = Array.isArray(pricing.storeOffers) ? pricing.storeOffers : [];
    if (skuOffers.length > 1 || storeOffers.length > 1) {
      const details = createEl("details", "price-details");
      details.appendChild(
        createEl("summary", "price-details-summary", "Prices by size & retailer")
      );
      const body = createEl("div", "price-details-body");

      if (skuOffers.length > 0) {
        const group = createEl("div", "price-offer-group");
        group.appendChild(createEl("div", "price-offer-label", "Variants"));
        const chips = createEl("div", "price-offer-chips");
        skuOffers.slice(0, 8).forEach((offer) => {
          const variantLabel = offer.variation || offer.skuName || `SKU ${offer.skuId}`;
          const text = `${variantLabel} \u00b7 ${formatPrice(offer.price, currency)}`;
          const safeUrl = safeExternalUrl(offer.url);
          if (safeUrl) {
            const a = document.createElement("a");
            a.className = offer.isReviewed
              ? "price-offer-chip is-reviewed"
              : "price-offer-chip";
            a.href = safeUrl;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = text;
            if (offer.store) a.title = `via ${offer.store}`;
            chips.appendChild(a);
          } else {
            chips.appendChild(
              createEl(
                "span",
                offer.isReviewed
                  ? "price-offer-chip is-reviewed"
                  : "price-offer-chip",
                text
              )
            );
          }
        });
        group.appendChild(chips);
        body.appendChild(group);
      }

      if (storeOffers.length > 0) {
        const group = createEl("div", "price-offer-group");
        group.appendChild(createEl("div", "price-offer-label", "Retailers"));
        const chips = createEl("div", "price-offer-chips");
        storeOffers.slice(0, 6).forEach((offer) => {
          const storeLabel = offer.store || "Retailer";
          const text = `${storeLabel} ${formatPrice(offer.price, currency)}`;
          const safeUrl = safeExternalUrl(offer.url);
          if (safeUrl) {
            const a = document.createElement("a");
            a.className = "price-offer-chip";
            a.href = safeUrl;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            a.textContent = text;
            chips.appendChild(a);
          } else {
            chips.appendChild(createEl("span", "price-offer-chip", text));
          }
        });
        group.appendChild(chips);
        body.appendChild(group);
      }

      details.appendChild(body);
      box.appendChild(details);
    }

    return box;
  }

  if (pricing?.fallbackBracket) {
    const headlineRow = createEl("div", "price-headline-row");
    headlineRow.appendChild(
      createEl("span", "price-amount price-amount-muted", `Est. ${pricing.fallbackBracket}`)
    );
    box.appendChild(headlineRow);
    box.appendChild(createEl("div", "price-range", "No live US listing found"));
    return box;
  }

  box.appendChild(createEl("span", "muted-na", "Price unavailable"));
  return box;
}

function renderProductCard(item, isRatingWinner, priceBadge) {
  const { product, overallRating, pricing } = item;
  const card = createEl("article", "product-card");
  const ratingBlock = renderOverallRatingBlock(overallRating, isRatingWinner);
  if (ratingBlock) {
    card.appendChild(ratingBlock);
  }
  if (pricing) {
    card.appendChild(renderPricingBlock(pricing, priceBadge));
  }
  const top = createEl("div", "product-card-top");

  if (product.image) {
    const img = document.createElement("img");
    img.className = "product-image";
    img.src = product.image;
    img.alt = product.fullname;
    top.appendChild(img);
  }

  const info = createEl("div", "product-info");
  info.appendChild(createEl("h2", "product-name", product.fullname));

  const meta = createEl("div", "product-meta");
  if (product.silo) {
    meta.appendChild(createEl("span", "badge badge-primary", product.silo));
  }
  if (product.testBenchName) {
    meta.appendChild(createEl("span", "", `Bench ${product.testBenchName}`));
  }
  const formattedDate = formatDate(product.updatedAt);
  if (formattedDate) {
    meta.appendChild(createEl("span", "", `Updated ${formattedDate}`));
  }
  info.appendChild(meta);
  top.appendChild(info);
  card.appendChild(top);

  if (Array.isArray(product.variantSkus) && product.variantSkus.length > 0) {
    const skuList = createEl("div", "sku-list");
    product.variantSkus.slice(0, 6).forEach((sku) => {
      const label = sku.variation ? `${sku.name} (${sku.variation})` : sku.name;
      skuList.appendChild(createEl("span", "sku-chip", label));
    });
    if (product.variantSkus.length > 6) {
      skuList.appendChild(
        createEl("span", "sku-chip", `+${product.variantSkus.length - 6} more`)
      );
    }
    card.appendChild(skuList);
  }

  const links = createEl("div", "product-links");
  if (product.reviewUrl) {
    const a = document.createElement("a");
    a.href = product.reviewUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "RTINGS Review \u2197";
    links.appendChild(a);
  }
  links.appendChild(createEl("span", "muted-na", `ID: ${product.id}`));
  card.appendChild(links);

  return card;
}

function renderScoreSection(title, scoreRows, products) {
  if (!scoreRows || scoreRows.length === 0) return null;

  const card = createEl("section", "card");
  card.appendChild(createEl("h2", "section-title", title));

  const list = createEl("div", "score-list");
  for (const row of scoreRows) {
    const rowEl = createEl("div", "score-row");
    rowEl.appendChild(createEl("div", "score-row-title", row.name));

    const vals = (row.values || []).map((v) => getEffectiveScore(v));
    const winners = getWinnerIndices(vals);

    const grid = createEl("div", "score-pair");
    (row.values || []).forEach((data, idx) => {
      const val = vals[idx];
      const product = products[idx];
      const isWinner = winners.has(idx);

      const cell = createEl("div", isWinner ? "score-cell is-winner" : "score-cell");
      const head = createEl("div", "score-cell-head");
      head.appendChild(createEl("span", "score-cell-product", product.fullname));

      if (!data) {
        head.appendChild(createEl("span", "muted-na", "N/A"));
      } else if (val !== null) {
        const valueGroup = createEl("div", "score-value-group");
        if (data.isEstimated) {
          const est = createEl("span", "est-pill", "Est.");
          est.title = buildMatchedTermsTooltip(data);
          valueGroup.appendChild(est);
        }
        if (data.scoreLabel) {
          valueGroup.appendChild(
            createEl("span", `score-tier-text ${tierClass(data.scoreLevel)}`, data.scoreLabel)
          );
        }
        const scoreEl = createEl("span", "score-value", val.toFixed(1));
        if (data.isEstimated) {
          scoreEl.title = buildMatchedTermsTooltip(data);
        }
        valueGroup.appendChild(scoreEl);
        head.appendChild(valueGroup);
      } else {
        head.appendChild(createEl("span", "locked-pill", "Locked"));
      }
      cell.appendChild(head);

      if (val !== null) {
        const track = createEl("div", "score-bar-track");
        const fill = createEl("div", `score-bar-fill ${tierClass(data?.scoreLevel)}`);
        const pct = Math.max(0, Math.min(100, (val / 10) * 100));
        fill.style.width = `${pct}%`;
        track.appendChild(fill);
        cell.appendChild(track);
      }

      if (data?.linkedDescription) {
        const desc = createEl("p", "score-desc");
        desc.appendChild(sanitizeRtingsHtml(data.linkedDescription));
        cell.appendChild(desc);
      }

      grid.appendChild(cell);
    });

    rowEl.appendChild(wrapScroll(grid));
    list.appendChild(rowEl);
  }

  card.appendChild(list);
  return card;
}

function renderProsConsBox(items, kind) {
  const box = createEl(
    "div",
    kind === "pros" ? "pc-box pc-box-pros" : "pc-box pc-box-cons"
  );
  box.appendChild(createEl("div", "pc-label", kind === "pros" ? "Pros" : "Cons"));

  if (!items || items.length === 0) {
    box.appendChild(createEl("p", "muted-na", "None listed."));
    return box;
  }

  const ul = createEl("ul", "pc-list");
  for (const item of items) {
    const li = document.createElement("li");
    li.appendChild(createEl("span", "pc-symbol", kind === "pros" ? "+" : "\u2212"));
    const textWrap = document.createElement("div");
    textWrap.appendChild(sanitizeRtingsHtml(item.blurb));
    li.appendChild(textWrap);
    ul.appendChild(li);
  }
  box.appendChild(ul);
  return box;
}

function renderProsConsSection(comp) {
  const hasAny = comp.items.some(
    (it) => (it.pros?.length || 0) > 0 || (it.cons?.length || 0) > 0
  );
  if (!hasAny) return null;

  const card = createEl("section", "card");
  card.appendChild(createEl("h2", "section-title", "Pros & Cons"));

  const grid = createEl("div", "pros-cons-grid");
  comp.items.forEach(({ product, pros, cons }) => {
    const col = createEl("div", "pc-column");
    col.appendChild(createEl("h3", "pc-col-title", product.fullname));
    col.appendChild(renderProsConsBox(pros, "pros"));
    col.appendChild(renderProsConsBox(cons, "cons"));
    grid.appendChild(col);
  });

  card.appendChild(wrapScroll(grid));
  return card;
}

function renderTestValueCell(cellData, isWinner) {
  const td = createEl("td", isWinner ? "val-col is-winner" : "val-col");
  if (!cellData) {
    td.appendChild(createEl("span", "muted-na", "N/A"));
    return td;
  }

  let renderedSomething = false;
  if (cellData.renderedValue) {
    const span = document.createElement("span");
    span.appendChild(sanitizeRtingsHtml(cellData.renderedValue));
    td.appendChild(span);
    renderedSomething = true;
  } else if (cellData.isLocked) {
    td.appendChild(createEl("span", "locked-pill", "Locked"));
    renderedSomething = true;
  }

  if (typeof cellData.score === "number") {
    td.appendChild(createEl("span", "item-score-tag", cellData.score.toFixed(1)));
    renderedSomething = true;
  }

  const thumbUrl = safeExternalUrl(cellData.assetThumbUrl);
  const fullUrl = safeExternalUrl(cellData.assetUrl) || thumbUrl;
  if (thumbUrl) {
    const a = document.createElement("a");
    a.href = fullUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const img = document.createElement("img");
    img.className = "item-thumb";
    img.src = thumbUrl;
    img.alt = "";
    img.loading = "lazy";
    a.appendChild(img);
    td.appendChild(a);
    renderedSomething = true;
  }

  if (!renderedSomething) {
    td.appendChild(createEl("span", "muted-na", "\u2014"));
  }
  return td;
}

function renderCategoriesList(container, comp) {
  container.innerHTML = "";
  const query = state.filterText.trim().toLowerCase();
  const hideLocked = state.hideAllLocked;
  const products = comp.items.map((it) => it.product);

  let renderedCount = 0;

  for (const cat of comp.categories || []) {
    const catMatches = query && cat.name.toLowerCase().includes(query);
    const matchingGroups = [];

    for (const group of cat.groups || []) {
      const groupMatches = catMatches || (query && group.name.toLowerCase().includes(query));
      const groupHasDesc = (group.values || []).some((v) => Boolean(v?.linkedDescription));

      const visibleItems = (group.items || []).filter((item) => {
        if (query && !groupMatches && !item.name.toLowerCase().includes(query)) {
          return false;
        }
        if (hideLocked) {
          const allLockedOrEmpty = (item.values || []).every(
            (v) =>
              !v ||
              v.isLocked ||
              (!v.renderedValue && !v.assetThumbUrl && v.score == null)
          );
          if (allLockedOrEmpty) {
            return false;
          }
        }
        return true;
      });

      const showGroup =
        visibleItems.length > 0 || (groupHasDesc && (!query || groupMatches));

      if (showGroup) {
        matchingGroups.push({ group, items: visibleItems });
      }
    }

    if (matchingGroups.length === 0) continue;
    renderedCount += 1;

    const details = createEl("details", "category-details");
    if (renderedCount <= 2 || Boolean(query)) {
      details.open = true;
    }

    const summary = createEl("summary", "category-summary");
    summary.appendChild(createEl("span", "category-summary-title", cat.name));
    const summaries = cat.summaries || [];
    const hasAnyCatScore = summaries.some((s) => getEffectiveScore(s) !== null);
    if (hasAnyCatScore) {
      const scoreWrap = createEl("span", "category-summary-scores");
      summaries.forEach((sum, idx) => {
        if (idx > 0) {
          scoreWrap.appendChild(
            createEl("span", "summary-score-vs", comp.count === 2 ? "vs" : "\u00b7")
          );
        }
        const sVal = getEffectiveScore(sum);
        const pill = createEl(
          "span",
          `summary-score-pill ${tierClass(sum?.scoreLevel)}`,
          sVal !== null ? sVal.toFixed(1) : "\u2014"
        );
        pill.title = products[idx]?.fullname || "";
        scoreWrap.appendChild(pill);
      });
      summary.appendChild(scoreWrap);
    }
    details.appendChild(summary);

    const body = createEl("div", "category-body");
    for (const { group, items } of matchingGroups) {
      const groupBlock = createEl("div", "group-block");
      groupBlock.appendChild(createEl("h3", "group-title", group.name));

      const hasGroupDesc = (group.values || []).some((v) =>
        Boolean(v?.linkedDescription)
      );
      if (hasGroupDesc) {
        const descGrid = createEl("div", "group-desc-grid");
        (group.values || []).forEach((data, idx) => {
          const product = products[idx];
          const box = createEl("div", "group-desc-box");
          const header = createEl("div", "group-desc-header");
          header.appendChild(createEl("div", "group-desc-label", product.fullname));
          const grpScore = getEffectiveScore(data);
          if (grpScore !== null) {
            const label = data?.isEstimated
              ? `${grpScore.toFixed(1)} Est.`
              : grpScore.toFixed(1);
            const pill = createEl(
              "span",
              `summary-score-pill ${tierClass(data?.scoreLevel)}`,
              label
            );
            if (data?.isEstimated) {
              pill.title = buildMatchedTermsTooltip(data);
            }
            header.appendChild(pill);
          }
          box.appendChild(header);
          if (data?.linkedDescription) {
            box.appendChild(sanitizeRtingsHtml(data.linkedDescription));
          } else {
            box.appendChild(createEl("span", "muted-na", "No write-up available."));
          }
          descGrid.appendChild(box);
        });
        groupBlock.appendChild(wrapScroll(descGrid));
      }

      if (items.length > 0) {
        const tableWrap = createEl("div", "items-table-wrap");
        const table = createEl("table", "items-table");
        const thead = document.createElement("thead");
        const headRow = document.createElement("tr");
        headRow.appendChild(createEl("th", "test-name-head", "Test"));
        products.forEach((product) => {
          headRow.appendChild(createEl("th", "val-head", product.fullname));
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        for (const item of items) {
          const tr = document.createElement("tr");
          tr.appendChild(createEl("td", "test-name-col", item.name));
          const numericScores = (item.values || []).map((v) =>
            typeof v?.score === "number" ? v.score : null
          );
          const winners = getWinnerIndices(numericScores);
          (item.values || []).forEach((v, idx) => {
            tr.appendChild(renderTestValueCell(v, winners.has(idx)));
          });
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
        tableWrap.appendChild(table);
        groupBlock.appendChild(tableWrap);
      }

      body.appendChild(groupBlock);
    }

    details.appendChild(body);
    container.appendChild(details);
  }

  if (renderedCount === 0) {
    container.appendChild(
      createEl("p", "muted-na", "No test categories match the current filter.")
    );
  }
}

function renderDetailedSection(comp) {
  if (!comp.categories || comp.categories.length === 0) return null;

  const card = createEl("section", "card");
  card.appendChild(createEl("h2", "section-title", "Detailed Test Breakdown"));

  const controls = createEl("div", "details-controls");
  const filterInput = document.createElement("input");
  filterInput.type = "search";
  filterInput.className = "input";
  filterInput.placeholder = "Filter categories, groups, or tests\u2026";
  filterInput.value = state.filterText;

  const lockLabel = createEl("label", "checkbox-label");
  const lockCheckbox = document.createElement("input");
  lockCheckbox.type = "checkbox";
  lockCheckbox.checked = state.hideAllLocked;
  lockLabel.appendChild(lockCheckbox);
  lockLabel.appendChild(
    document.createTextNode("Hide rows where all values are locked")
  );

  controls.appendChild(filterInput);
  controls.appendChild(lockLabel);
  card.appendChild(controls);

  const listContainer = createEl("div", "category-list");
  card.appendChild(listContainer);

  const refresh = () => renderCategoriesList(listContainer, comp);
  filterInput.addEventListener("input", () => {
    state.filterText = filterInput.value;
    refresh();
  });
  lockCheckbox.addEventListener("change", () => {
    state.hideAllLocked = lockCheckbox.checked;
    refresh();
  });

  refresh();
  return card;
}

function renderComparison(comp) {
  els.results.innerHTML = "";
  const items = comp.items || [];
  const products = items.map((it) => it.product);
  const count = items.length;

  els.results.style.setProperty("--col-count", String(count));
  els.results.classList.toggle("is-multi", count >= 3);

  // 1. Product headers
  const ratingWinners = getWinnerIndices(
    items.map((it) =>
      typeof it.overallRating?.score === "number" ? it.overallRating.score : null
    )
  );
  const priceBadges = getLowestPriceBadges(items);

  const headersGrid = createEl("div", "product-headers");
  items.forEach((item, idx) => {
    headersGrid.appendChild(
      renderProductCard(item, ratingWinners.has(idx), priceBadges[idx])
    );
  });
  els.results.appendChild(wrapScroll(headersGrid));

  if (comp.rtingsCompareUrl) {
    const linkBar = createEl("div", "compare-link-bar");
    const a = document.createElement("a");
    a.className = "btn btn-ghost btn-sm";
    a.href = comp.rtingsCompareUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Open on RTINGS Compare \u2197";
    linkBar.appendChild(a);
    els.results.appendChild(linkBar);
  }

  // 2. Notices
  if (!comp.sameSilo) {
    const siloNames = products.map((p) => p.silo || "unknown").join(" vs ");
    els.results.appendChild(
      createEl(
        "div",
        "alert alert-warn",
        `These products are from different RTINGS categories (${siloNames}), so scores and test rows may not align.`
      )
    );
  }

  if (products.every((p) => !p.userHasAccess)) {
    els.results.appendChild(
      createEl(
        "div",
        "alert alert-info",
        "Official RTINGS numeric scores and test photos are locked for signed-out requests, so section scores and the general ratings above are estimated from RTINGS\u2019s review text (hover any Est. badge to see matched phrasing). Duplicate RTINGS sample placeholder photos are hidden automatically. You can still add your own RTINGS session cookie in Settings to view official numbers and photos."
      )
    );
  }

  // Sticky model bar
  const stickyBar = createEl("div", "sticky-pair-bar");
  products.forEach((product) => {
    stickyBar.appendChild(createEl("div", "sticky-pair-name", product.fullname));
  });
  els.results.appendChild(wrapScroll(stickyBar));

  // 3. Usage & Performance scores
  const usageSec = renderScoreSection("Usage Scores", comp.usageScores, products);
  if (usageSec) els.results.appendChild(usageSec);

  const perfSec = renderScoreSection(
    "Performance Scores",
    comp.performanceScores,
    products
  );
  if (perfSec) els.results.appendChild(perfSec);

  // 4. Pros & Cons
  const prosConsSec = renderProsConsSection(comp);
  if (prosConsSec) els.results.appendChild(prosConsSec);

  // 5. Detailed Test Breakdown
  const detailedSec = renderDetailedSection(comp);
  if (detailedSec) els.results.appendChild(detailedSec);

  els.results.hidden = false;
}

function init() {
  // Settings panel
  const existingCookie = getStoredCookie();
  if (existingCookie) {
    els.cookieInput.value = existingCookie;
  }
  updateCookieUI();

  els.settingsToggle.addEventListener("click", () => {
    const willShow = els.settingsPanel.hidden;
    els.settingsPanel.hidden = !willShow;
    els.settingsToggle.setAttribute("aria-expanded", String(willShow));
  });

  els.saveCookieBtn.addEventListener("click", () => {
    setStoredCookie(els.cookieInput.value.trim());
  });

  els.clearCookieBtn.addEventListener("click", () => {
    els.cookieInput.value = "";
    setStoredCookie("");
  });

  // Add model button
  els.addModelBtn.addEventListener("click", () => {
    if (state.slots.length >= MAX_MODELS) return;
    state.slots.push({ value: "", selection: null });
    renderModelInputs();
    const newInput = document.getElementById(`modelInput${state.slots.length - 1}`);
    if (newInput) newInput.focus();
  });

  // Swap button (reverse slot order)
  els.swapBtn.addEventListener("click", () => {
    state.slots.reverse();
    renderModelInputs();
  });

  // Example chips
  document.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const models = (btn.dataset.models || "")
        .split("|")
        .map((m) => m.trim())
        .filter(Boolean)
        .slice(0, MAX_MODELS);
      if (models.length < MIN_MODELS) return;
      state.slots = models.map((m) => ({ value: m, selection: null }));
      renderModelInputs();
      runComparison(models.map((m) => ({ query: m })));
    });
  });

  // Form submit
  els.compareForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const payload = state.slots.map(buildPayloadItem);
    const missingIdx = payload.findIndex((p) => !p.productId && !p.query);
    if (missingIdx !== -1) {
      showError(`Please enter Model ${missingIdx + 1}.`);
      return;
    }
    runComparison(payload);
  });

  // Auto-load from URL query params ?m=id1,id2,id3 or legacy ?a=id1&b=id2
  const params = new URLSearchParams(window.location.search);
  const paramM = params.get("m")?.trim();
  const paramA = params.get("a")?.trim();
  const paramB = params.get("b")?.trim();

  let initialModels = [];
  if (paramM) {
    initialModels = paramM
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_MODELS);
  } else if (paramA && paramB) {
    initialModels = [paramA, paramB];
  }

  if (initialModels.length >= MIN_MODELS) {
    state.slots = initialModels.map((m) => ({ value: m, selection: null }));
    renderModelInputs();
    runComparison(
      initialModels.map((m) =>
        /^\d+$/.test(m) ? { productId: m, silo: "tv" } : { query: m }
      )
    );
  } else {
    renderModelInputs();
  }
}

init();

/*
  Prateleira B — núcleo do catálogo independente de lojas.

  Responsabilidades:
  - normalizar produtos para um formato central;
  - validar apenas o essencial (id e nome);
  - delegar formatação e links ao registro de integrações;
  - nunca descartar um produto por falta de preço, imagem, descrição,
    categoria, link ou data (campos que variam entre lojas).

  Formato central normalizado:
  { id, name, description, category, image, imageAlt, imageWidth, imageHeight,
    price, oldPrice, currency, store, storeProductId, affiliateUrl, extra,
    updatedAt, tag, featured, priceValue }
*/
(function (global) {
  "use strict";

  var ALL_CATEGORY = "Todos";
  var DEFAULT_CURRENCY = "BRL";

  function isFilledString(value) {
    return typeof value === "string" && value.trim().length > 0;
  }

  function collapseSpaces(value) {
    return value.trim().replace(/\s+/g, " ");
  }

  function normalizeKey(value) {
    return String(value)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  function normalizeCategories(rawCategories, allKey) {
    var lookup = new Map();
    rawCategories.forEach(function (rawCategory) {
      if (!isFilledString(rawCategory)) return;
      var label = collapseSpaces(rawCategory);
      var key = normalizeKey(label);
      if (!key || key === allKey || lookup.has(key)) return;
      lookup.set(key, label);
    });
    return lookup;
  }

  function formatCurrencyValue(value, currency) {
    var code = isFilledString(currency) && /^[A-Za-z]{3}$/.test(currency.trim())
      ? currency.trim().toUpperCase()
      : DEFAULT_CURRENCY;
    try {
      return new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: code
      }).format(value);
    } catch (error) {
      return "R$ " + Number(value).toFixed(2).replace(".", ",");
    }
  }

  function normalizePrice(value, currency) {
    if (typeof value === "number" && isFinite(value) && value >= 0) {
      return { text: formatCurrencyValue(value, currency), value: value };
    }
    if (isFilledString(value)) {
      return { text: value.trim(), value: null };
    }
    return { text: "", value: null };
  }

  function normalizeExtra(value) {
    var list = Array.isArray(value) ? value : [value];
    return list
      .filter(isFilledString)
      .map(function (item) { return collapseSpaces(item); })
      .slice(0, 6);
  }

  function normalizeUpdatedAt(value) {
    if (!isFilledString(value)) return "";
    var text = value.trim();
    var timestamp = Date.parse(text);
    if (isNaN(timestamp)) return "";
    return new Date(timestamp).toISOString();
  }

  function positiveInteger(value) {
    var number = Number(value);
    return Number.isInteger(number) && number > 0 ? number : 0;
  }

  function normalizeProductRecord(raw, categoryLookup, allKey, seenIds, registry, warnings) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return { valid: false, issues: ["o item não é um objeto"] };
    }

    var issues = [];
    var id = isFilledString(raw.id) ? raw.id.trim() : "";
    if (!id) issues.push("campo obrigatório ausente ou inválido: id");
    if (!isFilledString(raw.name)) issues.push("campo obrigatório ausente ou inválido: name");

    var idKey = id.toLowerCase();
    if (id && seenIds.has(idKey)) {
      issues.push("id duplicado: \"" + id + "\"");
    }
    if (issues.length > 0) {
      return { valid: false, issues: issues };
    }
    seenIds.add(idKey);

    var rawLink = isFilledString(raw.affiliateUrl)
      ? raw.affiliateUrl.trim()
      : isFilledString(raw.link) ? raw.link.trim() : "";
    var explicitStoreId = isFilledString(raw.store) ? raw.store.trim().toLowerCase() : "";
    var detectedStoreId = explicitStoreId ? "" : registry.detectStoreId(rawLink);
    var resolved = registry.normalizeWithStore(raw, explicitStoreId, detectedStoreId);
    var store = resolved.store;
    var data = Object.assign({}, raw, resolved.data);

    if (store.isFallback === true && explicitStoreId && /^[a-z0-9-]+$/.test(explicitStoreId)) {
      var alreadyWarned = warnings.some(function (item) {
        return item.code === "missing-store" && item.storeId === explicitStoreId;
      });
      if (!alreadyWarned) {
        warnings.push({
          code: "missing-store",
          storeId: explicitStoreId,
          message: "Integração \"" + explicitStoreId + "\" não carregada; usando apresentação genérica."
        });
        console.warn("[Prateleira B] Integração \"" + explicitStoreId + "\" não carregada; usando apresentação genérica.");
      }
    }

    var name = collapseSpaces(data.name);
    var rawCategory = isFilledString(data.category) ? collapseSpaces(data.category) : "";
    var category = "";
    if (rawCategory) {
      var categoryKey = normalizeKey(rawCategory);
      category = categoryLookup.get(categoryKey) || rawCategory;
    }

    var description = isFilledString(data.description) ? data.description.trim() : "";
    var image = "";
    if (isFilledString(data.image)) {
      if (registry.helpers.isSafeImageSource(data.image)) {
        image = data.image.trim();
      } else {
        warnings.push({ code: "invalid-image", productId: id, message: "Imagem ignorada por origem inválida." });
        console.warn("[Prateleira B] Imagem ignorada no produto \"" + id + "\": use caminho local ou URL http(s).");
      }
    }

    var currency = isFilledString(data.currency) ? data.currency.trim().toUpperCase() : DEFAULT_CURRENCY;
    var priceInfo = normalizePrice(data.price, currency);
    var oldPriceInfo = normalizePrice(data.oldPrice, currency);
    var formattedPrice = priceInfo.text
      ? registry.formatPriceWithStore(priceInfo.text, data, store)
      : "";

    var affiliateUrl = registry.resolveAffiliateUrl(data, store) || "";
    if (rawLink && !affiliateUrl) {
      warnings.push({ code: "invalid-link", productId: id, message: "Link de afiliado inválido ignorado (use http:// ou https://)." });
      console.warn("[Prateleira B] Link inválido ignorado no produto \"" + id + "\": use uma URL http:// ou https://.");
    }

    var updatedAt = normalizeUpdatedAt(data.updatedAt);
    if (isFilledString(data.updatedAt) && !updatedAt) {
      warnings.push({ code: "invalid-date", productId: id, message: "Data de atualização inválida ignorada." });
    }

    var storeProductId = isFilledString(data.storeProductId) ? data.storeProductId.trim() : "";

    return {
      valid: true,
      product: {
        id: id,
        name: name,
        description: description,
        category: category,
        image: image,
        imageAlt: isFilledString(data.imageAlt) ? collapseSpaces(data.imageAlt) : name,
        imageWidth: positiveInteger(data.imageWidth),
        imageHeight: positiveInteger(data.imageHeight),
        price: formattedPrice,
        oldPrice: oldPriceInfo.text,
        priceValue: priceInfo.value,
        currency: currency,
        store: {
          id: store.id,
          name: store.name,
          accent: store.accent || "",
          isFallback: store.isFallback === true
        },
        storeProductId: storeProductId,
        affiliateUrl: affiliateUrl,
        extra: normalizeExtra(data.extra),
        updatedAt: updatedAt,
        tag: isFilledString(data.tag) ? collapseSpaces(data.tag) : "",
        featured: Boolean(data.featured)
      }
    };
  }

  function buildCatalog(options) {
    var config = options || {};
    var registry = config.registry;
    if (!registry || typeof registry.normalizeWithStore !== "function") {
      return { ok: false, reason: "registro de integrações indisponível" };
    }
    if (!Array.isArray(config.products)) {
      return { ok: false, reason: "PRODUCTS deve ser uma lista (array)" };
    }
    if (!Array.isArray(config.categories)) {
      return { ok: false, reason: "CATEGORIES deve ser uma lista (array)" };
    }

    var allKey = normalizeKey(ALL_CATEGORY);
    var categoryLookup = normalizeCategories(config.categories, allKey);
    var valid = [];
    var invalid = [];
    var warnings = [];
    var seenIds = new Set();

    config.products.forEach(function (raw, index) {
      var result = normalizeProductRecord(raw, categoryLookup, allKey, seenIds, registry, warnings);
      if (result.valid) {
        valid.push(result.product);
        return;
      }
      var label = raw && typeof raw === "object" && isFilledString(raw.id) ? raw.id.trim() : "índice " + index;
      invalid.push({ label: label, issues: result.issues });
      console.warn("[Prateleira B] Produto inválido (" + label + "): " + result.issues.join("; "));
    });

    /* Destaques primeiro, mantendo a ordem original dentro de cada grupo. */
    var sorted = valid
      .map(function (product, index) { return { product: product, index: index }; })
      .sort(function (a, b) {
        if (a.product.featured !== b.product.featured) return a.product.featured ? -1 : 1;
        return a.index - b.index;
      })
      .map(function (entry) { return entry.product; });

    /* Categorias: ordem de CATEGORIES e depois categorias extras encontradas. */
    var usedCategories = new Set(sorted.map(function (product) { return product.category; }).filter(Boolean));
    var filters = [ALL_CATEGORY];
    categoryLookup.forEach(function (label) {
      if (usedCategories.has(label)) {
        filters.push(label);
        usedCategories.delete(label);
      }
    });
    sorted.forEach(function (product) {
      if (product.category && usedCategories.has(product.category)) {
        filters.push(product.category);
        usedCategories.delete(product.category);
      }
    });

    var storeMap = new Map();
    sorted.forEach(function (product) {
      var entry = storeMap.get(product.store.id);
      if (!entry) {
        entry = {
          id: product.store.id,
          name: product.store.name,
          accent: product.store.accent,
          count: 0
        };
        storeMap.set(product.store.id, entry);
      }
      entry.count += 1;
    });

    return {
      ok: true,
      validProducts: sorted,
      invalidProducts: invalid,
      filters: filters,
      stores: Array.from(storeMap.values()),
      warnings: warnings
    };
  }

  function stripAccents(value) {
    return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function normalizeSearch(value) {
    return stripAccents(String(value || "").toLowerCase()).replace(/\s+/g, " ").trim();
  }

  function searchableText(product) {
    return normalizeSearch([
      product.name,
      product.description,
      product.category,
      product.store && product.store.name,
      product.storeProductId,
      (product.extra || []).join(" ")
    ].join(" "));
  }

  function filterProducts(products, filters) {
    var active = filters || {};
    var category = isFilledString(active.category) ? active.category : ALL_CATEGORY;
    var storeId = isFilledString(active.store) ? active.store : "";
    var terms = normalizeSearch(active.query).split(" ").filter(Boolean);

    return products.filter(function (product) {
      if (category !== ALL_CATEGORY && product.category !== category) return false;
      if (storeId && product.store.id !== storeId) return false;
      if (terms.length === 0) return true;
      var haystack = searchableText(product);
      return terms.every(function (term) { return haystack.indexOf(term) !== -1; });
    });
  }

  function formatUpdatedDate(isoDate) {
    if (!isoDate) return "";
    var date = new Date(isoDate);
    if (isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "UTC"
      }).format(date);
    } catch (error) {
      return isoDate.slice(0, 10);
    }
  }

  var namespace = global.PrateleiraB = global.PrateleiraB || {};
  namespace.Catalog = {
    ALL_CATEGORY: ALL_CATEGORY,
    MESSAGES: {
      loadError: "Não foi possível carregar o catálogo de produtos. Tente novamente em instantes.",
      emptyCatalog: "Nenhum produto cadastrado no catálogo por enquanto.",
      emptyFilter: "Nenhum produto encontrado com esses filtros. Tente outra busca ou categoria."
    },
    buildCatalog: buildCatalog,
    filterProducts: filterProducts,
    normalizeSearch: normalizeSearch,
    formatUpdatedDate: formatUpdatedDate
  };
})(typeof window !== "undefined" ? window : this);

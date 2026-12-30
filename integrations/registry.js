/*
  Prateleira B — registro de integrações de lojas.

  Este arquivo é o núcleo independente de marketplaces. Nenhuma loja é
  obrigatória: cada integração se registra aqui e pode sobrescrever apenas
  o que precisa (formatação, links, imagens, preços e regras próprias).
  Se uma integração não carregar ou lançar erro, os produtos dela continuam
  sendo exibidos com o comportamento genérico.

  Contrato de uma integração (todos os métodos são opcionais):
    id ................. identificador único (slug), ex.: "mercado-livre"
    name ............... nome exibido ao visitante
    accent ............. cor de destaque do selo (#rgb ou #rrggbb)
    matchesUrl(url) .... retorna true se a URL pertence à loja
    normalizeProduct(raw, helpers) -> objeto parcial normalizado
    buildAffiliateUrl(product, helpers) -> string http(s) ou null
    formatPrice(price, product, helpers) -> string exibida
    supportsPrice ...... booleano; false oculta a expectativa de preço
    refreshPolicy ...... texto curto sobre regras de atualização
    imageSources ....... texto curto sobre origem das imagens
    platformRules ...... texto curto sobre regras específicas
*/
(function (global) {
  "use strict";

  var STORE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
  var HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

  function isFilledString(value) {
    return typeof value === "string" && value.trim().length > 0;
  }

  function collapseSpaces(value) {
    return value.trim().replace(/\s+/g, " ");
  }

  function isHttpUrl(value) {
    if (!isFilledString(value)) return false;
    try {
      var url = new URL(value.trim());
      return url.protocol === "http:" || url.protocol === "https:";
    } catch (error) {
      return false;
    }
  }

  function resolveHttpUrl(value) {
    return isHttpUrl(value) ? value.trim() : null;
  }

  function isSafeImageSource(value) {
    if (!isFilledString(value)) return false;
    var candidate = value.trim();
    if (/^[a-z][a-z0-9+.-]*:/i.test(candidate) || candidate.indexOf("//") === 0) {
      return isHttpUrl(candidate);
    }
    return true;
  }

  function prettifyStoreId(id) {
    return String(id || "")
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map(function (part) {
        return part.charAt(0).toUpperCase() + part.slice(1);
      })
      .join(" ") || "Loja parceira";
  }

  function createDefaultBehavior(id, displayName) {
    return {
      id: id,
      name: displayName || prettifyStoreId(id),
      accent: "",
      isFallback: true,
      matchesUrl: function () { return false; },
      normalizeProduct: function (raw) { return raw; },
      buildAffiliateUrl: function (product) {
        return resolveHttpUrl(product.affiliateUrl || product.link);
      },
      formatPrice: function (price) { return isFilledString(price) ? price.trim() : ""; },
      supportsPrice: true,
      refreshPolicy: "Dados e links informados manualmente; sem sincronização automática.",
      imageSources: "Imagem local em assets/ ou URL http(s) autorizada informada no catálogo.",
      platformRules: "Nenhuma regra específica registrada para esta loja."
    };
  }

  function normalizeDefinition(definition) {
    if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
      throw new TypeError("A integração precisa ser um objeto.");
    }
    var id = isFilledString(definition.id) ? definition.id.trim().toLowerCase() : "";
    if (!STORE_ID_PATTERN.test(id)) {
      throw new TypeError("A integração precisa de um id em minúsculas (letras, números e hífen).");
    }
    if (!isFilledString(definition.name)) {
      throw new TypeError("A integração \"" + id + "\" precisa de um nome.");
    }
    var accent = isFilledString(definition.accent) && HEX_COLOR_PATTERN.test(definition.accent.trim())
      ? definition.accent.trim()
      : "";

    return {
      id: id,
      name: collapseSpaces(definition.name),
      accent: accent,
      isFallback: false,
      matchesUrl: typeof definition.matchesUrl === "function" ? definition.matchesUrl : null,
      normalizeProduct: typeof definition.normalizeProduct === "function" ? definition.normalizeProduct : null,
      buildAffiliateUrl: typeof definition.buildAffiliateUrl === "function" ? definition.buildAffiliateUrl : null,
      formatPrice: typeof definition.formatPrice === "function" ? definition.formatPrice : null,
      supportsPrice: definition.supportsPrice !== false,
      refreshPolicy: isFilledString(definition.refreshPolicy)
        ? definition.refreshPolicy.trim()
        : "Regra de atualização não informada pela integração.",
      imageSources: isFilledString(definition.imageSources)
        ? definition.imageSources.trim()
        : "Origem de imagens não informada pela integração.",
      platformRules: isFilledString(definition.platformRules)
        ? definition.platformRules.trim()
        : "Nenhuma regra específica informada."
    };
  }

  function createRegistry() {
    var stores = new Map();
    var failedStores = [];

    function register(definition) {
      var store = normalizeDefinition(definition);
      if (stores.has(store.id)) {
        throw new Error("Já existe uma integração registrada com o id \"" + store.id + "\".");
      }
      stores.set(store.id, store);
      return store;
    }

    function getRegistered(id) {
      if (!isFilledString(id)) return null;
      return stores.get(id.trim().toLowerCase()) || null;
    }

    function get(id) {
      var normalizedId = isFilledString(id) ? id.trim().toLowerCase() : "";
      if (normalizedId && stores.has(normalizedId)) {
        return stores.get(normalizedId);
      }
      if (!normalizedId || normalizedId === "generic") {
        return stores.get("generic") || createDefaultBehavior("generic", "Loja parceira");
      }
      return createDefaultBehavior(normalizedId);
    }

    function detectStoreId(url) {
      if (!isHttpUrl(url)) return "";
      var entries = Array.from(stores.values());
      for (var i = 0; i < entries.length; i += 1) {
        var store = entries[i];
        if (typeof store.matchesUrl !== "function") continue;
        try {
          if (store.matchesUrl(url.trim()) === true) return store.id;
        } catch (error) {
          console.warn("[Prateleira B] Integração \"" + store.id + "\" falhou ao reconhecer URL: " + error.message);
        }
      }
      return "";
    }

    function list() {
      return Array.from(stores.values());
    }

    function listMetadata() {
      return list().map(function (store) {
        return {
          id: store.id,
          name: store.name,
          accent: store.accent,
          supportsPrice: store.supportsPrice,
          refreshPolicy: store.refreshPolicy,
          imageSources: store.imageSources,
          platformRules: store.platformRules
        };
      });
    }

    function reportFailure(source, error) {
      var message = error && error.message ? error.message : String(error);
      failedStores.push({ source: source, message: message });
      console.warn("[Prateleira B] Integração \"" + source + "\" falhou: " + message + ". Usando comportamento genérico.");
    }

    function safeCall(store, method, args, fallback) {
      if (!store[method]) return fallback();
      try {
        return store[method].apply(store, args);
      } catch (error) {
        reportFailure(store.id, error);
        return fallback();
      }
    }

    function resolveAffiliateUrl(product, store) {
      var fallback = function () {
        return resolveHttpUrl(product.affiliateUrl || product.link);
      };
      var result = safeCall(store, "buildAffiliateUrl", [product, helpers], fallback);
      if (result === null || result === undefined || result === "") return fallback();
      return resolveHttpUrl(result);
    }

    function normalizeWithStore(raw, storeId, detectedStoreId) {
      var store = get(storeId || detectedStoreId || "generic");
      var normalized = safeCall(store, "normalizeProduct", [raw, helpers], function () { return raw; });
      if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) {
        reportFailure(store.id, new Error("normalizeProduct não retornou um objeto"));
        normalized = raw;
      }
      return { store: store, data: normalized };
    }

    function formatPriceWithStore(price, product, store) {
      if (!store.supportsPrice) return "";
      return safeCall(store, "formatPrice", [price, product, helpers], function () {
        return isFilledString(price) ? price.trim() : "";
      });
    }

    var helpers = {
      isFilledString: isFilledString,
      isHttpUrl: isHttpUrl,
      resolveHttpUrl: resolveHttpUrl,
      isSafeImageSource: isSafeImageSource,
      prettifyStoreId: prettifyStoreId,
      collapseSpaces: collapseSpaces
    };

    return {
      register: register,
      get: get,
      getRegistered: getRegistered,
      detectStoreId: detectStoreId,
      list: list,
      listMetadata: listMetadata,
      normalizeWithStore: normalizeWithStore,
      resolveAffiliateUrl: resolveAffiliateUrl,
      formatPriceWithStore: formatPriceWithStore,
      getFailedStores: function () { return failedStores.slice(); },
      helpers: helpers
    };
  }

  var namespace = global.PrateleiraB = global.PrateleiraB || {};
  var registry = namespace.registry || createRegistry();
  namespace.registry = registry;
  namespace.StoreRegistry = { create: createRegistry };
  namespace.registerStore = function (definition) {
    try {
      return registry.register(definition);
    } catch (error) {
      console.warn("[Prateleira B] Integração ignorada: " + (error && error.message ? error.message : error));
      return null;
    }
  };
})(typeof window !== "undefined" ? window : this);

/*
  Integração Mercado Livre — somente regras locais de identificação e
  formatação. Não faz requisições, não usa API, credenciais ou permissões.
  Os links de afiliado cadastrados são preservados exatamente como estão.
*/
(function (global) {
  "use strict";

  var registry = global.PrateleiraB && global.PrateleiraB.registry;
  if (!registry) return;
  var helpers = registry.helpers;

  var STORE_HOSTS = [
    "meli.la",
    "mercadolivre.com.br",
    "mercadolivre.com",
    "mercadolibre.com"
  ];

  function isMercadoLivreHost(hostname) {
    var host = String(hostname || "").toLowerCase();
    return STORE_HOSTS.some(function (allowed) {
      return host === allowed || host.endsWith("." + allowed);
    });
  }

  function extractItemId(url) {
    if (!helpers.isHttpUrl(url)) return "";
    try {
      var parsed = new URL(url.trim());
      var combined = parsed.pathname + parsed.search;
      var match = combined.match(/MLB-?(\d{6,})/i);
      return match ? "MLB" + match[1] : "";
    } catch (error) {
      return "";
    }
  }

  global.PrateleiraB.registerStore({
    id: "mercado-livre",
    name: "Mercado Livre",
    accent: "#d6a100",
    matchesUrl: function (url) {
      if (!helpers.isHttpUrl(url)) return false;
      try {
        return isMercadoLivreHost(new URL(url.trim()).hostname);
      } catch (error) {
        return false;
      }
    },
    normalizeProduct: function (raw) {
      var data = {};
      if (!helpers.isFilledString(raw.storeProductId)) {
        var detected = extractItemId(raw.affiliateUrl || raw.link);
        if (detected) data.storeProductId = detected;
      }
      return Object.assign({}, raw, data);
    },
    buildAffiliateUrl: function (product) {
      /* Preserva o link de afiliado original; apenas valida o protocolo. */
      return helpers.resolveHttpUrl(product.affiliateUrl || product.link);
    },
    supportsPrice: true,
    refreshPolicy: "Preço, imagem e link revisados manualmente; nenhuma API do Mercado Livre é consultada automaticamente.",
    imageSources: "Imagem local em assets/ ou URL http(s) autorizada, informada no catálogo.",
    platformRules: "Links de afiliado meli.la e domínios do Mercado Livre são aceitos sem reescrita. O identificador MLB é extraído do link quando presente."
  });
})(typeof window !== "undefined" ? window : this);

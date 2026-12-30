/*
  Integração genérica: ofertas cadastradas manualmente, de qualquer loja.
  Serve como base para links diretos e como fallback quando a integração
  específica de uma loja não está carregada.
*/
(function (global) {
  "use strict";

  var registry = global.PrateleiraB && global.PrateleiraB.registry;
  if (!registry) return;

  global.PrateleiraB.registerStore({
    id: "generic",
    name: "Loja parceira",
    accent: "#6f675c",
    matchesUrl: function () { return false; },
    normalizeProduct: function (raw) { return raw; },
    buildAffiliateUrl: function (product) {
      return registry.helpers.resolveHttpUrl(product.affiliateUrl || product.link);
    },
    supportsPrice: true,
    refreshPolicy: "Dados, preços e links revisados manualmente pela curadoria; sem sincronização automática.",
    imageSources: "Imagem local em assets/ ou URL http(s) autorizada, informada no catálogo.",
    platformRules: "Sem regras específicas de plataforma; vale o link http(s) informado."
  });
})(typeof window !== "undefined" ? window : this);

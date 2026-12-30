(function () {
  "use strict";

  var Catalog = window.PrateleiraB && window.PrateleiraB.Catalog;
  var registry = window.PrateleiraB && window.PrateleiraB.registry;
  var ALL_CATEGORY = Catalog ? Catalog.ALL_CATEGORY : "Todos";
  var MESSAGES = Catalog ? Catalog.MESSAGES : {
    loadError: "Não foi possível carregar o catálogo de produtos. Tente novamente em instantes.",
    emptyCatalog: "Nenhum produto cadastrado no catálogo por enquanto.",
    emptyFilter: "Nenhum produto encontrado com esses filtros. Tente outra busca ou categoria."
  };

  var grid = document.getElementById("product-grid");
  var filters = document.getElementById("filters");
  var count = document.getElementById("product-count");
  var empty = document.getElementById("empty-state");
  var emptyMessage = document.getElementById("empty-message");
  var clearFilters = document.getElementById("clear-filters");
  var warning = document.getElementById("catalog-warning");
  var errorBox = document.getElementById("catalog-error");
  var toolbar = document.getElementById("catalog-toolbar");
  var searchInput = document.getElementById("search-input");
  var storeField = document.getElementById("store-field");
  var storeSelect = document.getElementById("store-filter");
  var year = document.getElementById("year");

  var state = {
    products: [],
    invalidProducts: [],
    warnings: [],
    availableFilters: [ALL_CATEGORY],
    stores: [],
    activeCategory: ALL_CATEGORY,
    activeStore: "",
    query: ""
  };

  function updateYear() {
    if (year) year.textContent = new Date().getFullYear();
  }

  function hide(element) {
    if (element) element.hidden = true;
  }

  function show(element) {
    if (element) element.hidden = false;
  }

  function showMessage(element, message) {
    if (!element) return;
    element.textContent = message;
    element.hidden = false;
  }

  function updateCount(total) {
    if (!count) return;
    count.textContent = String(total).padStart(2, "0") + " " + (total === 1 ? "ITEM" : "ITENS");
  }

  function hasActiveFilters() {
    return state.activeCategory !== ALL_CATEGORY || state.activeStore !== "" || state.query.trim() !== "";
  }

  function updateFilterState() {
    if (!filters) return;
    filters.querySelectorAll(".filter-btn").forEach(function (button) {
      var isActive = button.dataset.category === state.activeCategory;
      button.classList.toggle("active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  function renderFilters() {
    if (!filters) return;
    if (state.products.length === 0) {
      filters.replaceChildren();
      filters.hidden = true;
      return;
    }

    if (state.availableFilters.indexOf(state.activeCategory) === -1) {
      state.activeCategory = ALL_CATEGORY;
    }

    filters.replaceChildren();
    state.availableFilters.forEach(function (category) {
      var button = document.createElement("button");
      var isActive = category === state.activeCategory;
      button.type = "button";
      button.className = "filter-btn" + (isActive ? " active" : "");
      button.textContent = category;
      button.dataset.category = category;
      button.setAttribute("aria-pressed", String(isActive));
      button.setAttribute("aria-controls", "product-grid");
      button.addEventListener("click", function () {
        if (state.activeCategory === category) return;
        state.activeCategory = category;
        updateFilterState();
        renderProducts();
      });
      filters.appendChild(button);
    });
    filters.hidden = false;
  }

  function renderStoreOptions() {
    if (!storeSelect || !storeField) return;
    var hasMultipleStores = state.stores.length > 1;

    if (!hasMultipleStores) {
      state.activeStore = "";
      storeSelect.replaceChildren();
      storeField.hidden = true;
      return;
    }

    if (!state.stores.some(function (store) { return store.id === state.activeStore; })) {
      state.activeStore = "";
    }

    storeSelect.replaceChildren();
    var allOption = document.createElement("option");
    allOption.value = "";
    allOption.textContent = "Todas as lojas";
    storeSelect.appendChild(allOption);

    state.stores.forEach(function (store) {
      var option = document.createElement("option");
      option.value = store.id;
      option.textContent = store.name + " (" + store.count + ")";
      storeSelect.appendChild(option);
    });
    storeSelect.value = state.activeStore;
    storeField.hidden = false;
  }

  function showCatalogError(reason) {
    console.error("[Prateleira B] Catálogo indisponível: " + reason);
    state.products = [];
    state.invalidProducts = [];
    state.warnings = [];
    state.availableFilters = [ALL_CATEGORY];
    state.stores = [];
    state.activeCategory = ALL_CATEGORY;
    state.activeStore = "";
    state.query = "";

    if (filters) {
      filters.replaceChildren();
      filters.hidden = true;
    }
    if (grid) grid.replaceChildren();
    if (toolbar) toolbar.hidden = true;
    if (storeField) storeField.hidden = true;
    hide(empty);
    hide(warning);
    updateCount(0);
    showMessage(errorBox, MESSAGES.loadError);
  }

  function updateInvalidWarning() {
    var total = state.invalidProducts.length;
    if (total === 0) {
      hide(warning);
      return;
    }
    if (state.products.length === 0) {
      showMessage(
        warning,
        total === 1
          ? "Nenhum produto pôde ser exibido: 1 item está com cadastro incompleto ou inválido. Estamos verificando."
          : "Nenhum produto pôde ser exibido: " + total + " itens estão com cadastro incompleto ou inválido. Estamos verificando."
      );
      return;
    }
    showMessage(
      warning,
      total === 1
        ? "1 produto não pôde ser exibido porque está com cadastro incompleto ou inválido. Estamos verificando."
        : total + " produtos não puderam ser exibidos porque estão com cadastro incompleto ou inválido. Estamos verificando."
    );
  }

  function makePlaceholder() {
    var placeholder = document.createElement("div");
    placeholder.className = "product-placeholder";
    placeholder.textContent = "B.";
    placeholder.setAttribute("aria-hidden", "true");
    return placeholder;
  }

  function buildMedia(product, index) {
    var media = document.createElement("div");
    media.className = "product-media";

    if (product.tag) {
      var tag = document.createElement("span");
      tag.className = "product-tag";
      tag.textContent = product.tag;
      media.appendChild(tag);
    }

    if (!product.image) {
      media.appendChild(makePlaceholder());
      return media;
    }

    var img = document.createElement("img");
    img.src = product.image;
    img.alt = product.imageAlt || product.name;
    img.decoding = "async";
    if (product.imageWidth > 0 && product.imageHeight > 0) {
      img.width = product.imageWidth;
      img.height = product.imageHeight;
    }
    if (index === 0) {
      img.loading = "eager";
      img.setAttribute("fetchpriority", "high");
    } else {
      img.loading = "lazy";
    }
    img.addEventListener("error", function () {
      img.remove();
      media.appendChild(makePlaceholder());
    });
    media.appendChild(img);
    return media;
  }

  function buildStoreBadge(product) {
    var badge = document.createElement("span");
    badge.className = "store-badge";
    var dot = document.createElement("span");
    dot.className = "store-dot";
    dot.setAttribute("aria-hidden", "true");
    if (product.store.accent) {
      badge.style.setProperty("--store-accent", product.store.accent);
    }
    var name = document.createElement("span");
    name.textContent = product.store.name;
    badge.append(dot, name);
    return badge;
  }

  function buildOfferAction(product) {
    if (product.affiliateUrl) {
      var link = document.createElement("a");
      link.className = "offer-btn";
      link.href = product.affiliateUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer sponsored";
      link.setAttribute("aria-label", "Ver oferta de " + product.name + " em " + product.store.name + " (abre em nova aba)");
      link.appendChild(document.createTextNode("Ver oferta"));
      var arrow = document.createElement("span");
      arrow.className = "arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      link.appendChild(arrow);
      return link;
    }

    var disabled = document.createElement("span");
    disabled.className = "offer-btn offer-btn--disabled";
    disabled.setAttribute("aria-disabled", "true");
    disabled.textContent = "Oferta indisponível";
    return disabled;
  }

  function buildCard(product, index) {
    var card = document.createElement("article");
    card.className = "product-card";
    var headingId = "product-title-" + index;
    card.setAttribute("aria-labelledby", headingId);

    var media = buildMedia(product, index);
    var body = document.createElement("div");
    body.className = "product-body";

    var meta = document.createElement("div");
    meta.className = "product-meta";
    var category = document.createElement("span");
    category.className = "product-category";
    category.textContent = product.category || "Seleção";
    meta.append(category, buildStoreBadge(product));
    body.appendChild(meta);

    var title = document.createElement("h3");
    title.className = "product-title";
    title.id = headingId;
    title.textContent = product.name;
    body.appendChild(title);

    if (product.description) {
      var description = document.createElement("p");
      description.className = "product-description";
      description.textContent = product.description;
      body.appendChild(description);
    }

    if (product.extra && product.extra.length > 0) {
      var extraList = document.createElement("ul");
      extraList.className = "product-extra";
      extraList.setAttribute("aria-label", "Informações adicionais");
      product.extra.forEach(function (item) {
        var li = document.createElement("li");
        li.textContent = item;
        extraList.appendChild(li);
      });
      body.appendChild(extraList);
    }

    if (product.updatedAt) {
      var updatedText = Catalog.formatUpdatedDate(product.updatedAt);
      if (updatedText) {
        var updated = document.createElement("p");
        updated.className = "product-updated";
        updated.textContent = "Atualizado em " + updatedText;
        body.appendChild(updated);
      }
    }

    var footer = document.createElement("div");
    footer.className = "product-footer";
    var priceRow = document.createElement("div");
    priceRow.className = "price-row";
    var priceBlock = document.createElement("div");
    priceBlock.className = "price-block";
    var priceLabel = document.createElement("span");
    priceLabel.className = "price-label";
    priceLabel.textContent = product.price ? "Preço encontrado" : "Preço";
    var price = document.createElement("span");
    price.className = "price" + (product.price ? "" : " price--consult");
    price.textContent = product.price || "Consultar na loja";
    priceBlock.append(priceLabel, price);
    priceRow.appendChild(priceBlock);

    if (product.oldPrice && product.price) {
      var oldPrice = document.createElement("span");
      oldPrice.className = "old-price";
      oldPrice.textContent = product.oldPrice;
      var srOld = document.createElement("span");
      srOld.className = "sr-only";
      srOld.textContent = " (preço anterior)";
      oldPrice.appendChild(srOld);
      priceRow.appendChild(oldPrice);
    }

    footer.append(priceRow, buildOfferAction(product));
    body.appendChild(footer);
    card.append(media, body);
    return card;
  }

  function renderProducts() {
    var visible = Catalog.filterProducts(state.products, {
      category: state.activeCategory,
      store: state.activeStore,
      query: state.query
    });

    if (grid) grid.replaceChildren();
    updateCount(visible.length);
    hide(errorBox);

    if (visible.length === 0) {
      if (state.products.length === 0) {
        hide(empty);
        if (state.invalidProducts.length > 0) {
          updateInvalidWarning();
        } else {
          hide(warning);
          show(empty);
          if (emptyMessage) emptyMessage.textContent = MESSAGES.emptyCatalog;
          hide(clearFilters);
        }
      } else {
        hide(warning);
        show(empty);
        if (emptyMessage) emptyMessage.textContent = MESSAGES.emptyFilter;
        if (clearFilters) clearFilters.hidden = !hasActiveFilters();
      }
      return;
    }

    hide(empty);
    updateInvalidWarning();
    if (!grid) return;

    visible.forEach(function (product, index) {
      grid.appendChild(buildCard(product, index));
    });
  }

  function applyStoreSelection() {
    if (!storeSelect) return;
    state.activeStore = storeSelect.value;
    renderProducts();
  }

  function clearAllFilters() {
    state.activeCategory = ALL_CATEGORY;
    state.activeStore = "";
    state.query = "";
    if (searchInput) searchInput.value = "";
    if (storeSelect) storeSelect.value = "";
    updateFilterState();
    renderProducts();
    if (searchInput && !toolbar.hidden) searchInput.focus();
  }

  function readCatalog() {
    if (window.__productsLoadFailed === true) {
      return { ok: false, reason: "falha ao carregar products.js" };
    }
    if (typeof PRODUCTS === "undefined") {
      return { ok: false, reason: "PRODUCTS não foi definido (products.js ausente ou com erro de sintaxe)" };
    }
    if (typeof CATEGORIES === "undefined") {
      return { ok: false, reason: "CATEGORIES não foi definido" };
    }
    if (!Catalog || !registry) {
      return { ok: false, reason: "núcleo do catálogo ou registro de integrações não carregado" };
    }
    return Catalog.buildCatalog({
      products: PRODUCTS,
      categories: CATEGORIES,
      registry: registry
    });
  }

  function bindEvents() {
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        state.query = searchInput.value;
        renderProducts();
      });
    }
    if (storeSelect) {
      storeSelect.addEventListener("change", applyStoreSelection);
    }
    if (clearFilters) {
      clearFilters.addEventListener("click", clearAllFilters);
    }
  }

  function initCatalog() {
    var catalog;
    try {
      catalog = readCatalog();
    } catch (error) {
      showCatalogError("erro inesperado na validação: " + (error && error.message ? error.message : error));
      return;
    }

    if (!catalog.ok) {
      showCatalogError(catalog.reason);
      return;
    }

    state.products = catalog.validProducts;
    state.invalidProducts = catalog.invalidProducts;
    state.warnings = catalog.warnings || [];
    state.availableFilters = catalog.filters;
    state.stores = catalog.stores || [];
    state.activeCategory = ALL_CATEGORY;
    state.activeStore = "";
    state.query = "";

    if (toolbar) toolbar.hidden = state.products.length === 0;
    renderStoreOptions();
    renderFilters();
    renderProducts();
    hide(errorBox);
  }

  updateYear();
  bindEvents();
  try {
    initCatalog();
  } catch (error) {
    showCatalogError("erro inesperado na renderização: " + (error && error.message ? error.message : error));
  }
})();

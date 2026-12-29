const grid = document.getElementById("product-grid");
const filters = document.getElementById("filters");
const count = document.getElementById("product-count");
const empty = document.getElementById("empty-state");
document.getElementById("year").textContent = new Date().getFullYear();

let activeCategory = "Todos";
const validProducts = PRODUCTS.filter(p => p.name && p.name.trim());

function renderFilters() {
  filters.innerHTML = "";
  CATEGORIES.forEach(category => {
    const button = document.createElement("button");
    button.className = "filter-btn" + (category === activeCategory ? " active" : "");
    button.textContent = category;
    button.type = "button";
    button.addEventListener("click", () => {
      activeCategory = category;
      renderFilters();
      renderProducts();
    });
    filters.appendChild(button);
  });
}

function renderProducts() {
  const visible = validProducts.filter(p => activeCategory === "Todos" || p.category === activeCategory);
  grid.innerHTML = "";
  count.textContent = `${String(visible.length).padStart(2,"0")} ${visible.length === 1 ? "ITEM" : "ITENS"}`;
  empty.hidden = visible.length !== 0;

  visible.forEach(product => {
    const card = document.createElement("article");
    card.className = "product-card";

    const imageWrap = document.createElement("div");
    imageWrap.className = "product-image";
    if (product.tag) {
      const tag = document.createElement("span");
      tag.className = "product-tag";
      tag.textContent = product.tag;
      imageWrap.appendChild(tag);
    }
    if (product.image) {
      const img = document.createElement("img");
      img.src = product.image;
      img.alt = product.name;
      img.loading = "lazy";
      img.onerror = () => {
        img.remove();
        const placeholder = document.createElement("div");
        placeholder.className = "product-placeholder";
        placeholder.textContent = "B.";
        imageWrap.appendChild(placeholder);
      };
      imageWrap.appendChild(img);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "product-placeholder";
      placeholder.textContent = "B.";
      imageWrap.appendChild(placeholder);
    }

    const info = document.createElement("div");
    info.className = "product-info";
    const category = document.createElement("div");
    category.className = "product-category";
    category.textContent = product.category || "Achado";
    const title = document.createElement("h3");
    title.className = "product-title";
    title.textContent = product.name;
    const desc = document.createElement("p");
    desc.className = "product-description";
    desc.textContent = product.description || "";
    const priceRow = document.createElement("div");
    priceRow.className = "price-row";
    const priceBlock = document.createElement("div");
    const label = document.createElement("div");
    label.className = "price-label";
    label.textContent = "PREÇO ENCONTRADO";
    const price = document.createElement("div");
    price.className = "price";
    price.textContent = product.price || "Consultar";
    priceBlock.append(label, price);
    priceRow.appendChild(priceBlock);
    if (product.oldPrice) {
      const old = document.createElement("span");
      old.className = "old-price";
      old.textContent = product.oldPrice;
      priceRow.appendChild(old);
    }
    const link = document.createElement("a");
    link.className = "offer-btn";
    link.textContent = "CONFERIR OFERTA ↗";
    const usableLink = product.link && /^https?:\/\//i.test(product.link);
    link.href = usableLink ? product.link : "#";
    link.target = "_blank";
    link.rel = "noopener noreferrer sponsored";
    if (!usableLink) {
      link.addEventListener("click", event => {
        event.preventDefault();
        alert("Adicione o link real do produto em products.js antes de publicar.");
      });
    }
    info.append(category, title, desc, priceRow, link);
    card.append(imageWrap, info);
    grid.appendChild(card);
  });
}

renderFilters();
renderProducts();

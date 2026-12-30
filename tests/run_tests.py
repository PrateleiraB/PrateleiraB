#!/usr/bin/env python3
"""Testes automatizados da Prateleira B (sem dependências externas).

Sobe um servidor HTTP local, inicia o ChromeDriver headless e valida:
- núcleo do catálogo e integrações (unidade, via JS no navegador);
- interface real (catálogo, busca, filtros, estados vazios/erro);
- isolamento entre integrações;
- segurança de links/imagens e acessibilidade básica;
- responsividade (sem overflow horizontal).

Uso: python3 tests/run_tests.py
Requer: chromium + chromedriver (CHROME_BINARY e CHROMEDRIVER para sobrescrever).
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import shutil
import socketserver
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHROME_BINARY = os.environ.get("CHROME_BINARY") or (
    "/data/data/com.termux/files/usr/lib/chromium/chrome"
    if Path("/data/data/com.termux/files/usr/lib/chromium/chrome").exists()
    else shutil.which("chromium") or shutil.which("chromium-browser") or shutil.which("google-chrome") or ""
)
CHROMEDRIVER = os.environ.get("CHROMEDRIVER") or shutil.which("chromedriver") or "chromedriver"
DRIVER_PORT = int(os.environ.get("DRIVER_PORT", "9516"))
DRIVER_URL = f"http://127.0.0.1:{DRIVER_PORT}"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args, **kwargs):
        pass


class Driver:
    def __init__(self):
        self.session_id = None
        self.driver_process = None
        self._ensure_driver()
        self._open_session()

    def _ensure_driver(self):
        try:
            urllib.request.urlopen(DRIVER_URL + "/status", timeout=1).read()
        except Exception:
            self.driver_process = subprocess.Popen(
                [CHROMEDRIVER, f"--port={DRIVER_PORT}"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
            )
            for _ in range(50):
                try:
                    urllib.request.urlopen(DRIVER_URL + "/status", timeout=1).read()
                    return
                except Exception:
                    time.sleep(0.2)
            raise RuntimeError("ChromeDriver não iniciou")

    def _open_session(self):
        options = {
            "binary": CHROME_BINARY,
            "args": [
                "--headless=new",
                "--no-sandbox",
                "--disable-gpu",
                "--hide-scrollbars",
                "--window-size=1440,1000",
                "--disable-dev-shm-usage",
            ],
        }
        payload = {
            "capabilities": {
                "alwaysMatch": {
                    "browserName": "chrome",
                    "goog:chromeOptions": options,
                    "goog:loggingPrefs": {"browser": "ALL"},
                }
            }
        }
        response = self._request("POST", "/session", payload)
        self.session_id = response["sessionId"]

    def _request(self, method, path, payload=None, timeout=60):
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            DRIVER_URL + path,
            data=data,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as resp:
                return json.load(resp)["value"]
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", "replace")
            raise RuntimeError(f"WebDriver {method} {path}: {body}") from exc

    def get(self, url):
        self._request("POST", f"/session/{self.session_id}/url", {"url": url})
        self.wait("document.readyState === 'complete' && document.getElementById('product-count') && document.getElementById('product-count').textContent !== '—'")

    def js(self, script, args=None):
        return self._request(
            "POST",
            f"/session/{self.session_id}/execute/sync",
            {"script": script, "args": args or []},
        )

    def wait(self, condition, timeout=8):
        deadline = time.time() + timeout
        last = None
        while time.time() < deadline:
            try:
                last = self.js(f"return Boolean((function(){{ return ({condition}); }})());")
                if last:
                    return True
            except Exception as exc:  # página em transição
                last = exc
            time.sleep(0.1)
        raise AssertionError(f"Timeout aguardando condição: {condition} (último={last})")

    def set_window(self, width, height):
        self._request(
            "POST",
            f"/session/{self.session_id}/window/rect",
            {"width": width, "height": height, "x": 0, "y": 0},
        )
        time.sleep(0.15)

    def browser_logs(self):
        try:
            logs = self._request("POST", f"/session/{self.session_id}/log", {"type": "browser"})
            return logs
        except Exception:
            return []

    def clear_logs(self):
        try:
            self._request("POST", f"/session/{self.session_id}/log", {"type": "browser"})
        except Exception:
            pass

    def close(self):
        if self.session_id:
            try:
                self._request("DELETE", f"/session/{self.session_id}")
            except Exception:
                pass
            self.session_id = None


class Results:
    def __init__(self):
        self.passed = 0
        self.failures = []
        self.current_group = ""

    def group(self, name):
        self.current_group = name
        print(f"\n== {name} ==")

    def check(self, name, condition, detail=""):
        if condition:
            self.passed += 1
            print(f"  ok  {name}")
        else:
            self.failures.append(f"[{self.current_group}] {name}: {detail}")
            print(f" FAIL {name} {detail}")

    def equal(self, name, actual, expected):
        self.check(name, actual == expected, f"(obtido={actual!r}, esperado={expected!r})")


def encode(value) -> str:
    return urllib.parse.quote(json.dumps(value, ensure_ascii=False), safe="")


def fixture_url(base: str, products, categories=None, integrations="generic,mercado-livre") -> str:
    query = {
        "products": encode(products),
        "integrations": integrations,
    }
    if categories is not None:
        query["categories"] = encode(categories)
    return f"{base}/tests/fixtures/harness.html?" + urllib.parse.urlencode(query)


UNIT_JS = r"""
var failures = [];
function check(name, condition, detail) {
  if (!condition) failures.push(name + (detail ? " (" + detail + ")" : ""));
}
function cat(products, categories, reg) {
  return PrateleiraB.Catalog.buildCatalog({
    products: products,
    categories: categories || ["Todos"],
    registry: reg || PrateleiraB.registry
  });
}
function clean(text) { return String(text).replace(/\u00a0/g, " "); }

/* 1. Produto mínimo: só id e nome; demais campos opcionais. */
var min = cat([{ id: "a", name: "  Produto   A  " }], ["Todos"]);
check("min ok", min.ok === true);
check("min 1 válido", min.validProducts.length === 1);
var p = min.validProducts[0] || {};
check("min nome normalizado", p.name === "Produto A", p.name);
check("min preço vazio", p.price === "");
check("min imagem vazia", p.image === "");
check("min descrição vazia", p.description === "");
check("min categoria vazia", p.category === "");
check("min link vazio", p.affiliateUrl === "");
check("min store genérica", p.store && p.store.id === "generic" && p.store.name === "Loja parceira", JSON.stringify(p.store));
check("min extras", Array.isArray(p.extra) && p.extra.length === 0);
check("min updatedAt", p.updatedAt === "");

/* 2. Inválidos e duplicados não derrubam os válidos. */
var inv = cat([null, { id: "x" }, { name: "Sem id" }, { id: "ok1", name: "Ok" }, { id: "OK1", name: "Duplicado" }, { id: "ok2", name: "Ok 2" }]);
check("inv válidos", inv.validProducts.length === 2, String(inv.validProducts.length));
check("inv inválidos", inv.invalidProducts.length === 4, String(inv.invalidProducts.length));
check("inv duplicado detectado", inv.invalidProducts.some(function (i) { return i.issues.join(" ").indexOf("id duplicado") !== -1; }));

/* 3. Preços texto/número e moeda. */
var prices = cat([
  { id: "p1", name: "Num", price: 149.9, oldPrice: 199.9, currency: "BRL" },
  { id: "p2", name: "Str", price: "R$ 10,00" },
  { id: "p3", name: "Sem" },
  { id: "p4", name: "Euro", price: 10, currency: "eur" }
], ["Todos"]);
var byId = {};
prices.validProducts.forEach(function (x) { byId[x.id] = x; });
check("preço numérico BRL", clean(byId.p1.price) === "R$ 149,90" && clean(byId.p1.oldPrice) === "R$ 199,90", clean(byId.p1.price));
check("preço texto preservado", byId.p2.price === "R$ 10,00");
check("preço ausente vazio", byId.p3.price === "");
check("moeda EUR formatada", byId.p4.price.indexOf("10,00") !== -1 && byId.p4.price.indexOf("R$") === -1, byId.p4.price);
check("priceValue numérico", byId.p1.priceValue === 149.9 && byId.p2.priceValue === null);

/* 4. Integração customizada: detecção por URL, normalize, link, preço. */
var reg = PrateleiraB.StoreRegistry.create();
reg.register({
  id: "loja-teste",
  name: "Loja Teste",
  accent: "#123abc",
  matchesUrl: function (url) { return url.indexOf("loja-teste.com") !== -1; },
  normalizeProduct: function (raw) {
    return Object.assign({}, raw, {
      storeProductId: "SKU-" + raw.id,
      extra: ["Garantia de 1 ano"],
      category: "Casa"
    });
  },
  buildAffiliateUrl: function (prod) { return prod.affiliateUrl + "?ref=pb"; },
  formatPrice: function (price) { return price + " à vista"; }
});
var custom = cat([{ id: "x1", name: "X", affiliateUrl: "https://loja-teste.com/p/1", price: "R$ 50,00", category: "Tecnologia" }], ["Todos", "Casa", "Tecnologia"], reg);
check("adapter válido", custom.validProducts.length === 1);
var cp = custom.validProducts[0] || {};
check("adapter detectado pela URL", cp.store.id === "loja-teste" && cp.store.name === "Loja Teste" && cp.store.accent === "#123abc", JSON.stringify(cp.store));
check("adapter normalize", cp.storeProductId === "SKU-x1" && cp.category === "Casa" && cp.extra[0] === "Garantia de 1 ano");
check("adapter link", cp.affiliateUrl === "https://loja-teste.com/p/1?ref=pb", cp.affiliateUrl);
check("adapter preço", cp.price === "R$ 50,00 à vista", cp.price);

/* 5. Loja explícita tem prioridade sobre detecção por URL. */
var explicit = cat([{ id: "x2", name: "Y", store: "generic", affiliateUrl: "https://loja-teste.com/p/2" }], ["Todos"], reg);
check("loja explícita vence", explicit.validProducts[0].store.id === "generic" && explicit.validProducts[0].affiliateUrl === "https://loja-teste.com/p/2");

/* 6. Integração que lança erro não quebra o produto nem o catálogo. */
var brokenReg = PrateleiraB.StoreRegistry.create();
brokenReg.register({
  id: "quebrada", name: "Quebrada",
  normalizeProduct: function () { throw new Error("boom normalize"); },
  buildAffiliateUrl: function () { throw new Error("boom link"); },
  formatPrice: function () { throw new Error("boom price"); }
});
var broken = cat([
  { id: "q1", name: "Quebrada 1", store: "quebrada", price: "R$ 1,00", affiliateUrl: "https://ok.example/x" },
  { id: "q2", name: "Normal", store: "generic", affiliateUrl: "https://ok.example/y" }
], ["Todos"], brokenReg);
check("adapter com erro mantém válidos", broken.ok && broken.validProducts.length === 2, JSON.stringify(broken.validProducts.length));
var q1 = broken.validProducts[0] || {};
check("adapter com erro usa fallback do link", q1.affiliateUrl === "https://ok.example/x" && q1.price === "R$ 1,00", q1.affiliateUrl + "|" + q1.price);
check("adapter com erro registra falha", brokenReg.getFailedStores().length >= 1);

/* 7. Ausência de integração não impede outras lojas nem descarta produtos. */
var partial = PrateleiraB.StoreRegistry.create();
partial.register({ id: "generic", name: "Loja parceira" });
var missing = cat([
  { id: "m1", name: "Item Amazon 1", store: "amazon", affiliateUrl: "https://amazon.com/x" },
  { id: "m2", name: "Item Amazon 2", store: "amazon", affiliateUrl: "https://amazon.com/y" },
  { id: "g1", name: "Item genérico", store: "generic", affiliateUrl: "https://example.com/g" },
  { id: "ml0", name: "Item ML sem integração", store: "mercado-livre", affiliateUrl: "https://meli.la/abc" }
], ["Todos"], partial);
check("sem integração mantém todos", missing.validProducts.length === 4);
check("sem integração nome prettificado", missing.validProducts[0].store.name === "Amazon" && missing.validProducts[0].store.isFallback === true);
check("sem integração aviso único por loja", missing.warnings.filter(function (w) { return w.code === "missing-store" && w.storeId === "amazon"; }).length === 1);
check("sem integração ML fallback", missing.validProducts[3].store.name === "Mercado Livre" && missing.validProducts[3].affiliateUrl === "https://meli.la/abc");
check("sem integração genérica segue", missing.validProducts[2].store.isFallback === false);

check("sem integração genérica: fallback Loja parceira", (function () {
  var emptyReg = PrateleiraB.StoreRegistry.create();
  var c = cat([{ id: "z", name: "Z" }], ["Todos"], emptyReg);
  return c.validProducts.length === 1 && c.validProducts[0].store.name === "Loja parceira" && c.validProducts[0].store.id === "generic";
})());

/* 8. Mercado Livre: regras locais, sem reescrita de link. */
check("detect meli.la", PrateleiraB.registry.detectStoreId("https://meli.la/exemplo-teste") === "mercado-livre");
check("detect produto ML", PrateleiraB.registry.detectStoreId("https://produto.mercadolivre.com.br/MLB-123-x") === "mercado-livre");
check("não detecta domínio falso", PrateleiraB.registry.detectStoreId("https://meli.la.evil.com/x") === "");
check("não detecta sufixo falso", PrateleiraB.registry.detectStoreId("https://notmeli.la/x") === "");
var ml = cat([
  { id: "ml1", name: "ML1", store: "mercado-livre", affiliateUrl: "https://meli.la/exemplo-teste" },
  { id: "ml2", name: "ML2", affiliateUrl: "https://produto.mercadolivre.com.br/MLB-1234567890-fone" },
  { id: "ml3", name: "ML3", store: "mercado-livre", affiliateUrl: "https://produto.mercadolivre.com.br/MLB-9876543210-x", storeProductId: "CUSTOM" }
], ["Todos"]);
var mlById = {};
ml.validProducts.forEach(function (x) { mlById[x.id] = x; });
check("ML link preservado", mlById.ml1.affiliateUrl === "https://meli.la/exemplo-teste" && mlById.ml1.store.name === "Mercado Livre");
check("ML id extraído", mlById.ml2.storeProductId === "MLB1234567890" && mlById.ml2.store.id === "mercado-livre", mlById.ml2.storeProductId);
check("ML id manual preservado", mlById.ml3.storeProductId === "CUSTOM");

/* 9. Segurança de links e imagens. */
var sec = cat([
  { id: "s1", name: "JS", affiliateUrl: "javascript:alert(1)", image: "javascript:alert(1)" },
  { id: "s2", name: "FTP", affiliateUrl: "ftp://x.com/a", image: "data:image/png;base64,abc" },
  { id: "s3", name: "HTTPS", affiliateUrl: "https://example.com/a", image: "https://example.com/img.jpg" },
  { id: "s4", name: "REL", affiliateUrl: "http://example.com/b", image: "assets/foto.jpg" },
  { id: "s5", name: "PROTO", affiliateUrl: "//example.com/x", image: "//cdn.example.com/img.jpg" }
], ["Todos"]);
var secById = {};
sec.validProducts.forEach(function (x) { secById[x.id] = x; });
check("segurança inválidos continuam visíveis", sec.validProducts.length === 5);
check("javascript: bloqueado", secById.s1.affiliateUrl === "" && secById.s1.image === "");
check("ftp/data bloqueados", secById.s2.affiliateUrl === "" && secById.s2.image === "");
check("https permitido", secById.s3.affiliateUrl === "https://example.com/a" && secById.s3.image === "https://example.com/img.jpg");
check("http e relativo permitidos", secById.s4.affiliateUrl === "http://example.com/b" && secById.s4.image === "assets/foto.jpg");
check("protocol-relative bloqueado", secById.s5.affiliateUrl === "" && secById.s5.image === "");
check("avisos de link/imagem", sec.warnings.some(function (w) { return w.code === "invalid-link"; }) && sec.warnings.some(function (w) { return w.code === "invalid-image"; }));

/* 10. Categorias, filtros, destaque e ordenação. */
var cats = cat([
  { id: "a", name: "A", category: "tecnologia", featured: false },
  { id: "b", name: "B", category: "Casa", featured: true },
  { id: "c", name: "C", category: "Games", featured: true },
  { id: "d", name: "D" }
], ["Todos", "Tecnologia", "Casa", "Beleza"]);
check("ordem destaque estável", cats.validProducts.map(function (x) { return x.id; }).join(",") === "b,c,a,d", cats.validProducts.map(function (x) { return x.id; }).join(","));
check("categoria canônica", cats.validProducts[2].category === "Tecnologia");
check("filtros configurados + extras", cats.filters.join(",") === "Todos,Tecnologia,Casa,Games", cats.filters.join(","));

/* 11. Campos adicionais: extra, updatedAt, tag; data inválida ignorada. */
var extras = cat([
  { id: "e1", name: "E1", extra: "  Nota   única  ", updatedAt: "2026-12-30", tag: "  Oferta  " },
  { id: "e2", name: "E2", extra: ["A", "", "  B  "], updatedAt: "data-invalida" }
], ["Todos"]);
var e1 = extras.validProducts[0], e2 = extras.validProducts[1];
check("extra string", e1.extra.length === 1 && e1.extra[0] === "Nota única");
check("extra lista", e2.extra.length === 2 && e2.extra[0] === "A" && e2.extra[1] === "B");
check("updatedAt normalizado", e1.updatedAt === "2026-12-30T00:00:00.000Z" && e1.tag === "Oferta");
check("data formatada pt-BR", PrateleiraB.Catalog.formatUpdatedDate(e1.updatedAt) === "30/12/2026");
check("data inválida ignorada", e2.updatedAt === "" && extras.warnings.some(function (w) { return w.code === "invalid-date"; }));

/* 12. Loja sem suporte a preço. */
var noPriceReg = PrateleiraB.StoreRegistry.create();
noPriceReg.register({ id: "sem-preco", name: "Sem Preço", supportsPrice: false });
var noPrice = cat([{ id: "np", name: "NP", store: "sem-preco", price: "R$ 10,00" }], ["Todos"], noPriceReg);
check("supportsPrice false oculta preço", noPrice.validProducts[0].price === "");

/* 13. Busca e filtros combinados (sem acento, multi-termo, loja). */
var list = cat([
  { id: "f1", name: "Fone Bluetooth", description: "Ótimo áudio", category: "Tecnologia", store: "mercado-livre" },
  { id: "f2", name: "Cafeteira", description: "Café fresco", category: "Casa", store: "generic" }
], ["Todos", "Tecnologia", "Casa"]).validProducts;
var F = PrateleiraB.Catalog.filterProducts;
check("busca sem acento", F(list, { query: "otimo audio" }).map(function (x) { return x.id; }).join(",") === "f1");
check("busca multi-termo", F(list, { query: "fone bluetooth" }).map(function (x) { return x.id; }).join(",") === "f1");
check("busca por descrição", F(list, { query: "cafe" }).map(function (x) { return x.id; }).join(",") === "f2");
check("busca por loja", F(list, { query: "mercado" }).map(function (x) { return x.id; }).join(",") === "f1");
check("filtro loja", F(list, { store: "generic" }).map(function (x) { return x.id; }).join(",") === "f2");
check("filtro categoria", F(list, { category: "Tecnologia" }).map(function (x) { return x.id; }).join(",") === "f1");
check("filtro combinado sem resultado", F(list, { category: "Casa", query: "fone" }).length === 0);
check("todos sem filtro", F(list, {}).length === 2);

/* 14. Registro rejeita definições inválidas sem quebrar o registro. */
var badReg = PrateleiraB.StoreRegistry.create();
var rejected = 0;
[null, {}, { id: "id com espaço", name: "X" }, { id: "ok", name: "" }].forEach(function (def) {
  try { badReg.register(def); } catch (e) { rejected += 1; }
});
check("definições inválidas rejeitadas", rejected === 4, String(rejected));
badReg.register({ id: "ok", name: "Ok" });
check("registro segue funcional", badReg.get("OK").name === "Ok");

/* 15. Lista de integrações carregadas. */
var ids = PrateleiraB.registry.list().map(function (s) { return s.id; });
check("generic registrada", ids.indexOf("generic") !== -1);
check("mercado-livre registrada", ids.indexOf("mercado-livre") !== -1);

return failures;
"""


def run():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    driver = Driver()
    r = Results()
    try:
        # ---------- Unidade ----------
        r.group("Unidade — catálogo, integrações, segurança, busca")
        driver.get(base + "/index.html")
        driver.clear_logs()
        failures = driver.js(UNIT_JS)
        r.check("todos os testes unitários", len(failures) == 0, "; ".join(failures))
        if failures:
            for item in failures:
                print("    -", item)

        # ---------- Página principal ----------
        r.group("Página principal — apresentação institucional e catálogo vazio")
        driver.set_window(1440, 1000)
        driver.clear_logs()
        driver.get(base + "/index.html")
        r.check("imagem antiga removida do projeto", not (ROOT / "assets" / "soundcore-p20i.jpg").exists())
        r.check("catálogo publicado intencionalmente vazio", "const PRODUCTS = [];" in (ROOT / "products.js").read_text(encoding="utf-8"))
        main_state = driver.js(
            """
            return {
              title: document.title,
              lang: document.documentElement.lang,
              description: document.querySelector('meta[name="description"]').content,
              ogTitle: document.querySelector('meta[property="og:title"]').content,
              canonical: document.querySelector('link[rel="canonical"]') ? document.querySelector('link[rel="canonical"]').href : '',
              ogUrl: document.querySelector('meta[property="og:url"]') ? document.querySelector('meta[property="og:url"]').content : '',
              favicon: document.querySelector('link[rel="icon"]') ? document.querySelector('link[rel="icon"]').getAttribute('href') : '',
              h1: document.querySelectorAll('h1').length,
              h1Text: document.querySelector('h1').textContent,
              cards: document.querySelectorAll('.product-card').length,
              count: document.getElementById('product-count').textContent,
              filtersCount: document.querySelectorAll('.filter-btn').length,
              filtersHidden: document.getElementById('filters').hidden,
              toolbarHidden: document.getElementById('catalog-toolbar').hidden,
              emptyHidden: document.getElementById('empty-state').hidden,
              emptyMsg: document.getElementById('empty-message').textContent,
              clearHidden: document.getElementById('clear-filters').hidden,
              warningHidden: document.getElementById('catalog-warning').hidden,
              errorHidden: document.getElementById('catalog-error').hidden,
              year: document.getElementById('year').textContent,
              skip: document.querySelector('.skip-link').getAttribute('href'),
              navLinks: Array.prototype.map.call(document.querySelectorAll('.site-nav a'), function (a) { return a.getAttribute('href'); }),
              howId: Boolean(document.getElementById('como-funciona')),
              disclosure: document.querySelector('.disclosure').textContent,
              bodyText: document.body.innerText,
              overflow: document.documentElement.scrollWidth > window.innerWidth + 1
            };
            """
        )
        r.check("título e idioma", main_state["lang"] == "pt-BR" and "Prateleira B" in main_state["title"], str(main_state["title"]))
        r.check("SEO básico", len(main_state["description"]) > 60 and "Prateleira B" in main_state["ogTitle"], main_state["ogTitle"])
        r.check(
            "URL canônica e og:url do GitHub Pages",
            main_state["canonical"] == "https://prateleirab.github.io/PrateleiraB/"
            and main_state["ogUrl"] == "https://prateleirab.github.io/PrateleiraB/",
            str(main_state["canonical"]) + " | " + str(main_state["ogUrl"]),
        )
        r.equal("favicon relativo (compatível com subpasta)", main_state["favicon"], "assets/favicon.svg")
        r.check("um h1", main_state["h1"] == 1 and "bons achados" in main_state["h1Text"])
        r.equal("nenhum card no catálogo público", main_state["cards"], 0)
        r.equal("contador 00 ITENS", main_state["count"], "00 ITENS")
        r.check("filtros ocultos e vazios", main_state["filtersHidden"] and main_state["filtersCount"] == 0, str(main_state["filtersCount"]))
        r.check("toolbar de busca oculta sem produtos", main_state["toolbarHidden"])
        r.check(
            "estado vazio institucional visível",
            not main_state["emptyHidden"]
            and main_state["emptyMsg"] == "Nenhum produto cadastrado no catálogo por enquanto."
            and main_state["clearHidden"],
            str(main_state["emptyMsg"]),
        )
        r.check("sem avisos/erro no estado normal", main_state["warningHidden"] and main_state["errorHidden"])
        r.equal("ano no rodapé", main_state["year"], "2026")
        r.equal("skip link aponta para catálogo", main_state["skip"], "#produtos")
        r.check("links de navegação por âncora", main_state["navLinks"] == ["#produtos", "#como-funciona", "#produtos"] and main_state["howId"], str(main_state["navLinks"]))
        r.check("aviso de transparência no rodapé", "comissão" in main_state["disclosure"] and "sem custo adicional" in main_state["disclosure"], main_state["disclosure"])
        r.check("sem produto antigo ou loja exposta no catálogo vazio", all(t not in main_state["bodyText"] for t in ["Soundcore", "P20i", "Mercado Livre"]), main_state["bodyText"][:200])
        r.check("sem overflow horizontal desktop", not main_state["overflow"])

        # acessibilidade básica na página real
        a11y = driver.js(
            """
            var interactive = Array.prototype.slice.call(document.querySelectorAll('a, button, input, select'));
            var unnamed = interactive.filter(function (el) {
              if (el.offsetParent === null) return false;
              var name = el.getAttribute('aria-label') || (el.labels && el.labels.length ? el.labels[0].textContent : '') || el.textContent.trim() || el.getAttribute('title');
              return !name;
            }).map(function (el) { return el.tagName + '#' + el.id + '.' + el.className; });
            var smallTargets = Array.prototype.slice.call(document.querySelectorAll('.site-header a, .btn, .filter-btn, .offer-btn, .search-field input, .store-field select')).filter(function (el) {
              if (el.offsetParent === null) return false;
              var rect = el.getBoundingClientRect();
              return rect.height < 38 || rect.width < 38;
            }).map(function (el) { return el.tagName + ':' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height); });
            var h = Array.prototype.map.call(document.querySelectorAll('h1,h2,h3'), function (el) { return el.tagName; });
            return {unnamed: unnamed, smallTargets: smallTargets, headings: h.join(',')};
            """
        )
        r.check("todos os controles têm nome acessível", len(a11y["unnamed"]) == 0, str(a11y["unnamed"]))
        r.check("alvos de toque sem elementos minúsculos", len(a11y["smallTargets"]) == 0, str(a11y["smallTargets"]))
        r.check("hierarquia de títulos", a11y["headings"] == "H1,H2,H2,H3,H3,H3", a11y["headings"])
        driver.js("document.querySelector('.skip-link').focus();")
        time.sleep(0.25)
        skip_rect = driver.js("var s=document.querySelector('.skip-link'); var r=s.getBoundingClientRect(); return {top:r.top,height:r.height,active:document.activeElement===s};")
        r.check("skip link visível ao focar", skip_rect["active"] and skip_rect["top"] >= 0 and skip_rect["height"] > 0, str(skip_rect))

        # responsividade real (página institucional)
        driver.set_window(390, 844)
        mobile = driver.js(
            "return {overflow:document.documentElement.scrollWidth > window.innerWidth + 1,navVisible:Array.prototype.filter.call(document.querySelectorAll('.site-nav a'),function(a){return a.offsetParent!==null;}).length,heroArt:getComputedStyle(document.querySelector('.hero-art')).display,emptyVisible:!document.getElementById('empty-state').hidden};"
        )
        r.check("mobile 390px sem overflow horizontal", not mobile["overflow"], str(mobile))
        r.check("mobile: só CTA no menu", mobile["navVisible"] == 1, str(mobile))
        r.equal("mobile: arte decorativa oculta", mobile["heroArt"], "none")
        r.check("mobile: estado vazio permanece visível", mobile["emptyVisible"])
        driver.set_window(800, 900)
        r.check("tablet 800px sem overflow horizontal", not driver.js("return document.documentElement.scrollWidth > window.innerWidth + 1;"))
        driver.set_window(1440, 1000)

        r.group("Logs do navegador — página principal")
        logs = driver.browser_logs()
        js_severe = [
            log for log in logs
            if log.get("level") == "SEVERE" and (
                "javascript" in str(log.get("source", "")).lower()
                or any(token in log.get("message", "") for token in ["Uncaught", "TypeError", "ReferenceError", "SyntaxError"])
            )
        ]
        r.check("sem erros JavaScript na página principal", len(js_severe) == 0, str(js_severe))

        # ---------- UI: estados ----------
        r.group("Estados do catálogo (harness)")
        driver.set_window(1440, 1000)

        driver.get(fixture_url(base, [], ["Todos", "Tecnologia"]))
        empty = driver.js(
            "return {count:document.getElementById('product-count').textContent,toolbar:document.getElementById('catalog-toolbar').hidden,filters:document.getElementById('filters').hidden,empty:!document.getElementById('empty-state').hidden,msg:document.getElementById('empty-message').textContent,error:document.getElementById('catalog-error').hidden,warning:document.getElementById('catalog-warning').hidden};"
        )
        r.check("catálogo vazio", empty["count"] == "00 ITENS" and empty["toolbar"] and empty["filters"] and empty["empty"] and empty["msg"] == "Nenhum produto cadastrado no catálogo por enquanto." and empty["error"] and empty["warning"], str(empty))

        driver.get(fixture_url(base, [{"id": "x"}]))
        invalid_all = driver.js(
            "return {count:document.getElementById('product-count').textContent,cards:document.querySelectorAll('.product-card').length,warning:document.getElementById('catalog-warning').hidden? '':document.getElementById('catalog-warning').textContent,empty:document.getElementById('empty-state').hidden,error:document.getElementById('catalog-error').hidden};"
        )
        r.equal("todos inválidos: contador 00", invalid_all["count"], "00 ITENS")
        r.equal("todos inválidos: sem cards", invalid_all["cards"], 0)
        r.check("todos inválidos: aviso exibido", "Nenhum produto pôde ser exibido: 1 item está com cadastro incompleto ou inválido." in invalid_all["warning"] and invalid_all["empty"] and invalid_all["error"], str(invalid_all))

        driver.get(fixture_url(base, [{"id": "ok", "name": "Válido"}, {"id": "bad"}]))
        mixed = driver.js(
            "return {cards:document.querySelectorAll('.product-card').length,count:document.getElementById('product-count').textContent,warning:document.getElementById('catalog-warning').textContent,empty:document.getElementById('empty-state').hidden};"
        )
        r.check("misto: válido exibido + aviso", mixed["cards"] == 1 and mixed["count"] == "01 ITEM" and "1 produto não pôde ser exibido" in mixed["warning"] and mixed["empty"], str(mixed))

        # ---------- UI: multi-lojas ----------
        r.group("Multi-lojas — interface e isolamento")
        driver.set_window(1440, 1100)
        multi_products = [
            {"id": "g1", "name": "Cafeteira Elétrica", "description": "Para café coado.", "category": "Casa", "store": "generic", "price": "R$ 129,90", "affiliateUrl": "https://example.com/oferta-exemplo", "image": "../../assets/favicon.svg", "imageWidth": 64, "imageHeight": 64, "extra": ["110V", "Garantia 1 ano"]},
            {"id": "ml1", "name": "Fone Bluetooth", "description": "Fone compacto.", "category": "tecnologia", "store": "mercado-livre", "price": 149, "oldPrice": 199, "affiliateUrl": "https://meli.la/exemplo-teste", "image": "../../assets/favicon.svg", "imageWidth": 64, "imageHeight": 64, "tag": "Destaque", "featured": True, "updatedAt": "2026-12-30"},
            {"id": "am1", "name": "Luminária de Mesa", "category": "Casa", "store": "amazon", "affiliateUrl": "https://example.com/amazon-exemplo", "featured": False},
            {"id": "ml2", "name": "Item com link inválido", "store": "mercado-livre", "affiliateUrl": "javascript:alert(1)"}
        ]
        driver.get(fixture_url(base, multi_products, ["Todos", "Tecnologia", "Casa"], "generic,mercado-livre"))
        multi = driver.js(
            """
            var cards = Array.prototype.map.call(document.querySelectorAll('.product-card'), function (c) {
              var link = c.querySelector('a.offer-btn');
              return {
                title: c.querySelector('.product-title').textContent,
                store: c.querySelector('.store-badge').textContent.trim(),
                category: c.querySelector('.product-category').textContent,
                price: c.querySelector('.price').textContent,
                priceConsult: c.querySelector('.price').classList.contains('price--consult'),
                oldPrice: c.querySelector('.old-price') ? c.querySelector('.old-price').textContent : '',
                extra: Array.prototype.map.call(c.querySelectorAll('.product-extra li'), function (li) { return li.textContent; }),
                updated: c.querySelector('.product-updated') ? c.querySelector('.product-updated').textContent : '',
                placeholder: Boolean(c.querySelector('.product-placeholder')),
                disabled: Boolean(c.querySelector('.offer-btn--disabled')),
                href: link ? link.getAttribute('href') : '',
                target: link ? link.getAttribute('target') : '',
                rel: link ? link.getAttribute('rel') : '',
                label: link ? link.getAttribute('aria-label') : '',
                imgSrc: c.querySelector('img') ? c.querySelector('img').getAttribute('src') : '',
                imgAlt: c.querySelector('img') ? c.querySelector('img').getAttribute('alt') : '',
                imgWidth: c.querySelector('img') ? c.querySelector('img').getAttribute('width') : '',
                imgHeight: c.querySelector('img') ? c.querySelector('img').getAttribute('height') : '',
                loading: c.querySelector('img') ? c.querySelector('img').getAttribute('loading') : '',
                fetch: c.querySelector('img') ? c.querySelector('img').getAttribute('fetchpriority') : ''
              };
            });
            var options = Array.prototype.map.call(document.querySelectorAll('#store-filter option'), function (o) { return o.textContent; });
            return {
              cards: cards,
              count: document.getElementById('product-count').textContent,
              storeField: document.getElementById('store-field').hidden,
              options: options,
              filters: Array.prototype.map.call(document.querySelectorAll('.filter-btn'), function (b) { return b.textContent; }),
              warning: document.getElementById('catalog-warning').hidden,
              error: document.getElementById('catalog-error').hidden,
              anchorsUnsafe: Array.prototype.filter.call(document.querySelectorAll('a'), function (a) { return /^javascript:/i.test(a.getAttribute('href') || ''); }).length
            };
            """
        )
        r.equal("4 cards multi-loja", len(multi["cards"]), 4)
        r.equal("destaque primeiro", multi["cards"][0]["title"], "Fone Bluetooth")
        r.equal("loja ML badge", multi["cards"][0]["store"], "Mercado Livre")
        r.equal("preço numérico formatado", multi["cards"][0]["price"].replace("\u00a0", " "), "R$ 149,00")
        r.check("preço anterior exibido", multi["cards"][0]["oldPrice"].replace("\u00a0", " ").startswith("R$ 199,00"), multi["cards"][0]["oldPrice"])
        r.check("primeiro card (destaque ML) sem extras", multi["cards"][0]["extra"] == [], str(multi["cards"][0]["extra"]))
        r.equal("data de atualização", multi["cards"][0]["updated"], "Atualizado em 30/12/2026")
        r.equal("primeira imagem eager", multi["cards"][0]["loading"], "eager")
        r.check("primeira imagem high e dimensões", multi["cards"][0]["fetch"] == "high" and multi["cards"][0]["imgWidth"] == "64" and multi["cards"][0]["imgHeight"] == "64" and multi["cards"][0]["imgAlt"], str(multi["cards"][0]))
        r.equal("segunda imagem lazy", multi["cards"][1]["loading"], "lazy")
        r.check("imagem autorizada carregada", driver.wait("Boolean(document.querySelector('.product-card img') && document.querySelector('.product-card img').complete && document.querySelector('.product-card img').naturalWidth > 0)"))
        r.check(
            "link externo seguro e acessível",
            multi["cards"][0]["href"] == "https://meli.la/exemplo-teste"
            and multi["cards"][0]["target"] == "_blank"
            and all(x in multi["cards"][0]["rel"].split() for x in ["noopener", "noreferrer", "sponsored"])
            and "Fone Bluetooth" in multi["cards"][0]["label"]
            and "Mercado Livre" in multi["cards"][0]["label"],
            str(multi["cards"][0]),
        )
        r.check("categoria canônica + extra", "Casa" in multi["filters"] and "Tecnologia" in multi["filters"], str(multi["filters"]))
        r.equal("filtro de loja visível", multi["storeField"], False)
        r.check("opções de loja com contagem", multi["options"] == ["Todas as lojas", "Mercado Livre (2)", "Loja parceira (1)", "Amazon (1)"], str(multi["options"]))
        # card sem preço/imagem/link (amazon inexistente)
        am = next(c for c in multi["cards"] if c["store"] == "Amazon")
        r.check("loja ausente vira fallback visível", am["title"] == "Luminária de Mesa" and am["placeholder"] and am["priceConsult"] and am["price"] == "Consultar na loja" and am["href"] == "https://example.com/amazon-exemplo", str(am))
        # link inválido desabilitado
        badlink = next(c for c in multi["cards"] if c["title"] == "Item com link inválido")
        r.check("link inválido não vira âncora", badlink["disabled"] and badlink["href"] == "")
        r.equal("nenhum href javascript: na página", multi["anchorsUnsafe"], 0)
        r.check("lojas carregadas sem aviso de erro", multi["warning"] and multi["error"], str(multi))
        r.equal("contador 04 itens", multi["count"], "04 ITENS")
        # extras do card genérico
        gen = next(c for c in multi["cards"] if c["title"] == "Cafeteira Elétrica")
        r.check("extras do produto genérico", gen["extra"] == ["110V", "Garantia 1 ano"], str(gen["extra"]))
        r.check("preço texto preservado", gen["price"] == "R$ 129,90")
        # filtro de loja
        driver.js("var s=document.getElementById('store-filter'); s.value='amazon'; s.dispatchEvent(new Event('change',{bubbles:true}));")
        filtered_store = driver.js("return {cards:document.querySelectorAll('.product-card').length,title:document.querySelector('.product-title').textContent,count:document.getElementById('product-count').textContent};")
        r.check("filtro por loja funciona", filtered_store["cards"] == 1 and filtered_store["title"] == "Luminária de Mesa" and filtered_store["count"] == "01 ITEM", str(filtered_store))
        # busca combinada com loja (sem resultado)
        driver.js("var s=document.getElementById('search-input'); s.value='fone'; s.dispatchEvent(new Event('input',{bubbles:true}));")
        r.check("busca + loja sem resultado", driver.js("return document.querySelectorAll('.product-card').length === 0 && !document.getElementById('empty-state').hidden && !document.getElementById('clear-filters').hidden;"))
        driver.js("document.getElementById('clear-filters').click();")
        reset = driver.js("return {cards:document.querySelectorAll('.product-card').length,store:document.getElementById('store-filter').value,q:document.getElementById('search-input').value};")
        r.check("limpar filtros reseta loja e busca", reset["cards"] == 4 and reset["store"] == "" and reset["q"] == "", str(reset))
        # filtros de categoria na interface multi-loja
        driver.js("Array.prototype.filter.call(document.querySelectorAll('.filter-btn'), function (b) { return b.textContent === 'Casa'; })[0].click();")
        cat_filter = driver.js("return {cards:document.querySelectorAll('.product-card').length,count:document.getElementById('product-count').textContent,active:document.querySelector('.filter-btn.active').textContent,titles:Array.prototype.map.call(document.querySelectorAll('.product-title'),function(t){return t.textContent;})};")
        r.check("filtro de categoria na UI multi-loja", cat_filter["cards"] == 2 and cat_filter["count"] == "02 ITENS" and cat_filter["active"] == "Casa" and "Cafeteira Elétrica" in cat_filter["titles"], str(cat_filter))
        driver.js("Array.prototype.filter.call(document.querySelectorAll('.filter-btn'), function (b) { return b.textContent === 'Tecnologia'; })[0].click();")
        r.check("filtro Tecnologia isola 1 card", driver.js("return document.querySelectorAll('.product-card').length === 1 && document.querySelector('.product-title').textContent === 'Fone Bluetooth' && document.getElementById('product-count').textContent === '01 ITEM';"))
        driver.js("Array.prototype.filter.call(document.querySelectorAll('.filter-btn'), function (b) { return b.textContent === 'Todos'; })[0].click();")
        r.equal("voltar para Todos restaura 4 cards", driver.js("return document.querySelectorAll('.product-card').length;"), 4)
        # responsividade multi-loja
        driver.set_window(390, 844)
        r.check("multi-loja mobile sem overflow", not driver.js("return document.documentElement.scrollWidth > window.innerWidth + 1;"))
        r.equal("multi-loja mobile 1 coluna", driver.js("return getComputedStyle(document.getElementById('product-grid')).gridTemplateColumns.split(' ').length;"), 1)
        driver.set_window(800, 900)
        r.equal("multi-loja tablet 2 colunas", driver.js("return getComputedStyle(document.getElementById('product-grid')).gridTemplateColumns.split(' ').length;"), 2)
        driver.set_window(1440, 1000)

        # integração ML ausente (só generic carregada) — isolamento real
        r.group("Isolamento — integração Mercado Livre ausente")
        no_ml_products = [
            {"id": "mlx", "name": "Produto ML", "store": "mercado-livre", "affiliateUrl": "https://meli.la/exemplo-teste", "price": "R$ 10,00"},
            {"id": "gx", "name": "Produto Genérico", "store": "generic", "affiliateUrl": "https://example.com/oferta", "price": "R$ 20,00"}
        ]
        driver.get(fixture_url(base, no_ml_products, ["Todos"], "generic"))
        no_ml = driver.js(
            """
            var cards = Array.prototype.map.call(document.querySelectorAll('.product-card'), function (c) {
              return {title:c.querySelector('.product-title').textContent, store:c.querySelector('.store-badge').textContent.trim(), href:(c.querySelector('a.offer-btn')||{}).getAttribute ? c.querySelector('a.offer-btn').getAttribute('href') : ''};
            });
            return {cards:cards, error:document.getElementById('catalog-error').hidden, warning:document.getElementById('catalog-warning').hidden, count:document.getElementById('product-count').textContent};
            """
        )
        r.check("sem integração ML: ambos os produtos aparecem", no_ml["cards"] and len(no_ml["cards"]) == 2 and no_ml["error"] and no_ml["warning"] and no_ml["count"] == "02 ITENS", str(no_ml))
        mlcard = next((c for c in no_ml["cards"] if c["title"] == "Produto ML"), None)
        r.check("sem integração ML: fallback mantém nome e link", mlcard is not None and mlcard["store"] == "Mercado Livre" and mlcard["href"] == "https://meli.la/exemplo-teste", str(mlcard))

        r.group("Logs do navegador — harness")
        logs = driver.browser_logs()
        js_severe = [
            log for log in logs
            if log.get("level") == "SEVERE" and (
                "javascript" in str(log.get("source", "")).lower()
                or any(token in log.get("message", "") for token in ["Uncaught", "TypeError", "ReferenceError", "SyntaxError"])
            )
        ]
        r.check("sem erros JavaScript no harness", len(js_severe) == 0, str(js_severe))

    finally:
        driver.close()
        if driver.driver_process:
            driver.driver_process.terminate()
            try:
                driver.driver_process.wait(timeout=3)
            except Exception:
                driver.driver_process.kill()
        server.shutdown()
        server.server_close()

    print("\n" + "=" * 58)
    print(f"APROVADOS: {r.passed} | FALHAS: {len(r.failures)}")
    if r.failures:
        print("\nFalhas:")
        for failure in r.failures:
            print(" -", failure)
        return 1
    print("TODOS OS TESTES PASSARAM")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except Exception:
        traceback.print_exc()
        sys.exit(1)

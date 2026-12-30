# Integrações de lojas — Prateleira B

Este diretório guarda os módulos de loja. O núcleo (`catalog.js`) não conhece nenhuma loja: ele apenas chama o registro (`registry.js`), que aplica o comportamento genérico e delega o que cada integração quiser sobrescrever.

## Como o registro funciona

1. `registry.js` cria `window.PrateleiraB.registry`.
2. Cada arquivo de integração chama `PrateleiraB.registerStore({...})`.
3. Uma integração é opcional. Se o arquivo não for carregado (ou falhar), os produtos daquela loja continuam sendo exibidos com o comportamento genérico e um aviso vai para o console:
   - o ID da loja vira nome exibível (`"minha-loja"` → `"Minha Loja"`);
   - o link de afiliado é validado como `http(s)` e preservado;
   - o preço é exibido como informado.
4. Se um método da integração lançar erro, apenas aquele método cai no comportamento genérico; o produto e as outras integrações seguem funcionando.
5. Definições inválidas (sem `id`/`name` válidos, ID duplicado) são rejeitadas com aviso no console.

## Contrato

Todos os campos/métodos abaixo são opcionais, exceto `id` e `name`.

| Campo / método | Descrição |
|---|---|
| `id` | Slug único em minúsculas (`letras`, `números`, `-`). Ex.: `"amazon"`. |
| `name` | Nome exibido no selo do card. Ex.: `"Amazon"`. |
| `accent` | Cor opcional do ponto do selo (`#rgb` ou `#rrggbb`). É sanitizada; valores inválidos são ignorados. |
| `matchesUrl(url)` | Retorna `true` se a URL for da loja. Usado para detectar a loja quando o produto não informa `store`. |
| `normalizeProduct(raw, helpers)` | Recebe o objeto bruto do catálogo e retorna um objeto (pode ser uma cópia com campos ajustados). Pode preencher `storeProductId`, normalizar `extra`, traduzir categoria etc. |
| `buildAffiliateUrl(product, helpers)` | Recebe o produto já mesclado com o retorno de `normalizeProduct` e retorna a URL final `http(s)` ou `null`. Se retornar vazio/nulo ou lançar erro, o registro usa o link informado no produto. **Não reescreva links de afiliado existentes sem necessidade.** |
| `formatPrice(price, product, helpers)` | Recebe o preço já normalizado (texto) e retorna o texto exibido. Se ausente, o preço é exibido como veio. |
| `supportsPrice` | `false` faz a interface tratar o preço como indisponível ("Consultar na loja"), mesmo que o produto tenha um valor. Padrão: `true`. |
| `refreshPolicy` | Texto curto documentando as regras de atualização (exibido em `PrateleiraB.registry.listMetadata()`). |
| `imageSources` | Texto curto documentando a origem das imagens aceitas. |
| `platformRules` | Texto curto com regras específicas da plataforma. |

Helpers disponíveis no 3º argumento (e em `PrateleiraB.registry.helpers`):

- `isFilledString(value)`
- `isHttpUrl(value)` / `resolveHttpUrl(value)`
- `isSafeImageSource(value)`
- `prettifyStoreId(id)`
- `collapseSpaces(value)`

## Regras importantes

- **Sem chamadas de rede no carregamento.** As integrações atuais são declarativas/locais: não fazem `fetch`, não usam API, credenciais ou permissões. Qualquer sincronização futura deve ser planejada separadamente, com autorização e chaves próprias.
- **Sem imagens/links sem autorização.**
- **Links de afiliado cadastrados são preservados.** Se a loja exigir montagem de link (ex.: incluir um parâmetro de campanha), faça isso em `buildAffiliateUrl` de forma explícita e documentada.
- **Isolamento:** não acesse o DOM, não altere `PRODUCTS`/`CATEGORIES` e não dependa de outra integração.
- **Segurança:** a interface renderiza textos com `textContent`; a integração deve retornar strings/URLs válidas, nunca HTML.

## Exemplo: como adicionar a Amazon (quando for necessário)

Não há integração Amazon implementada nesta etapa. Quando houver decisão editorial e dados oficiais do programa de afiliados, crie `integrations/amazon.js` neste formato (sem inventar domínios de API nem credenciais):

```js
(function (global) {
  "use strict";

  var registry = global.PrateleiraB && global.PrateleiraB.registry;
  if (!registry) return;
  var helpers = registry.helpers;

  global.PrateleiraB.registerStore({
    id: "amazon",
    name: "Amazon",
    accent: "#b7791f",
    matchesUrl: function (url) {
      if (!helpers.isHttpUrl(url)) return false;
      var host = new URL(url.trim()).hostname.toLowerCase();
      return host === "amazon.com.br" || host.endsWith(".amazon.com.br");
    },
    normalizeProduct: function (raw) {
      // Ex.: extrair ASIN de links /dp/ASIN se storeProductId não foi informado.
      return raw;
    },
    buildAffiliateUrl: function (product) {
      // Preserva o link de afiliado já cadastrado.
      return helpers.resolveHttpUrl(product.affiliateUrl || product.link);
    },
    supportsPrice: true,
    refreshPolicy: "Dados e links revisados manualmente; sem chamadas de API nesta etapa.",
    imageSources: "Imagem local em assets/ ou URL http(s) autorizada.",
    platformRules: "Links de afiliado cadastrados manualmente; a integração não reescreve URLs."
  });
})(typeof window !== "undefined" ? window : this);
```

Depois:

1. Inclua `<script src="integrations/amazon.js"></script>` em `index.html`, logo após `registry.js` (antes de `products.js`/`script.js`).
2. Nos produtos da Amazon, use `store: "amazon"` e `affiliateUrl` real. Opcionalmente preencha `storeProductId` (ex.: ASIN).
3. Rode `python3 tests/run_tests.py`.
4. Teste também o cenário de falha: remova temporariamente a tag `<script>` da integração e confirme que os produtos continuam aparecendo com o selo genérico "Amazon".

## Integrações atuais

- **`generic.js`** — `id: "generic"`, nome "Loja parceira". Ofertas manuais de qualquer loja. Também é o fallback para produtos sem `store` que não correspondem a nenhuma integração.
- **`mercado-livre.js`** — `id: "mercado-livre"`, nome "Mercado Livre". Reconhece `meli.la`, `mercadolivre.com.br`, `mercadolivre.com` e `mercadolibre.com`; extrai `MLB<dígitos>` do link quando `storeProductId` não é informado; preserva o link original. Não consulta API.

## Testando uma integração nova

Além da suíte principal, você pode usar o harness de testes:

```
tests/fixtures/harness.html?integrations=generic,mercado-livre,sua-loja&products=...&categories=...
```

Os parâmetros `products` e `categories` são JSON codificado com `encodeURIComponent`. O harness carrega `integrations/<id>.js` para cada ID listado em `integrations`.

# Prateleira B.

Plataforma estática de curadoria de ofertas, independente de marketplace — "o lado B dos bons achados". O catálogo é definido em `products.js` e renderizado no navegador por `catalog.js` + `script.js`, com integrações modulares de lojas em `integrations/`. Sem framework, sem bibliotecas de JavaScript e sem etapa de build.

**Publicação:** https://prateleirab.github.io/PrateleiraB/ (GitHub Pages, branch `main`, raiz do projeto).

**Catálogo nesta primeira publicação:** intencionalmente vazio. Nenhum produto, preço, link ou imagem é exibido sem informações verificadas e autorização de uso. A página funciona como apresentação institucional da curadoria, com a arquitetura multiloja pronta para receber produtos.

## Como abrir/executar localmente

Não há build: os arquivos são servidos como estão.

```bash
cd PrateleiraB
python3 -m http.server 8000
```

Abra `http://localhost:8000`. Também é possível abrir `index.html` diretamente, mas o servidor local evita restrições de carregamento do navegador. Para publicar, envie os arquivos como estão para hospedagem estática — o projeto usa GitHub Pages diretamente da branch `main`, na raiz, sem build (o arquivo `.nojekyll` está incluído).

## Publicação (GitHub Pages)

- URL pública: **https://prateleirab.github.io/PrateleiraB/**
- Origem: branch `main`, raiz do repositório.
- Todos os caminhos de CSS, JS, imagens e integrações são relativos, então funcionam no subdiretório `/PrateleiraB/`.
- URL canônica e `og:url` em `index.html` apontam para a URL pública acima.
- O site não faz chamadas de API nem usa credenciais.

## Estrutura de arquivos

| Arquivo | Papel |
|---|---|
| `index.html` | Estrutura semântica: cabeçalho, hero, catálogo (busca, filtros, grade), seção "Como funciona", rodapé e scripts. |
| `styles.css` | Sistema visual completo: tokens de cor/tipografia, componentes, estados de foco e breakpoints. |
| `products.js` | Dados do catálogo (`PRODUCTS`) e categorias sugeridas (`CATEGORIES`). |
| `catalog.js` | Núcleo independente de lojas: normalização, validação flexível, ordenação, busca e filtros. Expõe `PrateleiraB.Catalog`. |
| `integrations/registry.js` | Registro de integrações e fallback genérico. Expõe `PrateleiraB.registry` e `PrateleiraB.registerStore`. |
| `integrations/generic.js` | Integração genérica para ofertas manuais de qualquer loja. |
| `integrations/mercado-livre.js` | Integração Mercado Livre apenas com regras locais de identificação/formatação (sem API, sem requisições). |
| `integrations/README.md` | Contrato detalhado e guia para adicionar novas lojas (ex.: modelo para Amazon). |
| `script.js` | Interface: renderização dos cards, busca, filtros, contador, estados vazios/erro e eventos. |
| `assets/` | `favicon.svg` e futuras imagens locais de produtos devidamente autorizadas. |
| `.nojekyll` | Impede processamento Jekyll no GitHub Pages, servindo os arquivos estáticos como estão. |
| `tests/run_tests.py` | Suíte automatizada (unidade + interface + responsividade) via ChromeDriver. |
| `tests/fixtures/harness.html` | Página mínima usada pelos testes para simular catálogos e integrações. |

## Arquitetura em camadas

1. **Dados (`products.js`)**: cada produto usa um formato central independente de loja. Campos específicos de uma loja ficam concentrados na integração correspondente.
2. **Integrações (`integrations/`)**: cada loja é um módulo isolado que se registra no `registry`. Ele pode sobrescrever identificação, formatação de dados, regra de link de afiliado, disponibilidade de preço, origem de imagens, regras de atualização e regras da plataforma.
3. **Catálogo (`catalog.js`)**: monta o catálogo normalizado, valida o essencial, delega o resto às integrações e oferece busca/filtros puros.
4. **Interface (`script.js` + `index.html` + `styles.css`)**: consome apenas o catálogo normalizado — não conhece detalhes de Mercado Livre, Amazon ou qualquer outra loja.

Fluxo de carregamento dos scripts (ordem importa apenas para registro):

```html
<script src="integrations/registry.js"></script>
<script src="integrations/generic.js"></script>
<script src="integrations/mercado-livre.js"></script>
<script src="catalog.js"></script>
<script src="products.js" onerror="window.__productsLoadFailed = true"></script>
<script src="script.js"></script>
```

## Formato central do produto

Apenas `id` e `name` são obrigatórios. Todos os demais campos podem faltar sem descartar o produto: a interface se adapta (por exemplo, "Consultar na loja" quando não há preço, imagem substituta quando não há imagem e botão desabilitado quando não há link válido).

| Campo | Obrigatório | Tipo / observação |
|---|---|---|
| `id` | Sim | Identificador interno único (comparação ignora maiúsculas/minúsculas; espaços nas pontas são removidos). Duplicatas são ocultadas. |
| `name` | Sim | Nome exibido no card e usado como `alt` padrão da imagem. Espaços extras são colapsados. |
| `description` | Não | Descrição curta; exibida quando presente. |
| `category` | Não | Categoria. Se corresponder a `CATEGORIES` (sem diferenciar acentos/maiúsculas), usa a grafia oficial; se não corresponder, é aceita como categoria extra; se ausente, o produto aparece em "Todos" com o rótulo "Seleção". |
| `image` | Não | Caminho local (`assets/...`) ou URL `http://`/`https://`. Esquemas como `javascript:`/`data:` são ignorados com aviso no console. |
| `imageWidth` / `imageHeight` | Não | Inteiros positivos em px; usados nos atributos `width`/`height` para reservar espaço. |
| `imageAlt` | Não | Texto alternativo da imagem (padrão: `name`). |
| `price` | Não | Texto (`"R$ 149,00"`) ou número (`149.9`). Números são formatados com `Intl.NumberFormat("pt-BR")` na moeda informada. |
| `oldPrice` | Não | Preço anterior (texto ou número). Exibido riscado apenas quando há `price`. |
| `currency` | Não | Código de 3 letras para preço numérico (padrão `BRL`). |
| `store` | Não | ID da integração (ex.: `"mercado-livre"`, `"generic"`). Se ausente, tenta detectar pela URL via `matchesUrl`; sem correspondência, usa `generic`. |
| `storeProductId` | Não | Identificador do produto na loja. A integração pode preencher/ajustar. |
| `affiliateUrl` | Não | Link de afiliado `http://` ou `https://`. O campo legado `link` continua aceito. Links inválidos são ignorados (botão "Oferta indisponível") e geram aviso no console. |
| `extra` | Não | Informações adicionais: texto ou lista de textos (até 6 itens exibidos como etiquetas). |
| `updatedAt` | Não | Data de atualização em formato ISO (`"2026-12-30"`). Exibida como "Atualizado em dd/mm/aaaa". Datas inválidas são ignoradas. |
| `tag` | Não | Selo curto sobre a imagem (ex.: `"Achado em destaque"`). |
| `featured` | Não | `true` coloca o produto primeiro, preservando a ordem original dentro de cada grupo. |

Campos extras não são usados pela interface; dados específicos de loja devem ser tratados dentro da integração.

### Regras de validação

- `PRODUCTS` e `CATEGORIES` precisam existir e ser arrays; caso contrário a página mostra erro de carregamento.
- São considerados inválidos apenas: item que não é objeto, ausência de `id` ou `name` válidos (string não vazia) e `id` duplicado. Itens inválidos não interrompem os válidos; o motivo é registrado no console e a página exibe aviso com a quantidade.
- `CATEGORIES` aceita strings não vazias; espaços são normalizados, `"Todos"` é reservado e duplicatas normalizadas são ignoradas. Categorias sem produtos não geram filtro.
- A ordem dos filtros é: `Todos`, categorias de `CATEGORIES` com produtos, depois categorias extras encontradas nos produtos.
- Todos os textos são inseridos com `textContent`/APIs de DOM, sem interpretar HTML.
- Links só são aceitos com protocolo `http:` ou `https:`; o botão usa `target="_blank"` e `rel="noopener noreferrer sponsored"`.
- Imagens aceitam caminho relativo ou URL `http(s)`; protocolo-relativo (`//host/...`) é rejeitado.

## Sistema multiloja

Cada integração é opcional e isolada. O contrato completo está em [`integrations/README.md`](integrations/README.md). Resumo:

- `id`, `name`, `accent` — identidade exibida no selo da loja.
- `matchesUrl(url)` — reconhece URLs da loja quando o produto não informa `store`.
- `normalizeProduct(raw, helpers)` — ajusta/formata dados específicos antes da normalização central.
- `buildAffiliateUrl(product, helpers)` — regra de link de afiliado (pode preservar, validar ou montar o link).
- `formatPrice(price, product, helpers)` — formatação de preço própria, se necessária.
- `supportsPrice` — `false` oculta o preço formatado (a interface mostra "Consultar na loja").
- `refreshPolicy`, `imageSources`, `platformRules` — documentam regras de atualização, origem de imagens e regras da plataforma.

Garantias de isolamento:

- Se um arquivo de integração não for carregado, os produtos daquela loja continuam aparecendo com apresentação genérica (ID convertido em nome, validação padrão de link) e um aviso é registrado no console.
- Se um método da integração lançar erro, o catálogo usa o comportamento genérico apenas naquele ponto e mantém o produto e as demais lojas funcionando.
- Registros inválidos ou duplicados são ignorados com aviso, sem interromper o carregamento.
- Nenhuma integração faz requisições de rede, usa credenciais ou depende de API externa nesta etapa.

Integrações incluídas:

- **`generic`** — ofertas manuais de qualquer loja; base do fallback.
- **`mercado-livre`** — reconhece `meli.la`, `mercadolivre.com.br`, `mercadolivre.com` e `mercadolibre.com`; extrai `MLB...` do link quando presente; preserva o link de afiliado sem reescrita. Não consulta API.

**Amazon e outras lojas** ainda não estão implementadas. A arquitetura está pronta para recebê-las: basta criar `integrations/amazon.js`, registrá-lo e incluir a tag `<script>` no `index.html` (modelo em `integrations/README.md`). Não há credenciais, permissões ou endpoints inventados.

## Interface do site

- **Catálogo e cards**: imagem com selo opcional, categoria, selo da loja com cor de destaque, título, descrição, informações adicionais, data de atualização, preço/preço anterior, botão "Ver oferta ↗" (ou "Oferta indisponível" quando não há link válido).
- **Busca**: campo `type="search"` com `label` acessível; busca sem diferenciar acentos/maiúsculas em nome, descrição, categoria, nome da loja, identificador na loja e informações adicionais; suporta vários termos (todos precisam aparecer).
- **Filtros**: chips de categoria (com `aria-pressed` e `aria-controls`) e seletor de loja que aparece automaticamente quando há mais de uma loja no catálogo, com contagem por loja. Os filtros se combinam com a busca.
- **Contador**: `00 ITENS`, `01 ITEM`, `02 ITENS` etc., refletindo os cards visíveis.
- **Estados**: catálogo vazio, busca/filtros sem resultado (com botão "Limpar filtros"), produtos inválidos com aviso, erro de carregamento e `<noscript>`. Filtros e toolbar ficam ocultos quando não há produtos válidos.
- **Divulgação**: rodapé e seção "Como funciona" deixam explícito que alguns links podem gerar comissão sem custo adicional e que preços/disponibilidade podem mudar na loja.

## Identidade visual

Sistema "editorial de curadoria", pensado para destacar produtos e não parecer um marketplace:

- **Paleta**: papel quente `#f6f2ea` (fundo), papel profundo `#ece5d8`, superfície `#fffdf9`, tinta `#181715` (texto/ações), texto secundário `#625c52` e terracota `#bf431c` como cor de marca/acento. A cor de destaque de cada loja aparece apenas no ponto do selo, sem competir com o produto.
- **Tipografia**: `Instrument Serif` para títulos, marca e números editoriais (dá caráter de curadoria); `DM Sans` para interface, preços e corpo (legibilidade). Fontes com `display=swap` e fallbacks locais.
- **Logo**: quadrado de tinta com "B." em serifa e ponto terracota; favicon SVG correspondente.
- **Hero**: tipografia grande com itálico terracota, dois CTAs e composição gráfica de "prateleira" em CSS puro (sem imagens decorativas externas).
- **Cards**: superfície clara, borda fina, cantos arredondados, imagem protagonista em fundo neutro, hierarquia clara (loja/categoria → nome → descrição → preço → ação). Hover eleva o card suavemente.
- **Seção "Como funciona"**: painel escuro de contraste com três passos e disclosure de comissão.
- **Responsividade**: grade de 3 colunas → 2 colunas (≤980px) → 1 coluna (≤640px); hero em coluna única e arte decorativa oculta em telas menores; menu simplificado no mobile.

Contrastes verificados: texto principal e secundário ≥ 4,5:1 sobre os fundos claros; foco visível `#1f5f99` sobre claro e `#f4c95d` sobre escuro.

## Acessibilidade, SEO, desempenho e segurança

- **Acessibilidade**: `lang="pt-BR"`, skip link, landmarks (`header`, `main`, `nav`, `footer`), um `h1` e hierarquia de títulos, `label`s (inclusive `sr-only`), `aria-label` em links de oferta, `aria-live` no contador/grade, `aria-pressed` nos filtros, foco visível, alvos de toque ≥ 38–44px, `prefers-reduced-motion` respeitado.
- **SEO**: título e `meta description` descritivos, `meta robots`, Open Graph/Twitter básicos, favicon, HTML semântico, URL canônica e `og:url` apontando para `https://prateleirab.github.io/PrateleiraB/`.
- **Desempenho**: zero dependências de framework; CSS/JS pequenos; primeira imagem `loading="eager"` + `fetchpriority="high"`, demais `loading="lazy"`; `decoding="async"`; dimensões e `aspect-ratio` reservam espaço; apenas as fontes do Google Fonts são requisições externas.
- **Segurança**: renderização via DOM/`textContent` (sem `innerHTML` com dados), validação de protocolo de links e imagens, `rel="noopener noreferrer sponsored"`, nenhuma credencial ou chamada de API.

## Testes

Requer `chromium` + `chromedriver` (variáveis opcionais `CHROME_BINARY` e `CHROMEDRIVER`). O script sobe servidor HTTP próprio e ChromeDriver headless.

```bash
python3 tests/run_tests.py
```

Cobertura atual (69 verificações de topo, sendo uma delas um bloco com dezenas de asserções unitárias): produto mínimo, campos opcionais, preços texto/número/moeda, adapter customizado, detecção por URL, prioridade de loja explícita, erro em integração, integração ausente, fallback genérico, extração de ID Mercado Livre, bloqueio de `javascript:`/`ftp:`/`data:`/protocol-relative, categorias/ordenação/destaque, extras/datas, `supportsPrice`, busca sem acento/multi-termo, filtros combinados, página pública com catálogo vazio e estado institucional, URL canônica, UI real (cards, busca, filtros, contador, estados vazios/erro, multi-loja, filtro de loja, limpar filtros, imagens eager/lazy, link seguro), acessibilidade básica, responsividade (1440/800/390, sem overflow horizontal) e ausência de erros JavaScript.

## Checklist para cadastrar produtos e publicar

- [ ] Cadastrar somente ofertas com informações verificadas e autorização de uso de imagem; nunca usar dados, preços, avaliações ou links fictícios.
- [ ] Usar links de afiliado reais e definitivos em `affiliateUrl` (sem placeholders).
- [ ] Revisar se `store` de cada produto corresponde a uma integração carregada em `integrations/` e incluída em `index.html`.
- [ ] Para imagem local, salvar em `assets/` com nome descritivo, informar `imageWidth`/`imageHeight` e confirmar a autorização de uso.
- [ ] Rodar `python3 tests/run_tests.py` e conferir visualmente em 390px, 800px e 1440px.
- [ ] Confirmar que o texto de divulgação de comissão segue adequado às regras dos programas de afiliados utilizados.
- [ ] Se o domínio de publicação mudar, atualizar `canonical` e `og:url` em `index.html` e este README.

## Pendências e decisões conhecidas

- O catálogo público está vazio por decisão editorial: nenhum produto atende ainda aos critérios de informações verificadas e imagem autorizada. O produto e a imagem da versão anterior foram removidos do projeto publicado e preservados apenas no backup local.
- Não há atualização automática de preços/estoque nem integração com APIs de lojas — por decisão de escopo e para não inventar credenciais/permissões.
- A integração Mercado Livre cobre identificação e formatação locais; recursos de API (que exigiriam credenciais) não foram implementados.
- Amazon e demais lojas ficam como pontos de extensão documentados, sem código de integração externa.
- `updatedAt` deve ser preenchido apenas quando o preço/oferta for efetivamente revisado.

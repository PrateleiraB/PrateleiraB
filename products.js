/*
  Prateleira B — catálogo de produtos.

  O catálogo é intencionalmente vazio nesta primeira publicação: nenhum
  produto, preço, link ou imagem será exibido sem informações verificadas
  e autorização de uso. Cadastre ofertas abaixo quando estiverem prontas.

  Formato central independente de loja (todos os campos são opcionais,
  exceto "id" e "name"):
    id ............. identificador interno único (obrigatório)
    name ........... nome exibido (obrigatório)
    description .... descrição curta
    category ....... categoria; ideal corresponder a CATEGORIES
    image .......... caminho local (assets/...) ou URL http(s) autorizada
    imageWidth ..... largura intrínseca em px (opcional)
    imageHeight .... altura intrínseca em px (opcional)
    imageAlt ....... texto alternativo (padrão: name)
    price .......... texto ("R$ 149,00") ou número (149) formatado em pt-BR
    oldPrice ....... preço anterior, quando disponível
    currency ....... moeda para preço numérico (padrão: BRL)
    store .......... id da integração em integrations/ (ex.: "mercado-livre")
    storeProductId . identificador do produto na loja
    affiliateUrl ... link de afiliado http(s); "link" ainda é aceito por compatibilidade
    extra .......... informações adicionais (texto ou lista de textos)
    updatedAt ...... data de atualização (ISO, ex.: "2026-12-30")
    tag ............ selo curto exibido sobre a imagem
    featured ....... true coloca o produto primeiro no catálogo

  Exemplo de cadastro (mantido apenas como comentário nesta publicação):
  {
    id: "identificador-interno",
    name: "Nome do produto",
    description: "Descrição curta e verificada.",
    category: "Tecnologia",
    image: "assets/nome-da-imagem-autorizada.jpg",
    price: "R$ 000,00",
    store: "mercado-livre",
    storeProductId: "MLB0000000000",
    affiliateUrl: "https://link-de-afiliado-real",
    updatedAt: "2026-12-30"
  }

  Campos ausentes não invalidam o produto: a interface se adapta (por exemplo,
  exibe "Consultar na loja" ou desabilita o botão quando não há link válido).
  Apenas itens sem id/name, com id duplicado ou que não sejam objetos são
  ocultados, com aviso no console.
*/
const PRODUCTS = [];

const CATEGORIES = ["Todos", "Tecnologia", "Casa", "Beleza", "Outros"];

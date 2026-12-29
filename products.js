/*
  COMO ADICIONAR OU EDITAR PRODUTOS:
  1. Duplique um objeto abaixo, separado por vírgula.
  2. Altere nome, categoria, preço, descrição, imagem e link.
  3. Para imagem, use um caminho como "assets/meu-produto.jpg"
     ou uma URL pública https://...
  4. Cole seu link de afiliado no campo "link".
  Não deixe o link de exemplo: substitua pelo link real antes de publicar.
*/
const PRODUCTS = [
  {
    id: "soundcore-p20i",
    name: "Soundcore P20i",
    category: "Tecnologia",
    price: "R$ 149,00",
    oldPrice: "",
    description: "Fone Bluetooth compacto com estojo de carregamento.",
    image: "https://cdn.shopify.com/s/files/1/0515/5553/2976/files/5181ILcyQJL._AC_SX679_1534x.jpg?v=1749788195",
    tag: "ACHADO EM DESTAQUE",
    link: "https://meli.la/1nJmkLL",
    featured: true
  }
];

const CATEGORIES = ["Todos", "Tecnologia", "Casa", "Beleza", "Outros"];

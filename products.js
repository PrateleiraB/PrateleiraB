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
    image: "assets/soundcore-p20i.jpg",
    tag: "ACHADO EM DESTAQUE",
    link: "COLE_AQUI_SEU_LINK_DE_AFILIADO",
    featured: true
  }
];

const CATEGORIES = ["Todos", "Tecnologia", "Casa", "Beleza", "Outros"];

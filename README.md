# Prateleira B — página de ofertas

Página estática, responsiva e gratuita, preparada para GitHub Pages.

## Arquivos
- `index.html`: estrutura da página.
- `styles.css`: identidade visual navy & white.
- `products.js`: catálogo de produtos (edite este arquivo para adicionar ofertas).
- `script.js`: filtros e renderização.
- `assets/`: coloque aqui as imagens dos produtos.

## Antes de publicar
1. Abra `products.js`.
2. No produto Soundcore P20i, substitua `COLE_AQUI_SEU_LINK_DE_AFILIADO` pelo link real.
3. Adicione a imagem do produto em `assets/soundcore-p20i.jpg` (ou altere o caminho no catálogo).
4. Revise o preço. Ele é apenas um valor inicial de demonstração e pode mudar.

## Adicionar outro produto
Duplique o objeto dentro de `PRODUCTS` em `products.js`, respeitando as vírgulas. Preencha:
- `id`: identificador único.
- `name`: nome do produto.
- `category`: Tecnologia, Casa, Beleza ou Outros.
- `price`: preço exibido.
- `oldPrice`: preço anterior (opcional).
- `description`: descrição curta.
- `image`: caminho ou URL da imagem.
- `tag`: selo opcional.
- `link`: URL real da oferta.
- `featured`: campo reservado para futuras melhorias.

## Publicar grátis no GitHub Pages
1. Crie uma conta em https://github.com/ se ainda não tiver.
2. Crie um repositório público chamado `prateleira-b`.
3. Envie os arquivos desta pasta para a raiz do repositório.
4. Abra Settings → Pages.
5. Em Build and deployment, selecione Deploy from a branch.
6. Escolha `main` e `/ (root)`, depois Save.
7. Aguarde a publicação. O endereço normalmente será `https://SEU-USUARIO.github.io/prateleira-b/`.

O endereço final depende do seu nome de usuário do GitHub. Não compartilhe o link antes de confirmar que a página publicou.

## Observações
- Não há banco de dados nem painel administrativo nesta primeira versão.
- A página não coleta dados pessoais.
- Use imagens próprias ou imagens cuja utilização seja permitida.
- Informe claramente quando links forem afiliados.
- O preço deve ser conferido e atualizado antes de cada divulgação.

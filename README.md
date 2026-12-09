# 📚 Diário de Leitura (PWA)

Aplicativo web **mobile-first** e instalável (**Progressive Web App**) desenvolvido para registrar sessões diárias de leitura, acompanhar o progresso de livros e visualizar métricas mensais de desempenho diretamente no smartphone (iOS/Android) ou navegador.

🔗 **Acesse o aplicativo online:** [Clique aqui para abrir](https://krystophersouza.github.io/diario-de-leitura/)

---

## ✨ Funcionalidades

- **Estante.** Cadastre livros com título, autor e total de páginas. Busque por título ou autor e acompanhe os livros que quer ler, está lendo ou já concluiu.
- **Capas.** Escolha uma capa da Open Library ou use uma imagem do aparelho. A capa aparece na estante, em **Lendo agora** e no histórico. Livros sem imagem aparecem com a cor escolhida e a inicial do título.
- **Registro de leitura.** Informe quantas páginas leu ou em qual página parou. O app calcula o avanço e atualiza o progresso do livro. Cada sessão aceita uma anotação opcional e pode ser editada no histórico.
- **Resumo mensal.** Defina uma meta de páginas e acompanhe o total lido, a média diária, a sequência de dias de leitura e o gráfico de atividade do mês.
- **Conta e backup.** Cada conta tem um diário salvo no navegador. O login permanece ativo até você sair. Em **Backup dos dados**, você pode exportar e importar o diário em formato JSON.
- **Leitura offline.** Após o primeiro carregamento, você pode consultar a estante e registrar sessões sem internet. Imagens escolhidas no aparelho ficam disponíveis offline. A busca de capas e o primeiro carregamento das imagens da Open Library precisam de conexão.

## 🖼️ Como colocar a capa de um livro

1. Abra **Livros** e toque em **+ Livro**. Para um livro que já está na estante, toque em **Editar**.
2. Confira o título e o autor e toque em **Buscar capa pelo título**. O app consulta a Open Library e mostra as miniaturas encontradas.
3. Toque na capa que corresponde ao seu exemplar, confira a prévia e toque em **Salvar**.

Se a sua edição não aparecer, abra **Outras formas de encontrar a capa** e escolha uma opção.

- **Abrir Google Imagens** abre uma busca pelo título e autor em outra aba. Salve a imagem desejada no aparelho, volte ao app e toque em **Escolher imagem**.
- **Escolher imagem** também permite usar uma foto que você tirou da capa do seu próprio exemplar.

Confira a prévia e toque em **Salvar**. Para voltar à capa colorida, abra **Editar**, toque em **Remover capa** e salve a alteração.

---

## 🛠️ Tecnologias Utilizadas

- **HTML5** (estrutura semântica e meta tags PWA para iOS)
- **CSS3** (layout responsivo mobile-first com Flexbox/Grid)
- **JavaScript (ES6+)** (manipulação do DOM, lógica de métricas e persistência com `LocalStorage`)
- **Service Worker & Web Manifest** (cache e suporte offline)

---

## 📱 Como instalar no iPhone (iOS)

1. Abra o link do projeto no navegador **Safari**.
2. Toque no ícone de **Compartilhar** (quadrado com seta para cima na barra inferior).
3. Selecione a opção **Adicionar à Tela de Início**.

## ⭐ Experiência de leitura

No **Resumo**, o cartão **Experiência de leitura** mostra seu nível, o XP acumulado e quanto falta para a próxima recompensa. Você começa no nível 1, ganha **10 XP a cada 5 páginas** e sobe um nível a cada **100 XP**. As páginas podem vir de livros e sessões diferentes.

Use o seletor de mês do Resumo para consultar o XP de cada mês. Se você ler 3 páginas no fim de janeiro e mais 2 em fevereiro, os 10 XP entram em fevereiro. O nível continua acumulando na virada do mês. Leituras antigas também contam, e corrigir ou excluir um registro recalcula o saldo.

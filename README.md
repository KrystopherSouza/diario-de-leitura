# 📚 Diário de Leitura (PWA)

Aplicativo web **mobile-first** e instalável (**Progressive Web App**) desenvolvido para registrar sessões diárias de leitura, acompanhar o progresso de livros e visualizar métricas mensais de desempenho diretamente no smartphone (iOS/Android) ou navegador.

🔗 **Acesse o aplicativo online:** [Clique aqui para abrir](https://krystophersouza.github.io/diario-de-leitura/)

---

## ✨ Funcionalidades

- **Gestão de Acervo:** Cadastro de livros com título, autor, total de páginas e status (*Lendo*, *Concluído*, *Quero Ler*), com cálculo automático da barra de progresso.
- **Registro Diário:** Lançamento rápido de páginas lidas por data e livro, mantendo um histórico cronológico editável.
- **Dashboard e Gráfico Mensal:** Visualização comparativa dos dias com maior e menor volume de leitura no mês, total de páginas lidas e média diária.
- **Funcionamento Offline (PWA):** Armazenamento local via `LocalStorage` e suporte a instalação na tela inicial do iPhone (Safari) como um aplicativo nativo.
- **Autenticação de Usuários:** Tela de login e cadastro com validação de campos obrigatórios e formatação de e-mail/senha.
- **Controle de Sessão:** Persistência de login (ex.: via LocalStorage / Session / Token JWT) e opção de logout seguro.
- **Proteção de Rotas:** Restrição de acesso às telas internas do aplicativo apenas para usuários autenticados.
- **Feedback Visual:** Mensagens de erro claras para credenciais inválidas ou falhas no preenchimento.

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
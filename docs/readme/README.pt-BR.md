[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | **Português** | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | [Tiếng Việt](./README.vi-VN.md)

# Snap3D

Uma ferramenta leve e pronta para uso de modelagem 3D e composição de cenas. Arraste assets básicos, ajuste parâmetros e monte modelos e cenas 3D em minutos; depois exporte em formatos padrão.

## Demonstração ao vivo

[https://www.snap3d.top](https://www.snap3d.top)

## Visão geral da interface

### Tipos de projeto

- **Cena geral** (m): produtos, instalações, conceito
- **Vitrine de eletrodomésticos** (cm): detalhes de produto, imagens principais de e-commerce
- **Layout de espaços** (m): espaços residenciais e comerciais
- **Peças industriais** (mm): fixadores, engrenagens, rolamentos

Ao criar um projeto, você escolhe um tipo; o editor inicializa a unidade, câmera padrão, materiais e ambientes disponíveis, categorias de assets e limites de cena (nós, triângulos, luzes com sombra) para esse tipo.

### Layout do editor

![Layout do editor Snap3D](../images/pt-BR/editor-layout.png)

O editor é um espaço de trabalho de página única: barra de projeto e ações no topo, biblioteca de assets à esquerda, canvas 3D com barra de ferramentas de visualização no centro, painel de hierarquia e inspetor à direita e barra de status na parte inferior. Os divisores entre Hierarquia e Inspetor, e entre o canvas e o painel, são arrastáveis.

### Descrição das áreas

- **Barra superior** (topo): nome do projeto e voltar à esquerda; status de salvamento ao centro; desfazer / refazer, histórico de versões, salvar, publicar / compartilhar, menu de exportação e avatar da conta à direita.
- **Biblioteca de assets** (esquerda): painel de uma coluna com abas Geometria, Assets, Materiais e Cena, além de busca compartilhada; clique ou arraste para adicionar objetos; abre em Materiais por padrão.
- **Canvas 3D** (centro): navegação, seleção, prévia do ponto de soltura e alças de transformação simples / múltipla; botão para recolher o painel direito no topo à direita.
- **Barra de ferramentas de visualização** (topo do canvas): mover / rotacionar / escalar, espaço mundo / local, ímã, grade, focar seleção e botões de alinhar, distribuir e agrupar / desagrupar.
- **Painel direito** (direita): hierarquia à esquerda e inspetor à direita, ambos recolhíveis; a hierarquia gerencia relações pai-filho, visibilidade e bloqueio, e o inspetor edita transformações, parâmetros de geometria, materiais, luzes, câmeras e ambiente.
- **Barra de status** (rodapé): usuário atual à esquerda, copyright ao centro, contagem de objetos / triângulos, rev do projeto e ajuda de atalhos à direita.

## Edição de objetos

### Alinhar

![Exemplo de alinhamento](../images/pt-BR/align.png)

Com dois ou mais nós raiz desbloqueados selecionados, use os botões de alinhamento da barra de ferramentas para levar uma borda de cada item ao mesmo lado dos limites da seleção: esquerda / direita em X, baixo / cima em Y, trás / frente em Z.

### Distribuir

![Exemplo de distribuição](../images/pt-BR/distribute.png)

Com três ou mais itens selecionados, use «Espaçamento horizontal» (X) ou «Espaçamento vertical» (Y): os itens são ordenados pelo centro atual, os centros do primeiro e do último ficam fixos e os intermediários são inseridos uniformemente para igualar o espaçamento.

## Pré-visualizações de projetos

Publicar / compartilhar cria um snapshot imutável que pode ser visto no navegador via link, sem login.

- **Bicicleta**: [Abrir pré-visualização](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Ventilador**: [Abrir pré-visualização](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Primeiros passos

Requer Node.js ≥ 22.23.4 e pnpm 12.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## Scripts

```bash
pnpm dev           # Inicia os três aplicativos em paralelo
pnpm build         # Compila todo o workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Testes unitários
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Banco de dados e Storage:

```bash
pnpm db:bootstrap  # Migração + seed + Storage (idempotente)
pnpm db:generate   # Gera migrações a partir do schema
pnpm db:migrate    # Executa migrações + RLS / guards
pnpm db:seed       # Papéis (incluindo usuários comuns), super admin e dados de negócio (3 tipos / 16 materiais / 5 ambientes / 36 assets)
pnpm db:storage    # Cria os buckets covers / thumbnails / textures e verifica leitura/escrita
pnpm db:backup     # Backup com pg_dump e ensaio de restauração em um banco temporário
pnpm db:reset      # Redefine os schemas public / drizzle (somente desenvolvimento)
```

## Contato

- E-mail: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## Licença

Publicado sob a licença [GNU AGPL v3](LICENSE).
&copy; [whoitao](https://whoitao.top)

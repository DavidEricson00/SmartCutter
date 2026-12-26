<p align="center">
  <img src="assets/icon.svg" alt="Smart Cutter" width="96" height="96" />
</p>

<h1 align="center">Smart Cutter</h1>

<p align="center">
  Aplicativo desktop rápido, offline e sem perda de qualidade para recortar e exportar imagens já editadas.
</p>

<p align="center">
  <em>Feito para o passo final do fluxo: abrir, recortar e exportar em segundos — sem alterar o arquivo original.</em>
</p>

---

<!-- [TODO: capturar e adicionar o screenshot principal do app em assets/screenshots/main-dark.png] -->
<p align="center">
  <img src="assets/screenshots/main-dark.png" alt="Interface principal do Smart Cutter (tema escuro)" width="820" />
</p>

## Por que Smart Cutter?

Editores completos são ótimos para desenhar e tratar imagens, mas lentos quando você só precisa recortar várias áreas, fatiar uma sprite sheet, remover bordas transparentes ou repetir o mesmo corte em um lote de imagens.

O **Smart Cutter** foca exclusivamente em **recortar e exportar**:

- **Original intacto:** o arquivo de origem nunca é sobrescrito; arquivos existentes na pasta de destino recebem sufixo automático (`_001`, `_002`...).
- **Processamento em Rust:** o canvas serve apenas para visualização; todo recorte, rotação em 90°, espelhamento e exportação é calculado em Rust diretamente sobre o arquivo original.
- **Offline e leve:** construído com Tauri 2, React, TypeScript e Rust.

## Recursos

### Recorte e áreas
- **Seleção retangular precisa:** alças nos cantos e lados (`Shift` mantém proporção, `Alt`/`Ctrl` redimensiona pelo centro, `Espaço` reposiciona durante o desenho, setas movem 1 px ou 10 px com `Shift`), além de campos numéricos arrastáveis para `X`, `Y`, largura e altura.
- **Múltiplos recortes numerados (`+ Área`):** marque várias áreas na mesma imagem, navegue pelo carrossel de prévia na janela de exportação e exporte todas de uma vez.
- **Áreas salvas e JSON:** salve conjuntos de áreas na biblioteca interna (`Editar > Áreas salvas`) ou em arquivo JSON. Ao aplicar em imagens de tamanho diferente, escolha entre manter pixels ou escalar proporcionalmente (inclusive em lote).
- **Manter área e lote:** abra várias imagens, reordene miniaturas, mantenha a seleção fixa ao trocar de imagem e exporte todas de uma vez respeitando a rotação e o espelhamento de cada uma.
- **Desfazer e refazer (`Ctrl+Z` / `Ctrl+Y`):** histórico para criação, movimentação, adição e exclusão de áreas.

### Ferramentas especializadas
- **Grade de Sprites (`G`):** divida por tamanho de célula ou colunas/linhas, com margem, espaçamento, deslocamento (`DX`/`DY`), prévia da grade, aviso de divisão não exata, opção de ignorar células vazias (com contagem real antes de exportar) e saída em subpasta.
- **Menor Área (`T`):** encontra automaticamente os limites visíveis da imagem com limiar de opacidade, margem opcional e exportação opcional de JSON com as posições.

### Agilidade e visualização
- **Entrada flexível:** arrastar e soltar vários arquivos, abrir pelo diálogo (`Ctrl+O`), colar imagem da área de transferência (`Ctrl+V`) e **Abrir com Smart Cutter** pelo menu do sistema.
- **Saída rápida:** exportar com prévia (`Ctrl+E`), exportação rápida (`Ctrl+Shift+E`), repetir último corte (`Ctrl+R`) e copiar o recorte selecionado para a área de transferência (`Ctrl+C`).
- **Formatos suportados:**
  - **Entrada:** PNG, JPEG, WebP, BMP, TIFF, GIF (primeiro quadro) e ICO, com correção automática de orientação EXIF.
  - **Saída:** PNG (sem perdas), WebP (sem perdas) e JPEG (com controle de qualidade e aviso).
- **Padrão de nomes:** combine texto livre com `{name}`, `{index}`, `{row}`, `{col}`, `{width}` e `{height}` (lotes com vários arquivos sempre recebem índice).
- **Visualização e Preferências (`Ctrl+,`):** temas Claro, Escuro e Sistema; idiomas Português (Brasil), English e Sistema; fundo de transparência configurável; tamanho da interface ajustável (85%–135%); divisórias arrastáveis; modo pixel art (`Exibir > Modo pixel art`); e consulta de atalhos em `Ajuda > Atalhos` (`F1`).

<!-- [TODO: capturar e adicionar screenshots adicionais em assets/screenshots/] -->
<!--
<p align="center">
  <img src="assets/screenshots/main-light.png" alt="Tema claro" width="48%" />
  <img src="assets/screenshots/export-carousel.png" alt="Janela de exportação com carrossel" width="48%" />
</p>
-->

## Download e instalação

Baixe o instalador para o seu sistema na página de Releases:

- [TODO: adicionar link direto para a página de Releases do repositório no GitHub]
- **Linux:** `.AppImage` e `.deb`
- **Windows:** instalador `.exe` (NSIS) e `.msi` *(sem assinatura digital, o Windows SmartScreen pode exibir um alerta)*

> **Status:** versão `0.1.0` em desenvolvimento. [TODO: atualizar versão e compatibilidade testada após validar os instaladores no Linux e no Windows]

## Como executar a partir do código-fonte

### Pré-requisitos
- **Node.js** 22+ e `npm`
- **Rust** (toolchain estável via `rustup`)
- **Linux (Debian/Ubuntu):**
  ```bash
  sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
  ```
- **Windows:** Microsoft C++ Build Tools e WebView2 (pré-instalado no Windows 10/11).

### Desenvolvimento e testes
```bash
git clone [TODO: URL do repositório GitHub]
cd SmartCutter
npm install

# Rodar o app em desenvolvimento
npm run tauri dev

# Rodar os testes do frontend (Vitest)
npm test

# Rodar os testes do núcleo Rust
cd src-tauri && cargo test

# Gerar instaladores localmente
npm run tauri build
```

## Estrutura do projeto

```text
SmartCutter/
├── assets/                 # Ícone vetorial e screenshots
├── src/                    # Interface (React + TypeScript + Konva + Zustand)
│   ├── canvas/             # Visualização, zoom, pan e seleção retangular
│   ├── components/         # Campos numéricos arrastáveis e Select tematizado
│   ├── i18n/               # Arquivos de tradução (pt-BR e en)
│   ├── panels/             # Menus, barras, miniaturas e modais
│   ├── store/              # Estado global, preferências e layout
│   └── tools/              # Matemática de retângulo e grade de sprites
├── src-tauri/              # Núcleo nativo (Rust + Tauri 2)
│   └── src/
│       ├── export/         # Recorte, formatos (PNG/WebP/JPEG) e nomes
│       ├── formats/        # Inspeção de arquivos e orientação EXIF
│       ├── sprite/         # Cálculo e exportação de sprite sheets
│       └── trim/           # Cálculo e exportação da menor área
└── .github/workflows/      # Build, testes e rascunho de release em tags v*
```

## Transparência sobre o uso de IA

Todo o código-fonte deste projeto foi escrito por IA (**Antigravity**).

Meu papel no projeto foi o de engenheiro e testador: defini as ideias iniciais, os requisitos e o escopo, escrevi e refinei os prompts, testei o aplicativo, identifiquei bugs, fiz revisões críticas e decidi o que entrava, o que era simplificado e o que era removido.

## Como contribuir

Este projeto é software livre: qualquer pessoa pode usar, modificar, adaptar, fazer fork e redistribuir como quiser — inclusive para fins comerciais — nos termos da licença MIT. Contribuições e forks são muito bem-vindos.

1. Faça um fork do repositório e crie uma branch para sua mudança (`git checkout -b fix/minha-correcao` ou `feat/minha-melhoria`).
2. Mantenha o foco do projeto: o Smart Cutter é uma ferramenta de recorte e exportação, não um editor de imagem.
3. Todo processamento de exportação deve permanecer em Rust a partir do arquivo original, sem sobrescrever arquivos existentes.
4. Rode os testes antes de abrir o Pull Request:
   ```bash
   npm test && npm run build && (cd src-tauri && cargo test)
   ```
5. Abra um Pull Request descrevendo o problema resolvido, como testar e anexando screenshots se houver mudanças visuais.

## Licença

Distribuído sob a licença **MIT**. Qualquer pessoa pode usar, copiar, modificar, mesclar, publicar, distribuir, sublicenciar e/ou vender cópias do software, mantendo o aviso de copyright e a licença. Veja o arquivo [LICENSE](LICENSE) para o texto completo.

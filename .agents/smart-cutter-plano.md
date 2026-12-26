# Smart Cutter — Plano do Projeto

## 1. Visão

Aplicativo desktop para recortar e exportar imagens já editadas em outro programa: rápido, visual, offline e sem perda de qualidade.

**Usos principais:** pixel art e sprites, artes prontas, fotos, prints e capturas.

**Plataformas:** Windows e Linux. macOS pode vir depois.

**Licença:** MIT (software livre).

### Princípios
1. O arquivo original nunca é alterado.
2. Nenhuma recompressão com perda sem o usuário escolher.
3. As ações comuns levam poucos cliques e têm atalho.
4. Toda alteração nas áreas de recorte pode ser desfeita.

### Fora do escopo
Edição de imagem: pintura, apagar pixels, remoção de fundo, camadas editáveis, filtros, ajustes de cor, detecção automática de sprites e seleções livres/orgânicas (elipse, laço, varinha, somar/subtrair, inverter, expandir, contrair e suavizar). O app é exclusivamente para recortar e exportar.

### Foco e prioridade
A edição já é feita em outros programas. O diferencial do Smart Cutter é a **rapidez para recortar e exportar**: áreas salvas, vários recortes, lote, sprite sheet, menor área, clipboard (`Ctrl+V` / `Ctrl+C`) e nomes automáticos.

## 2. Tecnologia

| Parte | Escolha | Motivo |
|---|---|---|
| App desktop | Tauri 2 | Instaladores pequenos para Windows e Linux |
| Interface | React + TypeScript + Vite | Produtividade e manutenção simples |
| Visualização | Konva (Canvas) | Zoom, rotação, espelhamento e áreas retangulares |
| Estado | Zustand | Simples, bom para histórico |
| Processamento | Rust (crates `image` e `arboard`) | Exporta direto dos pixels originais e integra clipboard |
| Testes | Vitest e `cargo test` | Interface e núcleo |

### Regra de arquitetura
O Canvas serve **só para visualizar**. Ele pode alterar cores de pixels semitransparentes. Por isso, a interface envia ao Rust apenas as instruções (retângulos, rotação, espelhamento), e o Rust aplica tudo sobre o arquivo original (inclusive na prévia de exportação e na cópia para a área de transferência).

```
Interface (TS)  →  receita de corte (JSON)  →  Núcleo (Rust)  →  arquivos / clipboard
```

No Linux, o Tauri usa o WebKitGTK.

## 3. Formatos

| Formato | Entrada | Saída | Status |
|---|---|---|---|
| PNG | sim | sim (padrão, sem perdas) | Implementado |
| WebP | sim | sim (sem perdas) | Implementado |
| JPEG | sim | sim (com qualidade e aviso) | Implementado |
| BMP, TIFF | sim | não | Implementado (entrada) |
| GIF | primeiro quadro | não | Implementado (entrada) |
| ICO | sim | não | Implementado (entrada) |

### Qualidade
- Se houver transparência, exportar em PNG ou WebP sem perdas.
- Orientação EXIF de fotos aplicada automaticamente ao abrir e exportar.
- Girar em 90°, 180° e 270° e espelhar horizontal/vertical não alteram pixels.

## 4. Recursos

### 4.1 Visualização
- Abrir por arrastar (um ou vários arquivos), diálogo (`Ctrl+O`), colar imagem (`Ctrl+V`) e "Abrir com Smart Cutter" pelo sistema.
- Várias imagens abertas ao mesmo tempo, com miniaturas reordenáveis e fechamento rápido (`Ctrl+W`).
- Zoom no ponto do mouse, ajustar à tela e 100%.
- Mover com `Espaço + arrastar`, clique do meio ou ferramenta Mover (`H`).
- Girar em 90° e espelhar horizontal/vertical.
- Modo pixel art (`Exibir > Modo pixel art`): sem suavização no zoom e grade de pixels em zoom alto.
- Fundo de transparência configurável (quadriculado escuro, quadriculado claro, preto ou branco).
- Divisórias arrastáveis (barra de ferramentas e faixa de miniaturas) com persistência e `Exibir > Restaurar layout padrão`.
- Posição do cursor e tamanho da seleção sempre visíveis.

### 4.2 Seleção retangular e áreas numeradas
- Seleção retangular com campos numéricos arrastáveis para X, Y, largura e altura.
- Vários recortes numerados (`+ Área`), alternância por clique ou pílulas e exclusão da área ativa com `Delete`.
- Copiar recorte selecionado para a área de transferência (`Ctrl+C`; com múltiplos recortes, copia apenas o ativo).
- Desfazer (`Ctrl+Z`) e refazer (`Ctrl+Y`) das áreas de recorte (atalhos e menu `Editar`).
- Manter área ao trocar de imagem.

#### Mover e redimensionar a área (estilo Photoshop)
| Gesto | Resultado |
|---|---|
| Arrastar dentro da área | Move a seleção, sem mover a imagem |
| Arrastar alças dos cantos ou lados | Redimensiona |
| Shift + alça | Mantém a proporção (quadrado continua quadrado) |
| Alt ou Ctrl + alça | Redimensiona a partir do centro |
| Shift + Alt/Ctrl + alça | Proporcional e a partir do centro |
| Shift ao desenhar | Quadrado perfeito |
| Alt ou Ctrl ao desenhar | Desenha a partir do centro |
| Espaço enquanto desenha | Reposiciona a área sem soltar o mouse |
| Setas / Shift + setas | Move 1 px / 10 px |
| Delete | Exclui a área selecionada |
| Esc | Limpa a seleção |

### 4.3 Menor área possível
Encontra o primeiro pixel visível em cima, embaixo, à esquerda e à direita, e corta nesse limite.
- Limiar de opacidade (padrão: qualquer pixel com alfa acima de 0).
- Margem opcional.
- Prévia do limite em tela.
- Opção de salvar um JSON com a posição original do corte.

### 4.4 Áreas salvas
- Biblioteca interna no menu `Editar > Áreas salvas` (salvar, aplicar, aplicar em todas, renomear inline, excluir com confirmação) e persistência entre sessões.
- Salvar e carregar área em JSON pelos menus (`Arquivo`) e pelo modal de Áreas salvas.
- Guarda nome, conjunto de retângulos, posição, tamanho e dimensões da imagem de origem.
- Em imagem de tamanho diferente, pergunta (ou segue a política escolhida em Preferências): manter pixels ou escalar.
- Compatibilidade: áreas salvas antigas com formas removidas são ignoradas sem quebrar o app, exibindo aviso.

### 4.5 Sprite sheet
- Informar o tamanho da célula (ex.: 16×16) ou o número de colunas e linhas.
- Margem, espaçamento e deslocamento inicial em "Avançado".
- Prévia da grade antes de exportar e botão "Limpar" para restaurar o padrão.
- Ignorar células vazias, exibindo a quantidade real de arquivos antes de exportar.
- Exportar tudo de uma vez para uma subpasta.
- Avisar quando a imagem não for divisível pela célula.

### 4.6 Agilidade e exportação
- **Exportar (`Ctrl+E`):** janela com pasta, nome, formato (`PNG`, `WebP sem perdas`, `JPEG` com qualidade e aviso), carrossel de prévia gerado pelo Rust e botão com contagem total.
- **Exportação rápida (`Ctrl+Shift+E`):** exporta direto com as últimas opções.
- **Repetir o último corte (`Ctrl+R`):** aplica a mesma ação à imagem atual e exporta.
- **Exportar em todas:** aplica a seleção atual em todas as imagens abertas, respeitando rotação/espelhamento de cada uma e ignorando (com aviso) as que não couberem.
- **Confirmação ao fechar:** fila por imagem pendente ("Exportar", "Descartar", "Descartar todas", "Cancelar"), configurável em Preferências.
- **Padrão de nomes:** texto livre + variáveis `{name}`, `{index}`, `{row}`, `{col}`, `{width}`, `{height}`; todo lote com mais de um arquivo sempre recebe índice; sanitização sem acentos, espaços viram `_` e arquivo existente nunca é sobrescrito.

### 4.7 Preferências e ajuda
- **Preferências (`Editar > Preferências...`, `Ctrl+,`):** janela com abas laterais (Geral, Aparência, Exportação), aplicação ao vivo e botão "Restaurar padrões":
  - **Geral:** idioma (`Sistema`, `Português (Brasil)`, `English`; padrão `Sistema`, fallback `English`), confirmar ao fechar com alterações, política de área salva em tamanho diferente, zoom ao abrir imagem.
  - **Aparência:** tema (`Sistema`, `Escuro`, `Claro`; padrão `Sistema`), fundo de transparência, tamanho da interface (`85%` a `135%`, padrão `100%`).
  - **Exportação:** pasta de saída padrão (`Última usada`, `Mesma da imagem`, `Pasta fixa`), formato padrão (`PNG`, `WebP sem perdas`, `JPEG`), padrão de nome de saída (botões clicáveis, prévia ao vivo e validação), abrir pasta após exportar.
- **Atalhos (`Ajuda > Atalhos`, `F1`):** janela somente de consulta com todos os atalhos de teclado e gestos do mouse.

## 5. Atalhos

| Tecla | Ação |
|---|---|
| M / G / T / H | Retângulo, Grade de sprites, Menor área, Mover tela |
| Espaço + arrastar | Mover tela temporariamente |
| Ctrl+O | Abrir imagem(ns) |
| Ctrl+V | Colar imagem da área de transferência |
| Ctrl+C | Copiar recorte selecionado |
| Ctrl+W | Fechar imagem ativa |
| Ctrl+A / Esc | Selecionar tudo / Limpar seleção |
| Delete | Excluir área selecionada |
| Ctrl+Z / Ctrl+Y | Desfazer / Refazer áreas |
| Ctrl+E / Ctrl+Shift+E | Exportar / Exportação rápida |
| Ctrl+R | Repetir último corte |
| Ctrl+, | Preferências |
| F1 | Atalhos |

## 6. Estrutura de pastas

```
smart-cutter/
├── src/                  # interface
│   ├── canvas/
│   ├── components/
│   ├── i18n/             # pt-BR e en
│   ├── tools/            # rectangle e sprite
│   ├── panels/
│   └── store/
├── src-tauri/src/        # núcleo em Rust
│   ├── formats/
│   ├── trim/
│   ├── sprite/
│   └── export/
└── .github/workflows/    # build, testes e rascunho de release em tags v*
```

## 7. Passo a passo de implementação

### Passo 1: abrir, cortar e exportar
- [x] Abrir imagem, zoom no cursor, mover tela, girar em 90° e espelhar H/V.
- [x] Retângulo com alças (mover, Shift, Alt/Ctrl e setas), campos numéricos arrastáveis e exportação PNG pelo Rust com nomes tratados.
- [x] Teste automatizado compara pixels exportados com os do original (idênticos, original intacto, incluindo rotação + espelhamento).
- [x] Teste automatizado confirma que exportar duas vezes não sobrescreve o primeiro arquivo.
- [ ] Verificar instalação e abertura no Windows e no Linux *(depende de teste manual / instalador)*.
- [ ] Verificar Shift e Alt nas alças e fluidez com imagem 8000×8000 na janela real do Linux e do Windows *(depende de teste manual)*.

### Passo 2: sprite sheet, menor área e área fixa
- [x] Grade de sprites compacta (célula ou colunas/linhas, "Avançado", ignorar vazias com contagem real, Limpar, aviso de sobra e subpasta). Teste automatizado verifica folha 16×64 com células 16×16 gerando 4 arquivos exatos.
- [x] Menor área (limiar de opacidade, margem, prévia do limite e JSON opcional). Verificado por testes Rust.
- [x] Menu superior estilo Adobe (`Arquivo`, `Editar`, `Imagem`, `Exibir`, `Ajuda`), divisórias arrastáveis com persistência e `Exibir > Restaurar layout padrão`, janela de Exportar (`Ctrl+E`) com prévia Rust, exportação rápida (`Ctrl+Shift+E`), "Manter área", miniaturas reordenáveis, fila de confirmação ao fechar, "Exportar em todas" e Salvar/Carregar área em JSON. Verificado por testes Vitest e Rust.

### Passo 3: áreas salvas, múltiplos recortes e repetição
- [x] Biblioteca interna de áreas salvas (salvar conjuntos, aplicar, aplicar em todas, renomear inline, excluir com confirmação, persistência) e compatibilidade com JSON legado/formas removidas ignoradas com aviso. Verificado por testes Vitest e Rust.
- [x] Perguntar entre manter pixels ou escalar em imagens de tamanho diferente (incluindo aplicar a todo o lote).
- [x] Vários recortes numerados com carrossel na exportação, desfazer/refazer de áreas (`Ctrl+Z`/`Ctrl+Y`), `Delete` excluindo área ativa e `Ctrl+R` repetindo o último corte. Verificado por testes Vitest e Rust.

### Passo 4: preferências, formatos, clipboard, modo pixel art e empacotamento
- [x] Preferências (`Editar > Preferências`, `Ctrl+,`), temas claro/escuro/sistema, i18n (`pt-BR` e `en`), formatos `PNG` / `WebP sem perdas` / `JPEG` (com qualidade e aviso), padrão de nomes com botões clicáveis e validação, e `Ajuda > Atalhos` (`F1`). Verificado por testes Vitest e Rust.
- [x] Colar imagem (`Ctrl+V`), copiar recorte selecionado (`Ctrl+C`), fechar imagem ativa (`Ctrl+W`), modo pixel art (`Exibir > Modo pixel art`), entrada `.ico` e orientação EXIF automática. Verificado por testes Vitest e Rust.
- [x] Configuração de "Abrir com Smart Cutter" (`fileAssociations`, CLI args, `single-instance`), ícone próprio, `README.md` e GitHub Actions com rascunho de release em tags `v*`.
- [ ] Testar tema/idioma do sistema, `Ctrl+V`/`Ctrl+C`, "Abrir com Smart Cutter" e instaladores na janela real do Linux e do Windows *(depende de teste manual nos dois sistemas)*.

## 8. Distribuição
- GitHub Releases (rascunho criado automaticamente pelo GitHub Actions ao enviar tag `v*`; publicação manual).
- Windows: instalador `.exe` (NSIS) e `.msi`. Sem assinatura digital, o SmartScreen exibe um alerta.
- Linux: `.AppImage` e `.deb`.

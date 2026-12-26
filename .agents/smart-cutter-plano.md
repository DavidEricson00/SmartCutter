# Smart Cutter — Plano do Projeto

## 1. Visão

Aplicativo desktop para recortar e exportar imagens já editadas em outro programa: rápido, visual, offline e sem perda de qualidade.

**Usos principais:** pixel art e sprites, artes prontas, fotos, prints e capturas.

**Plataformas:** Windows e Linux. macOS pode vir depois.

### Princípios
1. O arquivo original nunca é alterado.
2. Nenhuma recompressão com perda sem o usuário escolher.
3. As ações comuns levam poucos cliques e têm atalho.
4. Toda alteração nas áreas de recorte pode ser desfeita.

### Fora do escopo
Edição de imagem: pintura, apagar pixels, remoção de fundo, camadas editáveis, filtros, ajustes de cor e seleções livres/orgânicas (elipse, laço, varinha, somar/subtrair, inverter, expandir, contrair e suavizar). O app é exclusivamente para recortar e exportar.

### Foco e prioridade
A edição já é feita em outros programas. O diferencial do Smart Cutter é a **rapidez para recortar e exportar**: áreas salvas, vários recortes, lote, sprite sheet, menor área e nomes automáticos.

## 2. Tecnologia

| Parte | Escolha | Motivo |
|---|---|---|
| App desktop | Tauri 2 | Instaladores pequenos para Windows e Linux |
| Interface | React + TypeScript + Vite | Produtividade e manutenção simples |
| Visualização | Konva (Canvas) | Zoom, rotação, espelhamento e áreas retangulares |
| Estado | Zustand | Simples, bom para histórico |
| Processamento | Rust (crate `image`) | Exporta direto dos pixels originais |
| Testes | Vitest e `cargo test` | Interface e núcleo |

### Regra de arquitetura
O Canvas serve **só para visualizar**. Ele pode alterar cores de pixels semitransparentes. Por isso, a interface envia ao Rust apenas as instruções (retângulos, rotação, espelhamento), e o Rust aplica tudo sobre o arquivo original (inclusive na prévia de exportação).

```
Interface (TS)  →  receita de corte (JSON)  →  Núcleo (Rust)  →  arquivos
```

No Linux, o Tauri usa o WebKitGTK.

## 3. Formatos

| Formato | Entrada | Saída | Status |
|---|---|---|---|
| PNG | sim | sim (padrão) | Implementado |
| JPEG | sim | sim, com qualidade e aviso | Pendente (Passo 4) |
| WebP | sim | sim, sem perdas | Pendente (Passo 4) |
| BMP, TIFF | sim | sim | Entrada implementada / Saída pendente |
| GIF | primeiro quadro | não | Entrada implementada |
| ICO | sim | não | Pendente (Passo 4) |

### Qualidade
- Se houver transparência, exportar em PNG ou WebP sem perdas.
- Respeitar a orientação EXIF de fotos (pendente).
- Girar em 90°, 180° e 270° e espelhar horizontal/vertical não alteram pixels.

## 4. Recursos

### 4.1 Visualização
- Abrir por arrastar (um ou vários arquivos) e pelo diálogo (`Ctrl+O`).
- Colar imagem da área de transferência (`Ctrl+V`) — **pendente**.
- Várias imagens abertas ao mesmo tempo, com miniaturas reordenáveis.
- Zoom no ponto do mouse, ajustar à tela e 100%.
- Mover com `Espaço + arrastar`, clique do meio ou ferramenta Mover (`H`).
- Girar em 90° e espelhar horizontal/vertical.
- Posição do cursor e tamanho da seleção sempre visíveis.
- **Em avaliação:** modo pixel art (sem suavização e grade de pixels em zoom alto) e fundo configurável (quadriculado, claro ou escuro).

### 4.2 Seleção retangular e áreas numeradas
- Seleção retangular com campos numéricos arrastáveis para X, Y, largura e altura.
- Vários recortes numerados (`+ Área`), alternância por clique ou pílulas e exclusão da área ativa com `Delete`.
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
- Em imagem de tamanho diferente, pergunta: manter pixels ou escalar (com opção de aplicar a todo o lote).
- Compatibilidade: áreas salvas antigas com formas removidas são ignoradas sem quebrar o app, exibindo aviso.

### 4.5 Sprite sheet
- Informar o tamanho da célula (ex.: 16×16) ou o número de colunas e linhas.
- Margem, espaçamento e deslocamento inicial em "Avançado".
- Prévia da grade antes de exportar e botão "Limpar" para restaurar o padrão.
- Ignorar células vazias, exibindo a quantidade real de arquivos antes de exportar.
- Exportar tudo de uma vez para uma subpasta.
- Avisar quando a imagem não for divisível pela célula.
- **Em avaliação:** detecção automática de sprites por transparência.

### 4.6 Agilidade e exportação
- **Exportar (`Ctrl+E`):** janela com pasta, nome, carrossel de prévia gerado pelo Rust e botão com contagem total.
- **Exportação rápida (`Ctrl+Shift+E`):** exporta direto com as últimas opções.
- **Repetir o último corte (`Ctrl+R`):** aplica a mesma ação à imagem atual e exporta.
- **Exportar em todas:** aplica a seleção atual em todas as imagens abertas, respeitando rotação/espelhamento de cada uma e ignorando (com aviso) as que não couberem.
- **Confirmação ao fechar:** fila por imagem pendente ("Exportar", "Descartar", "Descartar todas", "Cancelar").
- **Pendente:** escolha de formato de saída (`PNG`, `WebP`, `JPEG`), padrão de nomes configurável (`{nome}_{indice}`, `{nome}_{linha}_{coluna}`, `{largura}x{altura}`) e "Abrir com Smart Cutter" no botão direito do sistema.
- Tratamento do nome: sem acentos, espaços viram `_`, caracteres inválidos removidos, índices com zeros à esquerda (`001`) e proteção contra sobrescrever arquivos existentes.

### 4.7 Preferências e ajuda
- **Preferências (`Editar > Preferências...`, `Ctrl+,`):** janela com abas laterais (Geral, Aparência, Exportação), aplicação ao vivo e botão "Restaurar padrões":
  - **Geral:** idioma (`Sistema`, `Português`, `English`; padrão `Sistema`, fallback `English`), confirmar ao fechar com alterações, política de área salva em tamanho diferente (`Perguntar sempre`, `Manter pixels`, `Escalar`), zoom ao abrir imagem (`Ajustar à tela`, `100%`).
  - **Aparência:** tema (`Sistema`, `Escuro`, `Claro`; padrão `Sistema`), fundo de transparência (`Quadriculado escuro`, `Quadriculado claro`, `Preto`, `Branco`), tamanho da interface (`85%` a `135%`, padrão `100%`).
  - **Exportação:** pasta de saída padrão (`Última usada`, `Mesma da imagem`, `Pasta fixa`), formato padrão (`PNG`, `WebP sem perdas`, `JPEG` com qualidade e aviso), padrão de nome de saída (`{name}`, `{index}`, `{row}`, `{col}`, `{width}`, `{height}`), abrir pasta após exportar.
- **Atalhos (`Ajuda > Atalhos`, `F1`):** janela somente de consulta com todos os atalhos de teclado e gestos do mouse.

## 5. Atalhos

| Tecla | Ação |
|---|---|
| M / G / T / H | Retângulo, Grade de sprites, Menor área, Mover tela |
| Espaço + arrastar | Mover tela temporariamente |
| Ctrl+O | Abrir imagem(ns) |
| Ctrl+V | Colar imagem *(pendente)* |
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
│   ├── tools/            # rectangle e sprite
│   ├── panels/
│   └── store/
├── src-tauri/src/        # núcleo em Rust
│   ├── formats/
│   ├── trim/
│   ├── sprite/
│   └── export/
└── .github/workflows/    # builds automáticos (pendente)
```

## 7. Passo a passo de implementação

### Passo 1: abrir, cortar e exportar
- [x] Abrir imagem, zoom no cursor, mover tela, girar em 90° e espelhar H/V.
- [x] Retângulo com alças (mover, Shift, Alt/Ctrl e setas), campos numéricos arrastáveis e exportação PNG pelo Rust com nomes tratados.
- [x] Teste automatizado compara pixels exportados com os do original (idênticos, original intacto, incluindo rotação + espelhamento).
- [x] Teste automatizado confirma que exportar duas vezes não sobrescreve o primeiro arquivo.
- [ ] Verificar instalação e abertura no Windows e no Linux *(depende de teste manual / instalador)*.
- [x] Verificar Shift e Alt nas alças e fluidez com imagem 8000×8000 na janela real do Linux e do Windows *(depende de teste manual)*.

### Passo 2: sprite sheet, menor área e área fixa
- [x] Grade de sprites compacta (célula ou colunas/linhas, "Avançado", ignorar vazias com contagem real, Limpar, aviso de sobra e subpasta). Teste automatizado verifica folha 16×64 com células 16×16 gerando 4 arquivos exatos.
- [x] Menor área (limiar de opacidade, margem, prévia do limite e JSON opcional). Verificado por testes Rust.
- [x] Menu superior estilo Adobe (`Arquivo`, `Editar`, `Imagem`, `Exibir`), divisórias arrastáveis com persistência (barra de ferramentas e faixa de miniaturas) e `Exibir > Restaurar layout padrão`, janela de Exportar (`Ctrl+E`) com prévia Rust, exportação rápida (`Ctrl+Shift+E`), "Manter área", miniaturas reordenáveis, fila de confirmação ao fechar, "Exportar em todas" e Salvar/Carregar área em JSON. Verificado por testes Vitest e Rust.

### Passo 3: áreas salvas, múltiplos recortes e repetição
- [x] Biblioteca interna de áreas salvas (salvar conjuntos, aplicar, aplicar em todas, renomear inline, excluir com confirmação, persistência) e compatibilidade com JSON legado/formas removidas ignoradas com aviso. Verificado por testes Vitest e Rust.
- [x] Perguntar entre manter pixels ou escalar em imagens de tamanho diferente (incluindo aplicar a todo o lote).
- [x] Vários recortes numerados com carrossel na exportação, desfazer/refazer de áreas (`Ctrl+Z`/`Ctrl+Y`), `Delete` excluindo área ativa e `Ctrl+R` repetindo o último corte. Verificado por testes Vitest e Rust.

### Passo 4: saída rápida, formatos, preferências e publicação *(em andamento)*
- [ ] Colar imagem da área de transferência (`Ctrl+V`).
- [x] Preferências (`Editar > Preferências`, `Ctrl+,`) com tema (`Sistema`/`Escuro`/`Claro`), idioma (`Sistema`/`Português`/`English` via arquivos de tradução), fundo de transparência, tamanho da interface, pasta padrão, confirmação ao fechar, área salva em tamanho diferente, zoom ao abrir, abrir pasta após exportar e restaurar padrões.
- [x] Formatos de saída: PNG, WebP sem perdas e JPEG (com qualidade e aviso).
- [x] Padrão de nomes configurável (`{name}`, `{index}`, `{row}`, `{col}`, `{width}`, `{height}`), com texto livre, botões de inserção, prévia ao vivo e índice automático em lotes com vários arquivos.
- [x] Janela de consulta de atalhos (`Ajuda > Atalhos`, `F1`).
- [ ] Verificar tema e idioma do sistema no Windows e no Linux na janela real *(depende de teste manual nos dois sistemas)*.
- [ ] "Abrir com Smart Cutter" no botão direito do Windows e do Linux *(depende de teste manual nos dois sistemas)*.
- [ ] Instaladores (`.exe`, AppImage, `.deb`), workflow do GitHub Actions e README *(depende de build/teste em máquina limpa)*.

## 8. Em avaliação
- Detecção automática de sprites por transparência.
- Modo pixel art (sem suavização e grade de pixels em zoom alto) e fundo configurável (quadriculado, claro ou escuro).
- Ímã nas bordas (seleção gruda nos pixels visíveis ou na grade).
- Idioma da interface (só português ou também inglês).
- Projeto de código aberto.

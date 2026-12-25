# Smart Cutter — Plano do Projeto

## 1. Visão

Aplicativo desktop para cortar imagens no dia a dia: rápido, visual, offline e sem perda de qualidade.

**Usos principais:** pixel art e sprites, artes em camadas, fotos, prints e capturas.

**Plataformas:** Windows e Linux. macOS pode vir depois.

### Princípios
1. O arquivo original nunca é alterado.
2. Nenhuma recompressão com perda sem o usuário escolher.
3. As ações comuns levam poucos cliques e têm atalho.
4. Toda edição pode ser desfeita.

### Fora do escopo
Pintura, camadas editáveis, filtros e ajustes de cor. O app é de corte.

### Foco e prioridade
O corte manual já existe em editores como o Photopea. O diferencial do Smart Cutter é a **rapidez em tarefas repetidas**: áreas salvas, lote, sprite sheet e nomes automáticos.

## 2. Tecnologia

| Parte | Escolha | Motivo |
|---|---|---|
| App desktop | Tauri 2 | Instaladores pequenos para Windows e Linux |
| Interface | React + TypeScript + Vite | Sua experiência |
| Visualização | Konva (Canvas) | Zoom, rotação e seleções |
| Estado | Zustand | Simples, bom para histórico |
| Processamento | Rust (crate `image`) | Exporta direto dos pixels originais |
| Testes | Vitest e `cargo test` | Interface e núcleo |

### Regra de arquitetura
O Canvas serve **só para visualizar**. Ele pode alterar cores de pixels semitransparentes. Por isso, a interface envia ao Rust apenas as instruções (formas, máscara, rotação), e o Rust aplica tudo sobre o arquivo original.

```
Interface (TS)  →  receita de corte (JSON)  →  Núcleo (Rust)  →  arquivos
```

No Linux, o Tauri usa o WebKitGTK. Testar o desempenho do Canvas com imagens grandes já na fase 0.

## 3. Formatos

| Formato | Entrada | Saída | Fase |
|---|---|---|---|
| PNG | sim | sim (padrão) | 1 |
| JPEG | sim | sim, com aviso | 1 |
| WebP | sim | sim, sem perdas | 1 |
| BMP, TIFF | sim | sim | 1 |
| GIF | primeiro quadro | não | 1 |
| ICO | sim | não | 3 |
| AVIF, HEIC, PSD | avaliar | não | 4 |

### Qualidade
- Se houver transparência, exportar em PNG ou WebP sem perdas.
- Respeitar a orientação EXIF de fotos.
- Preservar o perfil de cor (ICC) e 16 bits quando o formato permitir.
- Girar em 90°, 180° e 270° não altera pixels.
- Ângulo livre recalcula pixels: "vizinho mais próximo" para pixel art, bicúbico para fotos.

## 4. Recursos

### 4.1 Visualização
- Abrir por arrastar, botão ou colar (Ctrl+V).
- Várias imagens abertas ao mesmo tempo.
- Zoom no ponto do mouse, ajustar à tela e 100%.
- Mover com espaço + arrastar.
- Girar e espelhar.
- Modo pixel art: sem suavização, com grade de pixels em zoom alto.
- Fundo quadriculado, claro ou escuro para ver transparência.
- Posição do cursor e tamanho da seleção sempre visíveis.

### 4.2 Seleção
- Retângulo, quadrado, elipse, círculo, laço livre e laço poligonal.
- Varinha mágica com tolerância, contígua ou em toda a imagem.
- Somar (Shift), subtrair (Alt) e inverter seleção.
- Campos numéricos para X, Y, largura e altura.
- Borda suave ou dura (dura por padrão em pixel art).

#### Mover e redimensionar a área (estilo Photoshop)
| Gesto | Resultado |
|---|---|
| Arrastar dentro da área | Move a seleção, sem mover a imagem |
| Arrastar alças dos cantos ou lados | Redimensiona |
| Shift + alça | Mantém a proporção (quadrado continua quadrado) |
| Alt ou Ctrl + alça | Redimensiona a partir do centro |
| Shift + Alt/Ctrl + alça | Proporcional e a partir do centro |
| Shift ao desenhar | Quadrado ou círculo perfeito |
| Alt ou Ctrl ao desenhar | Desenha a partir do centro |
| Espaço enquanto desenha | Reposiciona a área sem soltar o mouse |
| Setas / Shift + setas | Move 1 px / 10 px |

Somar e subtrair seleção vale quando Shift ou Alt já estão pressionados **antes** de começar a arrastar fora das alças, com uma seleção existente. Sobre uma alça, as teclas controlam proporção e centro. Fora de um desenho em andamento, Espaço move a imagem.

#### Mover e redimensionar a seleção
| Ação | Resultado |
|---|---|
| Arrastar por dentro | Move a área |
| Arrastar um canto ou uma borda | Redimensiona |
| Shift + arrastar um canto | Altura e largura crescem juntas, mantendo a proporção |
| Alt ou Ctrl + arrastar | Redimensiona a partir do centro |
| Shift + Alt/Ctrl + arrastar um canto | Mantém a proporção a partir do centro |
| Setas | Move 1 px |
| Shift + setas | Move 10 px |
| Espaço durante o desenho | Reposiciona a área sem soltar o mouse |

Shift e Alt **pressionados antes de iniciar uma nova seleção** somam ou subtraem. Durante o desenho ou ao puxar um canto, Shift controla a proporção e Alt ou Ctrl controlam o redimensionamento a partir do centro (sem configuração, garantindo compatibilidade no Linux caso o ambiente use Alt + arrastar para mover janelas).

### 4.3 Ações
- **Cortar e exportar:** salva a área selecionada.
- **Manter só a seleção:** o resto fica transparente.
- **Remover seleção:** apaga a área, sem exportar, para limpar aos poucos.
- **Desfazer e refazer.**

Um corte circular gera um arquivo retangular com os cantos transparentes.

### 4.4 Menor área possível
Encontra o primeiro pixel visível em cima, embaixo, à esquerda e à direita, e corta nesse limite.
- Limiar de opacidade (padrão: qualquer pixel com alfa acima de 0).
- Margem opcional.
- **Caixa comum:** em um lote de camadas, usa um único limite que cobre todas, para continuarem alinhadas.
- Opção de salvar um JSON com a posição original de cada corte.

### 4.5 Áreas salvas
- Guarda nome, forma, posição, tamanho e dimensões da imagem de origem.
- Exemplo: uma área que começa em X=500, Y=800 em uma imagem 1000×1000 cai no mesmo lugar em outra 1000×1000.
- Em imagem de tamanho diferente, o app pergunta: manter pixels ou escalar.
- Aplicar em lote a várias imagens ou a uma pasta.

### 4.6 Sprite sheet
- Informar o tamanho da célula (ex.: 16×16) ou o número de colunas e linhas.
- Margem, espaçamento e deslocamento inicial.
- Prévia da grade antes de exportar.
- Ignorar células vazias.
- Exportar tudo de uma vez para uma subpasta.
- Exemplo: uma folha 16×64 com células 16×16 gera 4 arquivos.
- Avisar quando a imagem não for divisível pela célula.

Depois: detecção automática de sprites por transparência e prévia de animação.

### 4.7 Agilidade
- **Repetir o último corte:** um atalho (Ctrl+R) aplica a mesma ação à imagem atual e exporta.
- **Vários recortes de uma vez:** marcar várias áreas numeradas e exportar todas juntas.
- **Prévia:** resultado, tamanho final e nome do arquivo visíveis antes de exportar.
- **Abrir com Smart Cutter:** opção no botão direito do Windows e do Linux.

### 4.8 Exportação
- Pasta de destino lembrada entre sessões.
- Padrão de nome: `{nome}_{indice}`, `{nome}_{linha}_{coluna}`, `{largura}x{altura}`.
- Tratamento do nome: sem acentos, espaços viram `_`, caracteres inválidos removidos.
- Índices com zeros à esquerda (`001`).
- Arquivo existente nunca é sobrescrito: recebe um sufixo.

## 5. Recursos da interface
- Abrir, colar e alternar entre as imagens abertas.
- Desfazer e refazer.
- Girar, espelhar e controlar o zoom.
- Escolher a ferramenta de seleção e ajustar suas opções.
- Gerenciar áreas salvas.
- Configurar pasta de destino e padrão de nomes, e exportar.
- Ver prévia do resultado, posição do cursor, tamanho da seleção e zoom.
- Identificar cada ferramenta pelo nome e atalho.
- Tema claro e escuro.

### Atalhos
| Tecla | Ação |
|---|---|
| M / E / L / W | Retângulo, elipse, laço, varinha |
| G | Grade de sprites |
| Ctrl+Shift+I | Inverter seleção |
| Delete | Remover seleção |
| Ctrl+E | Exportar |
| Ctrl+Z / Ctrl+Y | Desfazer / refazer |

## 6. Estrutura de pastas

```
smart-cutter/
├── src/                  # interface
│   ├── canvas/
│   ├── tools/            # uma pasta por ferramenta
│   ├── panels/
│   └── store/
├── src-tauri/src/        # núcleo em Rust
│   ├── formats/
│   ├── mask/
│   ├── trim/
│   ├── sprite/
│   └── export/
└── .github/workflows/    # builds automáticos
```

## 7. Passo a passo de implementação

São 5 passos. Só avance quando todas as verificações passarem, e faça um commit ao fim de cada um.

### Passo 1: abrir, cortar e exportar
**Fazer:** criar o projeto (`npm create tauri-app@latest`, opção React + TypeScript), configurar o build no GitHub Actions, abrir imagem, zoom, mover, girar em 90°, retângulo com alças (mover, Shift, Alt e setas), escolher a pasta e exportar PNG pelo Rust, com nomes tratados.

**Verificar:**
- [ ] O app instala e abre no Windows e no Linux.
- [ ] Shift mantém a proporção e Alt redimensiona pelo centro, também com zoom e imagem girada.
- [ ] Mover, Shift e Alt funcionam nas alças nos dois sistemas.
- [ ] Um teste compara os pixels exportados com os do original: são idênticos.
- [ ] Exportar duas vezes não sobrescreve o primeiro arquivo.
- [ ] Uma imagem grande (ex.: 8000×8000) se move sem travar no Linux.

### Passo 2: sprite sheet, menor área e área fixa
**Fazer:** grade de sprites compacta (modo célula ou colunas/linhas, "Avançado" com margem, espaçamento, DX/DY e ignorar vazias com contagem real de arquivos, botão Limpar, aviso de sobra e exportação para subpasta), menor área (limiar de opacidade, margem, prévia do limite e JSON opcional), menu superior estilo Adobe (Arquivo, Editar, Imagem), janela de Exportar (`Ctrl+E`) com prévia e lembrança das opções + exportação rápida (`Ctrl+Shift+E`), área fixa ("Manter área"), várias imagens com miniaturas reordenáveis e estado próprio (seleção, rotação, espelhamento) + confirmação ao fechar com alterações não exportadas ("Exportar", "Descartar", "Cancelar"), campos numéricos estilo Photoshop (arrastar rótulo, Shift 10x, Enter/Esc, setas, sem setinhas nativas), "Exportar em todas" (avisando se não couber sem cortar errado) e Salvar/Carregar área em JSON. *(Caixa comum removida da interface.)*

**Verificar:**
- [ ] Uma folha 16×64 com células 16×16 gera 4 arquivos corretos em subpasta; com "Ignorar vazias", mostra a quantidade real de arquivos antes de exportar.
- [ ] Um desenho em fundo transparente sai sem bordas sobrando.
- [ ] "Manter área" preserva a seleção ao trocar de imagem por miniaturas; "Exportar em todas" exporta as válidas e avisa sem cortar errado quando a área não couber.
- [ ] Salvar e carregar área em JSON restaura X, Y, largura e altura corretamente.
- [ ] `Ctrl+E` abre a janela de exportação com prévia e `Ctrl+Shift+E` exporta direto com as últimas opções.

### Passo 3: áreas salvas e repetição *(em parte adiantado no Passo 2)*
**Fazer:** biblioteca interna de áreas salvas (além do JSON já disponível no Passo 2), perguntar entre manter pixels ou escalar em imagens de tamanho diferente, vários recortes numerados de uma vez e repetir o último corte (`Ctrl+R`). *(Abrir várias imagens, "Manter área", "Exportar em todas", prévia na janela de exportação e salvar/carregar área em JSON já foram concluídos no Passo 2.)*

**Verificar:**
- [ ] Áreas salvas na biblioteca continuam disponíveis depois de fechar o app.
- [ ] Em imagem de tamanho diferente, oferece manter pixels ou escalar.
- [ ] Vários recortes numerados exportam todos de uma vez; `Ctrl+R` repete o último corte.

### Passo 4: seleções e edição
**Fazer:** elipse, laço, polígono, varinha, somar, subtrair, inverter, remover, desfazer e refazer.

**Verificar:**
- [ ] O corte circular sai com os cantos transparentes.
- [ ] Remover três elementos e desfazer três vezes volta ao estado inicial.
- [ ] O original em disco não mudou.

### Passo 5: acabamento e publicação
**Fazer:** atalhos, modo pixel art, "Abrir com Smart Cutter", demais formatos, instaladores e README.

**Verificar:**
- [ ] O botão direito abre a imagem no app nos dois sistemas.
- [ ] Cada formato de entrada abre corretamente.
- [ ] O instalador funciona em um computador sem as ferramentas de desenvolvimento.

## 8. Distribuição
- GitHub Releases, com builds pelo GitHub Actions.
- Windows: instalador `.exe`. Sem assinatura, o SmartScreen mostra um alerta.
- Linux: AppImage e `.deb`.

## 9. Ideias futuras
- Separar várias fotos de um escaneamento.
- Dividir prints longos.
- Carrossel e pôster em folhas A4.
- Remover fundo com IA local.

## 10. Decisões em aberto
- Ímã nas bordas (seleção gruda nos pixels visíveis ou na grade): entra ou não?
- Exportar direto na pasta (assumido) ou sempre confirmar?
- Idioma da interface: só português ou também inglês?
- Projeto de código aberto?
- Salvar o trabalho em andamento em um arquivo de projeto?
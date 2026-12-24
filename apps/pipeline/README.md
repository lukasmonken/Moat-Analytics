# Pipeline de dados

Use Python 3.11 ou superior, com a base de fusos IANA disponível. A coleta online usa `curl` no PATH para aproveitar os certificados de confiança do ambiente. A amostra do M1 usa os DFP anuais consolidados de 2021 a 2025 e os códigos declarados no FCA de 2026 para WEG, Lojas Renner e Itaú Unibanco.

## Gerar ou atualizar os snapshots

Execute na raiz do clone.

```bash
python3 apps/pipeline/run_cvm.py
python3 apps/pipeline/run_cvm_identity.py
```

Os scripts usam o cache local em `data/raw/cvm` e baixam da CVM os originais que faltarem. Use `--refresh` para buscar versões atualizadas e `--offline` para exigir cache completo. Ao importar ZIPs coletados separadamente, preserve os nomes, bytes e horário de gravação do original. A hora de gravação do ZIP é registrada como instante de coleta. É possível apontar para outro cache com `--raw-dir`.

O DFP aceita `--start-year` e `--end-year`. O FCA aceita `--year`. Ambos aceitam `--output`. O comando padrão gera `data/public/cvm-sample.json` ou `data/public/cvm-identity.json`. Revise o diff antes de enviar o snapshot e mantenha os ZIPs e os arquivos de trabalho fora do Git. O cache arquiva a versão anterior por SHA-256 quando o conteúdo da fonte muda.

## Validação e promoção

O DFP seleciona a maior versão para o código CVM e o exercício. Usa a coluna `ÚLTIMO` de BPA, BPP e DRE consolidados e confere CNPJ, encerramento e início da DRE. As contas são normalizadas com aritmética decimal, conforme a unidade informada no CSV, e o banco usa o elenco financeiro.

Cada exercício verifica o ativo total contra o passivo total, a composição do ativo e do passivo, o resultado bruto e o resultado consolidado. A tolerância é metade da soma das unidades de arredondamento dos valores envolvidos. Diferenças acima desse limite, contas obrigatórias ausentes e arquivos inválidos impedem a substituição do snapshot. O FCA vincula os valores mobiliários ao documento mais recente pelo CNPJ, data, versão e identificador do envio, e registra separadamente as classes declaradas.

A escrita é atômica. Diante de erro, cada rotina encerra com código diferente de zero e mantém a saída anterior. Uma nova execução com os mesmos dados mantém o snapshot existente. A data de recebimento do formulário é distinta do instante de publicação, que continua desconhecido quando ausente na fonte.

Valide com `python3 -m unittest discover -s tests/pipeline`. Veja [fontes e licenças](../../docs/DATA_SOURCES.md) e [referências de mercado do M1](../../docs/REFERENCE_DATA_M1.md).

## Importar a composição anual

Use os três CSVs com a mesma data-base. Os arquivos **Carteira do Dia** da B3 podem ser usados diretamente. O importador verifica o índice e a data do cabeçalho e confere a quantidade teórica das linhas contra o rodapé. Um CSV consolidado aceita as colunas `indice` e `ticker` via `--input`. As colunas `codigo_cvm`, `cnpj` e `tipo` são opcionais nesse formato.

```bash
python3 apps/pipeline/run_index_universe.py \
  --ibov data/raw/indices/2026-11-18/IBOVDia_18-11-26.csv \
  --smll data/raw/indices/2026-11-18/SMLLDia_18-11-26.csv \
  --idiv data/raw/indices/2026-11-18/IDIVDia_18-11-26.csv \
  --as-of 2026-11-18 \
  --source 'Arquivos de composição fornecidos pelo usuário (formato B3)' \
  --identity-overrides data/raw/indices/2026-11-18/correcoes-fca.csv
```

Para outro ano, use o FCA correspondente em `data/raw/cvm` ou passe `--fca-archive` para cada ZIP pertinente. O corte usa envios recebidos pela CVM até a data-base. Um ZIP coletado depois pode ter perdido seções de versões antigas e gerar lacunas. Os arquivos originais e as exceções ficam em `data/raw`.

Quando o FCA contém um erro cadastral, `--identity-overrides` aceita um CSV UTF-8 com `data_base,ticker,codigo_cvm,cnpj,companhia,tipo,fonte_url,justificativa`. A data deve ser a do lote e a identidade deve corresponder a um emissor doméstico apto no FCA. Cada linha requer evidência primária para a classe ou o código corrigido.

A saída privada padrão fica em `data/processed/index-universe/index-universe.json`. Cada lote válido é arquivado por data-base e hash em `data/processed/index-universe/history`. Uma importação antiga entra no histórico e preserva a saída mais recente. O screener local usa o lote mais recente no `npm run dev`. A saída pública requer `--redistribution-basis` com a autorização verificada.

## Atualizar o diretório público

O diretório público usa os códigos CVM do recorte local para buscar, no FCA aberto, os nomes oficiais das companhias. O JSON público contém apenas a lista de nomes, a data-base e a atribuição à CVM.

```bash
python3 apps/pipeline/run_company_selection.py \
  --fca-archive data/raw/cvm/fca_cia_aberta_2026.zip \
  --fca-reference-output data/reference/cvm-company-selection-fca.json
```

Na troca da seleção anual, inclua os dois arquivos gerados. A atualização semanal usa o cadastro congelado de nomes, códigos CVM e setores dessa seleção e consulta os ZIPs DFP atualizados.

## Gerar as séries de qualidade

```bash
python3 apps/pipeline/run_quality.py
```

A rotina usa os ZIPs DFP locais e gera `data/public/cvm-quality.json`. Aceita `--raw-dir`, `--output`, `--start-year` e `--end-year`. Valida o layout contábil por companhia, os comparativos de abertura e a conciliação dos numeradores. A reexecução sobre os mesmos insumos preserva o arquivo. [Metodologia das séries](../../docs/METHODOLOGY.md#séries-de-qualidade-da-amostra)

### Comparação bancária

```sh
python3 apps/pipeline/run_bank_roe.py
```

A rotina usa os mesmos ZIPs e opções. O lote `data/public/cvm-bank-roe.json` inclui os bancos com pelo menos cinco exercícios consecutivos completos e conciliados na janela pedida, os motivos de exclusão e o percentil da média de ROE quando há cinco bancos. [Metodologia bancária](../../docs/METHODOLOGY.md#comparação-de-roe-entre-bancos)

### Comparativos setoriais

```bash
python3 apps/pipeline/run_sector_comparison.py
```

A rotina local usa o recorte anual, o diretório público, o FCA da data-base da seleção e os ZIPs DFP de 2021 a 2025 em `data/raw/cvm`. O arquivo `data/public/cvm-sector-comparison.json` reúne o ROE de bancos e seguradoras. Use `--raw-dir`, `--selection`, `--directory`, `--fca-archive` ou `--output` para indicar outros arquivos. A geração preserva lacunas justificadas por exercício, e uma falha de entrada mantém o último lote válido. [Metodologia dos comparativos](../../docs/METHODOLOGY.md#comparativos-setoriais-da-seleção-anual)

```bash
python3 apps/pipeline/run_sector_roic.py
```

A rotina de ROIC usa os mesmos insumos locais e grava `data/public/cvm-sector-roic.json` para as demais companhias. As observações sem contas conciliadas registram o motivo. [Metodologia do ROIC](../../docs/METHODOLOGY.md#roic-estimado-da-seleção-anual)

## Gerar os fundamentos de preço

Coloque os arquivos oficiais `dfp_cia_aberta_2025.zip` e `itr_cia_aberta_2026.zip` em `data/raw/cvm`, com o horário de gravação preservado, e execute na raiz do clone.

```bash
python3 apps/pipeline/run_price_fundamentals.py --reference-date 2026-09-30
```

A rotina usa o DFP do ano anterior e os acumulados comparáveis da mesma versão do ITR. O parâmetro `--reference-date` aceita o encerramento de um dos três primeiros trimestres do ano. Use `--raw-dir` para indicar outro diretório com os ZIPs e `--output` para alterar a saída padrão `data/public/cvm-price-fundamentals.json`. [Metodologia dos resultados de 12 meses](../../docs/METHODOLOGY.md#resultados-dos-últimos-12-meses-e-preço)

## Importar fechamentos locais

Use um CSV UTF-8 de uma fonte que permita o uso pretendido e com o cabeçalho `ticker,tradeDate,closeBrl`. A data usa `AAAA-MM-DD` e o preço usa ponto decimal, em reais por ação, conforme negociado no fechamento. Informe a data esperada do último pregão conforme o calendário da bolsa e preserve o horário de gravação do arquivo, pois ele registra a coleta.

```bash
python3 apps/pipeline/run_market_closes.py \
  --input "$ARQUIVO_FECHAMENTOS" \
  --source-name "$NOME_PROVEDOR" \
  --source-url "$URL_PROVEDOR" \
  --expected-trade-date "$DATA_ULTIMO_PREGAO"
```

A saída padrão `data/processed/market-closes/market-closes.json` é ignorada pelo Git e lida via loopback em `npm run dev`. O importador preserva o último fechamento válido de cada ticker em lotes parciais. Uma linha inválida ou uma data esperada anterior à do lote existente impede a atualização. [Fontes de fechamentos](../../docs/DATA_SOURCES.md#fechamentos-de-mercado)

## Atualizar valor de mercado e rendimento implícito

Gere o mapa privado quando a seleção anual mudar. Use o ZIP da FCA do ano da seleção para incluir códigos alternativos de ações e units cadastrados na CVM.

```bash
python3 apps/pipeline/run_market_cap_universe.py --fca data/raw/cvm/fca_cia_aberta_2026.zip
```

Use uma chave `BRAPI_TOKEN` no ambiente local para executar `python3 apps/pipeline/run_market_caps.py` depois das 20h20, em dia de pregão. A saída é `data/processed/market-caps/latest.json`. O arquivo guarda a estimativa de capitalização por empresa, a conferência por ticker e o rendimento implícito com as datas de mercado e de balanço. Divergência entre os valores de dois códigos da mesma empresa deixa o preço e o rendimento indisponíveis. A estimativa da brapi pode divergir de uma apuração pelas quantidades de ações por classe. O `npm run dev` lê esse lote no computador local e mostra NOPAT/EV e earnings yield em Empresas. Os valores do provedor ficam em `data/processed`, ignorados pelo Git.

Copie `.github/workflows/market-caps.yml` para a branch padrão do repositório privado. O workflow usa o pipeline e os comparativos atualizados da `main` de `lukasmonken/Moat-Analytics` e roda às sextas-feiras, às 20h23 de Brasília, para gerar um lote por semana. Configure os secrets `BRAPI_TOKEN` e `MOAT_MARKET_CAP_UNIVERSE`, este último com o conteúdo de `data/processed/market-caps/universe.json`. O log da execução informa a cobertura de capitalização e rendimento e quantas empresas tiveram códigos comparados ou valores divergentes. A tentativa de recuperação roda aos sábados, às 6h37 de Brasília, e consulta a brapi se o último pregão da semana ainda não tiver um artefato de execução bem-sucedida. Cada lote fica disponível por 90 dias nos artefatos privados.

### Sincronizar o lote de mercado no app local

Com o GitHub CLI instalado, autentique-se uma vez com `gh auth login` em github.com usando uma conta com leitura do repositório privado. Na raiz do Moat, acrescente `MOAT_SYNC_PRIVATE_CAPS=1` ao arquivo local `.env.local` e inicie o app com `npm run dev`.

Se o executável `gh` estiver fora do `PATH`, defina também `MOAT_GH_BIN` no `.env.local` com o caminho absoluto do executável.

Ao abrir **Empresas** ou **Rankings**, o servidor local procura um artefato recente do workflow privado. Ele limita as consultas a uma tentativa a cada 30 minutos. O ranking mostra os fundamentos contábeis enquanto consulta o lote e atualiza o fator **Preço** assim que o arquivo fica disponível. Ao voltar à aba, o ranking consulta o lote novamente. Se o GitHub estiver indisponível, o app usa o último lote local validado e exibe o pregão de referência.

No site publicado, abra **Screener e Rankings → Rankings** e use **Carregar lote de mercado**. Selecione o `latest.json` do app local ou do artefato privado. Os rendimentos do pregão ficam neste navegador e alimentam **Preço** e **Pontuação final**. Para atualizar a pontuação depois de outra coleta, carregue o novo arquivo.

Antes da pré-abertura às 9h45 de Brasília, os dois coletores procuram o último pregão concluído. A coleta de valor de mercado também usa esse pregão durante todo o fim de semana e em feriados da B3. Em dias de negociação, a janela de coleta do fechamento começa às 20h20.

## Atualizar o histórico diário de rentabilidade

A rotina usa a mesma chave `BRAPI_TOKEN` e a mesma seleção privada da coleta de valor de mercado. Após a janela de fechamento, execute na raiz.

```bash
python3 apps/pipeline/run_market_history.py --range 3mo
```

A carga inicial usa `3mo` no plano gratuito ou `5y` quando a chave tem cobertura. A saída padrão fica em `data/processed/market-history/latest.json`. Nas atualizações, o coletor usa o próprio arquivo como base ou recebe uma cópia anterior por `--previous`. Confere uma janela recente em comum para ajustar a escala e continuar a série do mesmo ticker. Se a proporção divergir, a série anterior permanece e a falta de fechamento aparece na cobertura do pregão. Quando a seleção substitui o ticker de uma companhia, o código novo inicia uma série independente após confirmar o fechamento. Guarde uma cópia do histórico inicial em local autorizado.

O arquivo `.github/workflows/market-history.yml` pode rodar na branch padrão do mesmo repositório privado, depois de o coletor estar na `main` do Moat. O horário é 21h07 de Brasília. O workflow restaura o último artefato válido e usa `MOAT_HISTORY_RANGE` para a carga inicial. O lote permanece privado e pode ser carregado em **Simulador e Backtest** ou lido pelo `npm run dev` quando salvo no caminho padrão.

## Gerar endividamento, reinvestimento e margens

Após gerar o comparativo de ROIC e com o ZIP da mesma DFP na pasta `data/raw/cvm`, execute na raiz do repositório.

```bash
python3 apps/pipeline/run_sector_leverage.py
python3 apps/pipeline/run_sector_reinvestment.py
python3 apps/pipeline/run_sector_margins.py
```

Os lotes usam o último exercício comum e conferem o arquivo e a versão das demonstrações do ROIC. Cada registro guarda as contas de origem ou o motivo de indisponibilidade. A página Empresas usa os lotes de endividamento e reinvestimento nos filtros das companhias de ROIC e apresenta as margens nos detalhes.

## Preços do site público

```sh
python3 apps/pipeline/run_market_prices.py
```

O comando baixa os balanços da CVM e os fechamentos do Yahoo Finance e grava `data/public/market-prices.json`. Na troca da seleção anual, atualize `data/reference/market-tickers.json`.

## Conferir e publicar os balanços anuais

Na branch padrão `main`, a CI consulta a CVM e os preços do Yahoo Finance em dias úteis, às 20h37 de Brasília. O workflow reconstitui a entrada pelos nomes oficiais da seleção, atualiza os cinco lotes contábeis, executa as verificações e publica o site. A etapa de gravação usa a permissão `contents: write` concedida pelo workflow a esse job. A publicação usa a configuração existente de GitHub Pages.

Para validar localmente com os ZIPs já coletados, execute `python3 apps/pipeline/run_annual_refresh.py --offline`. A saída padrão fica em `data/processed/annual-refresh/`. A opção `--end-year` define o exercício máximo a procurar. A execução com acesso à CVM registra a data da conferência. [Fontes de dados](../../docs/DATA_SOURCES.md#atualização-anual-da-cvm)

# Changelog

## Preços na coleta depois da meia-noite

- **Correção.** As coletas de 28, 29 e 30/12 começaram depois da meia-noite e não acharam o fechamento do dia na série do Yahoo Finance. A coleta agora usa a cotação do cabeçalho da mesma resposta, só quando a data é a do pregão esperado.
- Quando um lote de preços é recusado, o registro mostra as datas que a fonte devolveu.

## Mais empresas com EBITDA

- 19 empresas ganharam o EBITDA de 2025, entre elas Klabin, Ultrapar, Auren, Guararapes e Cury. O site agora soma a depreciação publicada em várias linhas quando a DVA do mesmo balanço confirma o total.
- Os aluguéis entram no EBITDA de todas as empresas. C&A, SLC e Tegma, que os deixavam de fora, têm EBITDA maior.
- A lista de caixa em cinco anos passou de 94 para 113 empresas.
- Dividendos da Axia nos cinco anos e da Guararapes em 2025.
- TIM em 2024, Armac em 2023 e Pague Menos e Três Tentos em 2021 usam o balanço individual, confirmado pelo do ano seguinte.
- **Correção.** Formulários entregues em branco contavam como saldo zero de capital de giro na TIM, na Sabesp e na Boa Safra. Isso distorcia a média usada no Valuation. Esses anos agora ficam sem dado.
- O fluxo do Valuation deixa de fora os aluguéis publicados em linha própria, porque eles são pagos em dinheiro.

## Lista de dividendos

- O **Screener** ganhou a aba **Dividendos**, com cinco exercícios somados: quem mais distribuiu o lucro e quem pagou mais do que gerou de caixa. Filtra quem pagou em todos os anos, por setor e por empresa, exporta em Excel e baixa a imagem deitada ou em pé.

## Caixa a partir do EBITDA e dividendos por ano

- A **Ficha** ganhou **Quanto do EBITDA vira caixa**: EBITDA, imposto estimado, aumento do capital de giro e caixa de cada um dos cinco exercícios, com a soma, gráfico e imagem para vídeo.
- **Dividendos por ano** mostra dividendos e JCP pagos em cinco exercícios e a parte do lucro que eles representam, também para bancos e seguradoras.
- O **Screener** ganhou a aba **Caixa do EBITDA**, com quem menos e quem mais transforma EBITDA em caixa, em cinco anos somados ou no último. Filtra por setor, exporta em Excel e baixa a imagem deitada ou em pé.
- A **comparação** traz EBITDA, caixa e dividendos na série anual, em **Outros**.
- `dados/anos` e os arquivos para IA incluem as contas novas.

## Melhoras e pioras, e cinco anos nos dados para IA

- **Screener e Rankings** ganhou a aba **Melhoras e pioras**: quem mais melhorou e quem mais piorou em margens, dívida, geração de caixa, receita, EBIT ou lucro, no último trimestre, no último ano fechado ou em cinco anos. Filtra por setor, exporta em Excel e baixa a imagem deitada ou em pé.
- Os arquivos de cada empresa para IA trazem margens, dívida e caixa das operações por trimestre e por ano. `ia/evolucao.csv` põe a evolução de todas em um arquivo só.
- Os novos `dados/anos.json` e `.csv` trazem cinco exercícios por empresa. `dados/trimestres` ganhou margens, dívida e caixa das operações.

## Mais gráficos na Ficha e na comparação

- O gráfico da **Ficha** troca entre trimestral e anual, com cinco exercícios. **Outros** abre margem bruta, margem líquida, dívida líquida, dívida bruta e geração de caixa.
- A **comparação** ganhou **Evolução lado a lado**: as mesmas contas para duas ou três empresas, uma cor para cada, na mesma escala.
- Todos os gráficos baixam em 1920 × 1080 para vídeo.
- Alinhamento: buscas da Ficha com o botão sempre ao lado do campo, exportações do ranking na mesma linha, coluna Comparar de Múltiplos no tamanho certo e selo de dívida ajustada abaixo do número.

## Busca de empresa e código mais conhecido

- Toda busca de empresa sugere nomes e códigos enquanto a pessoa digita. Aceita o nome conhecido, como Assaí, Vivo e Sabesp, qualquer código da empresa e grafias próximas, como "veg" para WEG.
- No **Valuation**, a busca já escolhe a empresa. Em **Carteiras**, já adiciona.
- Oito empresas aparecem com o código e o preço da unit, que negocia mais: BPAC11, SANB11, ALUP11, SAPR11, ENGI11, IGTI11, KLBN11 e TAEE11. O valor de mercado e os múltiplos não mudaram.
- Track & Field, Bradsaúde, Bradespar, Camil, São Martinho e Sendas mostram código e preço. O valor de mercado delas continua indisponível, com o motivo.
- O preço da BR Partners era o da unit dividido por três. Agora é o fechamento da BRBI11.

## Imagem do ranking para vídeo

- **Rankings de fundamentos** e o **filtro de Múltiplos** baixam as 5 ou 10 primeiras empresas da lista em imagem, com posição, código, valor, datas, filtros, fontes e ressalvas.
- São dois formatos: deitado, em 1920 × 1080, e em pé, em 1080 × 1920, para Shorts e Reels.

## Comparação de empresas

- A **Ficha** compara duas ou três empresas lado a lado: preço, múltiplos, crescimento embutido, rentabilidade, custo do capital, dívida, crescimento, tamanho e posição no ranking. O endereço guarda a comparação.
- **Baixar imagem para vídeo** gera uma tabela em 1920 × 1080 com até sete linhas à escolha, datas, fontes e as ressalvas que mudam a leitura. **Copiar comparação** leva tudo em texto.
- Os gráficos de retorno anual lado a lado usam a mesma escala, para a altura das colunas ser comparável.

## Balanço anual sem espera

- Ficha, Múltiplos, Empresas, Ranking, custo do capital e os arquivos usam o balanço anual de cada empresa assim que a CVM o recebe. Antes, esperavam 80% das empresas.
- Cada empresa mostra até quando vão as contas usadas. Valuation, crescimento e os outros indicadores de anos fechados continuam na base anual comum.
- Um balanço em branco, ou sem lucro e patrimônio legíveis, não apaga os 12 meses que a empresa já tinha.
- Um arquivo ausente na CVM não faz a empresa voltar a um balanço mais antigo.

## Crescimento embutido no preço

- O Valuation ganhou a conta inversa: quanto o caixa da companhia precisaria crescer por ano, para sempre, para justificar o valor de mercado. Usa o custo do capital de cada companhia e mostra também o resultado pelo CDI.
- Uma lista ordena todas as companhias com cálculo, avisa quando o CAPEX ou o capital de giro distorcem o fluxo e pode ser copiada em texto ou baixada em Excel. Quem fica fora aparece com o motivo.

## Valuation pelo WACC

- O Valuation automático ganhou a escolha da **Taxa de desconto**: o CDI, que continua como padrão, ou o WACC da companhia. Em bancos e seguradoras, a segunda opção é o custo do capital próprio.
- A tela mostra também o valor que a outra taxa daria. O endereço guarda a escolha, e o Excel traz a taxa usada com as fontes.
- Companhia sem custo do capital mostra o motivo, sem trocar para o CDI.

## Beta e custo do capital

- A ficha da empresa ganha o painel **Custo do capital**, com beta, WACC e a diferença para o ROIC de 12 meses. **Ver a conta** abre todos os passos, com datas e fontes. Em bancos e seguradoras, o ROE é comparado com o custo do capital próprio.
- O filtro combinado de **Múltiplos** aceita beta, custo do capital e a diferença entre os dois lados. Um atalho lista quem rende mais do que o custo do capital.
- Excel, `dados/multiplos.json`, `.csv` e os arquivos para IA trazem as mesmas colunas. O JSON traz também as premissas do dia.
- A coleta diária atualiza o cálculo e avisa se falhar.
- O Valuation continua descontando os fluxos pelo CDI.

## Balanços novos

- A página **Balanços** lista quem entregou resultado por último, com lucro do trimestre, lucro de 12 meses, ROIC ou ROE e dívida líquida/EBITDA antes e depois. Filtra por prazo de entrega e grupo, ordena pelas maiores altas e quedas e copia a lista em texto.
- O balanço anual entra na página e na evolução trimestral assim que a CVM o recebe, sem esperar as outras empresas.
- Os novos `dados/balancos.json` e `.csv` trazem a lista. A coleta diária a atualiza e avisa se falhar.
- O menu mostra **Valuation** e **Simulador**, para caber com a página nova. Os títulos das páginas não mudam.

## Filtro combinado

- A página Múltiplos ganhou o **Filtro combinado**: várias condições ao mesmo tempo, com mínimo ou máximo, sobre ROIC ou ROE, margem, dívida, múltiplos, dividend yield e valor de mercado. A lista pode ser copiada em texto ou baixada em Excel, e o endereço guarda a busca.
- Empresa sem dado para uma condição aparece à parte, com o motivo.

## Gráfico para vídeo

- A ficha ganhou o botão **Baixar gráfico para vídeo** na evolução trimestral e no ROIC ou ROE por exercício. A imagem é um PNG de 1920 × 1080, com fonte, data e as ressalvas da empresa, nas cores do tema em uso.

## Evolução trimestral

- A ficha mostra receita, EBIT, margem EBIT e lucro por trimestre desde o ano anterior ao da base, com gráfico, variação sobre o mesmo trimestre do ano anterior e link do formulário. Bancos e seguradoras mostram o lucro.
- **Copiar números**, os arquivos para IA e os novos `dados/trimestres.json` e `.csv` trazem a série. A coleta diária a atualiza e avisa se falhar.

## Dados para IA

- `llms.txt` orienta agentes de IA. `ia/empresa/CODIGO.md` traz cada empresa em até 3 KB, `ia/resumo.csv` traz uma linha por empresa e `ia/empresas.csv` traz os códigos. Todos são refeitos a cada publicação.
- O HTML aponta para `llms.txt` antes do JavaScript, e o rodapé tem o link **Dados para IA**.

## Indicadores de 12 meses em arquivo

- `dados/multiplos.json` e `.csv` ganharam ROIC, ROE, margem EBIT e dívida líquida/EBITDA de 12 meses, com o motivo de cada lacuna. As colunas novas ficam no fim e as anteriores não mudam.

## Múltiplos com 12 meses nos indicadores sem preço

- ROIC, ROE, margem EBIT e dívida líquida/EBITDA da página Múltiplos usam os últimos 12 meses, na tabela, no comparativo e no Excel. São os números do ranking, da ficha e de Empresas.
- Lucro e patrimônio por ação continuam no balanço anual, com o ano no nome da coluna.

## Empresas com 12 meses e cópia da ficha

- A página Empresas abre com os últimos 12 meses, os mesmos ROIC, ROE e dívida do ranking e da ficha. O seletor **Período** mantém os cinco exercícios. NOPAT/reinvestimento e margens continuam no exercício fechado.
- O detalhe da empresa e o Excel mostram as parcelas do resultado, a base de abertura e de fechamento e os ITRs usados.
- A ficha ganhou o botão **Copiar números**, que copia o resumo em texto com datas, fontes e motivos das lacunas.

## Ficha da empresa

- A página **Ficha** reúne preço, valor de mercado, múltiplos com a mediana do setor, contas de 12 meses e do exercício, histórico, crescimento e posição no ranking de uma empresa. A busca aceita nome ou código da ação.
- Cada empresa tem endereço próprio. Múltiplos, os detalhes do ranking e Empresas têm atalho para a ficha.

## Ranking com os últimos 12 meses

- Rentabilidade, dívida e preço do ranking usam os últimos 12 meses, com a data das contas em cada linha e no Excel. Os demais fatores seguem nos exercícios fechados.
- `cvm-trailing-accounts.json` ganha o capital do balanço mais recente e o do mesmo trimestre do ano anterior.
- Se as contas de 12 meses não carregarem, a página avisa que o ranking usa o exercício.

## Dívida ajustada na Quero-Quero e na Axia

- A dívida da Quero-Quero soma as cotas seniores do FIDC Verdecard, e a da Axia soma o empréstimo compulsório. ROIC, alavancagem, múltiplos, ranking e Valuation usam a mesma dívida.
- O botão Dívida ajustada, ao lado do nome, abre a explicação.

## Comparação com o setor

- Cada múltiplo mostra a mediana do setor, na tabela e no comparativo.
- A visão Medianas por setor lista os setores e a quantidade de empresas. O Excel ganhou uma aba com os mesmos números.
- O filtro de setor junta as holdings às empresas do mesmo ramo.
- `dados/setores.json` e `.csv` publicam as medianas.

## Aviso de falha na coleta

- Quando a coleta diária falha, o GitHub abre uma issue com o motivo e a atribui ao dono do repositório. O aviso se encerra quando a coleta volta.

## Múltiplos com os últimos 12 meses

- P/L, EV/EBITDA, dividend yield e os demais múltiplos usam os últimos 12 meses, com patrimônio e dívida do balanço mais recente. A atualização é automática a cada trimestre.
- O comparativo e o Excel mostram o período das contas e o documento da CVM.
- `dados/multiplos.json` e `.csv` trazem também o período, o lucro, a receita, o EBITDA e as demais contas usadas.
- Um aviso aparece quando o lucro muito baixo distorce o P/L.

## CDI e IPCA

- Quando o Banco Central responde à consulta do último valor sem o dado, o site consulta as cinco últimas observações e usa a mais recente.

## Preços diários na versão privada

- A coleta privada usa o Yahoo Finance em dias úteis, sem chave. A brapi fica como reserva.
- O site privado recebe também o código e o preço de fechamento de cada empresa.

## Destaque de drawdown

- O destaque “Menor drawdown do ROIC” considera só empresas que tiveram queda no período. A lista e a pontuação não mudam.

## Preços diários

- O site público mostra o preço de fechamento, o valor de mercado e os múltiplos do último pregão, sem digitação. O fator Preço e a pontuação final do ranking passam a funcionar no site público.
- `dados/multiplos.json` e `dados/multiplos.csv` publicam preços e múltiplos por empresa.
- A rotina da CVM passa de semanal para dias úteis, às 20h37 de Brasília, junto com os preços.

## CAPEX e capital de giro

- O CAPEX passa a somar ativos de contrato, propriedades para investimento, ativos biológicos e a frota das locadoras, esta descontado o valor contábil dos bens vendidos. NOPAT/reinvestimento, pontuação contábil e DCF mudam.
- O DCF usa a média das variações do capital de giro em cinco exercícios.
- Novos avisos: CAPEX acima de 150% da depreciação e amortização, obras de transmissão fora do CAPEX e histórico de giro incompleto. O detalhe e o Excel mostram cada parcela do CAPEX e a variação de cada ano.

## Conferência do valor de mercado

- A coleta privada compara o valor de mercado da brapi com o preço de fechamento vezes as ações da CVM e registra a razão por código. Nenhum valor é retirado do lote.

## Múltiplos

- A página **Múltiplos** mostra P/L, P/VP, P/Receita, EV/EBITDA, EV/EBIT, EV/Receita e dividend yield das 144 empresas, com filtros, ordenação, Excel e comparativo de até quatro empresas.
- No site público, quem visita digita o preço da ação ou o valor de mercado, e os valores ficam só no navegador. Na versão privada, o valor de mercado vem do lote semanal.
- A aba **Indicadores sem preço** traz ROIC ou ROE, margem EBIT, dívida líquida/EBITDA, lucro e patrimônio por ação.
- `dados/empresas.json` e `dados/empresas.csv` publicam, em endereço fixo, uma linha por empresa com dados da CVM, fonte, data, documento e motivo de cada lacuna. Preços ficam fora.
- O pipeline passa a coletar lucro e patrimônio dos controladores, dividendos e JCP pagos e ações em circulação de todas as empresas. A quantidade de ações só entra quando o lucro por ação da DFP confirma a escala.
- O lote privado guarda os múltiplos prontos, e a entrega ao site hospedado leva também o valor de mercado.

## Regras de ranking e avisos de dívida

- Um exercício novo só entra no site quando ROE e ROIC alcançam, cada um, 80% da cobertura do último exercício publicado. Antes, uma única empresa bastava.
- "Empresa muito nova" passa a ser "Histórico incompleto" e vale só quando faltam exercícios. Conta ausente, divergente ou em revisão aparece como "Indisponível".
- A Bradsaúde sai dos rankings, da média do grupo de ROE e dos modelos de carteira, porque o balanço de 2025 é o da Odontoprev. Ela continua em Empresas e na seleção manual.
- A busca por nome mantém a posição da empresa no ranking.
- A Quero-Quero traz um aviso sobre R$ 1,00 bi em cotas seniores do FIDC Verdecard, fora da dívida. O indicador não mudou.
- As aplicações financeiras de curto prazo aparecem ao lado da dívida líquida, com o múltiplo que resultaria do desconto. A conta não mudou.

## Correções da auditoria de cálculos

- A Allos aparecia com caixa líquido e ROIC de 7,28% porque a DFP dela zera as contas padrão de empréstimos e publica a dívida em "Outras Obrigações". O site agora usa essas contas, conferidas com a nota auditada de cada ano. Em 2025, o ROIC passa a 5,02% e a dívida líquida/EBITDA, de -0,03× para 2,68×. Na pontuação contábil, a companhia vai da 21ª para a 26ª posição, e cinco empresas sobem uma casa.
- O pipeline recusa o CAPEX ou os proventos quando sobra uma saída de caixa da mesma natureza sem classificação. Nenhum valor publicado mudou.
- O simulador inclui dezembro quando o arquivo termina no último pregão do ano, 30/12.
- As premissas do Valuation recusam `8.000` em vez de ler oito. A mensagem mostra como escrever o número.
- Um fator com o mesmo valor em todas as empresas recebe Z-score zero no ranking.
- O pipeline recusa calcular a dívida com uma DFP diferente da usada no ROIC e avisa no log quando uma companhia tem dívida zero.
- A entrega do lote privado recusa chaves curtas e lotes grandes antes do envio, com os limites do Worker.
- A documentação informa a coleta semanal do valor de mercado, na sexta-feira, com nova tentativa no sábado.

## Detalhes, avisos e Excel

- Cada linha do ranking abre valores, Z-scores e motivos das lacunas. O ranking e Empresas separam o que não se aplica do que está indisponível.
- Uma série de ROIC incompleta continua como "Empresa muito nova" e agora mostra a contagem de exercícios e o motivo. Dado em revisão aparece como "Indisponível".
- Os rankings avisam sobre CAPEX baixo, balanço da Odontoprev no lugar da Bradsaúde, exercício do preço e lote de outra seleção.
- A busca encontra "Banco do Brasil" e "Smart Fit" e aponta resultados no outro grupo.
- Rankings de fundamentos, drawdown e a estimativa automática do Valuation podem ser exportados para Excel.
- O Valuation automático avisa sobre CAPEX baixo, capital de giro com peso alto e patrimônio negativo. Também mostra o peso da perpetuidade, a data-base e a falta de desconto dos minoritários.
- Em Empresas, o nome da companhia abre o cálculo. O detalhe mostra os cinco exercícios e o motivo de cada lacuna. **Comparar histórico** funciona com uma empresa só.
- Empresas avisa quando os valores de mercado falham ou usam outra seleção, e quando as contas de empréstimos da DFP somam zero.
- Carteiras mantém o rascunho durante a sessão, avisa sobre alterações não salvas, permite descartá-las e mostra o peso por setor cadastral.
- Metodologia explica os seis fatores, a pontuação, o preço, o DCF, o DDM e os limites.
- Valores em reais aparecem com duas casas e sem "-0,00".

## Visual da família do Observatório

- O site ganhou cabeçalho e rodapé azul-marinho, navegação no topo, fonte Libre Franklin, fundo branco e indicadores sem caixa, nos temas claro e escuro. Nome, logo, páginas e funções continuam.
- Valores grandes aparecem resumidos com duas casas, com o número completo logo abaixo.
- Em Empresas, um gráfico mostra o ROIC ou ROE dos cinco exercícios acima da tabela.
- No celular, os filtros secundários ficam recolhidos e o botão informa quantos estão em uso. A paginação fica no fim das tabelas.
- A Visão geral mostra a data dos dados e traz atalhos para Carteiras, Simulador e Metodologia.
- O ranking de drawdown passa a se chamar **Maiores quedas do ROIC**.

## Recuperação das atualizações automáticas

- A conferência semanal da CVM usa o cadastro congelado na data da seleção. Se a coleta falhar, a validação do site roda com os indicadores publicados e a falha fica registrada no GitHub Actions.
- A coleta privada de valor de mercado ganhou uma segunda janela às 6h37 de Brasília, de terça a sábado. Ela consulta a brapi se ainda houver um fechamento pendente.
- O app local pode sincronizar o último lote válido do GitHub, com cópia de segurança local e data do pregão em Empresas.

## Atalho para o Valuation

- Em **Empresas**, o painel **Ver cálculo** abre o Valuation automático com a companhia selecionada. O endereço pode ser compartilhado ou reaberto com a mesma seleção.
- No **Screener**, o diagnóstico de crescimento e a comparação lado a lado também oferecem o atalho **Abrir Valuation**.

## Contas conciliadas nas demonstrações auditadas

- O DCF separa depreciação e amortização das perdas de ativos quando as duas contas da DVA conciliam exatamente a rubrica combinada da DFC.
- A revisão das demonstrações auditadas da Cyrela, Tupy e Vale confirma os insumos que aparecem com descrições resumidas na DFP estruturada. O Valuation aponta o documento e a página utilizados.
- As conciliações acrescentam Ambev, Cyrela, Tupy e Vale à projeção DCF de 2025. São 87 das 129 companhias de ROIC, com 71 fluxos-base positivos.

## Conciliação adicional de contas da DFP

- O Valuation usa o CAPEX documentado de software da B3 e reconhece mais contas de depreciação e amortização. Quando a DFC separa a D&A de direito de uso e a DVA confirma o total principal, o cálculo usa o total confirmado e registra as duas fontes.
- Na base de 2025, o DCF projeta 83 das 129 empresas de ROIC. Em 68, o fluxo-base positivo permite estimar a perpetuidade quando o CDI supera o IPCA.

## Cobertura contábil do Valuation

- O DCF aproveita mais contas documentadas de depreciação, amortização e CAPEX nas DFPs. O múltiplo dívida líquida/EBITDA continua indisponível quando o EBITDA é zero ou negativo. A depreciação e a amortização identificadas nesses casos seguem disponíveis para projetar o fluxo de caixa.
- No exercício de 2025, a cobertura do DCF passou de 67 para 78 das 129 companhias de ROIC. Em 65 delas o fluxo-base é positivo e permite estimar a perpetuidade quando o CDI supera o IPCA.

## Valuation automático

- A escolha de uma companhia projeta dez anos pelo IPCA de 12 meses e desconta pelo CDI atualizado do Banco Central.
- O DCF usa o fluxo livre e a dívida líquida conciliados com a DFP. Para bancos e seguros, o DDM usa dividendos e JCP pagos. A tela mostra as fontes e sinaliza lacunas de cobertura.
- O editor de cenários e suas exportações ficam em **Premissas manuais**.

## Rentabilidade por ativo e carteira

- Simulador aceita histórico diário ajustado, mostra rentabilidade por companhia e pelos pesos iniciais da carteira salva e reaproveita os fechamentos mensais no backtest.
- Pipeline privado da brapi guarda a base e consulta os pregões novos com uma janela de conferência para ajustes por proventos e eventos societários.
- Coletas iniciadas de madrugada usam o último fechamento validado, inclusive quando o GitHub atrasa o agendamento para o dia seguinte.

## Carteira pelo ranking filtrado

- Em Rankings de fundamentos, **Criar carteira** abre um rascunho com até dez companhias do recorte, em ordem de classificação e com pesos iguais.

## Comparação de fundamentos

- No Screener, duas companhias do mesmo grupo podem ser comparadas lado a lado pelos indicadores, Z-scores e pontuações disponíveis. A tabela identifica o exercício, a janela histórica e o pregão quando há rendimento implícito.

## Conferência do fator preço

- A coleta privada compara as estimativas de valor de mercado por código, preserva uma estimativa por companhia e sinaliza divergências. O mapa privado passa a aceitar códigos alternativos de ações e units da FCA.
- O workflow privado usa os comparativos publicados na branch padrão do Moat e informa a cobertura de valor de mercado e rendimentos no log.

## Diagnóstico de crescimento e Screener

- Screener e Rankings abre na análise de fundamentos, com atalhos, líderes por indicador, posições no recorte filtrado e diretório em aba própria.
- O diagnóstico por empresa mostra a série anual de NOPAT ou lucro atribuível, altas, variações em reais e em percentual e uma indicação de base inicial baixa.
- Seletores de faixa de dívida líquida/EBITDA e NOPAT/reinvestimento substituem os campos de limite nos fluxos de análise.

## Atualização automática dos balanços

- A consulta semanal às DFPs da CVM atualiza ROE, ROIC, endividamento, reinvestimento e margens após validação. A janela móvel de cinco exercícios avança assim que há resultados válidos da seleção no novo exercício.
- A página Empresas mostra a data da conferência da CVM. O workflow publica o lote validado no GitHub Pages.

## Risco, endividamento e modelos de carteira

- Ranking de drawdown do ROIC dos cinco últimos exercícios, com a queda em p.p., os anos do pico e do fundo e a cobertura da série.
- Ranking de crescimento anualizado do NOPAT ou do lucro atribuível, com valores de início e fim. Z-score por fator, pontuação contábil com cinco fatores e pontuação final com seis fatores de ROIC ou três de ROE, conforme a disponibilidade do preço.
- Margens bruta, operacional e líquida nos detalhes das companhias de ROIC no último exercício.
- Os rankings podem exigir cinco anos de histórico ou ocultar empresas com indicadores indisponíveis.
- Dívida líquida/EBITDA estimado e NOPAT/reinvestimento em Empresas, com filtros por limite para companhias de ROIC. O cabeçalho anual em Empresas identifica ROIC, ROE ou ambos.
- Quatro modelos de até dez companhias em Carteiras, com pesos iguais no rascunho. A revisão individual dos setores ficou registrada na especificação.

## Capitalização diária para o rendimento implícito

- Pipeline privado de capitalização no fechamento da B3, com NOPAT/EV para empresas de ROIC e earnings yield para empresas de ROE. O snapshot guarda a data do pregão e a DFP do cálculo.
- Workflow privado agendado para 20h23 de Brasília em dias de negociação. O build público preserva os indicadores contábeis publicados pela CVM.

## M2 — Capital investido simplificado

- O ROIC de 2021 a 2025 usa patrimônio líquido mais empréstimos e financiamentos de curto e longo prazo, menos caixa e equivalentes. A tela e o Excel mostram as contas usadas.
- O comparativo de 2025 passa a ter 125 ROICs estimados e 15 ROEs. A base individual auditada permite calcular a TIM. Bradespar, Assaí, Camil e São Martinho seguem com lacunas em 2025.

## M2 — Insumos contábeis de 2025 e grupo de seguros

- O comparativo de 2025 tem valores disponíveis para 83 companhias, com 15 ROEs e 68 ROICs estimados. As 144 companhias continuam na lista.
- Bradsaúde e Porto Seguro aparecem em **Seguros e Resseguros**, com ROE. O histórico anterior à reorganização identifica os demonstrativos da Odontoprev. O setor cadastral da CVM permanece nos detalhes e no Excel.
- Novos saldos foram conciliados com notas auditadas para arrendamentos, financiamentos e o patrimônio de abertura do Banco ABC. O comparativo identifica a base individual auditada da Sanepar.

## M2 — Cobertura de ROIC de 2025

- O ROIC estimado de 2025 passou de 38 para 58 companhias com cálculo disponível. O lote incorpora novas descrições de arrendamento e passivos cuja classificação foi conferida nas notas dos emissores.
- Empresas e o Excel identificam os valores de arrendamento que a Ambev, a B3 e a Tupy já incluem nos financiamentos.

## M2 — Ordenação de Empresas por retorno

- Filtro por ROE ou ROIC e ordenação pelo maior retorno do exercício dentro do indicador escolhido. Lacunas ficam no fim da tabela ordenada.
- O Excel do recorte mantém a ordem dos resultados em todas as páginas.

## M2 — Comparativo unificado de Empresas

- Uma lista reúne as 144 companhias da seleção anual. ROE é o indicador de 14 bancos e seguradoras, e ROIC estimado é o indicador das outras 130 companhias.
- Os detalhes mostram as principais contas, a DFP de origem e o motivo das lacunas por exercício. O CDI atual continua associado ao exercício mais recente.
- A opção **Comparar histórico** mostra os exercícios de duas companhias com o mesmo indicador. O Excel exporta os valores do exercício e as contas de origem para as companhias filtradas ou para toda a seleção.

## M2 — ROE lado a lado

- Comparação anual de ROE de até quatro companhias da seleção, com média dos cinco exercícios, variação em pontos percentuais, mediana do setor, cobertura e links para as DFPs.
- Exportação da comparação em Excel. A seleção das companhias se mantém ao trocar a busca, o setor, o exercício ou a página do comparativo.

## M2 — ROIC de siderurgia e mineração

- Comparativo de ROIC estimado para as oito companhias dos setores Metalurgia e Siderurgia e Extração Mineral. A tela e o Excel mostram as contas conciliadas, os formulários e as lacunas por exercício.
- Os comparativos de ROE e ROIC mostram a diferença para o CDI atual no exercício mais recente da janela, com a data da taxa em separado.

## M2 — Comparativos setoriais da seleção anual

- As 144 companhias da seleção são consultáveis em Empresas por nome, setor declarado à CVM e exercício.
- ROE atribuível à controladora de 2021 a 2025 com contas, versão e DFP de origem. A tela exibe lacunas por exercício e calcula percentis nos setores com pelo menos cinco séries completas.
- Exportação em Excel do recorte ou da seleção completa, com contas, formulários e arquivos de origem.

## M5 — Cópia de carteira em JSON

- Exportação e restauração da composição, dos pesos e dos parâmetros em Carteiras. A importação carrega os valores para revisão antes de salvar neste navegador.
- A restauração verifica a versão, os parâmetros e os nomes no diretório atual da CVM.

## M5 — Análise por ativo na retrospectiva

- Ganho de mercado, custos, contribuição antes do tributo e peso final de cada posição, com o maior peso da carteira no resumo.
- Correlação de Pearson dos retornos mensais alinhados, com pelo menos três retornos e variação em ambas as séries. Composição e correlações também estão no Excel.

## M6 — Exportação Excel

- Exportação do screener filtrado ou completo, das contas e indicadores de Empresas, das premissas e resultados de Valuation, da carteira e da retrospectiva calculada.
- As planilhas preservam números e datas, cabeçalhos congelados, autofiltros e a aba Metodologia e fontes.

## M5 — Carteiras e retrospectiva com dados locais

- Seleção manual pelo nome oficial da companhia, pesos iguais ou personalizados e limite opcional por posição. A carteira é salva no navegador.
- Retrospectiva mensal da carteira atual a partir de séries de retorno total em reais importadas em JSON, com aportes, custos, rebalanceamento e imposto final parametrizados.
- Métricas de retorno e risco e comparação opcional com Ibovespa, IDIV e SMAL11 no mesmo período. A cobertura depende do arquivo carregado no navegador.

## M4 — Valuation e premissas

- DCF de fluxo de caixa livre para a firma e DDM para bancos, com projeções editáveis de dez anos e perpetuidade.
- Valor intrínseco por ação, sensibilidade à taxa de desconto e crescimento, potencial e margem de segurança sobre preço informado.
- Três cenários independentes por modelo, com opção de salvar no navegador e transferir as premissas em JSON.
- Referências contábeis datadas da CVM e opção explícita de usar o CDI atual como taxa de desconto.

## M3 — Dívida líquida, ações por classe e preço histórico

- Dívida líquida simplificada de WEG e Lojas Renner em 30/09/2026, com empréstimos, arrendamentos, caixa, aplicações financeiras e participação de não controladores discriminados.
- Posição exata de ações fora da tesouraria na data-base para WEG e Itaú. O ITR de Lojas Renner informa a quantidade em milhares e a contagem exata segue pendente.
- Capitalização e rendimento implícito retrospectivos do Itaú em 30/09/2026, com valores por classe atribuídos ao demonstrativo do emissor arquivado no EDGAR.

## M3 — Fundamentos de preço e fechamentos locais

- Resultado dos 12 meses encerrados em 30/09/2026 para WEG, Lojas Renner e Itaú Unibanco, com contas, períodos e formulários de origem.
- Importação local de fechamentos por ticker, com data do pregão, fonte, coleta e preservação do último valor válido.
- Motor decimal para capitalização por classe, valor da firma, rendimentos implícitos e diferença para o CDI. A exibição dessas métricas depende da validação dos dados de mercado e dos denominadores.

## M2 — CDI atual

- CDI anualizado do Banco Central como taxa livre de risco provisória em Empresas e Valuation e Premissas, com data-base e fonte.
- Diferença em pontos percentuais entre o ROIC ou ROE do exercício mais recente e o CDI atual.

## M2 — Comparação bancária

- ROE atribuível à controladora de Banco do Brasil, Banrisul, Bradesco, Itaú Unibanco e Santander de 2021 a 2025, com média e percentil no grupo.
- Comparação em Empresas, com abertura das contas por banco e exercício e download do lote atribuído à CVM.
- A conciliação do Santander de 2022 documenta a divergência da DRE estruturada e a conferência com a DMPL e o demonstrativo IFRS auditado.
- Verificação de cobertura da referência de dez anos nos dados abertos do BCB. Spreads e ranking composto permanecem indisponíveis.

## M2 — Séries de qualidade da amostra

- Cinco exercícios de ROE atribuível à controladora para Itaú e de ROIC estimado para WEG e Renner, com saldos de abertura do mesmo formulário.
- Histórico de qualidade em Empresas, com variação anual em p.p., estatísticas, contas-fonte, versão e download do JSON atribuído à CVM.
- Motor decimal e testes de casos-limite. Spreads e ranking da amostra exibem indisponibilidade.

## M1 — Amostra CVM

- Diretório público da seleção anual com nomes do cadastro da CVM, data-base e busca pelo nome da companhia.

- Importação manual de um recorte anual de IBOV, SMLL e IDIV, com data-base, histórico por hash, união por companhia e classes verificadas pelo código CVM.
- O screener local consulta o lote importado com busca, filtros, ordenação e paginação. O build público exige base de redistribuição verificada para incorporar uma composição.

- Ingestão em lote de DFP anuais consolidados oficiais, com normalização de escala, seleção de versão e conciliações.
- Amostra de WEG, Lojas Renner e Itaú Unibanco de 2021 a 2025 com fonte, data-base, recebimento, coleta, versão e hash de origem.
- Página Empresas consulta históricos de contas, detalha conciliações e oferece download do snapshot sob ODbL 1.0.
- Códigos e classes declarados no FCA de 2026, com proveniência e download independentes do snapshot contábil.
- As pendências de publicação do universo B3, liquidez e taxa de referência de dez anos ficam documentadas.
- Validação de contrato em execução, regressões de pipeline offline e teste no build hospedado em subdiretório.

## M0 — Fundação

- Visão geral, Screener e Rankings, Empresas, Valuation e Premissas, Carteiras, Simulador e Backtest e Metodologia em rotas independentes.
- Navegação adaptativa, tema claro e escuro persistente, foco de teclado e suporte a movimento reduzido.
- Interface do screener com pesquisa, índices IBOV, SMLL e IDIV e seletor de 5, 10, 20, 30, 40 ou 50 linhas. A base de empresas aguarda integração.
- Estrutura modular, contratos de dados iniciais, documentação de fontes e metodologia.
- Validação com ESLint, TypeScript, Vitest e Playwright. CI e publicação manual pelo GitHub Pages preparados.

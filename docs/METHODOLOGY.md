# Metodologia

## Contas CVM na prova de conceito

A amostra do M1 usa os DFP anuais consolidados de WEG, Lojas Renner e Itaú Unibanco de 2021 a 2025. São três perfis contábeis conhecidos, com seleção pelo código CVM. Os campos do ativo, passivo, patrimônio e resultado provêm das linhas mapeadas de cada formulário. As conciliações confrontam totais com as contas que os compõem, respeitando a escala declarada. A interface mostra o valor em BRL, o formulário e o código de conta de origem.

Os registros usam a versão anual disponível no arquivo coletado. Uma reapresentação pode alterar o resultado para a mesma data-base. A data de recebimento e a versão ficam visíveis. O instante em que o documento se tornou público permanece desconhecido quando a fonte oferece apenas a data de recebimento. O lote serve à revisão de contas. Uma reconstrução histórica exigirá versões anteriores e a verificação do momento de publicação de cada registro.

## Séries de qualidade da amostra

A amostra inicial do M2 cobre WEG, Lojas Renner e Itaú Unibanco de 2021 a 2025. Usa a versão mais recente disponível da DFP anual consolidada. A abertura vem da coluna comparativa do mesmo formulário. Assim, o exercício de 2021 inclui o balanço de 2020 e o de 2023 do Itaú incorpora a reapresentação de seu saldo comparativo. Cada exercício mantém o hash do ZIP, a versão, a referência e as contas usadas.

- **ROIC estimado de WEG e Renner.** O NOPAT usa o resultado antes do financeiro e dos tributos da DRE (`3.05`) multiplicado por `1 − 34%`. A alíquota é uma premissa padronizada baseada nas alíquotas marginais gerais de IRPJ e CSLL, inclusive o adicional de IRPJ. O EBIT informado pode conter efeitos não recorrentes e equivalência patrimonial. O capital investido usa o PL consolidado mais empréstimos e financiamentos de curto e longo prazo, menos caixa e equivalentes. O denominador é a média do capital estimado na abertura e no encerramento. [IRPJ](https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/tributos/IRPJ) · [CSLL](https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/tributos/CSLL)
- **ROE do Itaú.** O numerador é o lucro atribuível à controladora (`3.09.01`). O patrimônio do mesmo grupo corresponde ao saldo consolidado (`2.08`) menos a participação dos não controladores (`2.08.09`), calculado nos dois balanços. A média desses saldos é o denominador.
- **Série anual.** A variação entre exercícios consecutivos é expressa em pontos percentuais. As estatísticas usam as observações disponíveis e apresentam média, mediana, desvio-padrão populacional, amplitude e tendência linear em p.p. por ano. Ausências permanecem identificadas.

## Comparação de ROE entre bancos

Em **Dados complementares**, o painel do piloto bancário reúne Itaú Unibanco, Banco do Brasil, Banrisul, Bradesco e Santander. Cada banco com cinco exercícios completos de 2021 a 2025 integra a amostra com a média aritmética de seu ROE atribuível à controladora. O percentil usa a posição da média em ordem crescente, escalada de 0 a 100 entre os extremos e com posto médio nos empates. O cálculo exige pelo menos cinco bancos no grupo.

Banco do Brasil, Banrisul, Bradesco e Santander informam o lucro da controladora em `3.11.01` e seu patrimônio em `2.07.01`. O Itaú usa o mapeamento acima. A abertura de cada exercício vem do comparativo da mesma versão da DFP. No Santander de 2022, a linha de lucro dos não controladores na DRE estruturada diverge R$ 54 mil da conciliação. O lote preserva os registros e verifica a atribuição do lucro no demonstrativo IFRS auditado e na DMPL da DFP versão 2. O lucro atribuível à controladora coincide nessas fontes. [DFs IFRS de 2022 do Santander](https://cms.santander.com.br/sites/WRI/documentos/url-dfs-ifrs-4T22/23-02-28_185641_dfs%2520ifrs%25204t22.pdf)

## Comparativos setoriais da seleção anual

A lista de Empresas reúne os nomes oficiais da seleção anual e os setores declarados no FCA. Cada companhia tem um indicador de qualidade. Bancos e seguradoras usam ROE, inclusive os grupos com atividade bancária ou de seguros. As demais companhias usam ROIC estimado. A junção usa código CVM e versão do formulário conferidos na data-base da seleção. A companhia permanece na lista quando seu indicador não está disponível no exercício. [Catálogo FCA](https://dados.cvm.gov.br/dataset/cia_aberta-doc-fca)

Na seleção de 18/11/2026, o ROE abrange 15 companhias. O grupo **Bancos** reúne os nove emissores no setor Bancos do FCA e a BR Partners. O grupo **Seguros e Resseguros** inclui BB Seguridade, Bradsaúde, Caixa Seguridade, IRB Brasil Resseguros e Porto Seguro. O grupo aplicado ao filtro e o setor cadastral da CVM são registrados no Excel. [DFs da BR Partners](https://www.sec.gov/Archives/edgar/data/2058601/000121390026012754/ea027565201ex99-1_brbi.htm) · [Estrutura da BB Seguridade](https://www.bbseguridaderi.com.br/a-bb-seguridade/estrutura-societaria) · [Estrutura da Caixa Seguridade](https://www.ri.caixaseguridade.com.br/a-companhia/estrutura-societaria-2/)

A Bradsaúde permanece com **Serviços médicos** no setor cadastral do FCA. O ROE histórico até 2025 usa os demonstrativos da Odontoprev. A incorporação da Bradesco Gestão de Saúde foi concluída em 30/04/2026 e a página Empresas identifica essa mudança de perímetro. Enquanto o último exercício refletir a Odontoprev, a companhia fica fora dos rankings, da média e dos Z-scores do grupo de ROE e dos modelos de carteira. [Fato relevante da Bradsaúde](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&Tela=99&descTipo=IPE&numProtocolo=1514189&numSequencia=1038895&numVersao=1)

O ROIC estimado é o indicador das outras 129 companhias, incluindo Qualicorp, com atividades de corretagem e administração de planos, e Itaúsa, com participações em vários setores. [Perfil da Qualicorp](https://ri.qualicorp.com.br/quali/perfil-corporativo/) · [Atuação da Itaúsa](https://ri.itausa.com.br/servicos-aos-investidores/perguntas-frequentes/)

O ROE de cada exercício divide o lucro atribuível à controladora pelo patrimônio líquido médio da controladora. A série dos cinco exercícios mais recentes usa exercícios completos de janeiro a dezembro e saldos de abertura e encerramento da mesma versão da DFP consolidada. O cálculo normaliza as contas em BRL, confere sua classificação e concilia o resultado e o patrimônio com as parcelas atribuíveis aos controladores e não controladores. Abertura e encerramento precisam ser positivos. [Catálogo DFP](https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp)

Quando a atribuição de lucro na DRE diverge do total consolidado, a rotina pode usar a DMPL da mesma versão da DFP. A linha de lucro da DMPL precisa conciliar controladora e não controladores e confirmar o mesmo total consolidado da DRE. O valor da controladora na DRE precisa coincidir com o da DMPL ou as duas parcelas na DRE precisam estar zeradas. O comparativo identifica a demonstração e a conta do lucro. A evidência auditada do Santander de 2022 conserva o vínculo com o documento de apoio.

O Banco ABC Brasil usa a DMPL auditada na página 18 para obter lucro e patrimônio atribuíveis no exercício de 2025. A abertura usa o saldo de 01/01/2025 após a adoção da Resolução CMN 4.966. O ZIP da CVM traz o cadastro da DFP, com os demonstrativos consolidados disponíveis no documento auditado. Linhas integralmente idênticas da DRE ou do BPP são tratadas como um único registro. [DMPL do Banco ABC](https://filemanager-cdn.mziq.com/published/6298ef6f-2b75-43f8-b2ab-99e3fe33e809/cf4c1a42-971e-42e9-8d93-507270859bec_df_banco_abc_pt_122025.pdf)

Cada lacuna informa o motivo, como período diferente de 31/12, falta de consolidado ou ausência de conciliação. A comparação usa dados contábeis e a seleção anual atual. O ranking composto, preços correntes e spreads históricos dependem das fontes descritas nesta metodologia.

A opção **Comparar histórico** exibe os cinco exercícios de uma companhia ou de duas que usam o mesmo indicador. Cada valor indisponível traz o motivo. A exportação em Excel registra o exercício selecionado e as contas usadas para todo o recorte escolhido.

## ROIC estimado da seleção anual

O ROIC estimado usa DFPs consolidadas de janeiro a dezembro dos cinco exercícios mais recentes, com saldos de abertura e fechamento da mesma versão. Uma DFP individual auditada cobre a companhia inteira quando a própria empresa declara ausência de subsidiárias. Para 2025, a Sanepar e a TIM têm a base individual auditada identificada. Cada observação válida mostra as principais contas e o formulário. [Catálogo DFP da CVM](https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp) · [DFP de 2025 da Sanepar](https://ri.sanepar.com.br/docs/DFP-Sanepar-2025-12-31-BjdwmKcn.pdf) · [Demonstrações de 2025 da TIM](https://api.mziq.com/mzfilemanager/v2/d/4c4aa51f-1235-4aa1-8b83-adc92e8dacc3/197553f9-c229-4f09-b201-bcf48f2026d6?origin=2)

O NOPAT estimado é o EBIT conciliado multiplicado por `1 − 34%`. O EBIT usa o resultado antes do financeiro e dos tributos (DRE `3.05`). O ROIC divide o NOPAT pela média do capital investido na abertura e no fechamento do exercício.

Em cada balanço, o capital investido é `patrimônio líquido + empréstimos e financiamentos − caixa e equivalentes`. O cálculo usa o patrimônio (`2.03`), os totais publicados de dívida de curto (`2.01.04`) e longo prazo (`2.02.01`) e o caixa (`1.01.01`). Arrendamentos entram quando já fazem parte dos totais de financiamento. A metodologia `roic-dfp-comparisons.v2` aplica essa regra a todos os exercícios da série.

Empresas e o Excel mostram as contas e o formulário usados. Se faltar um insumo da DFP ou algum dos dois saldos de capital investido não for positivo, o ROIC do exercício fica indisponível.

Na Allos, as contas `2.01.04` e `2.02.01` vêm zeradas de 2021 a 2025. A dívida aparece em `2.01.05.02.05` e `2.02.02.02.07`, com o nome de empréstimos, financiamentos e debêntures. O cálculo usa essas duas contas quando a soma coincide com o total da nota explicativa auditada, na abertura e no fechamento. Arrendamentos e derivativos ficam fora. Uma DFP nova da companhia fica como **Dado em revisão** até a nota ser conferida. Nas demais companhias, quando as duas contas somam zero na abertura ou no fechamento, o detalhe informa a dívida zero e lembra que pode haver dívida em outras contas. O cálculo não muda.

### Risco histórico e endividamento

O drawdown do ROIC é a maior queda entre um pico e um exercício posterior na janela dos últimos cinco exercícios consecutivos. Por exemplo, de 24% para 15% a queda é de 9 p.p. Uma série completa sem queda tem drawdown de 0 p.p. **Histórico incompleto** indica que faltam exercícios inteiros na base. **Indisponível** indica que uma conta da DFP está ausente, diverge ou está em revisão. Os dois casos mostram a contagem de exercícios e o motivo.

Dívida líquida/EBITDA estimado usa os empréstimos e financiamentos de fechamento menos caixa e equivalentes. O EBITDA soma o EBIT à depreciação e amortização identificadas na DFC do mesmo exercício. A DFC pode informar o total em uma conta ou apresentar depreciação e amortização em contas separadas do mesmo grupo. Os códigos usados acompanham o cálculo. O múltiplo pode ser negativo em empresas com caixa líquido. Um EBITDA ausente ou não positivo deixa o múltiplo indisponível.

As aplicações financeiras de curto prazo do fechamento (conta `1.01.02` do BPA) aparecem ao lado do múltiplo e ficam fora da dívida líquida. O detalhe mostra quanto seria o múltiplo com o desconto. Sem a conta na DFP, o campo não aparece.

Duas companhias têm dívida ajustada. A soma entra no ROIC de todos os exercícios, na dívida líquida, no EV, no ranking e no Valuation.

- **Lojas Quero-Quero.** Soma as cotas seniores do FIDC Verdecard. A nota 9 da DFP de 2025 informa R$ 1.002,720 milhões, remunerados por CDI mais 1,50% a 2,35% ao ano, e limita a exposição da companhia às cotas subordinadas, de R$ 290,736 milhões. [DFP de 2025](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=155058)
- **Axia.** Soma o empréstimo compulsório e os acordos sobre ele, R$ 2.479,912 milhões em 2025. As obrigações da Lei 14.182/2021 e as provisões para processos ficam fora. [DFP de 2025](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=154939)

A leitura usa o nome da conta, porque o código muda entre os anos. Se a conta sumir ou mudar de nome, a dívida fica indisponível até nova conferência. As demais companhias usam só os empréstimos e financiamentos.

### Qualidade do reinvestimento e crescimento

O capital de giro operacional soma o saldo de contas a receber (`1.01.03`) e estoques (`1.01.04`) e deduz fornecedores (`2.01.02`). O reinvestimento soma a variação entre fechamento e abertura ao CAPEX de caixa identificado na DFC, com fontes do mesmo exercício (`nopat-reinvestment-dfp.v2`). O CAPEX soma as compras de imobilizado, intangível, ativos de contrato, propriedades para investimento, ativos biológicos e frota. Quando a DFC apresenta compras e vendas em contas separadas, entram os desembolsos das compras. O indicador divide o NOPAT já disponível na base de ROIC pelo reinvestimento positivo. O site informa o diagnóstico quando o reinvestimento é zero, negativo ou indisponível.

O ranking destaca empresas com CAPEX abaixo de 35% da depreciação e amortização. O corte só aciona o aviso e não altera o indicador. A causa em cada empresa não foi confirmada.

- **Contas aceitas.** A classificação usa o nome da conta na DFC. Imobilizado e intangível precisam aparecer juntos ou em duas contas. A empresa que só publica compra de propriedades para investimento, como a Log, usa essa conta. Uma saída para compra de ativos sem classificação deixa o indicador indisponível.
- **Frota.** Localiza, Movida, Vamos, Simpar, JSL, Mills e Armac compram os bens de locação nas atividades operacionais. Entram as compras menos o valor contábil dos bens vendidos. Na Localiza e na Armac, esse valor é o caixa da venda menos o ganho reconhecido. As contas estão mapeadas por companhia, e um nome novo exige conferência.
- **Transmissoras.** Alupar, Engie, ISA Energia e Taesa ajustam a receita das obras no caixa operacional e não separam a compra. O CAPEX delas fica subestimado, com aviso no ranking e no Valuation.
- **Itaúsa.** O indicador fica indisponível. Em 2025, a equivalência patrimonial responde por R$ 17,5 bi dos R$ 18,1 bi de EBIT, e o CAPEX é só das controladas.

O crescimento é o CAGR do NOPAT para o grupo de ROIC e do lucro líquido atribuível à controladora para o grupo de ROE. Usa cinco observações anuais consecutivas e quatro intervalos entre as datas. A fórmula é `(valor final / valor inicial)^(1/4) − 1`, com os dois extremos positivos. O ranking mostra os valores inicial e final junto da taxa. Ao selecionar uma companhia, os detalhes mostram os valores de cada exercício, as DFPs de origem e as variações em reais entre anos consecutivos com dados. A variação percentual exige saldo anterior positivo. A contagem de altas usa a variação em reais. O diagnóstico sinaliza base inicial baixa quando o primeiro valor é positivo e menor que metade da mediana dos saldos seguintes da janela, com ao menos três saldos posteriores disponíveis.

O ranking usa os últimos 12 meses em três fatores, com as contas de `cvm-trailing-accounts.json`:

- **Rentabilidade.** NOPAT ou lucro de 12 meses sobre a média do capital no balanço mais recente e no da mesma data do ano anterior. A definição do capital investido e do patrimônio é a mesma do indicador anual.
- **Dívida líquida/EBITDA.** Dívida do balanço mais recente sobre o EBITDA de 12 meses.
- **Preço.** NOPAT ou lucro de 12 meses sobre o valor da firma ou de mercado do pregão. Um balanço recebido depois do pregão não entra.

NOPAT/reinvestimento usa o último exercício. Crescimento e drawdown usam cinco exercícios fechados. Entre fevereiro e março, os 12 meses de uma empresa podem terminar em dezembro e os de outra em setembro; a data aparece em cada linha. Quem não tem balanço posterior ao da base continua com o exercício, identificado na linha. Uma conta de 12 meses ausente deixa o fator sem valor, com o motivo, e não volta ao ano. Empresas, Valuation, modelos de carteira e o ranking de maior drawdown continuam no exercício anual.

Cada indicador recebe um Z-score no grupo de ROIC ou de ROE, calculado com a média e o desvio-padrão populacional dos valores disponíveis para aquele fator. Um fator constante contribui com zero. São necessárias duas empresas com dados para padronizar o fator. Rentabilidade, NOPAT/reinvestimento, crescimento e rendimento implícito favorecem valores maiores. Dívida líquida/EBITDA e drawdown favorecem valores menores. Os filtros alteram o recorte exibido e a padronização usa o grupo inteiro.

A pontuação final é a média com pesos iguais dos seis Z-scores para empresas com ROIC. Para empresas com ROE, a pontuação final usa três Z-scores, ROE, crescimento do lucro e earnings yield. O cálculo exige todos os fatores aplicáveis. A pontuação contábil disponível no site usa os cinco fatores de ROIC que vêm da CVM. O fator preço e as pontuações finais ficam disponíveis na consulta local quando há um lote privado com valores de mercado.

**Não se aplica** indica que as contas existem e o indicador não tem sentido, como dívida sobre EBITDA negativo, ou que o fator não é usado no grupo. **Indisponível** indica dado ausente.

### Margens do último exercício

Para as empresas com ROIC, a margem bruta divide o resultado bruto (`3.03`) pela receita de venda de bens e serviços (`3.01`). A margem operacional usa o resultado antes do financeiro e dos tributos (`3.05`). A margem líquida usa o lucro ou prejuízo total do período (`3.11`). As três usam a mesma receita positiva da DFP de referência.

### Múltiplos de preço

Os múltiplos usam as contas dos últimos 12 meses, `multiples-base-ltm.v1`, e o valor de mercado do último pregão ou o preço informado por quem usa a página. ROIC, ROE, margem EBIT e dívida líquida/EBITDA dessa página usam os mesmos 12 meses. Lucro e patrimônio por ação e o Valuation continuam no exercício anual.

`12 meses = ano da DFP + período do ano corrente no ITR − mesmo período do ano da DFP`

A soma vale para receita, EBIT, EBITDA, lucro e dividendos. Patrimônio e dívida líquida são saldos e vêm do balanço mais recente.

| Múltiplo       | Conta                                                 |
| -------------- | ----------------------------------------------------- |
| P/L            | Valor de mercado ÷ lucro atribuível aos controladores |
| P/VP           | Valor de mercado ÷ patrimônio dos controladores       |
| P/Receita      | Valor de mercado ÷ receita líquida                    |
| EV/EBITDA      | (Valor de mercado + dívida líquida) ÷ EBITDA          |
| EV/EBIT        | (Valor de mercado + dívida líquida) ÷ EBIT            |
| EV/Receita     | (Valor de mercado + dívida líquida) ÷ receita líquida |
| Dividend yield | Dividendos e JCP pagos em 12 meses ÷ valor de mercado |

Denominador ou valor da firma zero ou negativo resulta em "Não se aplica". Bancos e seguradoras têm só P/L, P/VP e dividend yield. O valor da firma não soma a participação dos não controladores.

- **Período anterior.** Vale o número publicado na época, no ITR do ano da DFP. O comparativo reapresentado no ITR novo pode excluir um negócio que a DFP ainda soma. Ele só entra quando falta o original. O site avisa quando a diferença passa de 2% em receita, EBIT ou lucro.
- **DFP nova.** O balanço anual já traz os 12 meses e substitui a soma assim que chega à CVM, empresa por empresa. A abertura do capital vem da coluna comparativa do mesmo formulário. Se o lucro ou o patrimônio não puderem ser lidos, como em um formulário em branco, a empresa continua no ITR, com a data dele.
- **Sem balanço posterior.** Valem as contas da DFP da base. Quando a base anual avança, quem ainda não entregou a DFP nova mantém os 12 meses já publicados.
- **Depreciação.** Segue a leitura da DFC usada no ano, com a mesma soma de linhas. Se a conta mudar de nome no ITR, vale a DVA ou o total da DFC, desde que repita no ano a depreciação já aceita e que o resto do ano não seja negativo nem maior que o dobro do ritmo médio.
- **Dividendos ausentes no trimestre.** Contam como zero só quando o grupo de financiamento da DFC individual fecha com o total sem nenhuma saída aos sócios.
- **Bancos.** Se a atribuição da DRE não soma o lucro consolidado, vale o lucro individual da controladora ou a DMPL do mesmo formulário, quando fecham com o total.
- **P/L acima de 50.** O site avisa que o lucro do período foi muito baixo. O número continua visível.
- **Lucro.** Conta 3.11.01 da DRE consolidada, quando ela e a 3.11.02 somam o lucro consolidado. Se a 3.11.01 vier zerada ou a soma não fechar, vale o lucro da DRE individual da controladora, desde que não contradiga a 3.11.01 ou que feche com o total menos os não controladores. No grupo de ROE, vale a conta já conciliada no indicador.
- **Patrimônio.** Conta 2.03 menos 2.03.09, no fim do período.
- **Dividendos e JCP.** Saídas de financiamento da DFC individual cujo nome cita dividendos, JCP, proventos ou distribuição de lucros, sem as linhas de não controladores. A conta que mistura valores pagos e recebidos fica ausente. O zero só aparece quando a companhia publica a linha com zero.
- **Ações em circulação.** Capital integralizado menos tesouraria, em 31/12. A CVM não informa se a quantidade está em unidades ou milhares, e há erros de digitação. O lucro dividido pelo lucro básico por ação da mesma DFP precisa ficar a menos de três vezes da quantidade em uma única escala, com pelo menos dez milhões de ações. Sem essa confirmação, a quantidade, o lucro e o patrimônio por ação ficam ausentes.
- **Preço digitado.** O preço multiplica todas as ações, ordinárias e preferenciais. Units, desdobramentos e emissões posteriores ao balanço exigem o valor de mercado.
- **Bradsaúde.** Os campos ficam ausentes, porque a DFP de 2025 é a da Odontoprev.

#### Mediana do setor

A mediana usa as empresas do mesmo setor em que o múltiplo se aplica, com a própria empresa. Lucro, EBITDA ou patrimônio negativo deixa a empresa fora daquela mediana, o que pode fazer um setor em crise parecer mais caro ou mais barato do que é.

- **Setor.** Classificação da CVM sem o prefixo `Emp. Adm. Part.`, que só marca holdings. Dois nomes abreviados pela CVM voltam ao nome completo.
- **Mínimo.** Com menos de três empresas, a mediana não aparece. Com três ou quatro, aparece com a contagem no comparativo, na visão por setor e nos arquivos. A tabela de empresas só mostra a partir de cinco.
- **Preço.** Só com o lote do pregão. Com preço digitado, a mediana não é calculada.

O mesmo conjunto de casos, em `tests/fixtures/multiples-cases.json`, confere a conta do site e a do pipeline privado.

## CDI atual

O CDI nominal anualizado em base de 252 dias úteis serve como taxa livre de risco provisória. Empresas e Valuation e Premissas exibem a última observação publicada pelo Banco Central (SGS 4389) com sua data-base. A página Empresas mostra a diferença entre o ROIC ou ROE de 12 meses, ou do exercício mais recente, e o CDI atual. Em pontos percentuais, a diferença é `(ROIC ou ROE − CDI anualizado) × 100`, com as taxas em fração. O exercício contábil e a data do CDI são identificados separadamente. [Série SGS 4389](https://www3.bcb.gov.br/sgspub/consultarmetadados/consultarMetadadosSeries.do?hdOidSerieSelecionada=4389&method=consultarMetadadosSeriesInternet)

A lista de Empresas exibe essa diferença apenas nos últimos 12 meses e no último exercício comum da seleção. Quando o retorno ou o CDI está indisponível, a diferença também fica indisponível.

Os spreads históricos e o ranking composto dependem de uma série nominal de prazo constante com datas e direitos de uso verificados. A publicação mensal da SUSEP tem uma mudança de modelo para a curva prefixada em 2022. [Parâmetros SUSEP e ANBIMA de 2016 a 2021](https://www.gov.br/susep/pt-br/assuntos/informacoes-ao-mercado/solvencia-supervisao-prudencial/monitoramento-prudencial/capital-minimo-requerido-e-tap/modelo-de-interpolacao-e-extrapolacao-da-ettj-1) · [Metodologia e parâmetros atuais](https://www.gov.br/susep/pt-br/assuntos/informacoes-ao-mercado/solvencia-supervisao-prudencial/monitoramento-prudencial/capital-minimo-requerido-e-tap/modelo-de-interpolacao-e-extrapolacao-da-ettj)

## Rendimento implícito com valor de mercado

O lote privado associa um valor de mercado em reais a cada companhia da seleção. Para as empresas de ROIC, usa `NOPAT / (valor de mercado + dívida líquida)`. O NOPAT já vem calculado da série de ROIC. A dívida líquida usa os empréstimos e financiamentos de curto e longo prazo menos caixa e equivalentes no fechamento da mesma DFP. O indicador exige EV positivo.

Para as empresas de ROE, o earnings yield divide o lucro líquido atribuível à controladora pelo valor de mercado. Em ambos os casos, o numerador usa a DFP anual mais recente com dados disponíveis até o pregão. O lote registra a data do pregão e a referência contábil. Em desenvolvimento local, o exercício contábil aparece ao lado do indicador. O ranking troca esse rendimento pelo de 12 meses quando o lote traz o valor de mercado. Sem ele, informa o exercício do balanço usado no preço quando difere do último ano comum.

## Séries dos gráficos da Ficha

`company-history.v2` traz cinco exercícios e as contas que o lote trimestral não guarda. Cada ano vem da DFP daquele exercício, na versão mais recente, sem trocar pelos números reapresentados no ano seguinte.

- **Margens bruta e líquida.** As mesmas contas das margens anuais: `3.03 / 3.01` e `3.11 / 3.01`. A líquida usa o lucro com a parte dos não controladores. A conta Lucro mostra só a dos controladores.
- **Dívida.** A mesma do ROIC: empréstimos e financiamentos, com os ajustes da Axia e da Quero-Quero. A líquida desconta caixa e equivalentes (`1.01.01`), sem as aplicações. É o saldo na data, sem soma nem subtração entre trimestres.
- **Geração de caixa.** Caixa líquido das atividades operacionais (`6.01` da DFC), antes dos investimentos. A CVM publica o acumulado do ano; o trimestre é a diferença entre dois acumulados.
- **Bancos e seguradoras.** Só o lucro e, por ano, os dividendos.
- **Balanço individual.** Quando a empresa só entregou a DFP individual, o exercício fica ausente, salvo nas que já foram conferidas. É o caso da Sabesp em 2021 e 2022.

A variação anual compara com o exercício anterior e fica vazia nos mesmos casos da trimestral.

## Caixa a partir do EBITDA

`caixa = EBITDA − 34% do EBIT − aumento do capital de giro`

O resultado é antes de juros e investimentos e aparece também como parte do EBITDA. É uma estimativa. A geração de caixa dos gráficos é outra conta: vem pronta da DFC.

- **EBITDA.** EBIT mais depreciação e amortização da DFC, como na dívida líquida/EBITDA. Quem publica a depreciação em várias linhas tem a mesma escolha de linhas em todos os anos. A soma não vale quando fica mais de 1% abaixo da DVA, sinal de que falta uma linha. Se a DFC de um ano não for clara, vale a DVA ou o total da DFC, desde que a mesma leitura repita no último exercício a depreciação já aceita.
- **Ano só com o balanço individual.** Vale quando a DFP seguinte repete a receita, o EBIT, o lucro, o ativo e o patrimônio como comparativo. Sem isso, o ano fica sem dado.
- **Imposto.** 34% do EBIT positivo. EBIT negativo não gera imposto nem crédito.
- **Capital de giro.** Clientes (`1.01.03`) mais estoques (`1.01.04`) menos fornecedores (`2.01.02`), fechamento menos abertura da mesma DFP. Contas de longo prazo e terrenos fora dessas linhas não entram. Com as três contas zeradas, o formulário veio em branco e o ano fica sem dado, aqui e na média do Valuation. Redução soma ao caixa.
- **Cinco anos.** Soma do caixa dividida pela soma do EBITDA. Exige todos os anos.
- **Sem percentual.** EBITDA zero ou negativo.
- **Fora.** Bancos, seguradoras e a Itaúsa, cujo EBIT é quase todo lucro de participações.

## Dividendos por ano

Dividendos e JCP que saíram do caixa da controladora em cada exercício, pela mesma leitura da DFC individual usada nos 12 meses. A parte do lucro divide esse valor pelo lucro dos controladores do mesmo ano. O pagamento pode vir do lucro de anos anteriores, e a parte pode passar de 100%. Sem lucro no ano, o percentual não se aplica.

O zero só aparece quando a DFC individual sustenta que nada foi pago e o consolidado não mostra outro pagamento aos sócios. Se mostrar, o ano fica ausente.

As listas somam cinco exercícios e exigem todos eles:

- **Quem mais distribuiu o lucro.** Soma paga dividida pela soma do lucro. Anos de prejuízo diminuem o lucro somado e aumentam o percentual; a tabela mostra quantos foram. Sem lucro na soma, não há percentual.
- **Quem pagou mais do que gerou de caixa.** Soma paga maior que o EBITDA menos o aumento do capital de giro. A ordem é pela parte do pagamento que esse caixa não cobriu; com caixa negativo, é o pagamento inteiro. O imposto fica fora da conta: a alíquota de 34% é maior que a paga por empresas com incentivo fiscal e incluiria na lista quem gerou o bastante. Bancos e seguradoras ficam fora.

## Melhoras e pioras

A lista compara a mesma conta em duas datas, com os valores dos gráficos da Ficha.

- **Período.** O último trimestre contra o mesmo do ano anterior, o último exercício contra o anterior, ou contra o de quatro anos antes. O trimestre é o mais recente que pelo menos metade das empresas já entregou.
- **Unidade.** Margens em pontos percentuais. As outras contas, em percentual ou em reais.
- **Sem percentual.** Quando um dos lados é negativo ou zero, ou quando o valor inicial é menor que 2% da receita do período. Partindo de quase zero, o percentual fica enorme e não informa. Em reais, essas empresas entram.
- **Direção.** Dívida menor conta como melhora. Nas outras contas, melhora é subir.
- **Fora da lista.** Quem não tem uma das datas, ou mudou depois os números do ano anterior na comparação trimestral, aparece com o motivo. Bancos e seguradoras só entram no lucro.

## Resultados por trimestre

`quarterly-results.v1` separa receita, EBIT e lucro dos controladores de cada trimestre. Do 1º ao 3º, vale a coluna de três meses do ITR ou, sem ela, a diferença entre dois acumulados. A CVM não publica o 4º:

`4º trimestre = ano da DFP − nove meses do ITR`

A margem EBIT divide o EBIT pela receita do trimestre. A variação compara com o mesmo trimestre do ano anterior. Ela fica vazia com prejuízo em um dos dois trimestres e quando a empresa mudou depois os números do ano-base.

O trimestre fica ausente, com o motivo, nestes casos:

- **Trimestres que não somam os nove meses.** Diferença acima de 10% retira os dois primeiros trimestres daquela conta, como na receita da Hapvida. No ano seguinte, eles esperam os nove meses.
- **Negócio que saiu do ano.** Se o resultado de operações descontinuadas da DFP passa do dobro do valor dos nove meses, a receita e o EBIT do 4º trimestre ficam ausentes, como na Motiva. O lucro continua.
- **Conta zerada.** Receita, EBIT ou lucro igual a zero é formulário sem preenchimento.
- **Receita do ano menor que a dos nove meses.**

## Beta e custo do capital

`cost-of-capital.v1` estima quanto a empresa precisa render para compensar o risco de quem põe dinheiro nela.

- **Beta.** Inclinação da regressão dos retornos semanais da ação mais negociada sobre os do Ibovespa, em 260 semanas encerradas. Oito empresas usam a unit, que negocia mais, conforme `data/reference/beta-units.json`. Os fechamentos do Yahoo Finance já vêm ajustados por proventos e desdobramentos. O beta usado é dois terços do medido mais um terço, o ajuste de Blume. Com menos de 104 semanas, fica ausente.
- **Juro sem risco.** Taxa de compra do Tesouro Prefixado com Juros Semestrais de vencimento mais próximo de dez anos, menos o risco de crédito do país. Esse risco já está no prêmio e contaria duas vezes.
- **Prêmio de risco do Brasil.** Prêmio total e risco do país publicados por Aswath Damodaran, em `data/reference/country-risk.json`. A atualização é manual, e a coleta avisa no registro da execução depois de 13 meses.
- **Custo do capital próprio.** `juro sem risco + beta × prêmio`.
- **Custo da dívida.** `(CDI + 2%) × (1 − 34%)`. Os 2% são uma premissa igual para todas as empresas.
- **WACC.** Média dos dois custos, ponderada pelo valor de mercado e pela dívida bruta do último balanço. A dívida bruta segue as mesmas contas e revisões da dívida líquida, sem arrendamentos, e precisa fechar com ela e com o caixa.
- **Bancos e seguradoras.** Só o custo do capital próprio, comparado com o ROE.

A diferença é o ROIC ou ROE de 12 meses menos o custo do capital. Abaixo de 2 pontos percentuais, a ficha mostra empate, porque uma mudança pequena nas premissas inverte o sinal. A queda de 13,88% do Ibovespa em 26/10/2026 faz parte da amostra. Exportadoras que sobem com o dólar podem ter beta muito baixo, e isso reduz o custo estimado.

## Últimos balanços

`latest-results.v1` guarda o balanço mais recente de cada empresa e o anterior. Lucro, ROIC ou ROE e dívida líquida/EBITDA usam as contas de 12 meses descritas acima, refeitas para cada data. O lucro do trimestre vem de `quarterly-results.v1` e é comparado com o mesmo trimestre do ano anterior.

- **Balanço anual.** A DFP já traz o ano inteiro, sem soma de trimestres. O capital de abertura vem da coluna comparativa, como no ROIC e no ROE anuais. No teste com as DFPs de 2025, lucro, rentabilidade e dívida saíram iguais aos anuais publicados. BCO ABC, TIM e Cyrela tiveram lacuna em pelo menos um indicador, por exigirem leitura revisada.
- **Formulário em branco.** Receita, EBIT ou lucro iguais a zero contam como dado ausente.
- **Reapresentação.** Os números são os da versão mais recente. A data de entrega é a da primeira.

## Resultados dos últimos 12 meses e preço

A amostra encerra os 12 meses em 30/09/2026. O cálculo soma o resultado de todo o exercício de 2025 ao acumulado de janeiro a setembro de 2026 e subtrai o acumulado equivalente de 2025. Os dois períodos de nove meses vêm da mesma versão do ITR consolidado de 2026. O cálculo usa contas conciliadas e preserva datas, versões e fontes. [Catálogo DFP](https://dados.cvm.gov.br/dataset/cia_aberta-doc-dfp) · [Catálogo ITR](https://dados.cvm.gov.br/dataset/cia_aberta-doc-itr)

Para WEG e Lojas Renner, o NOPAT estimado usa o resultado antes do financeiro e dos tributos da DRE (`3.05`) e aplica alíquota padronizada de 34%. Para Itaú Unibanco, o resultado de 12 meses é o lucro líquido atribuível à controladora (`3.09.01`).

O rendimento implícito de mercado usa NOPAT dividido pelo valor da firma (EV) nas não financeiras e lucro da controladora de 12 meses dividido pela capitalização nos bancos. A capitalização soma o valor de cada classe multiplicado pelas suas ações fora da tesouraria válidas na mesma data. O EV soma à capitalização a dívida líquida e os ajustes pertinentes. A WEG tinha 4.195.829.691 ações ordinárias fora da tesouraria em 30/09/2026. A contagem exata de Lojas Renner permanece indisponível porque o ITR registra a quantidade em milhares. [ITR da WEG](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=161774) · [ITR de Lojas Renner](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=162059)

Em 30/09/2026, a dívida líquida simplificada era de −R$ 937.479.000 na WEG e de R$ 2.074.041.000 em Lojas Renner. O cálculo soma financiamentos e arrendamentos IFRS 16 registrados separadamente e deduz caixa e equivalentes. As aplicações financeiras circulantes são apresentadas à parte. Aplicações não circulantes, derivativos e participações societárias ficam fora dos ajustes. O patrimônio contábil dos não controladores serve como aproximação para o EV. O balanço consolidado de Lojas Renner inclui a Realize, braço de serviços financeiros do grupo. [ITR da WEG](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=161774) · [ITR de Lojas Renner](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=162059)

O ponto retrospectivo de Itaú em 30/09/2026 usa os valores unitários de mercado do último dia da data-base e as quantidades da Nota 19 do demonstrativo IFRS. O cálculo soma 5.617.742.977 ações ordinárias a R$ 48,47 e 5.404.282.925 preferenciais a R$ 44,28, ambas líquidas de tesouraria, para chegar a R$ 511.593.650.014,19 de capitalização. O lucro de 12 meses atribuível à controladora de R$ 47.749.000.000 gera um rendimento implícito de 9,33%. As demonstrações foram divulgadas depois da data-base. Este ponto isolado serve à leitura retrospectiva e fica fora do rendimento corrente, da diferença para o CDI atual e das simulações históricas de investimento. [Nota 19 do Itaú no EDGAR](https://www.sec.gov/Archives/edgar/data/1132597/000113259726000279/condensedconsolidatedfin.htm) · [ITR do Itaú na CVM](https://www.rad.cvm.gov.br/ENETCONSULTA/frmDownloadDocumento.aspx?CodigoInstituicao=1&NumeroSequencialDocumento=161944)

Os fechamentos importados localmente exibem a data do pregão, a coleta e a fonte. Uma observação anterior ao pregão de referência do lote aparece como defasada. O cálculo do rendimento atual e de sua diferença em pontos percentuais para o CDI requer entradas de mercado verificadas.

## Valuation e premissas

### Estimativa automática

O modo automático usa o último exercício comum da seleção. Para companhias de ROIC, o fluxo de caixa livre para a firma é `NOPAT + depreciação e amortização − CAPEX − variação média do capital de giro`. A média usa as variações dos cinco exercícios da janela, cada uma com os saldos de abertura e fechamento da própria DFP. Quando falta um exercício, a média usa os disponíveis e a tela informa quais são. Aquisições e fusões do período também entram na média. O indicador NOPAT/reinvestimento continua com a variação do exercício. Os valores vêm de lotes conciliados pela mesma DFP. O valor estimado do patrimônio deduz a dívida líquida da firma e fica indisponível se essa conta estiver ausente. A estimativa é agregada, sem ajuste de minoritários ou divisão por ações.

A cobertura do DCF depende dos insumos conciliados dos lotes de alavancagem e reinvestimento. O fluxo de caixa pode usar as contas de depreciação e amortização disponíveis mesmo quando o EBITDA do exercício é zero ou negativo. Uma rubrica ambígua ou ausente deixa o fluxo indisponível.

Se a DFC separa a depreciação e a amortização em várias linhas, o cálculo soma todas, inclusive direito de uso (aluguéis) e mais-valia, quando a DVA da mesma DFP confirma o total. A DVA usa a conta `7.04.01` e, se ela não bastar, com a parcela de amortização da `7.04.02`. A diferença pode chegar a 1%, por causa de créditos de PIS e Cofins, e precisa ser menor que a menor linha somada. Ficam fora custos de transação, juros, baixas, perdas, contratos com clientes e despesas antecipadas, mesmo com amortização no nome.

Sem confirmação do total, vale só a D&A principal quando a `7.04.01` a repete exatamente. Nos demais casos, o insumo fica indisponível. O EBITDA inclui os aluguéis. O fluxo do Valuation e o aviso de CAPEX baixo deixam de fora a linha própria de aluguéis: eles são pagos em dinheiro, no financiamento da DFC, e não são repostos com CAPEX. A linha que mistura aluguel e intangível fica inteira, e quem publica tudo em uma conta só não permite a separação. [CPC 09 (R1)](https://www.cpc.org.br/CPC/Documentos-Emitidos/Pronunciamentos/Pronunciamento?Id=40)

Se a DFC agrupa D&A e perdas de ativos, o pipeline aceita a D&A isolada da DVA quando os valores das contas `7.04.01` e `7.02.03` somam exatamente o ajuste agregado da mesma DFP. Na Ambev em 2025, a D&A de R$ 6.396,868 milhões e a perda de ativos de R$ 435,217 milhões conciliam a rubrica de R$ 6.832,085 milhões da DFC. [Demonstrações auditadas da Ambev, pp. 10–11](https://api.mziq.com/mzfilemanager/v2/d/c8182463-4b7e-408c-9d0f-42797662435e/cbe52073-2977-e121-1bda-aec127f1218b?origin=2#page=27)

Uma revisão de nota explicativa pode esclarecer a natureza de uma conta já registrada na DFP. Na Cyrela, a D&A de imobilizado e intangível é R$ 79,338 milhões. A nota 9 identifica a mais-valia registrada à parte como custo de imóveis a comercializar, cujo saldo integra o cálculo de capital de giro. Na Tupy e na Vale, as DFCs auditadas identificam o imobilizado e o intangível no mesmo desembolso registrado no arquivo estruturado. Cada revisão aponta a página do documento e exige conciliação com a versão, o período e os saldos do formulário. [DFP da Cyrela](https://www.rad.cvm.gov.br/ENET/frmGerenciaPaginaFRE.aspx?CodigoTipoInstituicao=1&NumeroSequencialDocumento=155491) · [DFP da Tupy](https://www.rad.cvm.gov.br/ENET/frmGerenciaPaginaFRE.aspx?CodigoTipoInstituicao=1&NumeroSequencialDocumento=155493) · [DFP da Vale](https://www.rad.cvm.gov.br/ENET/frmGerenciaPaginaFRE.aspx?CodigoTipoInstituicao=1&NumeroSequencialDocumento=155313)

Quando a DFC registra uma saída de caixa por aquisição e desenvolvimento de softwares, ela integra o CAPEX de intangível. Na B3, a nota de intangíveis da DFP de 2025 confirma R$ 142,031 milhões em software. [DFP da B3 na CVM](https://www.rad.cvm.gov.br/ENET/frmGerenciaPaginaFRE.aspx?CodigoTipoInstituicao=1&NumeroSequencialDocumento=154935)

Na DFP de 2025 da Copasa, as contas `6.02.11` e `6.02.12` somam R$ 810,108 milhões em imobilizado e intangível, e a de ativos de contrato (`6.02.10`) soma R$ 1,937 bilhão. Com as três no CAPEX, o fluxo-base fica negativo e o modelo não estima um valor terminal. [DFP da Copasa na CVM](https://www.rad.cvm.gov.br/ENET/frmGerenciaPaginaFRE.aspx?CodigoTipoInstituicao=1&NumeroSequencialDocumento=154917) · [Demonstrações financeiras da Copasa](https://api.mziq.com/mzfilemanager/v2/d/8bdb3906-0618-4e78-bbe3-a0be9f02d8cc/a8bbd0bd-ca43-84aa-81af-b18f2a8b4eb9?origin=2)

Para companhias de ROE, o DDM usa dividendos e JCP efetivamente pagos pela companhia. A base soma os desembolsos identificados no financiamento da DFC individual da mesma versão da DFP, em reais e com o sinal de saída convertido para magnitude. Um zero declarado é preservado. Sem a conta identificada ou quando o exercício retrata um perímetro societário anterior, a estimativa fica indisponível.

O fluxo nominal do ano `n` é o fluxo-base multiplicado por `(1 + IPCA em 12 meses)ⁿ`. O valor presente divide o fluxo por `(1 + CDI anualizado)ⁿ`. As duas taxas são as últimas publicadas pelo Banco Central. Se o fluxo-base for positivo e o CDI maior que o IPCA, a perpetuidade do ano 10 é o fluxo projetado do ano 11 dividido por `CDI − IPCA` e descontado por dez anos. Nos demais casos, a tela mostra o valor presente dos dez anos, com a perpetuidade e o total indisponíveis. Com o CDI, o resultado pode superar a estimativa que usaria um prêmio de risco. [IPCA em 12 meses, SGS 13522](https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?method=consultarSeries&series=13522)

O modo automático avisa quando a variação média do capital de giro supera o NOPAT em módulo, porque o modelo repete essa média todos os anos. Também destaca o CAPEX abaixo de 35% e acima de 150% da depreciação e amortização. No segundo caso, o modelo repete um investimento que pode ser de expansão sem o crescimento que ele traria, e o valor pode ficar baixo demais. O valor estimado está na data do balanço. No DCF, a dívida líquida é dessa data e o patrimônio não desconta minoritários. Ele fica negativo quando a dívida líquida supera o valor da firma. O peso da perpetuidade é o valor presente dela dividido pelo total e depende só do IPCA e do CDI.

O CDI é a taxa padrão. A opção **Taxa de desconto** troca o CDI pelo WACC da companhia no DCF e pelo custo do capital próprio no DDM, ambos de `cost-of-capital.v1`. Fluxos, IPCA e dívida líquida não mudam. A perpetuidade passa a exigir essa taxa maior que o IPCA, e o peso dela varia por companhia. Sem custo do capital, a estimativa fica ausente com o motivo. Um WACC abaixo do CDI aumenta o valor estimado, o que pode acontecer em companhias com beta baixo ou muita dívida.

### Crescimento embutido no preço

A conta inverte a estimativa automática: em vez de aplicar o IPCA ao fluxo, procura o crescimento anual e perpétuo `g` que iguala o resultado ao valor de mercado. Com o mesmo crescimento nos dez anos e na perpetuidade, o valor é `fluxo × (1 + g) ÷ (taxa − g)`. Logo, `g = (valor × taxa − fluxo) ÷ (valor + fluxo)`. No DCF, o valor é o de mercado mais a dívida líquida da DFP, e a taxa é o WACC. No DDM, o valor é o de mercado, o fluxo são os dividendos e JCP pagos, e a taxa é o custo do capital próprio. A tela mostra também o resultado com o CDI.

O valor de mercado é do último pregão, e o fluxo e a dívida são do último exercício. A conta exige fluxo e valor da firma positivos. Os avisos usam os mesmos cortes de CAPEX e capital de giro da estimativa automática e dizem se o crescimento pode estar alto ou baixo demais. Crescimento muito acima da economia não se sustenta para sempre: o número mede a expectativa embutida e não é uma previsão. Em bancos, quem distribui pouco do lucro aparece com crescimento maior.

### Cenários manuais

Os cenários usam valores e taxas nominais. O DCF calcula EBIT como receita vezes margem EBIT, aplica a alíquota informada e soma depreciação e amortização ao NOPAT. O CAPEX e o aumento do capital de giro consomem caixa. No DDM, dividendos projetados são o lucro atribuível aos acionistas vezes o payout de cada ano. Previsões de payout e adequação ao capital regulatório ficam a cargo das premissas do usuário.

Os fluxos dos dez anos são descontados a partir do fim de cada ano. A perpetuidade usa o fluxo do último ano multiplicado por (1 + g) e dividido pela diferença entre a taxa de desconto e o crescimento terminal (g). O cálculo exige desconto maior que crescimento, crescimento acima de −100% e fluxo terminal não negativo. O valor do patrimônio no DCF deduz dívida líquida do valor da firma e soma os demais ajustes com o sinal informado. O DDM estima diretamente o patrimônio. A divisão pelo número total de ações produz um valor médio por ação quando existem classes com direitos distintos.

O preço informado permite calcular potencial como valor estimado dividido pelo preço menos um. A margem de segurança é um menos o preço dividido pelo valor estimado e requer valor estimado positivo. Uma matriz varia desconto e crescimento em um ponto percentual de cada lado das premissas. Combinações que violam a condição da perpetuidade ficam indisponíveis.

O desconto parte de WACC ou custo de capital próprio informados. O CDI anualizado, com fonte e data no módulo, pode ser aplicado como cenário alternativo e pode superestimar valor. As referências da CVM de dívida, ajustes e ações são opcionais e datadas. O editor começa com projeções em branco.

## Carteiras e retrospectiva mensal

A carteira é montada pelos nomes oficiais do diretório da CVM e salva neste navegador. A seleção começa com 10 posições e permite 15, 20 ou um tamanho personalizado de 1 a 50. Os pesos iguais dividem a carteira em unidades de 0,0001 ponto percentual e distribuem o restante entre as primeiras posições. Os pesos personalizados usam a mesma precisão, devem ser positivos e somar exatamente 100%. O limite opcional por companhia se aplica aos pesos-alvo. O ranking filtrado pode preencher até dez posições com pesos iguais. O peso por setor soma os pesos-alvo pelo setor declarado no FCA. Atividades parecidas podem aparecer em setores diferentes. Não há limite por setor.

Em Carteiras, **Exportar carteira em JSON** cria uma cópia editável da composição, dos pesos e dos parâmetros válidos no formulário. **Importar carteira em JSON** lê o arquivo local e exige os nomes exatos da seleção atual da CVM. Revise os campos importados e use **Salvar carteira** para aplicar a composição ao simulador. As séries de retorno total são carregadas em separado no Simulador.

O simulador retrospectivo aplica a seleção atual a séries mensais de retorno total em reais. O navegador verifica o JSON carregado. Cada posição exige um nível positivo por mês e as datas de pregão precisam coincidir entre todas as posições. A janela precisa ser contínua. O período desde o início do ano usa dezembro do ano anterior como base. As demais opções cobrem de um a sete anos ou um intervalo personalizado de 1 a 600 meses.

### Rentabilidade dos ativos e da carteira

O lote diário guarda o ticker, os níveis ajustados e a data do último pregão. Semana, mês e ano correntes são contados até essa data-base. A tela também calcula o último mês e ano fechados, um mês acumulado, 12 meses e dois a cinco anos. Para cada limite, escolhe o último pregão presente no lote até o dia de referência, dentro de sete dias corridos. Cada ativo precisa ter observações nas duas datas comuns. O retorno acumulado usa `nível final / nível inicial − 1`.

A rentabilidade bruta da carteira soma os retornos ponderados pelos pesos iniciais e depende de dados de todas as posições. A retrospectiva usa o último pregão registrado de cada mês encerrado, até sete dias antes do fim do mês, e exige o mesmo pregão em todas as posições. Se o fim do mês cair no fim de semana, a série até a última sexta-feira já permite incluir esse mês. A simulação aplica os aportes, custos, rebalanceamento e tributo final informados. As lacunas ficam indisponíveis.

### Formato do arquivo local

| Campo                     | Conteúdo                                                                                                                                                                                          |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion` e `basis` | Literais `"1.0.0"` e `"total-return-brl"`.                                                                                                                                                        |
| `source`                  | `name`, `retrievedAt` em ISO 8601 com fuso e `methodology` com a descrição da série. O campo `url` HTTPS é opcional.                                                                              |
| `assets`                  | Cada série contém `company` com o nome oficial exato, `instrument` com o código do ativo e `observations` com objetos `{ date, level }`. A data usa `AAAA-MM-DD` e o nível é numérico e positivo. |
| `benchmarks`              | Lista opcional de séries com `symbol` igual a `IBOV`, `IDIV` ou `SMAL11` e `observations` no mesmo formato.                                                                                       |

O formato mensal tem limite de 2 MiB. O formato diário permite até 16 MiB e usa também `frequency: "daily"` e `asOf` igual ao último pregão do lote. As observações diárias de cada série estão em ordem crescente e são únicas por pregão. Os níveis representam uma série com reinvestimento incorporado. O simulador aplica a razão entre dois níveis consecutivos para atualizar a posição.

### Fluxos, custos e métricas

O capital inicial e cada aporte bruto são alocados segundo os pesos-alvo após o custo de compra informado. Esse custo é a taxa por operação aplicada ao valor bruto que entra. A cada mês, o simulador atualiza as posições pela variação de seus níveis e depois registra o aporte. Com rebalanceamento mensal, calcula a soma das diferenças absolutas entre o valor de cada posição e seu alvo após o aporte. Aplica a taxa de custo a esse giro estimado e redistribui o saldo líquido pelos pesos-alvo. O período final recebe o aporte e seu custo de compra, sem rebalanceamento adicional.

O tributo hipotético é a alíquota informada sobre a parcela positiva do ganho ao final, após os custos de transação. O ganho antes de tributo é o patrimônio final menos o capital inicial e os aportes. O patrimônio e o lucro líquidos descontam esse tributo ao final. As posições remanescentes são avaliadas pelo último nível disponível, sem custo de liquidação.

A contribuição por ativo soma as variações de mercado em reais dos saldos de abertura de cada mês e deduz os custos atribuídos à posição. A compra inicial e os aportes distribuem seus custos pelos pesos-alvo. O rebalanceamento atribui custos conforme o giro de cada posição. A soma dessas contribuições corresponde ao ganho antes do tributo da carteira. A participação de cada posição no patrimônio final antes do tributo forma o peso final. O maior peso indica a concentração da carteira ao encerrar a janela.

A correlação de Pearson usa a variação percentual entre níveis mensais consecutivos dos ativos. Todos os pares usam a mesma janela da retrospectiva. O coeficiente vai de −1 a +1 e fica indisponível com menos de três retornos ou sem variação em uma das séries.

O retorno ponderado pelo tempo encadeia as variações mensais após custos de transação, retirando o aporte bruto da variação do mês e incorporando o custo de compra inicial. A série mensal e as métricas de retorno e risco são calculadas antes do tributo final. O retorno por ano agrupa os fatores mensais pelo ano de encerramento do período, com o custo inicial no primeiro grupo e indicação de meses cobertos. O CAGR anualiza o retorno pelo número de dias corridos dividido por 365,2425. A volatilidade usa o desvio-padrão amostral dos retornos mensais multiplicado pela raiz de 12 e exige ao menos dois retornos mensais. O drawdown mede a queda em relação ao pico anterior da série mensal de retorno acumulado, com pico inicial antes do custo da primeira compra.

O retorno total e o CAGR de IBOV, IDIV e SMAL11 usam os níveis declarados no arquivo para as mesmas datas da carteira. Custos e tributo parametrizados se aplicam à carteira simulada. O Sharpe aguarda uma série histórica de taxa livre de risco alinhada a cada mês.

A retrospectiva está sujeita ao viés da seleção atual. A modalidade historicamente investível aguarda dados que permitam reconstruir o universo, as empresas deslistadas, o ranking e as informações disponíveis em cada decisão. [Fontes e premissas de cobertura](DATA_SOURCES.md#séries-para-a-retrospectiva)

## Métricas e modelos previstos

Os próximos marcos da [especificação](SPEC.md#13-plano-por-marcos-e-definição-de-pronto) detalham as métricas e os modelos abaixo.

| Domínio             | Método previsto                                                                                                                                                                                                                                                                                        |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Universo            | União das carteiras de IBOV, SMLL e IDIV na data-base do recorte anual. Uma linha por companhia brasileira, com todas as afiliações e as classes presentes na composição. A classe mais líquida requer dados de volume.                                                                                |
| Qualidade           | ROE com lucro atribuível e patrimônio líquido médio da controladora para bancos e seguradoras. ROIC estimado com NOPAT e capital investido médio para as demais companhias. Série de ao menos cinco exercícios quando disponível.                                                                      |
| Spread de qualidade | Diferença em pontos percentuais entre ROIC ou ROE e a referência prefixada brasileira de aproximadamente dez anos, alinhada à janela histórica do exercício.                                                                                                                                           |
| Preço               | Rendimento operacional implícito pelo NOPAT TTM sobre o EV de mercado para não financeiras ou pelo lucro líquido TTM sobre a capitalização de mercado para bancos. Usar o fechamento do último pregão válido.                                                                                          |
| Ranking             | Comparar nível de retorno, spread, estabilidade, preço e crescimento ou reinvestimento com pares adequados. Divulgar critérios, pesos e exclusões.                                                                                                                                                     |
| Valuation           | DCF de fluxo de caixa livre para a firma em não financeiras e DDM para bancos. Projetar cenários com premissas editáveis e taxas de desconto adequadas a cada modelo.                                                                                                                                  |
| Backtest            | Identificar a retrospectiva de uma carteira escolhida hoje. Na simulação historicamente investível, reconstruir o universo e usar as informações que eram públicas em cada decisão. Calcular os retornos com séries que tratam proventos, eventos corporativos e deslistagens quando houver cobertura. |

A referência pública de dez anos é um custo de oportunidade. O desconto de valuation considera o risco e a estrutura do modelo. A avaliação de uma vantagem competitiva duradoura exige também análise qualitativa.

As fórmulas, os ajustes contábeis, a composição do universo e as condições de comparabilidade estão nas seções 2 a 8 da [especificação](SPEC.md). As fontes candidatas e suas pendências estão em [Fontes de dados](DATA_SOURCES.md).

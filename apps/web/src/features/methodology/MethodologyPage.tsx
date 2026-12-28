import { Badge, ButtonLink, PageHeader, Panel, Table } from '../../shared/ui';
import './methodology.css';

const factors = [
  {
    name: 'Rentabilidade',
    scope: 'ROIC e ROE',
    text: 'ROIC estimado ou ROE dos últimos 12 meses, sobre a média do balanço mais recente e do balanço da mesma data do ano anterior. Maior é melhor.',
  },
  {
    name: (
      <>
        NOPAT/
        <wbr />
        reinvestimento
      </>
    ),
    scope: 'Só ROIC',
    text: 'NOPAT dividido pelo reinvestimento do último exercício, que soma o CAPEX (imobilizado, intangível, ativos de contrato, propriedades para investimento, ativos biológicos e frota) à variação do capital de giro (contas a receber mais estoques, menos fornecedores). Exige reinvestimento positivo. Maior é melhor.',
  },
  {
    name: (
      <>
        Dívida líquida/
        <wbr />
        EBITDA
      </>
    ),
    scope: 'Só ROIC',
    text: 'Empréstimos e financiamentos menos caixa e equivalentes, no balanço mais recente, divididos pelo EBITDA estimado dos últimos 12 meses. O EBITDA soma o EBIT à depreciação e amortização. Exige EBITDA positivo. Menor é melhor.',
  },
  {
    name: 'Drawdown do ROIC',
    scope: 'Só ROIC',
    text: 'Maior queda do ROIC, em pontos percentuais, entre um pico e um ano posterior nos últimos cinco exercícios. Exige os cinco valores. Menor é melhor.',
  },
  {
    name: 'Crescimento',
    scope: 'ROIC e ROE',
    text: 'Crescimento anualizado do NOPAT, ou do lucro da controladora no grupo de ROE, em cinco exercícios. O primeiro e o último valor precisam ser positivos. Maior é melhor.',
  },
  {
    name: 'Preço',
    scope: 'ROIC e ROE',
    text: 'NOPAT dos últimos 12 meses dividido pelo valor da firma (valor de mercado mais dívida líquida). No grupo de ROE, lucro da controladora dividido pelo valor de mercado. Maior é melhor.',
  },
] as const;

export function MethodologyPage() {
  return (
    <div className="feature-page module-page">
      <PageHeader
        title="Metodologia"
        description="Veja de onde vêm os dados, como o ranking pontua as empresas e quais são os limites das estimativas."
      />
      <div className="methodology-sections">
        <Panel className="methodology-panel" aria-labelledby="methodology-cvm">
          <h2 id="methodology-cvm">Dados contábeis da CVM</h2>
          <p>
            A página Empresas reúne a seleção anual e consulta as demonstrações consolidadas da CVM.
            Os detalhes de cada exercício mostram as contas do cálculo e o formulário de origem
            quando disponíveis. As lacunas informam o motivo.
          </p>
          <ButtonLink to="/empresas" className="methodology-link">
            Consultar contas da CVM
          </ButtonLink>
        </Panel>
        <Panel className="methodology-panel" aria-labelledby="methodology-universe">
          <h2 id="methodology-universe">Universo de análise</h2>
          <p>
            O recorte anual reúne companhias brasileiras presentes em pelo menos um dos três índices
            na data-base. O diretório público usa os nomes do cadastro da CVM. A consulta local
            mantém as classes e afiliações, e a escolha do ticker representativo depende de volume.
          </p>
          <ul className="methodology-indexes" aria-label="Índices elegíveis" role="list">
            <li>
              <Badge>IBOV</Badge> Ibovespa
            </li>
            <li>
              <Badge>SMLL</Badge> Índice Small Cap
            </li>
            <li>
              <Badge>IDIV</Badge> Índice Dividendos
            </li>
          </ul>
        </Panel>

        <Panel className="methodology-panel" aria-labelledby="methodology-returns">
          <h2 id="methodology-returns">Rentabilidade</h2>
          <Table aria-labelledby="methodology-returns">
            <thead>
              <tr>
                <th scope="col">Métrica</th>
                <th scope="col">Base de cálculo</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">ROE de bancos e seguradoras</th>
                <td>
                  Lucro líquido atribuível à controladora dividido pelo patrimônio líquido médio da
                  controladora.
                </td>
              </tr>
              <tr>
                <th scope="row">ROIC estimado</th>
                <td>
                  Para as demais companhias, EBIT após a alíquota padronizada de 34%, dividido pelo
                  capital investido médio. Na abertura e no fechamento, o capital investido é o
                  patrimônio líquido mais empréstimos e financiamentos de curto e longo prazo, menos
                  caixa e equivalentes.
                </td>
              </tr>
              <tr>
                <th scope="row">Diferença para o CDI atual</th>
                <td>
                  ROIC ou ROE de 12 meses, ou do último exercício, menos o CDI anualizado mais
                  recente, em pontos percentuais.
                </td>
              </tr>
            </tbody>
          </Table>
          <p>
            O CDI atual é a taxa livre de risco provisória. A comparação aparece nos últimos 12
            meses e no último exercício, com a data da taxa. Anos anteriores ficam sem essa
            diferença, pois ainda não há uma série histórica de juros compatível.
          </p>
          <p>
            Em Empresas, <strong>Comparar histórico</strong> mostra os cinco exercícios de uma
            companhia ou coloca duas lado a lado quando usam o mesmo indicador. As lacunas informam
            o motivo.
          </p>
        </Panel>

        <Panel className="methodology-panel" aria-labelledby="methodology-ranking">
          <h2 id="methodology-ranking">Fatores e pontuação do ranking</h2>
          <p>
            O ranking separa as empresas em dois grupos. Bancos e seguradoras usam ROE. As demais
            usam ROIC. Cada empresa é comparada só com o próprio grupo.
          </p>
          <Table aria-label="Fatores do ranking">
            <thead>
              <tr>
                <th scope="col">Fator</th>
                <th scope="col">Como é calculado</th>
              </tr>
            </thead>
            <tbody>
              {factors.map(({ name, scope, text }) => (
                <tr key={text}>
                  <th scope="row">{name}</th>
                  <td>
                    <strong>{scope}.</strong> {text}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p>
            Cada fator vira um Z-score, que mede a distância até a média do grupo em desvios-padrão.
            Acima de zero é melhor que a média. Em dívida e drawdown o sinal é invertido, porque
            menos é melhor. Um fator com o mesmo valor em todas as empresas vale zero.
          </p>
          <ul className="methodology-list">
            <li>
              <strong>Pontuação final com ROIC.</strong> Média dos seis Z-scores, com pesos iguais.
            </li>
            <li>
              <strong>Pontuação final com ROE.</strong> Média de três Z-scores, com pesos iguais:
              rentabilidade, crescimento e preço.
            </li>
            <li>
              <strong>Pontuação contábil.</strong> Média dos cinco fatores de ROIC que vêm da CVM,
              sem preço.
            </li>
          </ul>
          <p>
            Se faltar um dos fatores exigidos, a empresa fica sem aquela pontuação. Os filtros mudam
            a lista e a posição exibida. O Z-score continua calculado com o grupo inteiro.
          </p>
          <ButtonLink to="/screener" className="methodology-link">
            Abrir rankings
          </ButtonLink>
        </Panel>

        <Panel className="methodology-panel" aria-labelledby="methodology-price">
          <h2 id="methodology-price">Preço e rendimento implícito</h2>
          <p>
            O valor de mercado soma, por classe de ação, o preço de fechamento do Yahoo Finance
            vezes as ações do último balanço enviado à CVM, sem tesouraria. Desdobramentos
            posteriores entram na conta. Emissões e recompras posteriores ficam fora. A coleta roda
            após o fechamento, em dias úteis, e a tela mostra a data do pregão. Sem preço, o fator e
            as pontuações finais ficam indisponíveis.
          </p>
          <p>
            O cálculo usa a DFP anual mais recente com dados disponíveis até o pregão. Por isso, o
            exercício pode variar entre as empresas. O valor da firma precisa ser positivo.
          </p>
        </Panel>

        <Panel className="methodology-panel" aria-labelledby="methodology-multiples">
          <h2 id="methodology-multiples">Múltiplos</h2>
          <p>
            P/L, P/VP e P/Receita dividem o valor de mercado pelo lucro dos controladores, pelo
            patrimônio dos controladores e pela receita líquida. EV/EBITDA, EV/EBIT e EV/Receita
            somam a dívida líquida ao valor de mercado. O dividend yield divide os dividendos e JCP
            pagos no ano pelo valor de mercado. As contas são do último balanço anual.
          </p>
          <p>
            Com denominador negativo ou zero, o múltiplo não se aplica. A quantidade de ações só
            aparece quando o lucro por ação da mesma DFP confirma o número publicado pela CVM.
          </p>
          <ButtonLink to="/multiplos" className="methodology-link">
            Ver múltiplos
          </ButtonLink>
        </Panel>
        <Panel className="methodology-panel" aria-labelledby="methodology-valuation">
          <h2 id="methodology-valuation">Estimativa automática por DCF e DDM</h2>
          <ul className="methodology-list">
            <li>
              <strong>DCF, para empresas com ROIC.</strong> O fluxo de caixa é o NOPAT mais
              depreciação e amortização, menos CAPEX e menos a variação média do capital de giro em
              cinco exercícios. O valor do patrimônio desconta a dívida líquida.
            </li>
            <li>
              <strong>DDM, para empresas com ROE.</strong> O fluxo são os dividendos e JCP pagos no
              exercício.
            </li>
          </ul>
          <p>
            O fluxo do último exercício cresce pelo IPCA de 12 meses durante dez anos e é trazido a
            valor presente pelo CDI ou, se você escolher, pelo WACC da companhia. Em bancos e
            seguradoras, a segunda opção é o custo do capital próprio. A perpetuidade começa depois
            do ano 10 e mantém o mesmo crescimento. Ela só é calculada quando o fluxo é positivo e a
            taxa supera o IPCA. Nos demais casos, a tela mostra apenas o valor presente dos dez
            anos.
          </p>
          <p>
            O crescimento embutido no preço faz a conta inversa. Ele parte do valor de mercado e
            mostra quanto o fluxo precisaria crescer por ano, para sempre, com o custo do capital da
            companhia no desconto.
          </p>
          <p>
            Nas premissas manuais, você informa as projeções, a taxa de desconto e o crescimento.
          </p>
          <ButtonLink to="/valuation" className="methodology-link">
            Abrir Valuation
          </ButtonLink>
        </Panel>

        <Panel className="methodology-panel" aria-labelledby="methodology-limits">
          <h2 id="methodology-limits">Limites das estimativas</h2>
          <ul className="methodology-list">
            <li>
              <strong>Investimento.</strong> O CAPEX soma as compras identificadas na DFC. Algumas
              transmissoras não separam o gasto com obras, e nelas o NOPAT/reinvestimento e o DCF
              parecem melhores do que são. Em empresas em expansão, o DCF repete o investimento
              todos os anos e pode ficar baixo demais.
            </li>
            <li>
              <strong>Capital de giro.</strong> O DCF usa a média das variações de cinco exercícios.
              Aquisições e fusões do período também entram na média.
            </li>
            <li>
              <strong>Taxa de desconto.</strong> O CDI não inclui prêmio de risco, e o valor pode
              ficar alto demais. O WACC inclui o risco de cada companhia, mas depende do beta e das
              premissas do custo do capital.
            </li>
            <li>
              <strong>Dívida.</strong> A conta usa os empréstimos e financiamentos da DFP e desconta
              só caixa e equivalentes. Dívida registrada em outra conta e aplicações financeiras
              ficam de fora. Quando a dívida zero contradiz o que a companhia divulga, o dado fica
              indisponível, em revisão.
            </li>
            <li>
              <strong>Data do balanço.</strong> O valor estimado parte do último balanço anual. Ele
              é o total da companhia, sem descontar minoritários e sem divisão por ação.
            </li>
            <li>
              <strong>Imposto.</strong> O NOPAT aplica 34% a todas as empresas. A alíquota efetiva
              pode ser outra.
            </li>
          </ul>
          <p>
            As contas usam dados públicos e premissas simples. Elas ajudam a comparar empresas e não
            são recomendação de investimento.
          </p>
        </Panel>

        <Panel className="methodology-panel" aria-labelledby="methodology-sources">
          <h2 id="methodology-sources">Fontes e disponibilidade</h2>
          <p>
            Os demonstrativos vêm dos dados abertos da CVM e os preços, do Yahoo Finance. O Banco
            Central publica o CDI anualizado na série SGS 4389 e o IPCA de 12 meses na série SGS
            13522. Um dado ausente fica indisponível, com o motivo.
          </p>
        </Panel>
        <Panel className="methodology-panel" aria-labelledby="methodology-backtest">
          <h2 id="methodology-backtest">Carteiras e retrospectiva mensal</h2>
          <p>
            Em Carteiras, o peso por setor usa o setor informado por cada companhia no cadastro da
            CVM. Atividades parecidas podem aparecer em setores diferentes.
          </p>
          <p>
            O simulador aplica a composição escolhida hoje a séries mensais de retorno total em
            reais. As posições precisam ter observações no mesmo pregão de cada mês da janela.
            Aportes entram ao fim do mês. Custos entram nas métricas de retorno e risco, e o tributo
            informado é aplicado ao ganho positivo no fim da simulação. O arquivo com as séries é
            fornecido por você.
          </p>
          <ButtonLink to="/simulador" className="methodology-link">
            Abrir simulador
          </ButtonLink>
        </Panel>
      </div>
    </div>
  );
}

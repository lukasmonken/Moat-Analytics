# Comparativos da CVM de 2025

`annual-cvm-2025.json.gz` reúne a seleção e os cinco snapshots de 2025. A base vem da revisão `a327b3a` e incorpora os dividendos e JCP da revisão `3e8c6d3`, além da revisão de D&A e CAPEX para ampliar a cobertura do DCF. As chaves são os nomes dos arquivos em `data/public`, sem a extensão `.json`. Cada lote preserva o manifesto e as referências da respectiva revisão. A seleção contém os nomes oficiais das empresas. Os dados derivados são disponibilizados sob ODbL 1.0. [Fontes dos comparativos](../../docs/DATA_SOURCES.md)

Os testes que conferem valores contábeis de 2025 e a reprodução de telas desse período usam esta referência fixa. Os testes de atualização anual leem os arquivos correntes em `data/public`.

A referência é anterior à revisão de dívida da Allos e ainda traz os valores calculados com dívida zero. Eles servem só para conferir as fórmulas. O site usa os arquivos de `data/public`.

`allos-2025.json` traz os registros da Allos em ROIC, dívida e reinvestimento com a dívida confirmada nas notas auditadas. Os testes de navegador da companhia combinam esses registros com a referência de 2025.

// Rode com: node --test testes/
// Correção automática das fichas do Estoque ABB (dados inventados, nenhuma ficha real de aluno).
const test = require('node:test');
const assert = require('node:assert/strict');

const ler = () => import('../projetos/avaliacao/ler-ficha.mjs');
const cor = () => import('../projetos/avaliacao/corrigir-abb.mjs');

const L = (...c) => ({ k: 'linha', c });
const P = (t) => ({ k: 'p', t });
const IMG = { k: 'img' };

// Ficha completa e certa, no formato do fluxo (igual ao que sai do DOCX)
function fichaCerta() {
    return [
        L('Nome(s):', 'Ana Exemplo\nBruno Teste', 'Turma:', 'Info 2025'),
        P('Parte A · O catálogo da loja'),
        L('Caixa', 'À esquerda (menor)', 'À direita (maior ou igual)'),
        L('45', '20', '60'), L('20', '10', '30'), L('60', '50', '70'),
        L('10', 'vazio', 'vazio'), L('30', 'vazio', 'vazio'), L('50', '', ''), L('70', 'vazio', 'vazio'),
        L('#', 'Pergunta', 'Minha previsão (antes)', 'No simulador (depois)', 'Se errou, por quê?'),
        L('A2', 'Quantos níveis…', '3 níveis; folhas 10, 30, 50 e 70', 'certo', ''),
        L('A3', 'Se o código 45…', 'À direita do 45', 'À esquerda do 50', 'Esqueci que igual vai para a direita e desce até o 50'),
        IMG,
        P('Parte B · O leitor do caixa e o relatório'),
        L('B1', '…', '45 → 20 → 30, 3 caixas', '', ''),
        L('B2', '…', '4 caixas: 10, 50, 60 e 70', '', ''),
        L('B3', '…', '45, 60, 50', '', ''),
        L('B4', '…', '10, 20, 30, 45, 50, 60, 70', '', ''),
        L('B5', '…', 'Fica em ordem crescente porque visita a esquerda, depois o nó e depois a direita', '', ''),
        P('Parte C · Seus dois produtos'),
        L('', 'Código', 'Entrou à esquerda ou à direita de qual caixa?'),
        L('Produto 1 (X)', '25', 'À esquerda do 30'),
        L('Produto 2 (Y)', '65', 'À esquerda do 70'),
        IMG,
        L('C2 · Busca pelo seu Produto 1 (X)', 'Caminho que o leitor percorreu', 'Caixas visitadas'),
        L('No campo código, digite de novo…', '45 → 20 → 30 → 25', '4'),
        P('Parte D · Cadastro em ordem crescente'),
        P('Descreva em uma frase a forma que a árvore tomou e cole a imagem da árvore (Copiar imagem).'),
        L('A árvore virou uma linha inclinada para a direita'),
        IMG,
        L('D2', 'Quantos níveis?', '3', '7'),
        L('D3', 'Quantas caixas?', '3 caixas', '7 caixas'),
        L('D4', 'A lista do em_ordem mudou em relação à Parte A?   (   ) Sim    ( x ) Não\nO que piorou na prática para a loja?\nA busca ficou mais lenta'),
        P('Parte E · Missões'),
        L('1 · Monte a árvore', 'Os 7 números: 43, 40, 41, 79, 19, 76, 70', 'Raiz: 43', '0'),
        L('2 · Ordem de visita (em_ordem)', 'Menor e maior nó: 10 e 96', 'Lista final gerada: 10, 12, 33, 35, 53, 58, 94, 96', '1'),
        L('3 · Caminho da busca', 'Valor buscado: 64', 'Encontrou? (  ) Sim  (x) Não   Caminho: 28, 76, 54', '0'),
        IMG, IMG, IMG,
        P('Parte F · Para fechar, com as suas palavras'),
        P('1. Num estoque com 100.000 produtos, por que procurar numa ABB bem distribuída é muito mais rápido do que procurar numa lista comum?'),
        L('Porque a cada comparação a busca descarta metade das caixas restantes'),
        P('2. Pelo que você viu na Parte D, por que cadastrar códigos já em ordem crescente (1, 2, 3, 4...) atrapalha a árvore?'),
        L('Porque a árvore vira uma linha para a direita e a busca fica lenta'),
        P('3. Cite uma previsão que você errou (ou uma dificuldade nas missões) e o que mudou no seu jeito de entender a ABB.'),
        L('Errei a A3, achei que o 45 repetido ficava do lado do outro 45'),
        L('Entrega'),
    ];
}

test('ficha completa e certa tira 10, com grupo separado e erro explicado sem perder ponto', async () => {
    const C = await cor();
    const r = C.corrigir(fichaCerta(), '2025_ANA.docx');
    assert.deepEqual(r.nomes, ['Ana Exemplo', 'Bruno Teste']);
    assert.equal(r.turma, 'Info 2025');
    const faltando = r.itens.filter((i) => i.pontos < i.max).map((i) => `${i.id}: ${i.pontos}/${i.max}`);
    assert.deepEqual(faltando, []);
    assert.equal(r.nota, 10);
    const soma = C.CRITERIOS.reduce((a, c) => a + c.max, 0);
    assert.equal(soma, 10);
});

test('respostas próximas ganham parte do item; X repetido no catálogo gera aviso e a busca para no primeiro igual', async () => {
    const C = await cor();
    const f = fichaCerta();
    const troca = (rot, nova) => { const i = f.findIndex((e) => e.k === 'linha' && e.c[0] === rot); f[i] = nova; };
    troca('B1', L('B1', '…', '45, 20 e 30. Foram 4.', '', ''));               // caminho certo, contagem errada
    troca('Produto 1 (X)', L('Produto 1 (X)', '20', 'esquerda do 30'));      // 20 já existe; entra à direita do 20 e à esquerda do 30
    troca('No campo código, digite de novo…', L('No campo código…', '45 - 20 - 30 - 20', '4 caixas'));
    const r = C.corrigir(f, 'x.docx');
    const it = (id, crit) => r.itens.find((i) => i.id === id && (!crit || i.crit === crit));
    assert.equal(it('B1', 2).pontos, 0.14);
    assert.equal(it('pos-X').pontos, 0.3);
    assert.equal(it('C2').pontos, 0);
    assert.match(it('C2').esperado, /^45 → 20 · 2 caixas$/);
    assert.ok(r.alertas.some((a) => /X = 20 já existia/.test(a)));
});

test('documento vazio vira nota 0 com aviso; nome em branco usa o nome do arquivo', async () => {
    const C = await cor();
    const vazio = C.corrigir([], 'Fulana Teste - Laboratório - Árvore Binária de Busca.docx');
    assert.equal(vazio.nota, 0);
    assert.deepEqual(vazio.nomes, ['Fulana Teste']);
    assert.match(vazio.alertas[0], /vazio/);
    const f = fichaCerta(); f[0] = L('Nome(s):', '', 'Turma:', '');
    const r = C.corrigir(f, '209900000001_CICLANO EXEMPLO.docx');
    assert.deepEqual(r.nomes, ['CICLANO EXEMPLO']);
    assert.equal(C.matriculaDoArquivo('209900000001_CICLANO EXEMPLO.docx'), '209900000001');
});

test('marcações e nomes de grupo em vários formatos', async () => {
    const C = await cor();
    assert.equal(C.marca('(   ) Sim    (x) Não'), 'nao');
    assert.equal(C.marca('( X) Sim (  ) Não'), 'sim');
    assert.equal(C.marca('( ) Sim ( ) Não'), null);
    assert.deepEqual(C.separarNomes('Maria Exemplo / Joana Teste'), ['Maria Exemplo', 'Joana Teste']);
    assert.deepEqual(C.separarNomes('Paula Souza e Érica Lima'), ['Paula Souza', 'Érica Lima']);
    assert.deepEqual(C.separarNomes('Rui, Leda; Caio'), ['Rui', 'Leda', 'Caio']);
});

test('leitor de DOCX: tabelas viram linhas, imagens contam uma vez e texto interno da imagem é ignorado', async () => {
    const R = await ler();
    const t = (s) => `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`;
    const xml = `<?xml version="1.0"?><w:document><w:body>${t('Parte A · O catálogo')}
        <w:tbl><w:tr><w:tc>${t('A2')}</w:tc><w:tc>${t('3 níveis')}<w:p><w:r><w:t xml:space="preserve">folhas </w:t></w:r><w:r><w:t>10</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><mc:AlternateContent><mc:Choice><w:drawing><wp:align>center</wp:align></w:drawing></mc:Choice><mc:Fallback><w:pict/></mc:Fallback></mc:AlternateContent></w:r></w:p></w:tc></w:tr></w:tbl>
        ${t('fim &amp; ponto')}</w:body></w:document>`;
    const fl = R.fluxoXml(xml, R.MAPA_DOCX);
    assert.deepEqual(fl, [
        { k: 'p', t: 'Parte A · O catálogo' },
        { k: 'linha', c: ['A2', '3 níveis\nfolhas 10'] },
        { k: 'linha', c: [''] },
        { k: 'img' },
        { k: 'p', t: 'fim & ponto' },
    ]);
});

test('leitor de PDF: monta a linha da tabela pelas colunas do cabeçalho e pelas bordas', async () => {
    const R = await ler();
    const it = (x, y, s) => ({ x, y, w: s.length * 5, s });
    const pag = {
        itens: [
            it(62, 747, '#'), it(97, 747, 'Pergunta'), it(240, 753, 'Minha previsão'), it(344, 753, 'No simulador'), it(448, 753, 'Se errou, por'),
            it(62, 683, 'A2'), it(97, 701, 'Quantos níveis'), it(240, 707, 'Altura: 3'), it(240, 683, 'Folhas: 10, 30'), it(344, 707, 'Certo'),
            it(62, 605, 'A3'), it(97, 618, 'Se o código'), it(240, 630, 'À esquerda'), it(240, 617, 'do 50'),
        ],
        imagens: [500],
        bordas: [{ y: 735, x0: 57, x1: 540 }, { y: 655, x0: 57, x1: 540 }, { y: 570, x0: 57, x1: 540 }],
    };
    const linhas = R.fluxoPdf([pag]).filter((e) => e.k === 'linha');
    assert.deepEqual(linhas.map((l) => l.c), [
        ['A2', 'Quantos níveis', 'Altura: 3\nFolhas: 10, 30', 'Certo', ''],
        ['A3', 'Se o código', 'À esquerda\ndo 50', '', ''],
    ]);
});

test('leitor de RTF: células, linhas e imagem', async () => {
    const R = await ler();
    const rtf = String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}Parte A \'b7 cat\'e1logo\par\intbl A2\cell 3 n\'edveis\cell\row{\pict\pngblip 89504e}\par}`;
    assert.deepEqual(R.fluxoRtf(rtf), [
        { k: 'p', t: 'Parte A · catálogo' },
        { k: 'linha', c: ['A2', '3 níveis'] },
        { k: 'img' },
    ]);
});

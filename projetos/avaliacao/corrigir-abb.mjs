/**
 * CORREÇÃO AUTOMÁTICA DA FICHA DO LABORATÓRIO ESTOQUE ABB (nota de 0 a 10)
 *
 * Entrada: o fluxo de ler-ficha.mjs. Saída: nomes, turma e cada item avaliado com
 * pontos, máximo, o que o aluno escreveu e o que se esperava.
 *
 * Critérios (somam 10), os mesmos do plano de aula:
 *   1. Previsões feitas ................................ 2,0
 *   2. Conferência e correção explicada (+ imagem A) ... 2,0
 *   3. Parte C · produtos X e Y ........................ 1,5
 *   4. Parte D · cadastro em ordem ..................... 1,5
 *   5. Parte E · missões (+ imagens dos cupons) ........ 2,0
 *   6. Parte F · reflexão .............................. 1,0
 * Erro valorizado: previsão errada não perde ponto se foi corrigida no simulador e explicada.
 * Respostas próximas ganham parte dos pontos (ex.: caminho certo e contagem errada).
 */
import { coerencia } from './codigo-cupom.mjs?v=2026.12.17b';

const CATALOGO = [45, 20, 60, 10, 30, 50, 70];
export const GABARITO_A1 = { 45: [20, 60], 20: [10, 30], 60: [50, 70], 10: [null, null], 30: [null, null], 50: [null, null], 70: [null, null] };

/* ------------------------------------------------------------ utilidades */
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const nums = (s) => (String(s ?? '').match(/\d+/g) || []).map(Number);
const palavras = (s) => norm(s).split(/[^a-z0-9]+/).filter(Boolean).length;
const r2 = (x) => Math.round(x * 100) / 100;
/** "certo", "correto", "igual" na coluna do simulador = confirma a previsão. */
const confirma = (s) => /^(certo|correto|acertei|acertou|igual|igual a previsao|mesmo|mesma coisa|ok|sim|confere|isso|nao errei|não errei)\.?!?$/.test(norm(s));
/** Sequência a aparece seguida dentro de b. */
const contemSeq = (b, a) => b.some((_, i) => a.every((v, j) => b[i + j] === v));

function insere(arv, v) {
    // árvore como mapa valor -> {e, d}; regra: menor à esquerda, maior ou igual à direita
    const no = { v, e: null, d: null };
    if (!arv.raiz) { arv.raiz = no; return { pai: null, lado: null }; }
    let p = arv.raiz;
    for (;;) {
        const lado = v < p.v ? 'e' : 'd';
        if (!p[lado]) { p[lado] = no; return { pai: p.v, lado }; }
        p = p[lado];
    }
}
function busca(arv, v) {
    const cam = []; let p = arv.raiz;
    while (p) { cam.push(p.v); if (p.v === v) return { cam, achou: true }; p = v < p.v ? p.e : p.d; }
    return { cam, achou: false };
}
const arvoreDe = (vals) => { const a = { raiz: null }; vals.forEach((v) => insere(a, v)); return a; };

/* ------------------------------------------------------------ extração */
const textoDe = (e) => (e.k === 'linha' ? e.c.join('\n') : e.k === 'p' ? e.t : '');

/**
 * Tira do fluxo os campos da ficha. Tolerante: células com espaço sobrando, rótulos
 * editados, respostas digitadas fora da célula.
 */
export function extrair(fluxo) {
    const linhas = fluxo.filter((e) => e.k === 'linha').map((e) => ({ ...e, c: e.c.map((x) => x.trim()) }));
    const linha = (re) => linhas.find((l) => re.test(l.c[0] || ''));
    const f = { imagens: { A: 0, B: 0, C: 0, D: 0, E: 0, F: 0, antes: 0 }, vazio: false };

    // Nome(s) e turma (no DOCX são 4 células; no PDF, 2)
    const ln = linhas.find((l) => /(^|\n)Nome\(?s?\)?\s*:?\s*($|\n)/i.test(l.c[0] || ''));
    if (ln) {
        const sem = (x, re) => String(x ?? '').replace(re, '').trim();
        const [n, t] = ln.c.length >= 4 ? [ln.c[1], ln.c[3]] : [ln.c[0], ln.c[1]];
        f.nomes = sem(n, /Nome\(?s?\)?\s*:?/i);
        f.turma = sem(t, /Turma\s*:?/i);
    }

    f.a1 = {};
    for (const k of Object.keys(GABARITO_A1)) {
        const l = linhas.find((x) => x.c.length >= 3 && x.c[0] === k && !/^[A-D]\d/.test(x.c[1]));
        if (l) f.a1[k] = [l.c[1], l.c[2]];
    }
    f.prev = {};
    for (const k of ['A2', 'A3', 'B1', 'B2', 'B3', 'B4', 'B5']) {
        const l = linha(new RegExp(`^${k}$`));
        if (l) f.prev[k] = { prev: l.c[2] || '', sim: l.c[3] || '', porque: l.c.slice(4).join(' ').trim() };
    }
    f.prod = [1, 2].map((n) => { const l = linha(new RegExp(`^Produto ${n}`, 'i')); return l ? { codigo: l.c[1] || '', onde: l.c.slice(2).join(' ') } : null; });
    const c2 = linha(/^No campo c[oó]digo/i);
    f.c2 = c2 ? { caminho: c2.c[1] || '', caixas: c2.c.slice(2).join(' ') } : null;
    for (const k of ['D2', 'D3']) { const l = linha(new RegExp(`^${k}$`)); f[k.toLowerCase()] = l ? [l.c[2] || '', l.c[3] || ''] : null; }
    f.miss = [/^1 ·/, /^2 ·/, /^3 ·/].map((re) => { const l = linha(re); return l ? { sorteado: l.c[1] || '', resultado: l.c[2] || '', erros: l.c[3] || '' } : null; });

    // Texto corrido (para as respostas em caixa única: D1, D4 e Parte F) e imagens por parte
    let parte = 'antes';
    const corrido = [];
    for (const e of fluxo) {
        const t = textoDe(e);
        const m = /^Parte ([A-F]) ·/.exec(t);
        if (m) parte = m[1];
        if (e.k === 'img') f.imagens[parte]++;
        else corrido.push({ t, parte });
    }
    const tudo = corrido.map((x) => x.t).join('\n');
    const entre = (ini, fim) => { const a = tudo.search(ini); if (a < 0) return ''; const resto = tudo.slice(a).replace(ini, ''); const b = resto.search(fim); return (b < 0 ? resto : resto.slice(0, b)).trim(); };
    f.d1 = entre(/Descreva em uma frase a forma[^\n]*\n?/, /\n(Cole aqui a imagem|#\n|Comparação|D2\b)/);
    f.d1 = f.d1.replace(/\(?Copiar imagem\)?\.?/g, '').trim();
    const d4 = entre(/A lista do em_ordem mudou em relação à Parte A\?/, /\n(Parte E|Guarde cada cupom)/);
    f.d4 = { marcas: d4.split(/O que piorou/i)[0], texto: (d4.split(/O que piorou na prática para a loja\??/i)[1] || '').trim() };
    f.f = [
        entre(/procurar numa lista comum\?/, /\n?2\.\s*Pelo que você viu/),
        entre(/atrapalha a árvore\?/, /\n?3\.\s*Cite uma previsão/),
        entre(/mudou no seu jeito de entender a ABB\.?/, /\n(Entrega\b|Salve como ABB_)/),
    ].map((s) => s.trim());

    f.vazio = !linhas.length && !/Parte A/.test(tudo);
    f.ehFicha = !!(ln || Object.keys(f.prev).length || f.miss.some(Boolean));
    return f;
}

/* ------------------------------------------------------------ correção de cada resposta (0 a 1) */
const VALORES = new Set(CATALOGO);
const pequenos = (s) => nums(s).filter((n) => n < 10);

export const CONFERE = {
    A2(s) {
        const t = norm(s), n = nums(s);
        const niv = /\b3\b|tres/.test(t) ? 0.5 : 0;
        const folhas = [10, 30, 50, 70].every((v) => n.includes(v)) && !n.some((v) => [20, 45, 60].includes(v)) ? 0.5 : /\b4\b|quatro/.test(t) ? 0.25 : 0;
        return niv + folhas;
    },
    A3(s) {
        const t = norm(s);
        if (!nums(s).includes(50)) return 0;
        return /esquerd/.test(t) && !/direita do 50/.test(t) ? 1 : 0.5;
    },
    B1(s) {
        const n = nums(s);
        if (!contemSeq(n, [45, 20, 30])) return 0;
        const c = pequenos(s);
        return c.length && !c.includes(3) ? 0.7 : 1;
    },
    B2(s) {
        const n = nums(s).filter((v) => VALORES.has(v));
        const conj = [...new Set(n)].sort((a, b) => a - b).join(',');
        const c = pequenos(s);
        return (conj === '10,50,60,70' ? 0.7 : 0) + (c.includes(4) || (!c.length && conj === '10,50,60,70') || /quatro/.test(norm(s)) ? 0.3 : 0);
    },
    B3(s) {
        const n = nums(s).filter((v) => v !== 55);
        return contemSeq(n, [45, 60, 50]) && !n.some((v) => [10, 20, 30, 70].includes(v)) ? 1 : 0;
    },
    B4(s) {
        const n = nums(s);
        const j = n.join(',');
        if (j === '10,20,30,45,50,60,70' || j === '10,20,30,45,45,50,60,70') return 1;
        return (n.length >= 6 && n.every((v, i) => !i || v >= n[i - 1])) || (/crescente/.test(norm(s)) && n.includes(10) && n.includes(70)) ? 0.5 : 0;
    },
    B5(s) {
        const t = norm(s);
        const oque = /crescente|menor (para|pro|ao|ate) (o )?maior|em ordem|ordenad|ordem/.test(t) ? 0.5 : 0;
        const porque = /esquerd[\s\S]*(raiz|no|meio|pai|centro|depois)[\s\S]*direit|menores? (valores? )?primeiro|primeiro (os )?(valores )?menores|menores[\s\S]*(raiz|depois)[\s\S]*maiores|esquerda (para|pra|e depois) (a )?direita/.test(t) ? 0.5 : 0;
        return oque + porque;
    },
};
export const ESPERADO = {
    A2: '3 níveis; folhas 10, 30, 50 e 70', A3: 'à esquerda do 50 (45 → 60 → 50)', B1: '45 → 20 → 30, 3 caixas',
    B2: '4 caixas: 10, 50, 60 e 70', B3: '45 → 60 → 50 (não encontrado)', B4: '10, 20, 30, 45, 50, 60, 70 (ou com 45 repetido, se ficou o da A3)',
    B5: 'ordem crescente, porque visita esquerda → nó → direita',
};

const MARCADO = '[xX✓✔☒■●•*]';
/** Lê "( x ) Sim ( ) Não" → 'sim' | 'nao' | null. */
export function marca(s) {
    const t = String(s ?? '');
    const antes = (rot) => new RegExp(`\\(\\s*${MARCADO}\\s*\\)\\s*${rot}|☒\\s*${rot}`, 'i').test(t);    // "(x) Sim" — como está no modelo
    const depois = (rot) => new RegExp(`${rot}\\s*\\(\\s*${MARCADO}\\s*\\)`, 'i').test(t);              // "Sim (x)"
    let sim = antes('Sim'), nao = antes('N[ãa]o');
    if (!sim && !nao) { sim = depois('Sim'); nao = depois('N[ãa]o'); }
    return sim && !nao ? 'sim' : nao && !sim ? 'nao' : null;
}

/* ------------------------------------------------------------ nota */
const item = (crit, id, titulo, max, pts, aluno = '', esperado = '', obs = '') => ({ crit, id, titulo, max, pontos: r2(Math.min(max, Math.max(0, pts))), aluno, esperado, obs });

export const CRITERIOS = [
    { n: 1, titulo: 'Previsões feitas', max: 2 },
    { n: 2, titulo: 'Conferência e correção explicada', max: 2 },
    { n: 3, titulo: 'Parte C · seus dois produtos', max: 1.5 },
    { n: 4, titulo: 'Parte D · cadastro em ordem', max: 1.5 },
    { n: 5, titulo: 'Parte E · missões', max: 2 },
    { n: 6, titulo: 'Parte F · reflexão', max: 1 },
];

export function avaliar(f) {
    const itens = [], alertas = [];
    const vazio = (s) => !String(s ?? '').replace(/[\s.,;:\-–—_]/g, '');

    /* 1 e 2 · Partes A e B */
    const chaves = Object.keys(GABARITO_A1);
    const celA1 = (k, j) => (f.a1[k] || [])[j] ?? '';
    const preenchA1 = ['45', '20', '60'].flatMap((k) => [0, 1].map((j) => !vazio(celA1(k, j)))).filter(Boolean).length;
    const ehVazio = (s) => vazio(s) || /^(vazio|nenhum|nada|none|null|x|-+|—)$/.test(norm(s));
    let certasA1 = 0;
    for (const k of chaves) [0, 1].forEach((j) => {
        const esp = GABARITO_A1[k][j], s = celA1(k, j);
        if (esp === null ? ehVazio(s) && f.a1[k] : nums(s)[0] === esp && nums(s).length === 1) certasA1++;
    });
    const a1Txt = chaves.filter((k) => f.a1[k]).map((k) => `${k}: ${celA1(k, 0) || '—'} | ${celA1(k, 1) || '—'}`).join('\n');
    itens.push(item(1, 'A1', 'A1 preenchida (caixas com filhos)', 0.6, 0.6 * preenchA1 / 6, a1Txt, 'as 6 células de 45, 20 e 60'));

    let identicas = 0, temPrev = 0;
    for (const k of ['A2', 'A3', 'B1', 'B2', 'B3', 'B4', 'B5']) {
        const p = f.prev[k] || { prev: '', sim: '', porque: '' };
        if (!vazio(p.prev)) temPrev++;
        if (!vazio(p.prev) && norm(p.prev) === norm(p.sim)) identicas++;
        itens.push(item(1, k, `${k} · previsão escrita`, 0.2, vazio(p.prev) ? 0 : 0.2, p.prev));
    }
    const a1Pts = 0.3 * certasA1 / 14;
    itens.push(item(2, 'A1', 'A1 confere com a árvore', 0.3, a1Pts, a1Txt, '45: 20 | 60 · 20: 10 | 30 · 60: 50 | 70 · folhas: vazio', `${certasA1} de 14 células certas`));
    for (const k of ['A2', 'A3', 'B1', 'B2', 'B3', 'B4', 'B5']) {
        const p = f.prev[k] || { prev: '', sim: '', porque: '' };
        const nPrev = CONFERE[k](p.prev);
        const simTxt = confirma(p.sim) ? p.prev : p.sim;
        const nSim = vazio(simTxt) ? 0 : CONFERE[k](simTxt);
        const explicou = palavras(p.porque) >= 3 && !/^(nao (esta )?(incorret|errad)|nao errei|nenhum|nada|-)/.test(norm(p.porque));
        let pts, obs;
        if (nPrev >= 0.99) { pts = 0.2; obs = 'previsão certa'; }
        else if (nSim >= 0.99 && !confirma(p.sim)) { pts = explicou ? 0.2 : 0.1; obs = explicou ? 'errou a previsão, corrigiu e explicou' : 'corrigiu no simulador, mas não explicou o erro'; }
        else { pts = 0.2 * Math.max(nPrev, nSim); obs = Math.max(nPrev, nSim) > 0 ? 'resposta parcialmente certa' : vazio(p.prev) && vazio(p.sim) ? 'em branco' : 'resposta errada e não corrigida'; }
        const aluno = [`Previsão: ${p.prev || '—'}`, `Simulador: ${p.sim || '—'}`, p.porque ? `Por quê: ${p.porque}` : ''].filter(Boolean).join('\n');
        itens.push(item(2, k, `${k} · certo ou corrigido`, 0.2, pts, aluno, ESPERADO[k], obs));
    }
    itens.push(item(2, 'img-A', 'Imagem da árvore do Catálogo da loja', 0.3, f.imagens.A >= 1 ? 0.3 : 0, `${f.imagens.A} imagem(ns) na Parte A`));
    if (temPrev >= 5 && identicas === temPrev) alertas.push('Previsão e simulador estão idênticos em todas as linhas: confira se a previsão foi feita antes.');

    /* 3 · Parte C */
    const [p1, p2] = f.prod;
    const X = nums(p1?.codigo)[0], Y = nums(p2?.codigo)[0];
    const valido = (v, outro) => v >= 1 && v <= 99 && !VALORES.has(v) && v !== outro;
    itens.push(item(3, 'X/Y', 'Códigos X e Y válidos (1 a 99, fora do catálogo, diferentes)', 0.3,
        (valido(X, Y) ? 0.15 : 0) + (valido(Y, X) ? 0.15 : 0), `X = ${p1?.codigo || '—'} · Y = ${p2?.codigo || '—'}`, 'dois números novos entre 1 e 99'));
    if (VALORES.has(X) || VALORES.has(Y)) alertas.push(`Produto ${VALORES.has(X) ? `X = ${X}` : `Y = ${Y}`} já existia no catálogo (a ficha pede um número que não esteja nele).`);
    const arv = arvoreDe(CATALOGO);
    const lados = { e: 'esquerda', d: 'direita' };
    [[p1, X, 'X'], [p2, Y, 'Y']].forEach(([p, v, nome]) => {
        if (v === undefined) { itens.push(item(3, `pos-${nome}`, `Onde o ${nome} entrou`, 0.3, 0, p?.onde || '', '')); return; }
        const { pai, lado } = insere(arv, v);
        const t = norm(p?.onde);
        const ladoOk = lado && t.includes(lados[lado].slice(0, 6)) && !t.includes(lados[lado === 'e' ? 'd' : 'e'].slice(0, 6));
        const paiOk = nums(p?.onde).includes(pai);
        itens.push(item(3, `pos-${nome}`, `Onde o ${nome} (${v}) entrou`, 0.3, (ladoOk ? 0.15 : 0) + (ladoOk && paiOk ? 0.15 : paiOk ? 0.05 : 0),
            p?.onde || '', `à ${lados[lado]} do ${pai}`, ladoOk && !paiOk ? 'lado certo, sem dizer a caixa' : ''));
    });
    itens.push(item(3, 'img-C', 'Imagem C1 (árvore com X e Y)', 0.3, f.imagens.C >= 1 ? 0.3 : 0, `${f.imagens.C} imagem(ns) na Parte C`));
    if (X !== undefined && f.c2) {
        const { cam } = busca(arv, X);
        const camAluno = nums(f.c2.caminho);
        const caixasTxt = f.c2.caixas;
        let qtd = nums(caixasTxt).find((n) => !VALORES.has(n) && n !== X && n < 20);
        if (qtd === undefined && nums(caixasTxt).length > 1) qtd = nums(caixasTxt).length;
        if (qtd === undefined) qtd = nums((/(\d+)\s*(n[oó]|caixa)/i.exec(f.c2.caminho) || [])[1])[0];
        const camOk = camAluno.join(',').startsWith(cam.join(',')) && camAluno.filter((n) => n >= 10 || VALORES.has(n) || n === X).length === cam.length;
        const camOk2 = contemSeq(camAluno, cam) && camAluno.filter((n) => VALORES.has(n) || n === X || n === Y).length === cam.length;
        const qtdOk = qtd === cam.length;
        const prefixo = !camOk && !camOk2 && camAluno.length >= 2 && cam.join(',').startsWith(camAluno.join(',') + ',');
        itens.push(item(3, 'C2', 'C2 · busca pelo X: caminho e nº de caixas', 0.3, (camOk || camOk2 ? 0.2 : prefixo ? 0.1 : 0) + (qtdOk ? 0.1 : 0),
            `Caminho: ${f.c2.caminho || '—'}\nCaixas: ${caixasTxt || '—'}`, `${cam.join(' → ')} · ${cam.length} caixas`,
            VALORES.has(X) ? `A busca para no primeiro ${X} que encontra.` : prefixo ? 'caminho parou antes de chegar ao X' : ''));
    } else itens.push(item(3, 'C2', 'C2 · busca pelo X: caminho e nº de caixas', 0.3, 0, f.c2 ? `${f.c2.caminho} | ${f.c2.caixas}` : '', 'depende do X'));

    /* 4 · Parte D */
    const d1 = f.d1 || '';
    const formaOk = /direit|linha|ret[ao]|lista|tort|inclinad|escad|diagonal|desequilib|um (so )?lado|fila|corrente|sequen|galho|vertical|descend/.test(norm(d1));
    itens.push(item(4, 'D1', 'D1 · descrição da forma', 0.3, (palavras(d1) >= 3 ? 0.15 : 0) + (formaOk ? 0.15 : 0), d1, 'tudo para a direita, como uma linha/lista'));
    itens.push(item(4, 'img-D', 'Imagem da árvore do Cadastro em ordem', 0.3, f.imagens.D >= 1 ? 0.3 : 0, `${f.imagens.D} imagem(ns) na Parte D`));
    const dPar = (k, a, b, tit) => {
        const v = f[k] || ['', ''];
        const ok = (s, n) => nums(s)[0] === n;
        itens.push(item(4, k.toUpperCase(), tit, 0.3, (ok(v[0], a) ? 0.15 : 0) + (ok(v[1], b) ? 0.15 : 0), `Catálogo: ${v[0] || '—'} · Em ordem: ${v[1] || '—'}`, `${a} e ${b}`));
    };
    dPar('d2', 3, 7, 'D2 · níveis (3 e 7)');
    dPar('d3', 3, 7, 'D3 · caixas até o 70 (3 e 7)');
    const m4 = marca(f.d4.marcas);
    const piorouOk = /lent|demor|mais (caixas|compar|visit|passo|tempo)|todas as caixas|todos os|eficien|desempenho|rapid|agilidade|passar por|percorrer|um por um|desequilib/.test(norm(f.d4.texto));
    itens.push(item(4, 'D4', 'D4 · lista não mudou; a busca piorou', 0.3, (m4 === 'nao' ? 0.15 : 0) + (piorouOk ? 0.15 : palavras(f.d4.texto) >= 4 ? 0.05 : 0),
        `Marcou: ${m4 === 'nao' ? 'Não' : m4 === 'sim' ? 'Sim' : '—'}\n${f.d4.texto || '—'}`, '(x) Não · a busca ficou mais lenta (mais caixas visitadas)'));

    /* 5 · Parte E */
    const tira = (s, re) => String(s ?? '').replace(re, '');
    f.miss.forEach((m, i) => {
        const n = i + 1;
        const tit = ['1 · Monte a árvore', '2 · Ordem de visita', '3 · Caminho da busca'][i];
        if (!m) { itens.push(item(5, `M${n}`, `Missão ${tit}`, 0.5, 0, '', '')); return; }
        let campos, cheio;
        if (n === 1) {
            campos = [tira(m.sorteado, /^\s*Os\s*7\s*n[úu]meros\s*:?/i), tira(m.resultado, /^\s*Raiz\s*:?/i), m.erros];
            cheio = nums(campos[0]).length >= 5 && nums(campos[1]).length >= 1;
        } else if (n === 2) {
            campos = [tira(m.sorteado, /^\s*Menor e maior n[óo]\s*:?/i), tira(m.resultado, /^\s*Lista final gerada\s*:?/i), m.erros];
            cheio = nums(campos[0]).length >= 2 && nums(campos[1]).length >= 4;
        } else {
            const r = String(m.resultado);
            const ach = marca(r);
            let cam = (r.split(/Caminho\s*:?/i)[1] || '').trim();
            if (ach === 'nao' && !/none\s*\.?$/i.test(cam) && nums(cam).length) cam = cam.replace(/\s*(e )?n[ãa]o (encontr|achou)[\s\S]*$/i, '') + ' → None';
            campos = [tira(m.sorteado, /^\s*Valor buscado\s*:?/i), ach === 'sim' ? 'Sim' : ach === 'nao' ? 'Não' : '', cam, m.erros];
            cheio = nums(campos[0]).length >= 1 && !!ach && nums(cam).length >= 1;
        }
        const algum = nums(m.sorteado + ' ' + m.resultado).filter((v) => v !== 7).length > 0;
        const probs = cheio ? coerencia({ missao: n, percurso: 'em_ordem', campos }) : [];
        const pts = cheio ? (probs.length ? 0.25 : 0.5) : algum ? 0.1 : 0;
        itens.push(item(5, `M${n}`, `Missão ${tit}: dados completos e coerentes`, 0.5, pts,
            `${m.sorteado} | ${m.resultado}${m.erros ? ` | erros: ${m.erros}` : ''}`, 'dados do cupom, seguindo as regras da árvore',
            !cheio ? (algum ? 'preenchida pela metade' : 'em branco') : probs.join(' ')));
    });
    const nCupons = f.imagens.E;
    itens.push(item(5, 'img-E', 'Imagens dos três cupons', 0.5, 0.5 * Math.min(nCupons, 3) / 3, `${nCupons} imagem(ns) na Parte E`, '3 cupons'));

    /* 6 · Parte F */
    const F = [
        { max: 0.35, re: /metade|descart|elimin|divid|menos (caixas|compar|passo|lugar|numero|nos)|nao precisa|sem precisar|log|corta|ignora|um lado|direto|caminho|pula/, esp: 'a cada comparação descarta metade (um lado inteiro)' },
        { max: 0.35, re: /linha|lista|direit|um (so )?lado|desequilib|lent|altura|tort|ret[ao]|fila|sequen|todas as caixas|um por um|inclin|galho/, esp: 'a árvore vira uma linha (tudo à direita) e a busca fica lenta' },
        { max: 0.3, re: /./, esp: 'resposta pessoal' },
    ];
    F.forEach((c, i) => {
        const s = f.f[i] || '';
        const pal = palavras(s);
        const pts = pal >= 5 ? c.max * (0.6 + (c.re.test(norm(s)) ? 0.4 : 0)) : pal >= 1 ? c.max * 0.3 : 0;
        itens.push(item(6, `F${i + 1}`, `F${i + 1} · resposta com as próprias palavras`, c.max, pts, s, c.esp));
    });

    const nota = r2(itens.reduce((a, b) => a + b.pontos, 0));
    return { nota: Math.min(10, nota), itens, alertas };
}

/** Separa os nomes de um grupo: linhas, vírgulas, barras, ponto e vírgula e " e ". */
export function separarNomes(s) {
    return String(s ?? '').split(/\n|,|;|\/|&|\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/).map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x.length > 1);
}

/** Nome tirado do nome do arquivo (SIGAA: "2025229..._NOME.docx"; modelo: "ABB_Nome.docx"). */
export function nomeDoArquivo(arq) {
    return String(arq).replace(/(\.(docx?|odt|pdf|rtf|epub))+$/gi, '').replace(/\(\d+\)$/, '').replace(/^\d{6,}_/, '')
        .replace(/^ABB_(atividade_)?/i, '').replace(/\s+-\s+Laborat[oó]rio[\s\S]*$/i, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
}
export const matriculaDoArquivo = (arq) => /^(\d{6,})_/.exec(String(arq))?.[1] || '';

/** Corrige um arquivo já lido: junta extração, nota e identificação. */
export function corrigir(fluxo, nomeArquivo) {
    const f = extrair(fluxo);
    const alertasLeitura = [];
    if (!f.ehFicha) {
        return { nomes: [nomeDoArquivo(nomeArquivo)], turma: '', nota: 0, itens: [], ficha: f,
            alertas: [f.vazio ? 'Documento vazio: o aluno enviou o arquivo sem a ficha.' : 'Não parece a ficha do Estoque ABB: confira o arquivo.'] };
    }
    const r = avaliar(f);
    let nomes = separarNomes(f.nomes);
    if (!nomes.length) { nomes = [nomeDoArquivo(nomeArquivo)]; alertasLeitura.push('Nome(s) em branco na ficha: usado o nome do arquivo.'); }
    return { nomes, turma: f.turma || '', nota: r.nota, itens: r.itens, alertas: [...alertasLeitura, ...r.alertas], ficha: f };
}

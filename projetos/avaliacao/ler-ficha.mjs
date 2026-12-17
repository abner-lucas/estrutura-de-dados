/**
 * LEITURA DAS FICHAS ENVIADAS PELOS ALUNOS
 *
 * Transforma o arquivo (DOCX, ODT, EPUB, PDF, RTF ou DOC antigo) num "fluxo" único,
 * na ordem do documento:
 *   { k: 'linha', c: ['célula 1', 'célula 2', ...] }   linha de tabela
 *   { k: 'p', t: 'texto' }                              parágrafo fora de tabela
 *   { k: 'img' }                                        imagem colada
 * A correção (corrigir-abb.mjs) só conhece esse fluxo; não importa o formato de origem.
 *
 * O formato é descoberto pelos bytes, não pela extensão (já chegou EPUB com nome .docx).
 * Tudo roda no navegador: nenhum arquivo sai do computador do professor.
 */

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const desentidade = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e] ?? m));
const limpa = (s) => s.replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();

/**
 * Percorre XML/XHTML com expressão regular (funciona igual no navegador e no Node).
 * mapa: nomes das tags de tabela, linha, célula, parágrafo, quebra, imagem e o que ignorar.
 */
export function fluxoXml(xml, mapa) {
    const fluxo = [];
    const conj = (l) => new Set(l);
    const T = { tbl: conj(mapa.tbl), tr: conj(mapa.tr), tc: conj(mapa.tc), p: conj(mapa.p), br: conj(mapa.br || []),
        tab: conj(mapa.tab || []), img: conj(mapa.img), pula: conj(mapa.pula || []), espaco: conj(mapa.espaco || []) };
    let prof = 0;              // profundidade de tabelas (tabela dentro de célula vira texto da célula de fora)
    let linha = null, celula = null, texto = '', pula = 0, pulaTag = null;
    let imgsPendentes = 0;
    const fechaPar = () => {
        if (prof > 0) { if (celula !== null) celula += '\n'; return; }
        const t = limpa(texto); texto = '';
        if (t) fluxo.push({ k: 'p', t });
        for (; imgsPendentes; imgsPendentes--) fluxo.push({ k: 'img' });
    };
    const escreve = (s) => { if (prof > 0) { if (celula !== null) celula += s; } else texto += s; };
    const re = /<!--[\s\S]*?-->|<[?!][^>]*>|<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(xml))) {
        if (m[2] === undefined && m[5] === undefined) continue;   // comentário, <?xml?>, <!DOCTYPE>
        if (m[5] !== undefined) { if (!pula) escreve(desentidade(m[5])); continue; }
        const [, fecha, nome, attrs, auto] = m;
        if (pula) {
            if (nome === pulaTag) { if (fecha) pula--; else if (!auto) pula++; }
            continue;
        }
        if (T.pula.has(nome) && !fecha && !auto) { pula = 1; pulaTag = nome; continue; }
        if (T.tbl.has(nome) && !auto) {
            if (!fecha) { if (prof === 0) texto && fechaPar(); prof++; }
            else { prof--; if (prof === 0) for (; imgsPendentes; imgsPendentes--) fluxo.push({ k: 'img' }); }
            continue;
        }
        if (prof === 1 && T.tr.has(nome) && !auto) {
            if (!fecha) linha = [];
            else if (linha) { fluxo.push({ k: 'linha', c: linha.map(limpa) }); for (; imgsPendentes; imgsPendentes--) fluxo.push({ k: 'img' }); linha = null; }
            continue;
        }
        if (prof === 1 && T.tc.has(nome)) {
            if (auto) { linha?.push(''); continue; }
            if (!fecha) celula = ''; else { linha?.push(celula ?? ''); celula = null; }
            continue;
        }
        if (T.p.has(nome) && (fecha || auto)) { fechaPar(); continue; }
        if (T.br.has(nome) && !fecha) { escreve('\n'); continue; }
        if (T.tab.has(nome) && !fecha) { escreve(' '); continue; }
        if (T.espaco.has(nome) && !fecha) { const c = /\bc="(\d+)"/.exec(attrs); escreve(' '.repeat(c ? Math.min(+c[1], 8) : 1)); continue; }
        if (T.img.has(nome) && !fecha) { imgsPendentes++; if (!auto) { pula = 1; pulaTag = nome; } }   // texto interno da imagem não é resposta
    }
    fechaPar();
    return fluxo;
}

export const MAPA_DOCX = {
    tbl: ['w:tbl'], tr: ['w:tr'], tc: ['w:tc'], p: ['w:p'], br: ['w:br', 'w:cr'], tab: ['w:tab'],
    img: ['w:drawing', 'w:pict', 'w:object'],
    // mc:Fallback repete a mesma imagem em formato antigo; instrText são códigos de campo (PAGE etc.)
    pula: ['mc:Fallback', 'w:instrText', 'w:delText', 'w:footnoteReference', 'wp:docPr'],
};
export const MAPA_ODT = {
    tbl: ['table:table'], tr: ['table:table-row'], tc: ['table:table-cell', 'table:covered-table-cell'],
    p: ['text:p', 'text:h'], br: ['text:line-break'], tab: ['text:tab'], espaco: ['text:s'],
    img: ['draw:image'], pula: ['office:annotation', 'svg:title', 'svg:desc', 'text:tracked-changes', 'office:forms'],
};
export const MAPA_XHTML = {
    tbl: ['table'], tr: ['tr'], tc: ['td', 'th'], p: ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li'],
    br: ['br'], img: ['img', 'image'], pula: ['head', 'script', 'style'],
};

/* ---------------------------------------------------------------- PDF */

/**
 * paginas: [{ itens: [{x, y, w, s}], imagens: [y, ...] }] com y crescendo para cima (padrão do PDF).
 * As tabelas da ficha são reconstruídas pela posição: o cabeçalho dá as colunas e o rótulo
 * da linha (A2, B1, Produto 1...) dá a altura de cada linha.
 */
export function fluxoPdf(paginas) {
    // 1. junta pedaços da mesma linha (alguns PDFs vêm letra por letra)
    const pags = paginas.map((pg, np) => {
        const its = pg.itens.filter((i) => i.s.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
        const linhas = [];
        for (const it of its) {
            const l = linhas.find((q) => Math.abs(q.y - it.y) < 2.5);
            if (l) l.itens.push(it); else linhas.push({ y: it.y, itens: [it] });
        }
        const segs = [];
        for (const l of linhas) {
            l.itens.sort((a, b) => a.x - b.x);
            let cur = null;
            for (const it of l.itens) {
                const gap = cur ? it.x - (cur.x + cur.w) : Infinity;
                if (cur && gap < 9) { cur.s += (gap > 1.2 && !/\s$/.test(cur.s) && !/^\s/.test(it.s) ? ' ' : '') + it.s; cur.w = it.x + it.w - cur.x; }
                else { cur = { x: it.x, y: l.y, w: it.w, s: it.s, np }; segs.push(cur); }
            }
        }
        segs.forEach((s) => { s.s = s.s.replace(/\s+/g, ' ').trim(); });
        return { segs: segs.filter((s) => s.s), imagens: pg.imagens || [], bordas: pg.bordas || [] };
    });
    const todos = pags.flatMap((p) => p.segs);

    // 2. tipos de tabela da ficha: cabeçalho (null = coluna do próprio rótulo) e rótulo das linhas
    const ordem = (s) => s.np * 1e5 + (1e4 - s.y);
    const acha = (re) => todos.find((s) => re.test(s.s));
    const TIPOS = [
        { cab: [/^Nome\(?s?\)?:?$/i, /^Turma:?$/i], ancora: 0, rotulo: /^Nome\(?s?\)?:?$/i },
        { cab: [/^Caixa$/i, /^À esquerda/i, /^À direita/i], ancora: 0, rotulo: /^(45|20|60|10|30|50|70)$/, ate: /^A2 e A3/i },
        { cab: [/^#$/, /^Pergunta$/i, /^Minha( previs)?/i, /^No( simulador)?$/i, /^Se( errou)?/i], ancora: 1, rotulo: /^(A2|A3|B[1-5])$/ },
        { cab: [null, /^Código$/i, /^Entrou à esquerda/i], ancora: 1, rotulo: /^Produto [12]\b/i, primeiro: true },
        { cab: [/^C2 ·/i, /^Caminho que o leitor/i, /^Caixas visitadas/i], ancora: 1, rotulo: /^No campo código/i },
        { cab: [null, /^Comparação$/i, /^Catálogo da/i, /^Cadastro em/i], ancora: 1, rotulo: /^D[23]$/ },
        { cab: [/^Missão$/i, /^O que foi sorteado/i, /^Resultado final/i, /^N[ºo°]( de erros)?/i], ancora: 1, rotulo: /^[123] · (Monte|Ordem|Caminho)/i },
    ];
    // cada ocorrência do cabeçalho: as outras colunas estão na mesma altura (±20)
    for (const t of TIPOS) {
        t.ocorrencias = todos.filter((s) => t.cab[t.ancora].test(s.s)).map((anc) => {
            const pg = pags[anc.np].segs;
            const xs = t.cab.map((re) => {
                if (!re) return null;
                const c = pg.filter((s) => re.test(s.s) && Math.abs(s.y - anc.y) < 20).sort((a, b) => Math.abs(a.y - anc.y) - Math.abs(b.y - anc.y))[0];
                return c ? c.x : undefined;
            });
            return xs.includes(undefined) ? null : { anc, xs };
        }).filter(Boolean);
    }

    // 3. monta as linhas das tabelas e marca os pedaços usados
    const usados = new Set();
    const entradas = pags.map(() => []);
    for (const t of TIPOS) {
        if (!t.ocorrencias.length) continue;
        const colsDe = (r) => {
            const antes = t.ocorrencias.filter((o) => ordem(o.anc) <= ordem(r));
            const o = antes[antes.length - 1] || t.ocorrencias[0];
            const xs = o.xs.slice();
            if (xs[0] === null) xs[0] = Math.min(r.x, xs[1] - 30);
            return xs;
        };
        let rot = todos.filter((s) => t.rotulo.test(s.s) && Math.abs(s.x - colsDe(s)[0]) < 25);
        if (t.ate) { const fim = acha(t.ate); if (fim) rot = rot.filter((s) => ordem(s) < ordem(fim)); }
        rot = rot.filter((s) => ordem(s) >= ordem(t.ocorrencias[0].anc));
        if (t.primeiro) { const vistos = new Set(); rot = rot.filter((s) => { const k = s.s.slice(0, 9); if (vistos.has(k)) return false; vistos.add(k); return true; }); }
        rot.forEach((r, i) => {
            const pg = pags[r.np];
            const cols = colsDe(r);
            const ant = rot[i - 1]?.np === r.np ? rot[i - 1] : null;
            const prox = rot[i + 1]?.np === r.np ? rot[i + 1] : null;
            // de preferência, as bordas desenhadas da célula; sem elas, metade da distância até o vizinho
            const bs = pg.bordas.filter((b) => b.x0 - 4 <= r.x && b.x1 >= r.x + 4);
            const bTopo = Math.min(...bs.filter((b) => b.y > r.y + 6).map((b) => b.y));
            const bBase = Math.max(...bs.filter((b) => b.y < r.y - 1).map((b) => b.y));
            const cab = pg.segs.filter((s) => s.y > r.y + 2 && s.y - r.y < 140 && Math.abs(s.x - cols[cols.length - 1]) < 25 && !t.rotulo.test(s.s))
                .sort((a, b) => a.y - b.y)[0];
            let topo = ant ? (ant.y + r.y) / 2 : cab ? cab.y - 4 : null;
            let base = prox ? (r.y + prox.y) / 2 : null;
            if (topo === null) topo = base !== null ? r.y + (r.y - base) : r.y + 60;
            if (base === null) base = r.y - (topo - r.y);
            if (t === TIPOS[0]) {   // Nome(s): até o próximo texto alinhado à esquerda (nomes podem ocupar várias linhas)
                topo = r.y + 14;
                base = Math.max(r.y - 80, ...pg.segs.filter((s) => s.y < r.y - 3 && Math.abs(s.x - r.x) < 8).map((s) => s.y));
            }
            if (isFinite(bTopo) && isFinite(bBase)) { topo = bTopo; base = bBase; }
            const cel = cols.map(() => []);
            for (const s of pg.segs) {
                if (s.y > topo || s.y <= base || s.x < cols[0] - 25 || usados.has(s)) continue;
                let k = 0;
                cols.forEach((x, j) => { if (s.x >= x - 6) k = j; });
                cel[k].push(s); usados.add(s);
            }
            const txt = (l) => l.sort((a, b) => b.y - a.y || a.x - b.x).map((s) => s.s).join('\n');
            entradas[r.np].push({ y: topo, e: { k: 'linha', c: cel.map(txt) } });
        });
    }
    // 4. o resto vira parágrafos; imagens entram na posição onde foram desenhadas
    pags.forEach((pg, np) => {
        for (const s of pg.segs) if (!usados.has(s)) entradas[np].push({ y: s.y, e: { k: 'p', t: s.s } });
        for (const y of pg.imagens) entradas[np].push({ y, e: { k: 'img' } });
    });
    return entradas.flatMap((l) => l.sort((a, b) => b.y - a.y).map((x) => x.e))
        .filter((e) => !(e.k === 'p' && /ficha do aluno · página \d+/i.test(e.t)));
}

/** Bordas horizontais das tabelas (linhas e retângulos finos), já na posição da página. */
function linhasHorizontais(args, ctm, O) {
    const [ops, c] = args;
    const pt = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
    const res = [];
    const add = (a, b) => { if (Math.abs(a[1] - b[1]) < 1.5 && Math.abs(a[0] - b[0]) > 20) res.push({ y: (a[1] + b[1]) / 2, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) }); };
    let k = 0, ult = null;
    for (const op of ops) {
        if (op === O.rectangle) {
            const [x, y, w, h] = c.slice(k, k + 4); k += 4;
            const a = pt(x, y), b = pt(x + w, y), d = pt(x, y + h), e = pt(x + w, y + h);
            if (Math.abs(d[1] - a[1]) < 3) add(a, b);   // retângulo fino = traço de borda
        } else if (op === O.moveTo) { ult = pt(c[k], c[k + 1]); k += 2; }
        else if (op === O.lineTo) { const p2 = pt(c[k], c[k + 1]); k += 2; if (ult) add(ult, p2); ult = p2; }
        else if (op === O.curveTo) k += 6;
        else if (op === O.curveTo2 || op === O.curveTo3) k += 4;
    }
    return res;
}

/** Lê um PDF com o pdf.js (passado de fora: CDN no navegador, pacote no Node). */
export async function paginasPdf(bytes, pdfjs) {
    const doc = await pdfjs.getDocument({ data: bytes, isEvalSupported: false }).promise;
    const O = pdfjs.OPS;
    const paginas = [];
    for (let n = 1; n <= doc.numPages; n++) {
        const pg = await doc.getPage(n);
        const tc = await pg.getTextContent();
        const itens = tc.items.filter((i) => i.str).map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str }));
        const ops = await pg.getOperatorList();
        const imagens = [], bordas = [];
        let ctm = [1, 0, 0, 1, 0, 0];
        const pilha = [];
        const mult = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
        ops.fnArray.forEach((f, i) => {
            if (f === O.save) pilha.push(ctm);
            else if (f === O.restore) ctm = pilha.pop() || ctm;
            else if (f === O.transform) ctm = mult(ctm, ops.argsArray[i]);
            else if (f === O.constructPath && ![O.clip, O.eoClip, O.endPath].includes(ops.fnArray[i + 1])) bordas.push(...linhasHorizontais(ops.argsArray[i], ctm, O));
            else if (f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintImageXObjectRepeat) {
                const larg = Math.hypot(ctm[0], ctm[1]), alt = Math.hypot(ctm[2], ctm[3]);
                if (larg > 60 && alt > 40) imagens.push(ctm[5] + alt / 2);   // ícones pequenos não contam
            }
        });
        paginas.push({ itens, imagens, bordas });
    }
    return paginas;
}

/* ---------------------------------------------------------------- RTF e DOC antigos (aproximado) */

/** RTF: \cell fecha célula, \row fecha linha, \par fecha parágrafo, \pict é imagem. */
export function fluxoRtf(rtf) {
    const fluxo = [];
    let linha = [], cel = '', par = '', emTabela = false;
    let i = 0, prof = 0, pulaAte = -1;
    const DESTINOS = /^(fonttbl|colortbl|stylesheet|info|header|footer|headerl|headerr|footerl|footerr|listtable|listoverridetable|rsidtbl|generator|xmlnstbl|themedata|colorschememapping|latentstyles|datastore|pgdsctbl|fldinst|bkmkstart|bkmkend|object|nonshppict)$/;
    const ansi = (n) => new TextDecoder('windows-1252').decode(new Uint8Array([n]));
    const solta = (s) => { if (pulaAte >= 0) return; if (emTabela) cel += s; else par += s; };
    while (i < rtf.length) {
        const ch = rtf[i];
        if (ch === '{') { prof++; i++; if (rtf.startsWith('\\*', i) && pulaAte < 0) pulaAte = prof; continue; }
        if (ch === '}') { if (pulaAte === prof) pulaAte = -1; prof--; i++; continue; }
        if (ch === '\\') {
            const m = /^\\([a-z]+)(-?\d+)? ?|^\\'([0-9a-f]{2})|^\\(.)/i.exec(rtf.slice(i, i + 40));
            i += m[0].length;
            if (m[3]) { solta(ansi(parseInt(m[3], 16))); continue; }
            if (m[4]) { if ('{}\\'.includes(m[4])) solta(m[4]); else if (m[4] === '~') solta(' '); continue; }
            const w = m[1];
            if (DESTINOS.test(w) && pulaAte < 0) { pulaAte = prof; continue; }
            if (pulaAte >= 0) continue;
            if (w === 'pict') { fluxo.push({ k: 'img' }); pulaAte = prof; continue; }
            if (w === 'u') { solta(String.fromCharCode((+m[2] + 65536) % 65536)); if (rtf[i] === '?') i++; continue; }
            if (w === 'intbl') emTabela = true;
            else if (w === 'cell') { linha.push(limpa(cel)); cel = ''; }
            else if (w === 'row') { fluxo.push({ k: 'linha', c: linha }); linha = []; emTabela = false; }
            else if (w === 'par' || w === 'line') { if (emTabela) cel += '\n'; else { const t = limpa(par); if (t) fluxo.push({ k: 'p', t }); par = ''; } }
            else if (w === 'pard') emTabela = false;
            else if (w === 'tab') solta(' ');
            continue;
        }
        if (ch !== '\r' && ch !== '\n') solta(ch);
        i++;
    }
    const t = limpa(par); if (t) fluxo.push({ k: 'p', t });
    return fluxo;
}

/**
 * .doc (Word 97-2003) — shortcut: lê só o texto corrido do arquivo binário, sem interpretar o formato;
 * pode faltar ou sobrar texto. Peça .docx ou PDF quando a nota parecer estranha.
 */
export function fluxoDoc(bytes) {
    const tentativas = [new TextDecoder('utf-16le').decode(bytes), new TextDecoder('windows-1252').decode(bytes)];
    const texto = tentativas.find((t) => /Parte A/.test(t)) ?? tentativas[0];
    const ini = texto.search(/LABORAT[ÓO]RIO|Nome\(s\)/);
    const corpo = (ini >= 0 ? texto.slice(ini) : texto).replace(/[^\x07\x01\r\n\t\x20-\x7e\u00a0-\u024f\u2013-\u2192·→☒✓✔]/g, '');
    const fluxo = [];
    let linha = [], cel = '';
    for (let i = 0; i < corpo.length; i++) {
        const ch = corpo[i];
        if (ch === '\x07') {
            if (corpo[i + 1] === '\x07' || (cel === '' && linha.length)) { if (cel) linha.push(limpa(cel)); fluxo.push({ k: 'linha', c: linha }); linha = []; cel = ''; if (corpo[i + 1] === '\x07') i++; }
            else { linha.push(limpa(cel)); cel = ''; }
        } else if (ch === '\r') {
            if (linha.length || cel) cel += '\n'; else { /* parágrafo solto */ }
            if (!linha.length) { const t = limpa(cel); if (t) fluxo.push({ k: 'p', t }); cel = ''; }
        } else if (ch === '\x01') fluxo.push({ k: 'img' });
        else cel += ch;
    }
    return fluxo;
}

/* ---------------------------------------------------------------- Entrada única */

/**
 * bytes: Uint8Array do arquivo. libs: { JSZip, pdfjs } (carregadas por quem chama).
 * Devolve { formato, fluxo, avisos }.
 */
export async function lerFicha(bytes, libs) {
    const ini = (n) => new TextDecoder('latin1').decode(bytes.slice(0, n));
    const avisos = [];
    if (ini(5) === '%PDF-') return { formato: 'PDF', fluxo: fluxoPdf(await paginasPdf(bytes, libs.pdfjs)), avisos };
    if (ini(5) === '{\\rtf') return { formato: 'RTF', fluxo: fluxoRtf(new TextDecoder('windows-1252').decode(bytes)), avisos };
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
        avisos.push('Arquivo .doc antigo: leitura aproximada. Se a nota parecer estranha, peça o .docx ou o PDF.');
        return { formato: 'DOC', fluxo: fluxoDoc(bytes), avisos };
    }
    if (ini(2) === 'PK') {
        const zip = await libs.JSZip.loadAsync(bytes);
        if (zip.file('word/document.xml')) return { formato: 'DOCX', fluxo: fluxoXml(await zip.file('word/document.xml').async('string'), MAPA_DOCX), avisos };
        if (zip.file('content.xml')) return { formato: 'ODT', fluxo: fluxoXml(await zip.file('content.xml').async('string'), MAPA_ODT), avisos };
        const container = zip.file('META-INF/container.xml');
        if (container) {
            // EPUB: segue a ordem de leitura do content.opf
            const opfCaminho = /full-path="([^"]+)"/.exec(await container.async('string'))?.[1];
            const opf = opfCaminho && zip.file(opfCaminho) ? await zip.file(opfCaminho).async('string') : '';
            const base = opfCaminho?.includes('/') ? opfCaminho.replace(/[^/]+$/, '') : '';
            const itens = Object.fromEntries([...opf.matchAll(/<item\b[^>]*>/g)].map((m) => [/id="([^"]+)"/.exec(m[0])?.[1], /href="([^"]+)"/.exec(m[0])?.[1]]));
            let ordemArq = [...opf.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)].map((m) => base + decodeURIComponent(itens[m[1]] || ''));
            if (!ordemArq.length) ordemArq = Object.keys(zip.files).filter((n) => /\.x?html?$/i.test(n)).sort();
            const fluxo = [];
            for (const n of ordemArq) if (zip.file(n)) fluxo.push(...fluxoXml(await zip.file(n).async('string'), MAPA_XHTML));
            avisos.push('O arquivo é um EPUB (salvo com outro nome); foi lido mesmo assim.');
            return { formato: 'EPUB', fluxo, avisos };
        }
    }
    throw new Error('Formato não reconhecido. Aceitos: PDF, DOCX, ODT, RTF, DOC e EPUB.');
}

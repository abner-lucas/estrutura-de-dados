// Correção automática das fichas do Estoque ABB: lê os arquivos no navegador, dá a nota por item
// e permite ao professor ajustar cada item antes de baixar a planilha. Nada é enviado para fora.
import { lerFicha } from './ler-ficha.mjs?v=2026.12.17b';
import { corrigir, CRITERIOS, matriculaDoArquivo } from './corrigir-abb.mjs?v=2026.12.17b';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/';
let libs = null;
async function carregarLibs() {
    if (!libs) {
        const [jszip, pdfjs] = await Promise.all([
            import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm'),
            import(PDFJS + 'pdf.min.mjs'),
        ]);
        pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
        libs = { JSZip: jszip.default, pdfjs };
    }
    return libs;
}

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (n) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
const entrada = $('#fichas');
const zona = $('#zona');
const lista = $('#lista-fichas');
const resumo = $('#resumo-fichas');
let resultados = [];   // { arquivo, formato, nomes, turma, itens, alertas, nota, erro }

// Itens avaliados (rubrica), montados a partir do próprio módulo de correção
$('#rubrica').innerHTML = CRITERIOS.map((c) => `<li><strong>${c.n}. ${esc(c.titulo)}</strong> <span>${fmt(c.max)} pt</span></li>`).join('');

async function processar(arquivos) {
    const novos = [...arquivos];
    if (!novos.length) return;
    resumo.textContent = `Lendo ${novos.length} arquivo(s)…`;
    let l;
    try { l = await carregarLibs(); } catch { resumo.textContent = 'Não foi possível carregar os leitores de PDF/DOCX. Confira a internet e tente de novo.'; return; }
    for (const arq of novos) {
        resultados = resultados.filter((r) => r.arquivo !== arq.name);   // reenviar o mesmo arquivo substitui
        try {
            const { formato, fluxo, avisos } = await lerFicha(new Uint8Array(await arq.arrayBuffer()), l);
            const r = corrigir(fluxo, arq.name);
            resultados.push({ arquivo: arq.name, formato, ...r, alertas: [...avisos, ...r.alertas] });
        } catch (e) {
            resultados.push({ arquivo: arq.name, formato: '?', nomes: [arq.name], turma: '', itens: [], nota: 0, alertas: [], erro: e.message || String(e) });
        }
        resumo.textContent = `Lidos ${resultados.length}…`;
    }
    marcarRepetidos();
    desenhar();
}

function marcarRepetidos() {
    const chave = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    for (const r of resultados) r.repetido = [];
    for (const a of resultados) for (const b of resultados) {
        if (a === b) continue;
        const comum = a.nomes.filter((n) => b.nomes.some((m) => chave(m) === chave(n)));
        if (comum.length) a.repetido.push(b.arquivo);
    }
}

const soma = (r) => Math.min(10, Math.round(r.itens.reduce((a, i) => a + i.pontos, 0) * 100) / 100);

function desenhar() {
    resultados.sort((a, b) => a.nomes[0].localeCompare(b.nomes[0], 'pt-BR'));
    lista.innerHTML = resultados.map((r, k) => {
        const alertas = [...(r.erro ? [`Não foi possível ler: ${r.erro}`] : []), ...r.alertas,
            ...(r.repetido?.length ? [`Mesmo aluno em outro arquivo: ${r.repetido.join(', ')}`] : [])];
        const grupos = CRITERIOS.map((c) => {
            const its = r.itens.filter((i) => i.crit === c.n);
            if (!its.length) return '';
            const tot = its.reduce((a, i) => a + i.pontos, 0);
            return `<tbody>
                <tr class="crit"><th colspan="3">${c.n}. ${esc(c.titulo)}</th><th class="num" data-crit="${c.n}">${fmt(tot)} / ${fmt(c.max)}</th></tr>
                ${its.map((i) => `<tr class="${i.pontos >= i.max - 1e-9 ? 'cheio' : i.pontos > 0 ? 'meio' : 'zero'}">
                    <td><b>${esc(i.titulo)}</b>${i.obs ? `<small>${esc(i.obs)}</small>` : ''}</td>
                    <td class="aluno">${esc(i.aluno) || '<em>em branco</em>'}</td>
                    <td class="esperado">${esc(i.esperado)}</td>
                    <td class="num"><input type="number" min="0" max="${i.max}" step="0.05" value="${i.pontos}" data-r="${k}" data-i="${r.itens.indexOf(i)}" aria-label="Pontos: ${esc(i.titulo)}"> / ${fmt(i.max)}</td>
                </tr>`).join('')}
            </tbody>`;
        }).join('');
        return `<details class="ficha${r.erro || !r.itens.length ? ' falha' : ''}">
            <summary>
                <span class="quem">${r.nomes.map(esc).join('<br>')}${r.turma ? `<small>${esc(r.turma)}</small>` : ''}</span>
                <span class="arq">${esc(r.arquivo)}<small>${esc(r.formato)}</small></span>
                <span class="nota" id="nota-${k}">${fmt(soma(r))}</span>
                ${alertas.length ? `<span class="tem-alerta" title="${esc(alertas.join(' · '))}">${alertas.length} aviso${alertas.length > 1 ? 's' : ''}</span>` : '<span></span>'}
            </summary>
            ${alertas.length ? `<ul class="alertas">${alertas.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
            ${r.itens.length ? `<div class="rolagem"><table class="itens"><thead><tr><th>Item</th><th>O que a ficha traz</th><th>Esperado</th><th class="num">Pontos</th></tr></thead>${grupos}</table></div>` : ''}
        </details>`;
    }).join('');
    atualizarResumo();
}

function atualizarResumo() {
    const ok = resultados.filter((r) => r.itens.length);
    const media = ok.length ? ok.reduce((a, r) => a + soma(r), 0) / ok.length : 0;
    const alunos = new Set(resultados.flatMap((r) => r.nomes)).size;
    resumo.textContent = resultados.length
        ? `${resultados.length} arquivo(s) · ${alunos} aluno(s) · média ${fmt(media)}`
        : '';
    $('#acoes-fichas').hidden = !resultados.length;
}

// professor ajusta um item → refaz o total daquela ficha
lista.addEventListener('input', (ev) => {
    const inp = ev.target.closest('input[data-r]');
    if (!inp) return;
    const r = resultados[+inp.dataset.r], it = r.itens[+inp.dataset.i];
    const v = Math.max(0, Math.min(it.max, Number(String(inp.value).replace(',', '.')) || 0));
    it.pontos = v;
    const tr = inp.closest('tr');
    tr.className = v >= it.max - 1e-9 ? 'cheio' : v > 0 ? 'meio' : 'zero';
    const tbody = inp.closest('tbody');
    const c = CRITERIOS.find((x) => x.n === it.crit);
    tbody.querySelector('[data-crit]').textContent = `${fmt(r.itens.filter((i) => i.crit === it.crit).reduce((a, i) => a + i.pontos, 0))} / ${fmt(c.max)}`;
    $(`#nota-${inp.dataset.r}`).textContent = fmt(soma(r));
    atualizarResumo();
});

// Planilha: uma linha por aluno (grupo = mesma nota para todos). Aluno em 2 arquivos: fica a maior nota.
$('#baixar-csv').addEventListener('click', () => {
    const porAluno = new Map();
    for (const r of resultados) for (const n of r.nomes) {
        const k = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
        const nota = r.itens.length ? soma(r) : 0;
        const ant = porAluno.get(k);
        if (!ant || nota > ant.nota) porAluno.set(k, { nome: n, turma: r.turma, nota, arquivo: r.arquivo, matricula: matriculaDoArquivo(r.arquivo), grupo: r.nomes.filter((x) => x !== n).join(', '), avisos: [...(r.erro ? [r.erro] : []), ...r.alertas].join(' | ') });
    }
    // texto vindo da ficha do aluno não pode virar fórmula no Excel (=, +, -, @ no início)
    const cel = (v) => { const t = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
    const crits = CRITERIOS.map((c) => `C${c.n} ${c.titulo} (${String(c.max).replace('.', ',')})`);
    const linhas = [['Aluno', 'Turma', 'Nota', ...crits, 'Grupo', 'Arquivo', 'Matrícula (arquivo)', 'Avisos'].map(cel).join(';')];
    const ordenado = [...porAluno.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    for (const a of ordenado) {
        const r = resultados.find((x) => x.arquivo === a.arquivo);
        const pc = CRITERIOS.map((c) => r.itens.filter((i) => i.crit === c.n).reduce((s, i) => s + i.pontos, 0));
        linhas.push([a.nome, a.turma, a.nota.toFixed(2).replace('.', ','), ...pc.map((x) => x.toFixed(2).replace('.', ',')), a.grupo, a.arquivo, a.matricula, a.avisos].map(cel).join(';'));
    }
    const blob = new Blob(['\ufeff' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'notas-estoque-abb.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$('#limpar-fichas').addEventListener('click', () => { resultados = []; lista.innerHTML = ''; atualizarResumo(); });
$('#abrir-todas').addEventListener('click', () => {
    const todas = lista.querySelectorAll('details');
    const abrir = [...todas].some((d) => !d.open);
    todas.forEach((d) => { d.open = abrir; });
});

entrada.addEventListener('change', () => { processar(entrada.files); entrada.value = ''; });
['dragenter', 'dragover'].forEach((t) => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add('sobre'); }));
['dragleave', 'drop'].forEach((t) => zona.addEventListener(t, () => zona.classList.remove('sobre')));
zona.addEventListener('drop', (e) => { e.preventDefault(); processar(e.dataTransfer.files); });

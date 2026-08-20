(function () {
  'use strict';

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const fmt = (x, d = 2) => Number.isFinite(+x) ? (+x).toFixed(d) : '—';
  const pct = (x, d = 2) => `${fmt(x, d)}%`;
  let paperData = null;
  let currentResult = null;
  let currentFrame = 0;
  let playTimer = null;
  let phaseCache = null;

  const COLORS = ['#38bdf8', '#2dd4bf', '#c084fc', '#f59e0b', '#fb7185'];

  function setTab(id) {
    $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === id));
    $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === id));
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (id === 'experiments' && paperData) renderPaperResults();
  }

  $$('.nav-btn').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

  const bindings = [
    ['nWater', 'nWaterValue', v => v],
    ['avgDegree', 'avgDegreeValue', v => v],
    ['lambdaW', 'lambdaValue', v => (+v).toFixed(2)],
    ['alpha', 'alphaValue', v => (+v).toFixed(2)],
    ['reroutingR', 'reroutingValue', v => (+v).toFixed(2)],
    ['failureFraction', 'failureValue', v => `${Math.round(+v * 100)}%`],
  ];
  for (const [id, out, f] of bindings) {
    $(`#${id}`).addEventListener('input', e => { $(`#${out}`).textContent = f(e.target.value); updateBoundary(); });
  }

  function updateBoundary() {
    const a = +$('#alpha').value, l = +$('#lambdaW').value;
    $('#boundaryValue').textContent = `λ = ${(1 + a).toFixed(2)}`;
    const r = WCC.regime(l, a);
    const pill = $('#regimePill');
    pill.textContent = r;
    pill.style.background = r === 'Stable' ? 'rgba(74,222,128,.12)' : r === 'Critical' ? 'rgba(245,158,11,.12)' : 'rgba(251,113,133,.12)';
    pill.style.color = r === 'Stable' ? '#4ade80' : r === 'Critical' ? '#fbbf24' : '#fb7185';
  }

  function configFromControls() {
    return {
      topology: $('#topology').value,
      nWater: +$('#nWater').value,
      avgDegree: +$('#avgDegree').value,
      lambdaW: +$('#lambdaW').value,
      alpha: +$('#alpha').value,
      reroutingR: +$('#reroutingR').value,
      failureFraction: +$('#failureFraction').value,
      attack: $('#attack').value,
      seed: +$('#seed').value,
      maxSteps: 100,
      wsBeta: 0.1,
    };
  }

  function renderMetrics(m) {
    const metrics = [
      ['Oil loss', pct(m.oilLossPercent)],
      ['Unhandled water', pct(m.unhandledWaterPercent)],
      ['Cascade affected', pct(m.cascadeSize * 100, 1)],
      ['Functional GCC', pct(m.gccFraction * 100, 1)],
      ['Cascade depth', `${m.cascadeDepth} rounds`],
      ['Converged', m.converged ? 'Yes' : 'No'],
    ];
    $('#metricsGrid').innerHTML = metrics.map(([k, v]) => `<div class="metric"><span>${k}</span><strong>${v}</strong></div>`).join('');
  }

  function layoutNodes(result, width, height) {
    const { graph, config } = result;
    const n = graph.n;
    const pad = 38;
    const cx = width / 2, cy = height / 2;
    const rx = width / 2 - pad, ry = height / 2 - pad;
    const deg = graph.adj.map(a => a.length);
    const pos = Array(n);
    if (config.topology === 'WS') {
      for (let i = 0; i < n; i++) {
        const a = 2 * Math.PI * i / n - Math.PI / 2;
        pos[i] = [cx + rx * .84 * Math.cos(a), cy + ry * .84 * Math.sin(a)];
      }
    } else if (config.topology === 'BA') {
      const rank = Array.from({ length: n }, (_, i) => i).sort((a, b) => deg[b] - deg[a]);
      const core = Math.max(3, Math.min(8, Math.round(Math.sqrt(n) / 2)));
      rank.forEach((node, ri) => {
        if (ri < core) {
          const a = 2 * Math.PI * ri / core;
          pos[node] = [cx + rx * .13 * Math.cos(a), cy + ry * .13 * Math.sin(a)];
        } else {
          const ring = 1 + ((ri - core) % 3);
          const a = 2 * Math.PI * (ri - core) / Math.max(1, n - core) * 2.1;
          const r = .28 + ring * .18;
          pos[node] = [cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)];
        }
      });
    } else {
      // Deterministic phyllotaxis: diffuse layout without expensive force simulation.
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < n; i++) {
        const r = Math.sqrt((i + .5) / n) * .9;
        const a = i * golden;
        pos[i] = [cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a)];
      }
    }
    return pos;
  }

  function renderNetwork(result, frameIndex) {
    const svg = $('#networkSvg');
    const w = Math.max(700, svg.clientWidth || 900), h = 570;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const frame = result.frames[frameIndex];
    const pos = layoutNodes(result, w, h);
    const transfer = new Map(frame.transferEdges.map(e => [`${e.from}>${e.to}`, e.amount]));
    const maxFlow = Math.max(1, ...frame.transferEdges.map(e => e.amount));
    const maxDegree = Math.max(...result.graph.adj.map(a => a.length));
    let html = '<g class="edges">';
    for (const [a, b] of result.graph.edges) {
      const f1 = transfer.get(`${a}>${b}`) || 0;
      const f2 = transfer.get(`${b}>${a}`) || 0;
      const flow = f1 + f2;
      const cls = flow > 0 ? 'edge flow' : 'edge';
      const sw = flow > 0 ? 1.5 + 5 * Math.sqrt(flow / maxFlow) : 1;
      html += `<line class="${cls}" x1="${pos[a][0]}" y1="${pos[a][1]}" x2="${pos[b][0]}" y2="${pos[b][1]}" style="stroke-width:${sw}" />`;
    }
    html += '</g><g class="nodes">';
    for (let i = 0; i < result.graph.n; i++) {
      const degree = result.graph.adj[i].length;
      const radius = 4.2 + 4.8 * degree / Math.max(1, maxDegree);
      html += `<circle class="node node-${frame.states[i]}" data-node="${i}" cx="${pos[i][0]}" cy="${pos[i][1]}" r="${radius}"><title>Facility W_${String(i).padStart(3,'0')} · state ${frame.states[i]}</title></circle>`;
    }
    html += '</g>';
    svg.innerHTML = html;
    svg.querySelectorAll('.node').forEach(n => n.addEventListener('click', () => showNode(+n.dataset.node)));
    $('#roundNumber').textContent = frameIndex;
    $('#roundMax').textContent = result.frames.length - 1;
    $('#roundNote').textContent = frame.note || 'No additional displacement.';
  }

  function showNode(i) {
    if (!currentResult) return;
    const f = currentResult.frames[currentFrame];
    const load = f.loads[i], cap = f.capacities[i];
    const util = cap > 0 ? 100 * load / cap : 0;
    $('#nodeDetail').innerHTML = `<strong>W_${String(i).padStart(3,'0')}</strong> · state ${f.states[i]} · degree ${currentResult.graph.adj[i].length}<br>Load ${fmt(load,0)} · capacity ${fmt(cap,0)} · utilization ${fmt(util,1)}%`;
  }

  function runSimulator() {
    stopPlay();
    const cfg = configFromControls();
    $('#runBtn').textContent = 'Running…';
    setTimeout(() => {
      currentResult = WCC.run(cfg);
      currentFrame = 0;
      renderMetrics(currentResult.metrics);
      renderNetwork(currentResult, currentFrame);
      updateBoundary();
      $('#runBtn').textContent = 'Run cascade';
    }, 20);
  }

  function stopPlay() {
    if (playTimer) clearInterval(playTimer);
    playTimer = null;
    $('#playRounds').textContent = 'Play';
  }

  $('#runBtn').addEventListener('click', runSimulator);
  $('#prevRound').addEventListener('click', () => {
    if (!currentResult) return;
    stopPlay(); currentFrame = Math.max(0, currentFrame - 1); renderNetwork(currentResult, currentFrame);
  });
  $('#nextRound').addEventListener('click', () => {
    if (!currentResult) return;
    stopPlay(); currentFrame = Math.min(currentResult.frames.length - 1, currentFrame + 1); renderNetwork(currentResult, currentFrame);
  });
  $('#playRounds').addEventListener('click', () => {
    if (!currentResult) return;
    if (playTimer) { stopPlay(); return; }
    if (currentFrame >= currentResult.frames.length - 1) currentFrame = 0;
    $('#playRounds').textContent = 'Pause';
    playTimer = setInterval(() => {
      if (currentFrame >= currentResult.frames.length - 1) { stopPlay(); return; }
      currentFrame++; renderNetwork(currentResult, currentFrame);
    }, 800);
  });

  function svgLineChart(svg, series, opts = {}) {
    const width = 680, height = 300, m = { l: 52, r: 18, t: 28, b: 42 };
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const xs = series.flatMap(s => s.data.map(d => +d.x));
    const ys = series.flatMap(s => s.data.map(d => +d.y));
    const xMin = opts.xMin ?? Math.min(...xs), xMax = opts.xMax ?? Math.max(...xs);
    const yMin = opts.yMin ?? Math.min(0, ...ys), yMax0 = opts.yMax ?? Math.max(...ys);
    const yMax = yMax0 === yMin ? yMin + 1 : yMax0 * 1.08;
    const X = x => m.l + (x - xMin) / Math.max(1e-9, xMax - xMin) * (width - m.l - m.r);
    const Y = y => height - m.b - (y - yMin) / Math.max(1e-9, yMax - yMin) * (height - m.t - m.b);
    let h = '';
    for (let i = 0; i <= 4; i++) {
      const y = yMin + (yMax - yMin) * i / 4;
      h += `<line class="chart-grid" x1="${m.l}" y1="${Y(y)}" x2="${width-m.r}" y2="${Y(y)}"/><text class="chart-label" x="${m.l-7}" y="${Y(y)+4}" text-anchor="end">${fmt(y, opts.yDecimals ?? 1)}</text>`;
    }
    for (let i = 0; i <= 5; i++) {
      const x = xMin + (xMax - xMin) * i / 5;
      h += `<text class="chart-label" x="${X(x)}" y="${height-15}" text-anchor="middle">${fmt(x, opts.xDecimals ?? 1)}</text>`;
    }
    h += `<line class="chart-axis" x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${height-m.b}"/><line class="chart-axis" x1="${m.l}" y1="${height-m.b}" x2="${width-m.r}" y2="${height-m.b}"/>`;
    series.forEach((s, si) => {
      const c = s.color || COLORS[si % COLORS.length];
      const pts = s.data.map(d => `${X(+d.x)},${Y(+d.y)}`).join(' ');
      h += `<polyline class="series-line" stroke="${c}" points="${pts}"/>`;
      for (const d of s.data) h += `<circle class="series-point" fill="${c}" cx="${X(+d.x)}" cy="${Y(+d.y)}" r="4"><title>${s.name}: ${d.x}, ${fmt(d.y,3)}</title></circle>`;
      h += `<circle fill="${c}" cx="${m.l+8+si*118}" cy="12" r="4"/><text class="legend-text" x="${m.l+17+si*118}" y="16">${s.name}</text>`;
    });
    if (opts.xLabel) h += `<text class="chart-label" x="${(m.l+width-m.r)/2}" y="${height-2}" text-anchor="middle">${opts.xLabel}</text>`;
    svg.innerHTML = h;
  }

  async function runPhaseLab() {
    const btn = $('#runPhaseBtn'); btn.disabled = true; btn.textContent = 'Simulating…';
    $('#phaseStatus').textContent = 'Running reduced-scale Monte Carlo grid in the browser…';
    await new Promise(r => setTimeout(r, 25));
    const topology = $('#phaseTopology').value, nWater = +$('#phaseSize').value, reps = +$('#phaseReps').value;
    const lambdas = [0.5,1,1.5,2,2.5,3], alphas = [0.1,0.3,0.5,0.7,0.9];
    const cells = [];
    for (const alpha of alphas) {
      for (const lambdaW of lambdas) {
        const mc = WCC.monteCarlo({ topology, nWater, avgDegree: 6, lambdaW, alpha, reroutingR:.5, failureFraction:.02, attack:'random', seed: 42, wsBeta:.1, maxSteps:100 }, reps);
        cells.push({ alpha, lambdaW, ...mc });
      }
    }
    phaseCache = { topology, nWater, reps, lambdas, alphas, cells };
    renderPhase();
    btn.disabled = false; btn.textContent = 'Generate interactive phase map';
    $('#phaseStatus').textContent = `Completed ${cells.length * reps} reduced-scale runs for ${topology} (N_W=${nWater}).`;
  }

  function renderPhase() {
    const { cells, lambdas, alphas } = phaseCache;
    const maxLoss = Math.max(...cells.map(c => c.meanOilLossPercent), 1);
    const cols = lambdas.length + 1;
    let html = `<div class="heatmap" style="grid-template-columns:100px repeat(${lambdas.length},1fr)"><div></div>`;
    html += lambdas.map(l => `<div class="heat-head">λ=${l}</div>`).join('');
    for (const a of alphas) {
      html += `<div class="heat-head">α=${a}</div>`;
      for (const l of lambdas) {
        const c = cells.find(x => x.alpha === a && x.lambdaW === l);
        const t = Math.max(.08, c.meanOilLossPercent / maxLoss);
        const hue = 195 - 175 * t;
        html += `<div class="heat-cell" data-a="${a}" data-l="${l}" style="background:hsl(${hue} 65% ${18 + 20*t}%)"><strong>${pct(c.meanOilLossPercent,1)}</strong><span>S=${fmt(c.meanCascadeSize,2)} · GCC=${fmt(c.meanGccFraction,2)}</span></div>`;
      }
    }
    html += '</div>';
    $('#phaseHeatmap').innerHTML = html;
    $$('#phaseHeatmap .heat-cell').forEach(cell => cell.addEventListener('click', () => {
      $('#topology').value = phaseCache.topology;
      $('#nWater').value = phaseCache.nWater;
      $('#nWaterValue').textContent = phaseCache.nWater;
      $('#alpha').value = cell.dataset.a; $('#alphaValue').textContent = (+cell.dataset.a).toFixed(2);
      $('#lambdaW').value = cell.dataset.l; $('#lambdaValue').textContent = (+cell.dataset.l).toFixed(2);
      updateBoundary(); setTab('simulator'); runSimulator();
    }));
    const a05 = cells.filter(c => c.alpha === .5).sort((a,b) => a.lambdaW-b.lambdaW);
    svgLineChart($('#phaseSusceptibility'), [{ name:'χ', data:a05.map(c => ({x:c.lambdaW,y:c.susceptibility})) }], { xLabel:'Produced-water stress λw', yDecimals:3 });
    const peak = a05.reduce((a,b) => b.susceptibility > a.susceptibility ? b : a);
    $('#phasePeak').innerHTML = `<strong>Demo peak:</strong> λ<sub>w</sub> ≈ ${peak.lambdaW.toFixed(1)}, χ=${fmt(peak.susceptibility,3)}. Paper-scale result: λ<sub>w</sub><sup>c</sup>=1.5 for ER, BA, and WS.`;
  }

  $('#runPhaseBtn').addEventListener('click', runPhaseLab);

  function tableHtml(columns, rows) {
    return `<div class="table-scroll"><table><thead><tr>${columns.map(c => `<th>${c.label}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${columns.map(c => `<td>${c.format ? c.format(r[c.key], r) : (r[c.key] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function renderPaperResults() {
    if (!paperData || $('#paperSummary').dataset.rendered) return;
    $('#paperSummary').dataset.rendered = '1';
    const crit = paperData.critical_transition;
    const peakBA = crit.find(x => x.TOPOLOGY === 'BA');
    const kruskalMin = Math.min(...paperData.topology_kruskal.map(x => x.P_VALUE));
    $('#paperSummary').innerHTML = [
      ['Critical stress','λw = 1.50'],['BA peak χ',fmt(peakBA.PEAK_SUSCEPTIBILITY,3)],['Topology effect',`Not significant`],['Rerouting paradox','Not supported']
    ].map(([k,v]) => `<div class="metric"><span>${k}</span><strong>${v}</strong></div>`).join('');

    const oilSeries = ['ER','BA','WS'].map((t, i) => ({ name:t, color:COLORS[i], data:paperData.experiment1_oil_loss.filter(x => x.TOPOLOGY===t).sort((a,b)=>a.LAMBDA_W-b.LAMBDA_W).map(x=>({x:x.LAMBDA_W,y:x.MEAN_OIL_LOSS_PERCENT})) }));
    svgLineChart($('#paperOilLoss'), oilSeries, { xLabel:'Produced-water stress λw', yDecimals:0 });

    $('#criticalTable').innerHTML = tableHtml([
      {key:'TOPOLOGY',label:'Topology'}, {key:'LAMBDA_CRITICAL_REFINED',label:'λc',format:v=>fmt(v,1)}, {key:'PEAK_SUSCEPTIBILITY',label:'Peak χ',format:v=>fmt(v,3)}, {key:'MEAN_CASCADE_SIZE_AT_PEAK',label:'Cascade S',format:v=>fmt(v,3)}, {key:'MEAN_OIL_LOSS_PERCENT_AT_PEAK',label:'Oil loss',format:v=>pct(v,2)}
    ], crit);

    const rr = paperData.sensitivity.rerouting;
    const rSeries = ['ER','BA','WS'].map((t,i)=>({name:t,color:COLORS[i],data:rr.filter(x=>x.TOPOLOGY===t).map(x=>({x:x.REROUTING_R,y:x.MEAN_OIL_LOSS_PERCENT}))}));
    svgLineChart($('#paperRerouting'), rSeries, { xLabel:'Rerouting intensity r', yDecimals:2, xDecimals:2 });

    const shock = paperData.sensitivity.initial_disruption;
    const sSeries = ['ER','BA','WS'].map((t,i)=>({name:t,color:COLORS[i],data:shock.filter(x=>x.TOPOLOGY===t).map(x=>({x:100*x.FAILURE_FRACTION,y:x.MEAN_OIL_LOSS_PERCENT}))}));
    svgLineChart($('#paperShock'), sSeries, { xLabel:'Initial disruption (%)', yDecimals:1, xDecimals:0 });

    $('#networkMetricsTable').innerHTML = tableHtml([
      {key:'TOPOLOGY',label:'Topology'}, {key:'nodes',label:'Nodes'}, {key:'edges',label:'Edges'}, {key:'average_degree',label:'Mean degree',format:v=>fmt(v,3)}, {key:'max_degree',label:'Max degree'}, {key:'average_clustering',label:'Clustering',format:v=>fmt(v,3)}, {key:'average_shortest_path',label:'Mean path',format:v=>fmt(v,3)}
    ], paperData.network_metrics);

    const attack = paperData.attack_ba;
    $('#attackTable').innerHTML = tableHtml([
      {key:'DISRUPTION_STRATEGY',label:'Strategy'}, {key:'OIL_LOSS_PERCENT',label:'Oil loss',format:v=>pct(v,2)}, {key:'CASCADE_SIZE',label:'Cascade S',format:v=>fmt(v,3)}, {key:'GCC_FRACTION',label:'GCC',format:v=>fmt(v,3)}, {key:'CASCADE_DEPTH',label:'Depth',format:v=>fmt(v,2)}
    ], attack);

    $('#statsConclusions').innerHTML = [
      ['Topology threshold hypothesis','Not supported',`Kruskal–Wallis p-values range from ${fmt(kruskalMin,3)} to 1.000; ε²≈0.`],
      ['Capacity-driven transition','Supported','All refined susceptibility peaks occur at λw=1.5 when α=0.5, matching λ≈1+α.'],
      ['Rerouting paradox','Not supported','Some high-stress sign reversals occur, but paired Wilcoxon tests do not support a reproducible paradox.'],
      ['Sensitivity hierarchy','Initial disruption dominates','Oil-loss range ≈3.68–3.81 percentage points across the tested 1–5% initial disruption levels.']
    ].map(([a,b,c])=>`<div class="finding-item"><strong>${a}: ${b}</strong><span>${c}</span></div>`).join('');

    $('#figureGallery').innerHTML = paperData.figures.map(f => `<figure><img loading="lazy" src="${f.file}" alt="${f.title}"><figcaption>${f.title}</figcaption></figure>`).join('');
  }

  async function init() {
    updateBoundary();
    try {
      const response = await fetch('data/research-results.json');
      paperData = await response.json();
    } catch (err) {
      console.warn('Could not load paper results JSON', err);
    }
    runSimulator();
  }

  window.addEventListener('resize', () => { if (currentResult) renderNetwork(currentResult, currentFrame); });
  init();
})();

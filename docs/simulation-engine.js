/* WaterCutCascade browser demonstrator
 * Mirrors the synchronous state-transition logic in 03_Cascade_Dynamics.ipynb.
 * The browser uses synthetic paired loads calibrated to Volve monthly summary
 * statistics for responsive demonstration. Paper-grade statistics are loaded
 * separately from research-results.json.
 */

(function (global) {
  'use strict';

  const EPS = 1e-9;

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function normal(rng) {
    const u = Math.max(rng(), 1e-12);
    const v = Math.max(rng(), 1e-12);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function key(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }

  function adjacency(n, edges) {
    const adj = Array.from({ length: n }, () => []);
    for (const [a, b] of edges) {
      adj[a].push(b);
      adj[b].push(a);
    }
    return adj;
  }

  function components(n, edges, allowed = null) {
    const adj = adjacency(n, edges);
    const seen = new Set();
    const comps = [];
    for (let s = 0; s < n; s++) {
      if (allowed && !allowed.has(s)) continue;
      if (seen.has(s)) continue;
      const q = [s];
      seen.add(s);
      const comp = [];
      for (let qi = 0; qi < q.length; qi++) {
        const u = q[qi];
        comp.push(u);
        for (const v of adj[u]) {
          if (allowed && !allowed.has(v)) continue;
          if (!seen.has(v)) {
            seen.add(v);
            q.push(v);
          }
        }
      }
      comps.push(comp);
    }
    return comps;
  }

  function connectComponents(n, edges, rng) {
    let comps = components(n, edges);
    const seenEdges = new Set(edges.map(([a, b]) => key(a, b)));
    while (comps.length > 1) {
      const aComp = comps[0];
      const bComp = comps[1];
      const a = aComp[Math.floor(rng() * aComp.length)];
      const b = bComp[Math.floor(rng() * bComp.length)];
      const k = key(a, b);
      if (!seenEdges.has(k)) {
        edges.push([a, b]);
        seenEdges.add(k);
      }
      comps = components(n, edges);
    }
    return edges;
  }

  function generateER(n, avgDegree, rng) {
    const p = Math.min(1, avgDegree / Math.max(1, n - 1));
    const edges = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (rng() < p) edges.push([i, j]);
      }
    }
    return connectComponents(n, edges, rng);
  }

  function weightedChoice(items, weights, rng) {
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return items[Math.floor(rng() * items.length)];
    let x = rng() * total;
    for (let i = 0; i < items.length; i++) {
      x -= weights[i];
      if (x <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function generateBA(n, avgDegree, rng) {
    const m = Math.max(1, Math.round(avgDegree / 2));
    const m0 = Math.min(n, m + 1);
    const edges = [];
    const degree = Array(n).fill(0);
    const edgeSet = new Set();
    for (let i = 0; i < m0; i++) {
      for (let j = i + 1; j < m0; j++) {
        edges.push([i, j]); edgeSet.add(key(i, j)); degree[i]++; degree[j]++;
      }
    }
    for (let u = m0; u < n; u++) {
      const targets = new Set();
      while (targets.size < Math.min(m, u)) {
        const items = Array.from({ length: u }, (_, i) => i);
        const weights = items.map(i => Math.max(1, degree[i]));
        targets.add(weightedChoice(items, weights, rng));
      }
      for (const v of targets) {
        const k = key(u, v);
        if (!edgeSet.has(k)) {
          edges.push([u, v]); edgeSet.add(k); degree[u]++; degree[v]++;
        }
      }
    }
    return edges;
  }

  function generateWS(n, avgDegree, beta, rng) {
    let k = Math.max(2, Math.round(avgDegree));
    if (k % 2 === 1) k += 1;
    k = Math.min(k, n - 1 - ((n - 1) % 2));
    const edges = [];
    const edgeSet = new Set();
    for (let u = 0; u < n; u++) {
      for (let d = 1; d <= k / 2; d++) {
        const v = (u + d) % n;
        const ek = key(u, v);
        if (!edgeSet.has(ek)) { edges.push([u, v]); edgeSet.add(ek); }
      }
    }
    // Rewire clockwise edges while keeping the graph simple.
    for (let i = 0; i < edges.length; i++) {
      const [u, v] = edges[i];
      if (rng() >= beta) continue;
      let w = -1;
      for (let tries = 0; tries < n * 2; tries++) {
        const candidate = Math.floor(rng() * n);
        if (candidate !== u && !edgeSet.has(key(u, candidate))) { w = candidate; break; }
      }
      if (w >= 0) {
        edgeSet.delete(key(u, v));
        edges[i] = [u, w];
        edgeSet.add(key(u, w));
      }
    }
    return connectComponents(n, edges, rng);
  }

  function graphMetrics(n, edges) {
    const adj = adjacency(n, edges);
    const degrees = adj.map(a => a.length);
    const averageDegree = degrees.reduce((a, b) => a + b, 0) / n;
    const maxDegree = Math.max(...degrees);
    const density = (2 * edges.length) / (n * (n - 1));
    let clusteringTotal = 0;
    for (let u = 0; u < n; u++) {
      const neigh = adj[u];
      if (neigh.length < 2) continue;
      const set = new Set(neigh);
      let links = 0;
      for (let i = 0; i < neigh.length; i++) {
        for (let j = i + 1; j < neigh.length; j++) {
          if (adj[neigh[i]].includes(neigh[j])) links++;
        }
      }
      clusteringTotal += (2 * links) / (neigh.length * (neigh.length - 1));
    }
    const averageClustering = clusteringTotal / n;
    return { nodes: n, edges: edges.length, averageDegree, maxDegree, density, averageClustering };
  }

  function shortestPathBetweenness(n, edges, sampleLimit = 40) {
    // Brandes, optionally sampled for responsiveness. Ranking is adequate for
    // the demonstrator's targeted-attack selector.
    const adj = adjacency(n, edges);
    const cb = Array(n).fill(0);
    let sources = Array.from({ length: n }, (_, i) => i);
    if (n > sampleLimit) {
      const step = n / sampleLimit;
      sources = Array.from({ length: sampleLimit }, (_, i) => Math.floor(i * step));
    }
    for (const s of sources) {
      const stack = [];
      const pred = Array.from({ length: n }, () => []);
      const sigma = Array(n).fill(0); sigma[s] = 1;
      const dist = Array(n).fill(-1); dist[s] = 0;
      const q = [s];
      for (let qi = 0; qi < q.length; qi++) {
        const v = q[qi]; stack.push(v);
        for (const w of adj[v]) {
          if (dist[w] < 0) { q.push(w); dist[w] = dist[v] + 1; }
          if (dist[w] === dist[v] + 1) { sigma[w] += sigma[v]; pred[w].push(v); }
        }
      }
      const delta = Array(n).fill(0);
      while (stack.length) {
        const w = stack.pop();
        for (const v of pred[w]) {
          if (sigma[w] > 0) delta[v] += (sigma[v] / sigma[w]) * (1 + delta[w]);
        }
        if (w !== s) cb[w] += delta[w];
      }
    }
    return cb;
  }

  function generateGraph(config, rng) {
    const n = config.nWater;
    let edges;
    if (config.topology === 'BA') edges = generateBA(n, config.avgDegree, rng);
    else if (config.topology === 'WS') edges = generateWS(n, config.avgDegree, config.wsBeta ?? 0.1, rng);
    else edges = generateER(n, config.avgDegree, rng);
    return { n, edges, adj: adjacency(n, edges), metrics: graphMetrics(n, edges) };
  }

  function generateProduction(nProduction, rng) {
    const rows = [];
    let oilSum = 0, waterSum = 0;
    const rho = 0.25;
    for (let i = 0; i < nProduction; i++) {
      const z1 = normal(rng), z2 = normal(rng);
      const oil = Math.exp(9.6 + 0.85 * z1);
      const water = Math.exp(10.35 + 0.95 * (rho * z1 + Math.sqrt(1 - rho * rho) * z2));
      rows.push({ id: i, oilBase: oil, waterBase: water, facility: -1 });
      oilSum += oil; waterSum += water;
    }
    const oilScale = 33654.934430 / (oilSum / nProduction);
    const waterScale = 51406.411141 / (waterSum / nProduction);
    for (const r of rows) { r.oilBase *= oilScale; r.waterBase *= waterScale; }
    return rows;
  }

  function assignProduction(production, nWater, rng) {
    const facilityWater = Array(nWater).fill(0);
    for (const p of production) {
      let best = 0, bestLoad = Infinity;
      const candidates = new Set();
      while (candidates.size < Math.min(5, nWater)) candidates.add(Math.floor(rng() * nWater));
      for (const f of candidates) {
        if (facilityWater[f] < bestLoad) { best = f; bestLoad = facilityWater[f]; }
      }
      p.facility = best;
      facilityWater[best] += p.waterBase;
    }
    return facilityWater;
  }

  function selectFailures(graph, fraction, strategy, rng) {
    const nFail = Math.min(graph.n, Math.max(1, Math.round(fraction * graph.n)));
    const nodes = Array.from({ length: graph.n }, (_, i) => i);
    if (strategy === 'degree') {
      return new Set(nodes.sort((a, b) => graph.adj[b].length - graph.adj[a].length || a - b).slice(0, nFail));
    }
    if (strategy === 'betweenness') {
      const bc = shortestPathBetweenness(graph.n, graph.edges);
      return new Set(nodes.sort((a, b) => bc[b] - bc[a] || a - b).slice(0, nFail));
    }
    // Fisher-Yates
    for (let i = nodes.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1)); [nodes[i], nodes[j]] = [nodes[j], nodes[i]];
    }
    return new Set(nodes.slice(0, nFail));
  }

  function addMap(map, source, amount) {
    if (amount <= EPS) return;
    map.set(source, (map.get(source) || 0) + amount);
  }

  function mapSum(map) {
    let s = 0; for (const v of map.values()) s += v; return s;
  }

  function clonePacketMaps(maps) {
    return maps.map(m => new Map(m));
  }

  function packetTotal(maps) {
    return maps.reduce((s, m) => s + mapSum(m), 0);
  }

  function initialPackets(production, lambdaW, nWater) {
    const packets = Array.from({ length: nWater }, () => new Map());
    for (const p of production) addMap(packets[p.facility], p.id, lambdaW * p.waterBase);
    return packets;
  }

  function stateFromLoad(load, cap, failed) {
    if (failed) return 'F';
    if (load > cap + 1e-7) return 'O';
    if (Math.abs(load - cap) <= Math.max(1e-7, cap * 1e-6)) return 'C';
    return 'A';
  }

  function buildFrame(round, packets, capacities, failed, everOverloaded, transferEdges, cumulativeUnhandled, note) {
    const loads = packets.map(mapSum);
    return {
      round,
      loads,
      states: loads.map((l, i) => stateFromLoad(l, capacities[i], failed.has(i))),
      capacities: [...capacities],
      failed: Array.from(failed),
      everOverloaded: Array.from(everOverloaded),
      transferEdges: transferEdges || [],
      cumulativeUnhandled,
      note: note || '',
    };
  }

  function synchronousRound(graph, current, failed, capacities, reroutingR) {
    const retained = Array.from({ length: graph.n }, () => new Map());
    const displaced = Array.from({ length: graph.n }, () => new Map());
    const overloaded = new Set();
    let totalDisplaced = 0;

    // Phase A: all facilities evaluated from the same current state.
    for (let f = 0; f < graph.n; f++) {
      const packets = current[f];
      const load = mapSum(packets);
      if (failed.has(f)) {
        for (const [s, amount] of packets) addMap(displaced[f], s, amount);
        totalDisplaced += load;
      } else if (load > capacities[f] + EPS) {
        overloaded.add(f);
        const retainFraction = capacities[f] <= 0 ? 0 : capacities[f] / load;
        for (const [s, amount] of packets) {
          const keep = amount * retainFraction;
          addMap(retained[f], s, keep);
          addMap(displaced[f], s, amount - keep);
        }
        totalDisplaced += Math.max(0, load - capacities[f]);
      } else {
        for (const [s, amount] of packets) addMap(retained[f], s, amount);
      }
    }

    // Phase B: spare capacities from common retained state.
    const retainedLoads = retained.map(mapSum);
    const spare = retainedLoads.map((l, i) => failed.has(i) ? 0 : Math.max(capacities[i] - l, 0));
    const incoming = Array.from({ length: graph.n }, () => new Map());
    const unhandled = new Map();
    const edgeFlow = new Map();
    let totalTransferred = 0;

    for (let f = 0; f < graph.n; f++) {
      const dmap = displaced[f];
      if (mapSum(dmap) <= EPS) continue;
      const eligible = graph.adj[f].filter(nb => spare[nb] > EPS && !failed.has(nb));
      const totalSpare = eligible.reduce((s, nb) => s + spare[nb], 0);
      for (const [source, amount] of dmap) {
        const routed = reroutingR * amount;
        addMap(unhandled, source, (1 - reroutingR) * amount);
        if (routed <= EPS) continue;
        if (totalSpare <= EPS) {
          addMap(unhandled, source, routed);
          continue;
        }
        for (const nb of eligible) {
          const transfer = routed * (spare[nb] / totalSpare);
          addMap(incoming[nb], source, transfer);
          const ek = `${f}>${nb}`;
          edgeFlow.set(ek, (edgeFlow.get(ek) || 0) + transfer);
          totalTransferred += transfer;
        }
      }
    }

    // Phase C: simultaneous application.
    const next = clonePacketMaps(retained);
    for (let f = 0; f < graph.n; f++) {
      for (const [s, amount] of incoming[f]) addMap(next[f], s, amount);
    }
    const transferEdges = Array.from(edgeFlow, ([k, amount]) => {
      const [from, to] = k.split('>').map(Number); return { from, to, amount };
    });
    return { next, overloaded, unhandled, totalDisplaced, totalTransferred, transferEdges };
  }

  function largestFunctionalComponent(graph, affected) {
    const allowed = new Set(Array.from({ length: graph.n }, (_, i) => i).filter(i => !affected.has(i)));
    if (!allowed.size) return 0;
    const comps = components(graph.n, graph.edges, allowed);
    const max = Math.max(0, ...comps.map(c => c.length));
    return max / graph.n;
  }

  function run(config) {
    const seed = Number.isFinite(+config.seed) ? +config.seed : 42;
    const rng = mulberry32(seed);
    const graph = generateGraph(config, rng);
    const nProduction = config.nProduction || graph.n * 4;
    const production = generateProduction(nProduction, rng);
    const baselineFacilityWater = assignProduction(production, graph.n, rng);
    const capacities = baselineFacilityWater.map(l => (1 + config.alpha) * l);
    const failed = selectFailures(graph, config.failureFraction, config.attack, rng);
    let packets = initialPackets(production, config.lambdaW, graph.n);
    const initialTotal = packetTotal(packets);
    const unhandledBySource = new Map();
    const everOverloaded = new Set();
    const frames = [buildFrame(0, packets, capacities, failed, everOverloaded, [], 0, 'Initial stressed loads and external disruption')];
    let converged = false;

    for (let step = 0; step < (config.maxSteps || 100); step++) {
      const before = packetTotal(packets);
      const result = synchronousRound(graph, packets, failed, capacities, config.reroutingR);
      for (const [s, amount] of result.unhandled) addMap(unhandledBySource, s, amount);
      for (const f of result.overloaded) everOverloaded.add(f);
      packets = result.next;
      const after = packetTotal(packets);
      const cumulativeUnhandled = mapSum(unhandledBySource);
      const massError = Math.abs(initialTotal - (after + cumulativeUnhandled));
      frames.push(buildFrame(step + 1, packets, capacities, failed, everOverloaded, result.transferEdges, cumulativeUnhandled,
        `Displaced ${(result.totalDisplaced / Math.max(1, before) * 100).toFixed(2)}% of in-network water; transferred ${result.totalTransferred.toFixed(0)}`));
      if (massError > Math.max(1e-4, initialTotal * 1e-9)) {
        console.warn('Browser-demo mass balance deviation', massError);
      }
      if (result.totalDisplaced <= EPS) { converged = true; break; }
    }

    const handled = new Map();
    for (const fmap of packets) for (const [s, amount] of fmap) addMap(handled, s, amount);
    let baselineOil = 0, finalOil = 0;
    for (const p of production) {
      baselineOil += p.oilBase;
      const required = config.lambdaW * p.waterBase;
      const h = required <= EPS ? 1 : Math.max(0, Math.min(1, (handled.get(p.id) || 0) / required));
      finalOil += h * p.oilBase;
    }
    const affected = new Set([...failed, ...everOverloaded]);
    const metrics = {
      oilLossPercent: baselineOil <= 0 ? 0 : 100 * (1 - finalOil / baselineOil),
      unhandledWaterPercent: initialTotal <= 0 ? 0 : 100 * mapSum(unhandledBySource) / initialTotal,
      cascadeSize: affected.size / graph.n,
      gccFraction: largestFunctionalComponent(graph, affected),
      cascadeDepth: Math.max(0, frames.length - 1),
      failedCount: failed.size,
      overloadedCount: everOverloaded.size,
      converged,
      massBalanceError: initialTotal - (packetTotal(packets) + mapSum(unhandledBySource)),
    };
    return { graph, production, capacities, failed, everOverloaded, frames, metrics, config: { ...config, nProduction } };
  }

  function variance(xs) {
    if (!xs.length) return 0;
    const m = xs.reduce((a, b) => a + b, 0) / xs.length;
    return xs.reduce((s, x) => s + (x - m) * (x - m), 0) / xs.length;
  }

  function monteCarlo(config, reps) {
    const rows = [];
    for (let r = 0; r < reps; r++) rows.push(run({ ...config, seed: (+config.seed || 42) + r * 1009 }).metrics);
    const mean = k => rows.reduce((s, x) => s + x[k], 0) / rows.length;
    return {
      reps,
      meanOilLossPercent: mean('oilLossPercent'),
      meanCascadeSize: mean('cascadeSize'),
      meanGccFraction: mean('gccFraction'),
      meanCascadeDepth: mean('cascadeDepth'),
      meanUnhandledWaterPercent: mean('unhandledWaterPercent'),
      susceptibility: config.nWater * variance(rows.map(x => x.cascadeSize)),
      rows,
    };
  }

  function regime(lambdaW, alpha) {
    const boundary = 1 + alpha;
    if (lambdaW < boundary - 0.15) return 'Stable';
    if (lambdaW <= boundary + 0.15) return 'Critical';
    return 'Cascading';
  }

  global.WCC = {
    run,
    monteCarlo,
    regime,
    mulberry32,
    graphMetrics,
  };
})(window);

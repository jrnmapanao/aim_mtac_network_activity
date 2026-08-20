# WaterCutCascade Interactive GitHub Site — Setup

The interactive companion is a **zero-build static site** under `docs/`. It uses plain HTML/CSS/JavaScript so GitHub Pages can serve it without Node, React, a backend, or paid infrastructure.

## What is included

- Live ER / BA / WS water-network generation.
- Adjustable `lambda_w`, `alpha`, rerouting `r`, initial disruption, mean degree, attack strategy, network size, and random seed.
- Custom synchronous capacity-congestion cascade loop matching the logic of `03_Cascade_Dynamics.ipynb`.
- Round-by-round playback with node states and highlighted transfer edges.
- Facility inspection: current load, capacity, utilization, degree, and state.
- Reduced-scale in-browser Monte Carlo phase map.
- Susceptibility-like statistic `chi = N_W Var(S)` for the interactive phase lab.
- Paper-grade values extracted from the executed notebooks into `docs/data/research-results.json`.
- Paper experiment views for topology, critical threshold, rerouting, targeted attack, sensitivity, and notebook figures.
- Model equations, state-transition explanation, assumptions, and research-integrity note.

## Deploy on GitHub Pages

1. Copy the contents of this package into the root of the existing WaterCutCascade repository.
2. Commit and push to the `main` branch.
3. Open **GitHub repository → Settings → Pages**.
4. Under **Build and deployment**, select **GitHub Actions** as the source.
5. Open the **Actions** tab. The workflow `Deploy WaterCutCascade interactive site` will run automatically after a push affecting `docs/`.
6. When the workflow finishes, the Pages URL appears in the deployment summary.

Typical URL:

```text
https://<github-username>.github.io/<repository-name>/
```

## Test locally

From the repository root:

```bash
python -m http.server 8000 --directory docs
```

Then open:

```text
http://localhost:8000
```

Do not open `docs/index.html` directly with `file://`, because the browser may block loading `data/research-results.json`.

## Refresh notebook-derived research results

The paper-results JSON is generated from output tables embedded in the executed notebooks:

```bash
python scripts/extract_notebook_results.py
```

Run this after re-executing the notebooks and committing the updated `.ipynb` files. The script currently extracts the output cells corresponding to the finalized five-notebook workflow, so if notebook cell ordering changes substantially, update the cell indices in the extractor.

## Scientific interpretation

There are two result modes on the site:

**Paper Experiments** are values extracted from the executed Python notebooks. These correspond to the paper-scale setup: 1,000 production nodes, 250 water facilities, and 30 Monte Carlo repetitions per primary configuration.

**Live Browser Simulation** is an interactive demonstrator. It implements the same synchronous routing and state-transition rules but generates paired synthetic oil/water loads calibrated to the Volve well-month summary statistics and defaults to a smaller water network for smooth visualization. It should be used to understand mechanisms and parameter interactions, not to replace the paper-scale numerical results.

## Main site files

```text
docs/
├── index.html
├── styles.css
├── simulation-engine.js
├── app.js
├── data/
│   └── research-results.json
└── assets/
    └── notebook figures...
```

The site has no runtime write access and requires no server-side API.

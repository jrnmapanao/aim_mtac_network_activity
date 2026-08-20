# WaterCutCascade

**Volve-Calibrated Capacity-Driven Critical Transitions and Cascading Production Curtailment in Interdependent Oil–Produced-Water Networks**

WaterCutCascade is a computational network-science study of how produced-water stress, reserve handling capacity, network topology, disruption, and rerouting interact to create cascading congestion and oil-production curtailment.

The workflow uses empirical oil and produced-water observations from the **Equinor Volve dataset** to calibrate production loads, then evaluates those loads on controlled synthetic water-handling networks based on **Erdős–Rényi (ER)**, **Barabási–Albert (BA)**, and **Watts–Strogatz (WS)** topologies.

The repository is organized as five sequential Jupyter notebooks. Run them in order because each notebook creates files used by the next stage.

---

## Research Questions

The computational workflow is designed to investigate:

1. How increasing produced-water load affects cascading congestion and production loss.
2. Whether a critical water-stress level exists beyond which system behavior changes rapidly.
3. How reserve water-handling capacity shifts the critical transition.
4. Whether ER, BA, and WS structures produce different resilience behavior.
5. How rerouting intensity affects system performance.
6. Whether aggressive rerouting can become worse than partial rerouting under high stress.
7. How random and centrality-targeted disruptions affect structural and operational resilience.

---

## Model Overview

The model contains two interdependent layers:

- **Production layer:** 1,000 synthetic production nodes calibrated from paired Volve well-month oil and produced-water observations.
- **Produced-water layer:** 250 water-handling facilities connected through ER, BA, or WS networks with mean degree approximately 6.
- **Dependency links:** each production node is assigned to one primary water-handling facility.

Facility baseline water load is

\[
L_j^0 = \sum_{i:d(i)=j} q_{w,i}^0,
\]

and water-handling capacity is defined as

\[
C_j=(1+\alpha)L_j^0,
\]

where \(\alpha\) is the reserve-capacity factor.

Produced-water stress is introduced using

\[
q_{w,i}(\lambda_w)=\lambda_w q_{w,i}^0.
\]

When facilities are externally disrupted or overloaded, displaced water is rerouted to neighboring facilities according to available spare capacity. The cascade is updated **synchronously** until no further displacement occurs or the maximum number of rounds is reached.

Oil production is then curtailed according to the fraction of each production node's produced water that remains handled.

---

## Notebook Workflow

### 1. `01_Clean_Volve_Production(1).ipynb`

**Purpose:** Clean and validate the Volve daily production dataset.

Main operations:

- validates required columns;
- standardizes dates and numeric fields;
- distinguishes produced water (`BORE_WAT_VOL`) from injected water (`BORE_WI_VOL`);
- inspects `FLOW_KIND` and `WELL_TYPE` before optional filtering;
- removes records that cannot provide valid oil-water pairs;
- retains and flags statistical outliers rather than silently deleting them;
- calculates daily Water Cut and Water-Oil Ratio;
- performs data-quality and range checks;
- creates diagnostic plots and a cleaning audit report.

Default raw-data location:

```text
data/volve_production_raw.xlsx
```

For an Excel input, the notebook reads the sheet:

```text
Daily Production Data
```

Main outputs:

```text
data/volve_production_daily_clean.parquet
data/volve_production_daily_clean.csv
data/volve_production_cleaning_quality_report.csv
```

---

### 2. `02_Network_Construction(1).ipynb`

**Purpose:** Convert the cleaned Volve data into empirical production loads and construct the interdependent network.

Main operations:

- aggregates daily production to well-month observations;
- calculates monthly Water Cut;
- constructs a traceable empirical paired oil-water load distribution;
- bootstraps 1,000 production nodes with replacement while preserving oil-water pairs;
- creates 250 water-handling facilities;
- generates connected ER, BA, and WS networks;
- compares network metrics such as degree, density, clustering, and path length;
- assigns each production node to one primary water facility using a randomized load-aware procedure;
- computes facility baseline produced-water loads;
- reuses the same production assignment and facility loads across all three topologies so that topology is the principal changing structural factor.

Baseline topology settings:

| Topology | Parameters |
|---|---|
| ER | \(p \approx 6/(250-1)\) |
| BA | \(m=3\) |
| WS | \(k=6,\ \beta=0.1\) |

Main outputs:

```text
data/volve_production_monthly.parquet
data/volve_empirical_load_distribution.parquet
data/watercutcascade_production_nodes.parquet
data/watercutcascade_baseline_facility_loads.parquet

graphs/water_network_ER.graphml
graphs/water_network_BA.graphml
graphs/water_network_WS.graphml

graphs/interdependent_network_ER.graphml
graphs/interdependent_network_BA.graphml
graphs/interdependent_network_WS.graphml
```

---

### 3. `03_Cascade_Dynamics(1).ipynb`

**Purpose:** Implement and validate the WaterCutCascade state-transition and load-redistribution engine.

Baseline validation scenario:

```text
alpha = 0.50
lambda_w = 1.25
initial disruption = 0.02
rerouting r = 0.50
disruption strategy = random
```

Main operations:

- assigns water-handling capacity;
- applies produced-water stress;
- recalculates system Water Cut;
- constructs the pre-disruption facility state;
- supports random, degree-targeted, and betweenness-targeted disruptions;
- treats externally failed facilities as unavailable and displaces their full current load;
- treats endogenous overload as excess-load shedding rather than permanent failure;
- calculates neighboring spare capacity;
- assigns rerouting weights proportional to spare capacity;
- performs synchronous redistribution;
- tracks water packets by source production node;
- repeats the cascade until stable or until `Tmax = 100`;
- validates round-level and source-level water conservation.

Important outputs include:

```text
cascade_outputs/source_accounting_ER.parquet
cascade_outputs/source_accounting_BA.parquet
cascade_outputs/source_accounting_WS.parquet

cascade_outputs/final_facility_state_ER.parquet
cascade_outputs/final_facility_state_BA.parquet
cascade_outputs/final_facility_state_WS.parquet

cascade_outputs/cascade_history_ER.csv
cascade_outputs/cascade_history_BA.csv
cascade_outputs/cascade_history_WS.csv

cascade_outputs/final_water_network_ER.graphml
cascade_outputs/final_water_network_BA.graphml
cascade_outputs/final_water_network_WS.graphml
```

The cascade engine is custom-written; NetworkX is used for graph generation and graph metrics rather than as a substitute for the state-transition loop.

#### State-transition dynamics

The facility state space is:

- **A — Active / spare capacity:** current load is below capacity.
- **C — At capacity:** current load is approximately equal to capacity.
- **O — Overloaded:** current load exceeds capacity; the facility retains only its capacity and sheds the excess.
- **F — Externally failed:** the facility is unavailable and its entire current load is displaced. This state is absorbing during a simulation.

The implemented facility-state transitions are summarized below. Endogenous overload is a **congestion state**, not a permanent physical failure: an overloaded facility may return to the at-capacity state after shedding its excess, or remain overloaded if synchronous incoming transfers overload it again.

```mermaid
stateDiagram-v2
    [*] --> A: load < capacity
    [*] --> C: load = capacity
    [*] --> O: load > capacity

    A --> A: next load < capacity
    A --> C: next load = capacity
    A --> O: next load > capacity

    C --> C: no excess incoming
    C --> O: incoming load causes overload

    O --> C: excess shed, no re-overload
    O --> O: simultaneous incoming load re-overloads facility

    A --> F: selected external disruption
    C --> F: selected external disruption
    O --> F: selected external disruption
    F --> F: unavailable / absorbing
```

The custom synchronous cascade loop is:

```mermaid
flowchart TD
    S[Initialize paired production loads] --> W[Apply water-stress multiplier lambda_w]
    W --> C[Set facility capacities C_j = 1 + alpha times baseline load]
    C --> D[Apply initial external disruption]
    D --> E[Evaluate facility loads from the same round state]

    E --> F{Any displaced water?}
    F -- No --> Z[Stop cascade]
    F -- Yes --> G[Failed facilities displace full load]
    G --> H[Overloaded facilities retain capacity and displace excess]
    H --> I[Compute spare capacity of active neighbors]
    I --> J[Route fraction r of displaced water by spare-capacity weights]
    J --> K[Record 1-r and unroutable water as unhandled]
    K --> L[Apply all transfers synchronously]
    L --> M[Update facility loads and overload states]
    M --> N{Stable or Tmax reached?}
    N -- No --> E
    N -- Yes --> Z

    Z --> P[Aggregate handled and unhandled water by source node]
    P --> Q[Compute handling fraction h_i]
    Q --> R[Map h_i to final oil production and oil-loss metrics]
```

At the packet level, displaced water follows the following routing logic:

```mermaid
flowchart LR
    D[Displaced water D_j] --> U1[Immediate unhandled water: 1-r of D_j]
    D --> A1[Attempted reroute: r of D_j]
    A1 --> S{Eligible neighbor spare capacity?}
    S -- No --> U2[Attempted portion becomes unhandled]
    S -- Yes --> T[Transfer to neighbors proportional to spare capacity]
    T --> V{Receiving load within capacity?}
    V -- Yes --> H[Water remains handled]
    V -- No --> O[Receiver becomes overloaded]
    O --> X[Retain up to capacity and displace new excess]
    X --> A1
```

These diagrams represent the actual implementation used by Notebook 03: external failures remain unavailable, overloads shed only excess load, rerouting is local and spare-capacity weighted, and all receiving loads are updated synchronously.

---

### 4. `04_Experiments_and_Analysis(1).ipynb`

**Purpose:** Run the primary Monte Carlo experiments, quantify critical transitions, perform statistical tests, and generate publication figures.

For the final study:

```python
QUICK_MODE = False
MC_REPS = 30
```

Core settings:

| Parameter | Values |
|---|---|
| Production nodes | 1,000 |
| Water facilities | 250 |
| Mean water-network degree | ~6 |
| Water stress `lambda_w` | 0.5, 1.0, 1.5, 2.0, 2.5, 3.0 |
| Reserve capacity `alpha` | 0.1, 0.3, 0.5, 0.7, 0.9 |
| Rerouting `r` | 0, 0.5, 1.0 |
| Baseline disruption | 2% |
| Attack strategies | random, degree, betweenness |
| Maximum cascade rounds | 100 |
| Monte Carlo repetitions | 30 per primary condition |

The notebook performs four principal experiments:

1. **Topology × water stress** — ER, BA, and WS under increasing `lambda_w`.
2. **Water stress × reserve capacity** — phase-diagram analysis over `lambda_w` and `alpha`.
3. **Rerouting experiment** — compares `r = 0`, `0.5`, and `1.0`.
4. **Random vs. targeted disruption** — random, highest-degree, and highest-betweenness attacks.

Primary metrics:

- oil-production loss;
- cascade-affected fraction;
- unhandled produced-water fraction;
- cascade depth;
- largest connected functional component (GCC);
- susceptibility-like statistic

\[
\chi = N_W\operatorname{Var}(S),
\]

used to locate the critical region.

Statistical analyses include:

- 95% Monte Carlo confidence intervals;
- Kruskal-Wallis tests for topology effects;
- pairwise Mann-Whitney tests with Holm adjustment;
- paired Wilcoxon signed-rank tests for balanced versus aggressive rerouting;
- coarse and refined susceptibility-based threshold estimation.

Results are stored under:

```text
results/Experiments_Analysis/
```

Publication figures are stored under:

```text
results/Experiments_Analysis/figures/
```

Examples include:

```text
figure1_watercutcascade_architecture.png
figure2a_volve_oil_distribution.png
figure2b_volve_water_distribution.png
figure2c_volve_water_cut_distribution.png
figure3_topology_vs_water_stress.png
figure4_phase_diagram_ER.png
figure4_phase_diagram_BA.png
figure4_phase_diagram_WS.png
figure5_rerouting_paradox_ER.png
figure5_rerouting_paradox_BA.png
figure5_rerouting_paradox_WS.png
figure6_random_vs_targeted_failure.png
figure7_critical_transition_susceptibility.png
```

---

### 5. `05_Interpretation_Sensitivity_Assumptions(1).ipynb`

**Purpose:** Interpret the final experiments, audit numerical issues, test robustness, and formalize the modeling assumptions.

For the final sensitivity study:

```python
SENSITIVITY_QUICK_MODE = False
SENSITIVITY_REPS = 30
```

Main analyses:

- classifies stable, critical, and cascading regimes;
- compares the observed critical threshold with the analytical capacity boundary;
- evaluates whether topology significantly changes mean oil loss;
- performs a direct statistical test of the proposed Produced-Water Rerouting Paradox;
- audits convergence and floating-point boundary issues;
- performs one-factor-at-a-time sensitivity experiments near the critical region.

Sensitivity factors:

| Factor | Values |
|---|---|
| Initial disruption | 1%, 2%, 5% |
| System size | 500/125, 1000/250, 2000/500 production/water nodes |
| Mean water-network degree | 4, 6, 8 |
| Rerouting intensity | 0, 0.25, 0.5, 0.75, 1.0 |

Results are stored under:

```text
results/Interpretation_Sensitivity_Assumptions/
```

Selected outputs:

```text
step38_regime_classification.csv
step38_regime_summary.csv
step38_capacity_saturation_benchmark.csv
step38_topology_inference.csv
step38_numerical_issue_audit.csv

step39_rerouting_difference.csv
step39_rerouting_paradox_evaluation.csv
step39_candidate_crossings.csv
step39_rerouting_paradox_difference.png

step40_sensitivity_initial_disruption_summary.csv
step40_sensitivity_network_size_summary.csv
step40_sensitivity_average_degree_summary.csv
step40_sensitivity_rerouting_summary.csv
step40_sensitivity_effect_sizes.csv

step41_modeling_assumptions.csv
step38_41_interpretation_manifest.json
```

---

## Main Findings from the Final 30-Replication Study

The current implementation supports the following conclusions:

- A strong nonlinear transition occurs near **`lambda_w = 1.5` when `alpha = 0.5`**.
- The refined susceptibility peak is **`lambda_w^c = 1.5` for ER, BA, and WS**.
- Mean oil-production loss is approximately:
  - ~1% at `lambda_w = 0.5–1.0`;
  - ~2% at `lambda_w = 1.5`;
  - ~26% at `lambda_w = 2.0`;
  - ~40% at `lambda_w = 2.5`;
  - ~50% at `lambda_w = 3.0`.
- The ER, BA, and WS mean oil-loss curves are nearly indistinguishable under the current parameterization; statistical tests do not support a topology-dependent shift in the mean production-loss threshold.
- Topology remains relevant to structural behavior, including near-critical susceptibility, cascade footprint, fragmentation, and targeted-attack response.
- Increasing reserve capacity shifts the transition toward higher water stress.
- Aggressive rerouting is beneficial at low stress when spare capacity is available.
- The proposed **Produced-Water Rerouting Paradox is not statistically supported** in the current model. Small positive aggressive-minus-balanced differences at some higher-stress points are not reproducible at conventional significance levels.
- Initial disruption size has a stronger effect on oil loss than the tested changes in system size, average degree, or rerouting intensity.
- Mass-balance checks are accurate to numerical precision, and nearly all simulations converge before the 100-round limit.

A key interpretation is that the homogeneous capacity rule and uniform stress multiplier create a nominal saturation boundary near

\[
\lambda_w \approx 1+\alpha.
\]

Thus, under the current formulation, **reserve capacity primarily determines when the system approaches systemic curtailment, while topology influences how congestion propagates around that boundary**.

---

## Repository Structure

A typical repository after running all notebooks is:

```text
WaterCutCascade/
├── 01_Clean_Volve_Production(1).ipynb
├── 02_Network_Construction(1).ipynb
├── 03_Cascade_Dynamics(1).ipynb
├── 04_Experiments_and_Analysis(1).ipynb
├── 05_Interpretation_Sensitivity_Assumptions(1).ipynb
├── README.md
│
├── data/
│   ├── volve_production_raw.xlsx
│   ├── volve_production_daily_clean.parquet
│   ├── volve_production_monthly.parquet
│   ├── volve_empirical_load_distribution.parquet
│   ├── watercutcascade_production_nodes.parquet
│   └── watercutcascade_baseline_facility_loads.parquet
│
├── graphs/
│   ├── water_network_ER.graphml
│   ├── water_network_BA.graphml
│   ├── water_network_WS.graphml
│   ├── interdependent_network_ER.graphml
│   ├── interdependent_network_BA.graphml
│   └── interdependent_network_WS.graphml
│
├── cascade_outputs/
│   ├── source_accounting_*.parquet
│   ├── final_facility_state_*.parquet
│   ├── cascade_history_*.csv
│   └── final_water_network_*.graphml
│
└── results/
    ├── Experiments_Analysis/
    │   └── figures/
    └── Interpretation_Sensitivity_Assumptions/
        └── figures/
```

Generated files do not all need to be committed to Git. Large intermediate files can be regenerated by executing the notebooks in sequence.

---

## Installation

Create a Python environment and install the packages used by the notebooks:

```bash
pip install numpy pandas matplotlib networkx scipy pyarrow openpyxl jupyter
```

Then start Jupyter:

```bash
jupyter notebook
```

or:

```bash
jupyter lab
```

---

## Reproducing the Study

Run the notebooks in this exact order:

```text
01_Clean_Volve_Production(1).ipynb
        ↓
02_Network_Construction(1).ipynb
        ↓
03_Cascade_Dynamics(1).ipynb
        ↓
04_Experiments_and_Analysis(1).ipynb
        ↓
05_Interpretation_Sensitivity_Assumptions(1).ipynb
```

Before the full experiment run, verify that:

```python
QUICK_MODE = False
```

in Notebook 04 and:

```python
SENSITIVITY_QUICK_MODE = False
```

in Notebook 05.

These settings use **30 Monte Carlo repetitions per configuration** rather than the reduced debugging runs.

The workflow uses deterministic base seeds and changes seeds systematically across Monte Carlo replications to support reproducibility while retaining stochastic variation in bootstrapped loads, network realizations, assignments, and disruption selection.

---

## Interpretation of Cascade Size

In this implementation, a cascade-affected facility is a water node that is either:

1. initially disrupted, or
2. overloaded at least once during the cascade.

Therefore, `CASCADE_SIZE` should be interpreted as the **fraction of facilities involved in the cascade**, not as the fraction of physically destroyed facilities.

Likewise, the post-cascade GCC is a structural/functional footprint obtained by treating cascade-affected facilities as unavailable for the connectivity calculation. It is not a claim that all such facilities are permanently destroyed.

---

## Important Modeling Assumptions

WaterCutCascade is a stylized network-resilience model rather than a reservoir, hydraulic, or produced-water treatment simulator.

Key assumptions include:

- Volve data calibrate empirical production loads but do not reconstruct the physical Volve infrastructure.
- ER, BA, and WS networks are controlled synthetic representations.
- Facility capacities are aggregate throughput limits.
- A common relative reserve factor is used within each scenario.
- Produced-water stress is applied uniformly through `lambda_w`.
- Water-network links are undirected and omit pressure, pipe diameter, distance, pumping, treatment chemistry, storage, and hydraulic losses.
- Endogenous overload causes excess-load shedding, not permanent facility destruction.
- Rerouting is local and proportional to neighboring spare capacity.
- Cascade rounds are synchronous logical propagation steps rather than calibrated units of physical time.
- Oil-production curtailment is proportional to the fraction of a source node's produced water that remains handled.

The results should therefore be interpreted as **comparative system-level resilience patterns**, not as direct operational predictions for the Volve field or another specific petroleum asset.

---

## Technologies Used

- Python
- Jupyter Notebook
- pandas
- NumPy
- NetworkX
- SciPy
- Matplotlib
- Parquet / PyArrow
- GraphML

---

## Research Integrity

The cascade state-transition loop is implemented explicitly in Python and includes mass-balance, convergence, and source-level accounting checks. Statistical conclusions are based on the executed Monte Carlo results rather than expected hypotheses. In particular, the repository retains the negative result that the proposed rerouting paradox is not statistically supported under the current model configuration.

---

## Data

The workflow is designed around the publicly released **Equinor Volve production dataset**. The raw production file is expected locally under the `data/` directory unless the input path in Notebook 01 is changed.

Volve is used only for empirical load calibration. The synthetic network should not be interpreted as a reconstruction of the real Volve produced-water infrastructure.

---

## Citation

If this repository accompanies the research manuscript, cite the associated WaterCutCascade paper. A BibTeX entry can be added here once the final publication or repository citation information is available.

---

## Authors

**Jay Ryan Mapanao**  
**William Kyle A. Deveza**

---

## Disclaimer

This code is intended for academic research and network-resilience analysis. It does not provide engineering design, reservoir forecasting, production optimization, or operational safety recommendations for real petroleum infrastructure.

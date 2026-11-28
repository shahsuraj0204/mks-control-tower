# Celeris Automobili Industrial — Demand Forecasting & Planning Control Tower

**Live Interactive Control Tower:** [https://idyllic-piroshki-3663a7.netlify.app](https://idyllic-piroshki-3663a7.netlify.app)

End-to-end demand cleansing, unconstrained-demand recovery, multi-horizon LightGBM forecasting (`2026-11` → `2028-05`), and interactive 9-tab Planning Control Tower for **Celeris Automobili Industrial** (`601` SKUs · `7` Product Families · `6` Global Regions).

---

## Dashboard Preview

### Executive Overview (Continuous History → 19-Month P10/P50/P90 Forecast)
![Executive Overview](docs/screenshots/executive-overview.png)

### Forecast & Backtest Accuracy (`32.82%` WAPE vs `39.12%` Seasonal Naive)
![Forecast & Backtest Accuracy](docs/screenshots/forecast-accuracy.png)

### Macro & What-If Simulator + Lead/Lag Stability
![Macro & What-If Simulator](docs/screenshots/macro-what-if.png)

### Lifecycle, `Replaces_SKU` Handoffs & EV Powertrain Shift
![Lifecycle & EV Shift](docs/screenshots/lifecycle-ev-shift.png)

---

## Quickstart (One-Command Setup & Run)

### 1. Run the Forecasting Pipeline
```bash
pip install pandas numpy lightgbm pytest
python pipeline/run_pipeline.py
```
Outputs generated:
- `outputs/submission.csv` (and `frontend/public/data/submission.csv`): `58,219` rows matching `test.csv`
- `outputs/data_quality_report.json` (and `frontend/public/data/data_quality_report.json`)
- `frontend/public/data/*.json` (`monthly_cube.json`, `sku_summary.json`, `backtest_summary.json`, `macro_heatmap.json`, `anomalies.json`, `stockouts_summary.json`, `filters.json`)

### 2. Run Automated Tests
```bash
pytest -v
```
Validates `outputs/submission.csv` schema/non-negativity, `Launch_Date`/`EOL_Date` lifecycle rules, `data_quality_report.json`, strict JSON validity (no `NaN`/`Infinity`), `monthly_cube.json` date windows (`2019-01..2026-10` historical, `2026-11..2028-05` forecast), backtest WAPE dominance, and enriched dashboard fields.

### 3. Launch the Control Tower UI
```bash
cd frontend
npm install
npm run dev      # Local dev server (Vite)
npm run build    # Production bundle
```

---

## Architecture

```text
data/extracted/student_data/        Raw CSVs (train, test, macro_indicators, sku_master, events_calendar, inventory_stockouts)
        │
        ▼
pipeline/run_pipeline.py
  ├── [1/5] Data Cleaning           Deduplication, date recovery/filtering, region/channel canonicalization, price/unit reconciliation
  ├── [2/5] Anomaly & Stockouts     Unconstrained demand recovery from Requested_Units + statistical spike/drop classification
  ├── [3/5] Macro & Intermittency   Syntetos-Boylan ADI/CV² classes + macro lead/lag (0–6m) & early-vs-recent lag stability
  ├── [4/5] Backtest & LightGBM     Multi-origin 19-month rolling-origin backtest + Global LightGBM P10/P50/P90 + lifecycle rules
  └── [5/5] Artifact Export         Pre-aggregated JSONs for instant client-side filtering + submission.csv
        │
        ▼
frontend/ (React 19 + Vite 6 + Tailwind CSS v4 + Recharts)
```

---

## Data Quality & Unconstrained Demand Fixes

`pipeline/run_pipeline.py` resolves **32,505** data quality issues across `train.csv` and `macro_indicators.csv` (logged in `data_quality_report.json`):
- **Out-of-Range Date Recovery (`30` rows):** Fixed `2062-01`..`2062-10` year-typo dates using authoritative `Year`/`Month` (`2026-XX`) and strictly enforced `2019-01..2026-10` training boundaries.
- **Duplicate `Record_ID` (`3,682` rows) & Duplicate `Date-SKU-Region` (`209` rows):** Retained latest `Load_Timestamp`.
- **Non-Standard Dates (`9,821` rows):** Normalized mixed formats to `YYYY-MM`.
- **Region & Channel Canonicalization (`7,796` region / `3,683` channel rows):** Standardized 6 regions and 4 sales channels; imputed missing regions via SKU+Customer mode.
- **SKU Master Backfill (`2,210` rows):** Restored missing `Product_Family` and `SKU_Description` from `sku_master.csv`.
- **Sign Flips, Price Outliers & Missing Units (`491` / `977` / `3,588` rows):** Restored positive magnitudes, replaced >2.5x/<0.4x currency/decimal price outliers with SKU-Year medians, and reconciled missing `Units_Sold` from `Revenue_USD / Unit_Price_USD`.
- **Macro Indicator Fixes:** Corrected PMI decimal shift (`1` row), scaled fractional `Auto_Production_YoY_Pct` (`12` rows), and interpolated missing values (`5` rows).
- **Unconstrained Demand:** Recovered lost sales during supply stockouts using `Requested_Units` from `inventory_stockouts.csv`.

---

## Forecasting Model & Backtest Performance

Evaluated on the **19-month rolling-origin holdout (`2025-04 to 2026-10`)**:

| Model | WAPE (%) | Bias (%) |
| --- | ---: | ---: |
| **Global LightGBM (Multi-Horizon P50 Ensemble)** | **32.82%** | **-2.60%** |
| Seasonal Naive (Baseline 1) | 39.12% | -5.21% |
| Rolling 6M / Croston-Style (Baseline 2) | 56.50% | +3.49% |

Key modeling improvements:
- **Multi-origin rolling training** (`6` origins for backtest, `8` origins for final training) decouples forecast horizon from calendar month, and removes raw `Year` to prevent tree-extrapolation bias.
- **WAPE-aligned P50 ensemble** (`0.5 * expm1(Log1p-L1) + 0.5 * Tweedie(p=1.3)`) + quantile `P10`/`P90` uncertainty bands.
- **Seasonal & level-ratio features** (`seas_month_mean`, `seas_month_last2`, `level_ratio_12_all`, `seas_scaled`) plus deterministic `Launch_Date`/`EOL_Date` lifecycle zeroing and `Replaces_SKU` cold-start history transfer.

---

## Control Tower Dashboard Views

Built in `frontend/src/` (`App.jsx`, `FilterBar.jsx`, `KpiCard.jsx`, `SortHeader.jsx`, `SkuDeepDiveDrawer.jsx`, `ViewsPart1.jsx`, `ViewsPart2.jsx`):
- **Executive Overview & Forecast Explorer:** Interactive KPIs, P10/P50/P90 fan chart (`2019-01` → `2028-05`), and multi-axis filtering by Product Family, Region, Sales Channel, and Customer.
- **Model Accuracy & Backtest:** Global LightGBM vs. Seasonal Naive & Rolling 6M WAPE/Bias breakdown by family, region, horizon (`1..19`), and top feature importances.
- **Macro & Powertrain Intelligence:** Macro indicator lead/lag correlation heatmap (`0–6` months), early (`2019–2022`) vs. recent (`2023–2026`) lag stability diagnostics, and `ICE` / `EV` / `Universal` powertrain transition trends.
- **Anomaly & Stockout Recovery:** Flagged supply stockouts, December pre-price-increase buys, demand spikes, and structural drops with unconstrained vs. shipped demand gaps.
- **SKU Exception Workbench & Deep-Dive Drawer:** Sortable `(SKU_ID, Region)` planner table with Syntetos-Boylan intermittency classes (`Smooth`, `Intermittent`, `Erratic`, `Lumpy`, `Planned`), uncertainty ratios, and per-SKU drill-down.

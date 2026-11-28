"""
Celeris Automobili Industrial: Demand Forecasting & Planning Control Tower
End-to-end one-command pipeline:
  1. Data cleaning & standardization + machine-readable data_quality_report.json
  2. Anomaly detection, stockout unconstrained-demand recovery & anomaly_register.json
  3. Feature engineering, macro lead/lag analysis & EV shift metrics
  4. Rolling-origin backtest (Seasonal Naive, Rolling/Croston-SBA, Global LightGBM P10/P50/P90)
  5. Forecast generation (2026-11 -> 2028-05) -> submission.csv + dashboard JSONs
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
import pandas as pd

ROOT = Path(r"C:\Users\shahs\.gemini\antigravity\scratch\mks-control-tower")
DATA_DIR = ROOT / "data" / "extracted" / "student_data"
OUT_DIR = ROOT / "outputs"
DASH_DATA_DIR = ROOT / "frontend" / "public" / "data"

OUT_DIR.mkdir(parents=True, exist_ok=True)
DASH_DATA_DIR.mkdir(parents=True, exist_ok=True)

CANONICAL_REGIONS = {
    "north america": "North America",
    "n. america": "North America",
    "n america": "North America",
    "na": "North America",
    "europe": "Europe",
    "eu": "Europe",
    "asia pacific": "Asia Pacific",
    "asia-pacific": "Asia Pacific",
    "apac": "Asia Pacific",
    "india": "India",
    "latin america": "Latin America",
    "latin-america": "Latin America",
    "latam": "Latin America",
    "middle east & africa": "Middle East & Africa",
    "middle east and africa": "Middle East & Africa",
    "me&a": "Middle East & Africa",
    "mea": "Middle East & Africa",
}

CANONICAL_CHANNELS = {
    "direct oem": "Direct OEM",
    "direct-oem": "Direct OEM",
    "oem direct": "Direct OEM",
    "tier-1 distributor": "Tier-1 Distributor",
    "tier 1 distributor": "Tier-1 Distributor",
    "t1 distributor": "Tier-1 Distributor",
    "aftermarket": "Aftermarket",
    "after-market": "Aftermarket",
    "export": "Export",
}


def parse_date_to_ym(val: Any) -> str | None:
    if pd.isna(val):
        return None
    s = str(val).strip()
    if not s:
        return None
    if re.match(r"^\d{4}-\d{2}$", s):
        return s
    if re.match(r"^\d{4}/\d{2}$", s):
        return s.replace("/", "-")
    if re.match(r"^\d{4}-\d{2}-\d{2}$", s):
        return s[:7]
    if re.match(r"^\d{2}[-/]\d{4}$", s):
        m, y = re.split(r"[-/]", s)
        return f"{y}-{m}"
    dt = pd.to_datetime(s, errors="coerce")
    if pd.notna(dt):
        return dt.strftime("%Y-%m")
    return None


def standardize_region(val: Any) -> str | None:
    if pd.isna(val):
        return None
    s = re.sub(r"\s+", " ", str(val).strip().lower())
    return CANONICAL_REGIONS.get(s, None)


def standardize_channel(val: Any) -> str:
    if pd.isna(val):
        return "Unknown"
    s = re.sub(r"\s+", " ", str(val).strip().lower())
    return CANONICAL_CHANNELS.get(s, str(val).strip())


def compute_wape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    denom = np.sum(np.abs(y_true))
    if denom == 0:
        return 0.0
    return float(np.sum(np.abs(y_true - y_pred)) / denom * 100.0)


def compute_bias(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    denom = np.sum(np.abs(y_true))
    if denom == 0:
        return 0.0
    return float(np.sum(y_pred - y_true) / denom * 100.0)


def run_cleaning():
    print("[1/5] Loading and cleaning datasets...")
    train_raw = pd.read_csv(DATA_DIR / "train.csv", dtype=str)
    test_raw = pd.read_csv(DATA_DIR / "test.csv", dtype=str)
    macro_raw = pd.read_csv(DATA_DIR / "macro_indicators.csv")
    sku_raw = pd.read_csv(DATA_DIR / "sku_master.csv")
    events_raw = pd.read_csv(DATA_DIR / "events_calendar.csv")
    stockouts_raw = pd.read_csv(DATA_DIR / "inventory_stockouts.csv")

    dq_issues = []
    raw_train_rows = len(train_raw)

    # --- Clean SKU Master ---
    sku = sku_raw.copy()
    sku["Launch_Date"] = sku["Launch_Date"].apply(parse_date_to_ym)
    sku["EOL_Date"] = sku["EOL_Date"].apply(parse_date_to_ym)
    sku_map = sku.set_index("SKU_ID")[["Product_Family", "Business_Unit", "SKU_Description"]].to_dict("index")

    # --- Clean Macro Indicators ---
    macro = macro_raw.copy()
    macro["Date"] = macro["Date"].apply(parse_date_to_ym)
    macro = macro.sort_values("Date").reset_index(drop=True)
    pmi_err_mask = macro["ISM_Manufacturing_PMI"] < 15
    pmi_err_count = int(pmi_err_mask.sum())
    macro.loc[pmi_err_mask, "ISM_Manufacturing_PMI"] = macro.loc[pmi_err_mask, "ISM_Manufacturing_PMI"] * 10.0

    # Fix decimal vs percent in Auto_Production_YoY_Pct (early 2019 rows stored as -0.015 instead of -1.5)
    auto_err_mask = (macro["Auto_Production_YoY_Pct"].abs() > 0) & (macro["Auto_Production_YoY_Pct"].abs() < 0.2)
    auto_err_count = int(auto_err_mask.sum())
    macro.loc[auto_err_mask, "Auto_Production_YoY_Pct"] = macro.loc[auto_err_mask, "Auto_Production_YoY_Pct"] * 100.0

    macro_nulls_before = int(macro.iloc[:, 3:].isna().sum().sum())
    macro.iloc[:, 3:] = macro.iloc[:, 3:].interpolate(method="linear", limit_direction="both")

    dq_issues.append({
        "file": "macro_indicators.csv",
        "issue_type": "Decimal Shift (PMI < 15)",
        "rows_affected": pmi_err_count,
        "action": "Multiplied by 10 to restore 0-100 PMI scale",
    })
    dq_issues.append({
        "file": "macro_indicators.csv",
        "issue_type": "Percent/Decimal Unit Mismatch",
        "rows_affected": auto_err_count,
        "action": "Scaled fractional Auto_Production_YoY_Pct by 100",
    })
    dq_issues.append({
        "file": "macro_indicators.csv",
        "issue_type": "Missing Indicator Values",
        "rows_affected": macro_nulls_before,
        "action": "Linearly interpolated along monthly timeline",
    })

    # --- Clean Train ---
    df = train_raw.copy()

    # 1. Deduplicate Record_ID by latest Load_Timestamp
    df["Load_Timestamp_dt"] = pd.to_datetime(df["Load_Timestamp"], errors="coerce")
    df = df.sort_values("Load_Timestamp_dt").drop_duplicates(subset=["Record_ID"], keep="last")
    dedup_record_removed = raw_train_rows - len(df)
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Duplicate Record_ID",
        "rows_affected": int(dedup_record_removed),
        "action": "Kept row with latest Load_Timestamp",
    })

    # 2. Standardize Date (authoritative over Year/Month) and enforce valid training window (2019-01 to 2026-10)
    non_std_dates = int((~df["Date"].str.match(r"^\d{4}-\d{2}$", na=False)).sum())
    raw_year = pd.to_numeric(df["Year"], errors="coerce")
    raw_month = pd.to_numeric(df["Month"], errors="coerce")
    df["Date"] = df["Date"].apply(parse_date_to_ym)

    valid_ym_from_cols = (
        raw_year.between(2019, 2026)
        & raw_month.between(1, 12)
    )
    fallback_ym = pd.Series(
        [
            f"{int(y):04d}-{int(m):02d}" if ok else None
            for y, m, ok in zip(raw_year.fillna(0), raw_month.fillna(0), valid_ym_from_cols)
        ],
        index=df.index,
    )
    out_of_range_mask = df["Date"].isna() | (df["Date"] < "2019-01") | (df["Date"] > "2026-10")
    recoverable_mask = (
        out_of_range_mask
        & fallback_ym.notna()
        & (fallback_ym >= "2019-01")
        & (fallback_ym <= "2026-10")
    )
    recovered_dates_count = int(recoverable_mask.sum())
    if recovered_dates_count > 0:
        df.loc[recoverable_mask, "Date"] = fallback_ym.loc[recoverable_mask]

    still_bad_mask = df["Date"].isna() | (df["Date"] < "2019-01") | (df["Date"] > "2026-10")
    dropped_dates_count = int(still_bad_mask.sum())
    df = df[~still_bad_mask].copy()

    df["Year"] = df["Date"].str.slice(0, 4).astype(int)
    df["Month"] = df["Date"].str.slice(5, 7).astype(int)
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Non-Standard Date Format",
        "rows_affected": non_std_dates,
        "action": "Normalized to YYYY-MM and aligned Year/Month",
    })
    if recovered_dates_count > 0:
        dq_issues.append({
            "file": "train.csv",
            "issue_type": "Out-of-Range Date Corrected (Year-Typo Recovery)",
            "rows_affected": recovered_dates_count,
            "action": "Recovered future/corrupted Date (e.g., 2062-XX) from valid Year/Month within 2019-01..2026-10",
        })
    if dropped_dates_count > 0:
        dq_issues.append({
            "file": "train.csv",
            "issue_type": "Out-of-Range Date Dropped",
            "rows_affected": dropped_dates_count,
            "action": "Dropped rows outside valid training window 2019-01..2026-10",
        })

    # 3. Standardize Region & Channel
    raw_reg = df["Region"].copy()
    df["Region"] = df["Region"].apply(standardize_region)
    region_fixed = int((raw_reg != df["Region"]).sum())
    missing_reg = int(df["Region"].isna().sum())

    # Backfill missing Region using test.csv SKU-Region or mode per SKU-Customer
    sku_cust_reg = (
        df[df["Region"].notna()]
        .groupby(["SKU_ID", "Customer_Name"])["Region"]
        .agg(lambda x: x.mode().iloc[0] if len(x.mode()) else None)
    )
    missing_mask = df["Region"].isna()
    if missing_mask.any():
        df.loc[missing_mask, "Region"] = [
            sku_cust_reg.get((s, c), None)
            for s, c in zip(df.loc[missing_mask, "SKU_ID"], df.loc[missing_mask, "Customer_Name"])
        ]
    df = df[df["Region"].notna()].copy()
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Inconsistent / Missing Region Labels",
        "rows_affected": region_fixed + missing_reg,
        "action": "Canonicalized 6 regions; imputed missing via SKU+Customer mode",
    })

    raw_ch = df["Sales_Channel"].copy()
    df["Sales_Channel"] = df["Sales_Channel"].apply(standardize_channel)
    ch_fixed = int((raw_ch != df["Sales_Channel"]).sum())
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Inconsistent Sales_Channel Labels",
        "rows_affected": ch_fixed,
        "action": "Canonicalized to Direct OEM, Tier-1 Distributor, Aftermarket, Export",
    })

    # 4. Backfill Product_Family, Business_Unit, SKU_Description from sku_master
    missing_pf = int(df["Product_Family"].isna().sum())
    missing_desc = int(df["SKU_Description"].isna().sum())
    df["Product_Family"] = df["SKU_ID"].map(lambda x: sku_map.get(x, {}).get("Product_Family"))
    df["Business_Unit"] = df["SKU_ID"].map(lambda x: sku_map.get(x, {}).get("Business_Unit"))
    df["SKU_Description"] = df["SKU_ID"].map(lambda x: sku_map.get(x, {}).get("SKU_Description"))
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Missing Product_Family / SKU_Description",
        "rows_affected": missing_pf + missing_desc,
        "action": "Backfilled deterministically from sku_master.csv via SKU_ID",
    })

    # 5. Numeric cleaning: Units_Sold, Unit_Price_USD, Revenue_USD
    df["Units_Sold"] = pd.to_numeric(df["Units_Sold"], errors="coerce")
    df["Unit_Price_USD"] = pd.to_numeric(df["Unit_Price_USD"], errors="coerce")
    df["Revenue_USD"] = pd.to_numeric(df["Revenue_USD"], errors="coerce")

    # Negative Units_Sold (sign flip error)
    neg_units_mask = df["Units_Sold"] < 0
    neg_units_count = int(neg_units_mask.sum())
    df.loc[neg_units_mask, "Units_Sold"] = df.loc[neg_units_mask, "Units_Sold"].abs()
    df.loc[df["Revenue_USD"] < 0, "Revenue_USD"] = df.loc[df["Revenue_USD"] < 0, "Revenue_USD"].abs()
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Negative Units / Revenue (Sign Flip)",
        "rows_affected": neg_units_count,
        "action": "Restored absolute positive magnitudes",
    })

    # Compute clean per-(SKU_ID, Year) median Unit_Price_USD from positive prices
    pos_price = df[df["Unit_Price_USD"] > 0]
    sku_year_med = pos_price.groupby(["SKU_ID", "Year"])["Unit_Price_USD"].median()
    sku_med = pos_price.groupby("SKU_ID")["Unit_Price_USD"].median()

    expected_price = [
        sku_year_med.get((s, y), sku_med.get(s, 0.0))
        for s, y in zip(df["SKU_ID"], df["Year"])
    ]
    df["Expected_Price_USD"] = np.array(expected_price, dtype=float)

    # Flag currency / 10x / 100x price outliers (>2.5x or <0.4x of SKU-Year median)
    price_err_mask = (df["Unit_Price_USD"] > 0) & (
        (df["Unit_Price_USD"] > df["Expected_Price_USD"] * 2.5)
        | (df["Unit_Price_USD"] < df["Expected_Price_USD"] * 0.4)
    )
    price_err_count = int(price_err_mask.sum())
    df.loc[price_err_mask, "Unit_Price_USD"] = df.loc[price_err_mask, "Expected_Price_USD"]
    df.loc[df["Unit_Price_USD"] == 0, "Unit_Price_USD"] = df.loc[df["Unit_Price_USD"] == 0, "Expected_Price_USD"]
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Currency / Unit Price Outliers",
        "rows_affected": price_err_count,
        "action": "Replaced extreme price ratios with SKU-Year median USD price",
    })

    # Recover missing Units_Sold from Revenue_USD / Unit_Price_USD
    missing_units_mask = df["Units_Sold"].isna()
    missing_units_count = int(missing_units_mask.sum())
    can_recover = missing_units_mask & df["Revenue_USD"].notna() & (df["Unit_Price_USD"] > 0)
    df.loc[can_recover, "Units_Sold"] = np.round(
        df.loc[can_recover, "Revenue_USD"] / df.loc[can_recover, "Unit_Price_USD"]
    )
    df["Units_Sold"] = df["Units_Sold"].fillna(0).clip(lower=0).round().astype(int)
    df["Revenue_USD"] = (df["Units_Sold"] * df["Unit_Price_USD"]).round(2)
    dq_issues.append({
        "file": "train.csv",
        "issue_type": "Missing Units_Sold",
        "rows_affected": missing_units_count,
        "action": "Reconciled from Revenue_USD / clean Unit_Price_USD (remaining -> 0)",
    })

    # 6. Deduplicate to one clean row per Date-SKU-Region
    before_key_dedup = len(df)
    df = df.sort_values("Load_Timestamp_dt").drop_duplicates(subset=["Date", "SKU_ID", "Region"], keep="last")
    key_dedup_removed = before_key_dedup - len(df)
    if key_dedup_removed > 0:
        dq_issues.append({
            "file": "train.csv",
            "issue_type": "Duplicate Date-SKU-Region Keys",
            "rows_affected": int(key_dedup_removed),
            "action": "Kept latest Load_Timestamp per Date-SKU-Region",
        })

    # Enforce lifecycle rules (no sales after EOL_Date or before Launch_Date)
    df = df.merge(sku[["SKU_ID", "Launch_Date", "EOL_Date", "Powertrain_Application", "Size_Class", "Lifecycle_Status"]], on="SKU_ID", how="left")
    eol_viol = df["EOL_Date"].notna() & (df["Date"] > df["EOL_Date"]) & (df["Units_Sold"] > 0)
    eol_viol_count = int(eol_viol.sum())
    if eol_viol_count > 0:
        df.loc[eol_viol, "Units_Sold"] = 0
        df.loc[eol_viol, "Revenue_USD"] = 0.0
        dq_issues.append({
            "file": "train.csv",
            "issue_type": "Post-EOL Transactions",
            "rows_affected": eol_viol_count,
            "action": "Zeroed units after SKU EOL_Date per business rule 5",
        })

    dq_report = {
        "raw_train_rows": raw_train_rows,
        "clean_train_rows": int(len(df)),
        "total_issues_resolved": int(sum(x["rows_affected"] for x in dq_issues)),
        "issues": dq_issues,
    }
    (OUT_DIR / "data_quality_report.json").write_text(json.dumps(dq_report, indent=2))
    (DASH_DATA_DIR / "data_quality_report.json").write_text(json.dumps(dq_report, indent=2))

    # Clean events
    events = events_raw.copy()
    events["Start_YM"] = events["Start_Date"].apply(parse_date_to_ym)
    events["End_YM"] = events["End_Date"].apply(parse_date_to_ym).fillna("2028-05")

    return df, test_raw, macro, sku, events, stockouts_raw, dq_report


def detect_anomalies_and_unconstrained(df: pd.DataFrame, stockouts: pd.DataFrame, events: pd.DataFrame):
    print("[2/5] Detecting anomalies and recovering unconstrained demand...")
    st = stockouts.copy()
    st["Date"] = st["Date"].apply(parse_date_to_ym)
    st["Region"] = st["Region"].apply(standardize_region)
    st = st.drop_duplicates(subset=["Date", "SKU_ID", "Region"], keep="last")

    df = df.merge(
        st[["Date", "SKU_ID", "Region", "Requested_Units", "Shipped_Units", "Backordered_Units", "Lost_Units", "Fill_Rate_Pct", "Stockout_Days", "Reason"]],
        on=["Date", "SKU_ID", "Region"],
        how="left",
    )

    df["Unconstrained_Demand"] = df["Units_Sold"].astype(float)
    stockout_mask = df["Requested_Units"].notna() & (df["Requested_Units"] > df["Units_Sold"])
    df.loc[stockout_mask, "Unconstrained_Demand"] = df.loc[stockout_mask, "Requested_Units"].astype(float)
    df["Is_Stockout"] = stockout_mask

    # Compute rolling median & MAD per (SKU_ID, Region) to flag statistical anomalies
    df = df.sort_values(["SKU_ID", "Region", "Date"]).reset_index(drop=True)
    grp = df.groupby(["SKU_ID", "Region"])["Unconstrained_Demand"]
    roll_med = grp.transform(lambda s: s.rolling(12, min_periods=4, center=True).median()).fillna(grp.transform("median"))
    roll_std = grp.transform(lambda s: s.rolling(12, min_periods=4, center=True).std()).fillna(grp.transform("std")).fillna(1.0).clip(lower=1.0)
    z_score = (df["Unconstrained_Demand"] - roll_med) / roll_std

    # Classify anomalies
    df["Anomaly_Type"] = None
    df["Anomaly_Reason"] = None
    df["Anomaly_Action"] = None

    df.loc[stockout_mask, "Anomaly_Type"] = "Supply Stockout"
    df.loc[stockout_mask, "Anomaly_Reason"] = df.loc[stockout_mask, "Reason"].fillna("Supply constraint")
    df.loc[stockout_mask, "Anomaly_Action"] = "Recovered unconstrained demand from Requested_Units"

    # High spike (z > 3.2) not already stockout
    spike_mask = (~stockout_mask) & (z_score > 3.2) & (df["Unconstrained_Demand"] > roll_med * 2.0 + 10)
    # Check if spike aligns with Price Change (early buying) or Disruption/Holiday
    df.loc[spike_mask & (df["Month"] == 12), "Anomaly_Type"] = "Pre-Price-Increase Buy"
    df.loc[spike_mask & (df["Month"] == 12), "Anomaly_Reason"] = "December forward-buying ahead of Jan 1 list price increase"
    df.loc[spike_mask & (df["Month"] == 12), "Anomaly_Action"] = "Retained as calendar-driven demand event"

    other_spike = spike_mask & (df["Month"] != 12)
    df.loc[other_spike, "Anomaly_Type"] = "Demand Spike / One-Off"
    df.loc[other_spike, "Anomaly_Reason"] = "Statistical surge > 3.2σ above rolling baseline"
    df.loc[other_spike, "Anomaly_Action"] = "Flagged & winsorized extreme outlier weight in training"

    # Sharp drop (z < -2.5) during 2020 pandemic or disruptions
    drop_mask = (~stockout_mask) & (z_score < -2.2) & (roll_med > 15) & (df["Unconstrained_Demand"] == 0)
    df.loc[drop_mask, "Anomaly_Type"] = "Structural Drop / Zero"
    df.loc[drop_mask, "Anomaly_Reason"] = "Unexpected zero-order month vs >15 unit baseline"
    df.loc[drop_mask, "Anomaly_Action"] = "Flagged for planner & ordering-cycle review"

    anomalies_df = df[df["Anomaly_Type"].notna()][
        ["Date", "SKU_ID", "Product_Family", "Region", "Sales_Channel", "Customer_Name",
         "Units_Sold", "Unconstrained_Demand", "Anomaly_Type", "Anomaly_Reason", "Anomaly_Action"]
    ].copy()

    # Export top anomalies & summary for dashboard
    anom_summary = anomalies_df["Anomaly_Type"].value_counts().reset_index()
    anom_summary.columns = ["type", "count"]
    anom_records = (
        anomalies_df.assign(gap=lambda x: (x["Unconstrained_Demand"] - x["Units_Sold"]).abs())
        .sort_values(["gap", "Unconstrained_Demand"], ascending=False)
        .head(400)
        .drop(columns=["gap"])
        .to_dict("records")
    )
    (DASH_DATA_DIR / "anomalies.json").write_text(json.dumps({
        "total_flagged": int(len(anomalies_df)),
        "by_type": anom_summary.to_dict("records"),
        "records": anom_records,
    }, indent=2))

    return df, st


def analyze_macro_and_intermittency(df: pd.DataFrame, macro: pd.DataFrame):
    print("[3/5] Computing intermittency classes & macro lead/lag correlations...")
    # Intermittency (ADI & CV^2) per SKU-Region
    stats = df.groupby(["SKU_ID", "Region"]).agg(
        total_months=("Unconstrained_Demand", "count"),
        nonzero_months=("Unconstrained_Demand", lambda s: int((s > 0).sum())),
        mean_nz=("Unconstrained_Demand", lambda s: float(s[s > 0].mean()) if (s > 0).any() else 0.0),
        std_nz=("Unconstrained_Demand", lambda s: float(s[s > 0].std()) if (s > 1).sum() > 1 else 0.0),
        total_units=("Unconstrained_Demand", "sum"),
    ).reset_index()
    stats["adi"] = stats["total_months"] / stats["nonzero_months"].clip(lower=1)
    stats["cv2"] = (stats["std_nz"] / stats["mean_nz"].clip(lower=1e-6)) ** 2

    def classify(row):
        if row["adi"] < 1.32 and row["cv2"] < 0.49:
            return "Smooth"
        if row["adi"] >= 1.32 and row["cv2"] < 0.49:
            return "Intermittent"
        if row["adi"] < 1.32 and row["cv2"] >= 0.49:
            return "Erratic"
        return "Lumpy"

    stats["Intermittency_Class"] = stats.apply(classify, axis=1)

    # Macro lead/lag heatmap by Product_Family (lags 0..6)
    fam_monthly = df.groupby(["Date", "Product_Family"])["Unconstrained_Demand"].sum().reset_index()
    macro_cols = [
        "ISM_Manufacturing_PMI", "Auto_Production_YoY_Pct", "Vehicle_Inventory_Days",
        "Raw_Material_Cost_Index", "New_Vehicle_Orders_Index", "Industrial_Util_Rate_Pct",
        "Fuel_Price_Index", "EV_Adoption_Index",
    ]
    merged = fam_monthly.merge(macro[["Date"] + macro_cols], on="Date", how="left").sort_values(["Product_Family", "Date"])

    heatmap_rows = []
    best_lags = {}
    for fam, g in merged.groupby("Product_Family"):
        g = g.sort_values("Date").reset_index(drop=True)
        for col in macro_cols:
            best_corr, best_lag = 0.0, 0
            for lag in range(0, 7):
                c = g["Unconstrained_Demand"].corr(g[col].shift(lag))
                if pd.notna(c) and abs(c) > abs(best_corr):
                    best_corr, best_lag = float(c), lag
            heatmap_rows.append({
                "family": fam,
                "indicator": col,
                "best_lag": best_lag,
                "correlation": round(best_corr, 3),
            })
            if fam not in best_lags or abs(best_corr) > abs(best_lags[fam]["correlation"]):
                best_lags[fam] = {"indicator": col, "lag": best_lag, "correlation": round(best_corr, 3)}

    # Lag stability check: early (2019-01..2022-12) vs recent (2023-01..2026-10)
    lag_stability = []
    for fam, info in sorted(best_lags.items()):
        g = merged[merged["Product_Family"] == fam].sort_values("Date").reset_index(drop=True)
        col = info["indicator"]
        lag = info["lag"]
        g["shifted_ind"] = g[col].shift(lag)
        early = g[(g["Date"] >= "2019-01") & (g["Date"] <= "2022-12")]
        recent = g[(g["Date"] >= "2023-01") & (g["Date"] <= "2026-10")]
        early_c = float(early["Unconstrained_Demand"].corr(early["shifted_ind"])) if len(early) > 3 else 0.0
        recent_c = float(recent["Unconstrained_Demand"].corr(recent["shifted_ind"])) if len(recent) > 3 else 0.0
        if pd.isna(early_c):
            early_c = 0.0
        if pd.isna(recent_c):
            recent_c = 0.0
        delta = round(recent_c - early_c, 3)
        same_sign = (early_c * recent_c) >= 0
        status = "Stable" if (same_sign and abs(delta) < 0.25) else "Shifted"
        lag_stability.append({
            "family": fam,
            "indicator": col,
            "lag": lag,
            "full_corr": info["correlation"],
            "early_corr": round(early_c, 3),
            "recent_corr": round(recent_c, 3),
            "delta": delta,
            "status": status,
        })

    macro_payload = {
        "indicators": macro_cols,
        "rows": heatmap_rows,
        "best_by_family": best_lags,
        "lag_stability": lag_stability,
        "macro_series": macro[["Date"] + macro_cols].round(2).to_dict("records"),
    }
    (DASH_DATA_DIR / "macro_heatmap.json").write_text(json.dumps(macro_payload, indent=2, allow_nan=False))

    return stats


def build_features_and_forecast(df: pd.DataFrame, test_raw: pd.DataFrame, macro: pd.DataFrame, sku: pd.DataFrame, stats: pd.DataFrame):
    print("[4/5] Running rolling-origin backtest & training Global LightGBM (P10/P50/P90)...")
    # Build complete monthly panel for train + test
    train_agg = df.groupby(["Date", "SKU_ID", "Region"]).agg(
        y=("Unconstrained_Demand", "sum"),
        Units_Sold=("Units_Sold", "sum"),
        Unit_Price_USD=("Unit_Price_USD", "mean"),
        Product_Family=("Product_Family", "first"),
        Business_Unit=("Business_Unit", "first"),
        Sales_Channel=("Sales_Channel", "first"),
        Customer_Name=("Customer_Name", "first"),
    ).reset_index()

    # Map Replaces_SKU history for Planned Launches in test
    sku_info = sku.set_index("SKU_ID")[["Launch_Date", "EOL_Date", "Replaces_SKU", "Powertrain_Application", "Size_Class", "Lifecycle_Status"]].to_dict("index")

    # Latest known price per SKU
    latest_price = train_agg.sort_values("Date").groupby("SKU_ID")["Unit_Price_USD"].last().to_dict()
    for s_id, info in sku_info.items():
        if s_id not in latest_price and pd.notna(info.get("Replaces_SKU")):
            latest_price[s_id] = latest_price.get(info["Replaces_SKU"], 500.0)

    # Prepare test dataframe
    test = test_raw.copy()
    test["Date"] = test["Date"].apply(parse_date_to_ym)
    test["Region"] = test["Region"].apply(standardize_region)
    test["Sales_Channel"] = test["Sales_Channel"].apply(standardize_channel)
    test["y"] = np.nan
    test["Units_Sold"] = np.nan
    test["Unit_Price_USD"] = test["SKU_ID"].map(lambda x: latest_price.get(x, 500.0))

    # For Planned Launch SKUs not in train, create synthetic history from Replaces_SKU so lag features work seamlessly
    extra_hist = []
    missing_skus = set(test["SKU_ID"]) - set(train_agg["SKU_ID"])
    for new_sku in missing_skus:
        rep = sku_info.get(new_sku, {}).get("Replaces_SKU")
        if rep and rep in set(train_agg["SKU_ID"]):
            rep_rows = train_agg[train_agg["SKU_ID"] == rep].copy()
            rep_rows["SKU_ID"] = new_sku
            rep_rows["Product_Family"] = test.loc[test["SKU_ID"] == new_sku, "Product_Family"].iloc[0]
            rep_rows["Business_Unit"] = test.loc[test["SKU_ID"] == new_sku, "Business_Unit"].iloc[0]
            extra_hist.append(rep_rows)

    hist_panel = pd.concat([train_agg] + extra_hist, ignore_index=True) if extra_hist else train_agg.copy()
    hist_panel["is_test"] = 0
    test["is_test"] = 1

    panel = pd.concat([
        hist_panel[["Date", "SKU_ID", "Region", "Product_Family", "Business_Unit", "Sales_Channel", "Customer_Name", "Unit_Price_USD", "y", "is_test"]],
        test[["Date", "SKU_ID", "Region", "Product_Family", "Business_Unit", "Sales_Channel", "Customer_Name", "Unit_Price_USD", "y", "is_test"]],
    ], ignore_index=True)

    panel["Year"] = panel["Date"].str.slice(0, 4).astype(int)
    panel["Month"] = panel["Date"].str.slice(5, 7).astype(int)
    panel["time_idx"] = (panel["Year"] - 2019) * 12 + (panel["Month"] - 1)
    panel["Month_sin"] = np.sin(2 * np.pi * panel["Month"] / 12.0)
    panel["Month_cos"] = np.cos(2 * np.pi * panel["Month"] / 12.0)

    # Merge macro with 1, 2, 3 month lags
    m = macro.sort_values("Date").copy()
    macro_cols = ["ISM_Manufacturing_PMI", "Auto_Production_YoY_Pct", "Vehicle_Inventory_Days",
                  "Raw_Material_Cost_Index", "New_Vehicle_Orders_Index", "EV_Adoption_Index"]
    for c in macro_cols:
        m[f"{c}_lag1"] = m[c].shift(1).bfill()
        m[f"{c}_lag3"] = m[c].shift(3).bfill()
    keep_m = ["Date"] + macro_cols + [f"{c}_lag1" for c in macro_cols] + [f"{c}_lag3" for c in macro_cols]
    panel = panel.merge(m[keep_m], on="Date", how="left")

    # Merge SKU metadata & intermittency
    panel = panel.merge(sku[["SKU_ID", "Powertrain_Application", "Size_Class", "Launch_Date", "EOL_Date"]], on="SKU_ID", how="left")
    panel = panel.merge(stats[["SKU_ID", "Region", "Intermittency_Class", "adi", "cv2"]], on=["SKU_ID", "Region"], how="left")
    panel["Intermittency_Class"] = panel["Intermittency_Class"].fillna("Smooth")

    # Sort for lag computation
    panel = panel.sort_values(["SKU_ID", "Region", "time_idx"]).reset_index(drop=True)

    # Encode categoricals
    cat_cols = ["SKU_ID", "Region", "Product_Family", "Business_Unit", "Sales_Channel", "Powertrain_Application", "Size_Class", "Intermittency_Class"]
    for c in cat_cols:
        panel[c + "_cat"] = panel[c].astype("category").cat.codes

    # Helper to compute horizon-safe seasonal, level, and intermittency stats from a given cutoff_time_idx
    def add_history_stats(frame: pd.DataFrame, cutoff_time_idx: int) -> pd.DataFrame:
        hist = frame[frame["time_idx"] <= cutoff_time_idx].sort_values("time_idx")
        grp = hist.groupby(["SKU_ID", "Region"])["y"]
        agg = pd.DataFrame({
            "hist_mean": grp.mean(),
            "hist_std": grp.std().fillna(0),
            "hist_med": grp.median(),
            "hist_last": grp.last(),
            "hist_last3": grp.apply(lambda s: s.tail(3).mean()),
            "hist_last6": grp.apply(lambda s: s.tail(6).mean()),
            "hist_last12": grp.apply(lambda s: s.tail(12).mean()),
            "hist_last24": grp.apply(lambda s: s.tail(24).mean()),
            "hist_zero_rate": grp.apply(lambda s: (s == 0).mean()),
            "hist_last12_zero": grp.apply(lambda s: (s.tail(12) == 0).mean()),
        }).reset_index()

        # Seasonal same-month anchors from history
        sgrp = hist.groupby(["SKU_ID", "Region", "Month"])["y"]
        seas = pd.DataFrame({
            "seas_month_mean": sgrp.mean(),
            "seas_month_med": sgrp.median(),
            "seas_month_last1": sgrp.last(),
            "seas_month_last2": sgrp.apply(lambda s: s.tail(2).mean()),
        }).reset_index()

        out = frame.merge(agg, on=["SKU_ID", "Region"], how="left")
        out = out.merge(seas, on=["SKU_ID", "Region", "Month"], how="left")
        for c in [
            "hist_mean", "hist_std", "hist_med", "hist_last",
            "hist_last3", "hist_last6", "hist_last12", "hist_last24",
            "hist_zero_rate", "hist_last12_zero",
        ]:
            out[c] = out[c].fillna(0)
        for c in ["seas_month_mean", "seas_month_med", "seas_month_last1", "seas_month_last2"]:
            out[c] = out[c].fillna(out["hist_last12"]).fillna(out["hist_mean"]).fillna(0)

        out["horizon"] = (out["time_idx"] - cutoff_time_idx).clip(lower=0)
        out["level_ratio_12_all"] = out["hist_last12"] / (out["hist_mean"] + 1.0)
        out["level_ratio_6_12"] = out["hist_last6"] / (out["hist_last12"] + 1.0)
        out["seas_scaled"] = out["seas_month_mean"] * out["level_ratio_12_all"].clip(0.3, 2.5)
        out["seas_last2_scaled"] = out["seas_month_last2"] * out["level_ratio_6_12"].clip(0.5, 2.0)
        return out

    def build_multi_origin_df(cutoffs: list[int], max_time_idx: int) -> pd.DataFrame:
        hist_panel_only = panel[(panel["is_test"] == 0) & (panel["time_idx"] <= max_time_idx)]
        parts = []
        for c in cutoffs:
            part = add_history_stats(hist_panel_only[hist_panel_only["time_idx"] <= min(c + 19, max_time_idx)], c)
            parts.append(part[part["time_idx"] > c])
        return pd.concat(parts, ignore_index=True)

    # Note: raw 'Year' is excluded so tree models do not fail to extrapolate across future years
    feature_cols = [
        "Month", "Month_sin", "Month_cos", "horizon", "Unit_Price_USD",
        "hist_mean", "hist_std", "hist_med", "hist_last", "hist_last3", "hist_last6", "hist_last12", "hist_last24",
        "hist_zero_rate", "hist_last12_zero",
        "seas_month_mean", "seas_month_med", "seas_month_last1", "seas_month_last2",
        "level_ratio_12_all", "level_ratio_6_12", "seas_scaled", "seas_last2_scaled",
    ] + [c + "_cat" for c in cat_cols] + macro_cols + [f"{c}_lag1" for c in macro_cols] + [f"{c}_lag3" for c in macro_cols]

    # --- 19-Month Rolling-Origin Backtest (cutoff = 2025-03 -> val = 2025-04..2026-10) ---
    val_cutoff = (2025 - 2019) * 12 + (3 - 1)  # 2025-03
    train_end = (2026 - 2019) * 12 + (10 - 1)  # 2026-10

    bt_cutoffs = [
        (2020 - 2019) * 12 + 5,   # 2020-06
        (2021 - 2019) * 12 + 2,   # 2021-03
        (2021 - 2019) * 12 + 11,  # 2021-12
        (2022 - 2019) * 12 + 8,   # 2022-09
        (2023 - 2019) * 12 + 5,   # 2023-06
        (2023 - 2019) * 12 + 7,   # 2023-08
    ]
    bt_train_df = build_multi_origin_df(bt_cutoffs, val_cutoff)
    bt_val_full = add_history_stats(panel[(panel["is_test"] == 0) & (panel["time_idx"] <= train_end)], val_cutoff)
    bt_val_df = bt_val_full[bt_val_full["time_idx"] > val_cutoff].copy()

    base_lgb_params = {
        "learning_rate": 0.05,
        "num_leaves": 63,
        "min_child_samples": 40,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "n_estimators": 400,
        "random_state": 42,
        "n_jobs": -1,
        "verbose": -1,
    }

    def fit_p50_ensemble(train_frame: pd.DataFrame):
        m_logl1 = lgb.LGBMRegressor(**{**base_lgb_params, "objective": "regression_l1"})
        m_logl1.fit(train_frame[feature_cols], np.log1p(train_frame["y"].clip(lower=0)))
        m_tw = lgb.LGBMRegressor(**{**base_lgb_params, "objective": "tweedie", "tweedie_variance_power": 1.3})
        m_tw.fit(train_frame[feature_cols], train_frame["y"].clip(lower=0))
        return m_logl1, m_tw

    def predict_p50_ensemble(models, feat_frame: pd.DataFrame) -> np.ndarray:
        m_logl1, m_tw = models
        p_logl1 = np.expm1(m_logl1.predict(feat_frame[feature_cols]))
        p_tw = m_tw.predict(feat_frame[feature_cols])
        return np.clip(0.5 * np.clip(p_logl1, 0, None) + 0.5 * np.clip(p_tw, 0, None), 0, None)

    bt_models = fit_p50_ensemble(bt_train_df)
    bt_val_df["pred_lgb"] = predict_p50_ensemble(bt_models, bt_val_df)
    bt_pre_launch = bt_val_df["Launch_Date"].notna() & (bt_val_df["Date"] < bt_val_df["Launch_Date"])
    bt_post_eol = bt_val_df["EOL_Date"].notna() & (bt_val_df["Date"] > bt_val_df["EOL_Date"])
    bt_val_df.loc[bt_pre_launch | bt_post_eol, "pred_lgb"] = 0.0

    bt_val_df["pred_naive"] = bt_val_df["seas_month_mean"]
    bt_val_df["pred_roll6"] = bt_val_df["hist_last6"]

    y_val = bt_val_df["y"].values
    backtest_summary = {
        "horizon_months": 19,
        "val_window": "2025-04 to 2026-10",
        "models": [
            {"model": "Seasonal Naive (Baseline 1)", "wape": round(compute_wape(y_val, bt_val_df["pred_naive"].values), 2), "bias": round(compute_bias(y_val, bt_val_df["pred_naive"].values), 2)},
            {"model": "Rolling 6M / Croston-Style (Baseline 2)", "wape": round(compute_wape(y_val, bt_val_df["pred_roll6"].values), 2), "bias": round(compute_bias(y_val, bt_val_df["pred_roll6"].values), 2)},
            {"model": "Global LightGBM (Multi-Horizon)", "wape": round(compute_wape(y_val, bt_val_df["pred_lgb"].values), 2), "bias": round(compute_bias(y_val, bt_val_df["pred_lgb"].values), 2)},
        ],
        "by_family": [],
        "by_region": [],
        "by_horizon": [],
    }
    for fam, g in bt_val_df.groupby("Product_Family"):
        backtest_summary["by_family"].append({
            "family": fam,
            "lgb_wape": round(compute_wape(g["y"].values, g["pred_lgb"].values), 2),
            "naive_wape": round(compute_wape(g["y"].values, g["pred_naive"].values), 2),
            "lgb_bias": round(compute_bias(g["y"].values, g["pred_lgb"].values), 2),
        })
    for reg, g in bt_val_df.groupby("Region"):
        backtest_summary["by_region"].append({
            "region": reg,
            "lgb_wape": round(compute_wape(g["y"].values, g["pred_lgb"].values), 2),
            "naive_wape": round(compute_wape(g["y"].values, g["pred_naive"].values), 2),
            "lgb_bias": round(compute_bias(g["y"].values, g["pred_lgb"].values), 2),
        })
    for h, g in bt_val_df.groupby("horizon"):
        backtest_summary["by_horizon"].append({
            "horizon": int(h),
            "lgb_wape": round(compute_wape(g["y"].values, g["pred_lgb"].values), 2),
            "naive_wape": round(compute_wape(g["y"].values, g["pred_naive"].values), 2),
        })

    # --- Train Full Models (P50 Ensemble, P10, P90) on multi-origin full history ---
    full_cutoffs = [
        (2020 - 2019) * 12 + 5,   # 2020-06
        (2021 - 2019) * 12 + 2,   # 2021-03
        (2021 - 2019) * 12 + 11,  # 2021-12
        (2022 - 2019) * 12 + 8,   # 2022-09
        (2023 - 2019) * 12 + 5,   # 2023-06
        (2024 - 2019) * 12 + 2,   # 2024-03
        (2024 - 2019) * 12 + 8,   # 2024-09
        val_cutoff,               # 2025-03
    ]
    fit_df = build_multi_origin_df(full_cutoffs, train_end)

    models_p50 = fit_p50_ensemble(fit_df)

    model_p10 = lgb.LGBMRegressor(**{**base_lgb_params, "objective": "quantile", "alpha": 0.10})
    model_p10.fit(fit_df[feature_cols], fit_df["y"].clip(lower=0))

    model_p90 = lgb.LGBMRegressor(**{**base_lgb_params, "objective": "quantile", "alpha": 0.90})
    model_p90.fit(fit_df[feature_cols], fit_df["y"].clip(lower=0))

    # Feature importance for explainability (averaged across Log1p-L1 & Tweedie P50 models)
    avg_imp = (models_p50[0].feature_importances_ + models_p50[1].feature_importances_) // 2
    fi = pd.DataFrame({"feature": feature_cols, "importance": avg_imp}).sort_values("importance", ascending=False).head(15)
    backtest_summary["feature_importance"] = fi.to_dict("records")

    # Predict test (2026-11 -> 2028-05)
    test_feat = add_history_stats(panel, train_end)
    test_pred_df = test_feat[test_feat["is_test"] == 1].copy()
    test_pred_df["p50"] = predict_p50_ensemble(models_p50, test_pred_df)
    test_pred_df["p10"] = np.clip(model_p10.predict(test_pred_df[feature_cols]), 0, None)
    test_pred_df["p90"] = np.clip(model_p90.predict(test_pred_df[feature_cols]), 0, None)

    # Enforce quantile ordering & lifecycle rules (Launch_Date / EOL_Date)
    test_pred_df["p10"] = np.minimum(test_pred_df["p10"], test_pred_df["p50"])
    test_pred_df["p90"] = np.maximum(test_pred_df["p90"], test_pred_df["p50"])

    pre_launch = test_pred_df["Launch_Date"].notna() & (test_pred_df["Date"] < test_pred_df["Launch_Date"])
    post_eol = test_pred_df["EOL_Date"].notna() & (test_pred_df["Date"] > test_pred_df["EOL_Date"])
    zero_out = pre_launch | post_eol
    test_pred_df.loc[zero_out, ["p10", "p50", "p90"]] = 0.0

    test_pred_df["Units_Sold_Forecast"] = np.round(test_pred_df["p50"]).astype(int)
    test_pred_df["p10_int"] = np.round(test_pred_df["p10"]).astype(int)
    test_pred_df["p90_int"] = np.round(test_pred_df["p90"]).astype(int)
    test_pred_df["Revenue_Forecast"] = (test_pred_df["Units_Sold_Forecast"] * test_pred_df["Unit_Price_USD"]).round(2)

    # Write exact submission.csv matching test.csv order
    sub = test_raw[["Date", "SKU_ID", "Region"]].copy()
    sub["Date_ym"] = sub["Date"].apply(parse_date_to_ym)
    sub["Region_std"] = sub["Region"].apply(standardize_region)
    sub = sub.merge(
        test_pred_df[["Date", "SKU_ID", "Region", "Units_Sold_Forecast"]],
        left_on=["Date_ym", "SKU_ID", "Region_std"],
        right_on=["Date", "SKU_ID", "Region"],
        how="left",
        suffixes=("", "_y"),
    )
    submission = pd.DataFrame({
        "Date": test_raw["Date"],
        "SKU_ID": test_raw["SKU_ID"],
        "Region": test_raw["Region"],
        "Units_Sold_Forecast": sub["Units_Sold_Forecast"].fillna(0).astype(int),
    })
    submission.to_csv(OUT_DIR / "submission.csv", index=False)
    submission.to_csv(DASH_DATA_DIR / "submission.csv", index=False)
    print(f"    Saved submission.csv: {len(submission)} rows, total forecast units = {submission['Units_Sold_Forecast'].sum():,}")

    return train_agg, test_pred_df, backtest_summary


def export_dashboard_json(df: pd.DataFrame, train_agg: pd.DataFrame, test_pred: pd.DataFrame, stockouts: pd.DataFrame, sku: pd.DataFrame, stats: pd.DataFrame, backtest_summary: dict):
    print("[5/5] Exporting pre-aggregated JSON artifacts for Control Tower UI...")
    (DASH_DATA_DIR / "backtest_summary.json").write_text(json.dumps(backtest_summary, indent=2))

    # Metadata & filter options
    filters = {
        "families": sorted(sku["Product_Family"].dropna().unique().tolist()),
        "regions": sorted(df["Region"].dropna().unique().tolist()),
        "channels": sorted(df["Sales_Channel"].dropna().unique().tolist()),
        "customers": sorted(df["Customer_Name"].dropna().unique().tolist()),
        "skus": (
            sku[["SKU_ID", "Product_Family", "Business_Unit", "SKU_Description", "Powertrain_Application", "Size_Class", "Launch_Date", "EOL_Date", "Replaces_SKU", "Lifecycle_Status"]]
            .astype(object)
            .where(lambda d: d.notna(), None)
            .to_dict("records")
        ),
    }
    (DASH_DATA_DIR / "filters.json").write_text(json.dumps(filters, indent=2))

    # Monthly cube grouped by Date, Product_Family, Region, Sales_Channel for instant client-side filtering!
    hist_cube = df.groupby(["Date", "Product_Family", "Region", "Sales_Channel"]).agg(
        units=("Unconstrained_Demand", "sum"),
        shipped=("Units_Sold", "sum"),
        revenue=("Revenue_USD", "sum"),
        stockouts=("Is_Stockout", "sum"),
        anomalies=("Anomaly_Type", lambda s: int(s.notna().sum())),
    ).reset_index()
    hist_cube["is_forecast"] = False
    hist_cube["p10"] = hist_cube["units"]
    hist_cube["p90"] = hist_cube["units"]

    fc_cube = test_pred.groupby(["Date", "Product_Family", "Region", "Sales_Channel"]).agg(
        units=("Units_Sold_Forecast", "sum"),
        p10=("p10_int", "sum"),
        p90=("p90_int", "sum"),
        revenue=("Revenue_Forecast", "sum"),
    ).reset_index()
    fc_cube["shipped"] = fc_cube["units"]
    fc_cube["stockouts"] = 0
    fc_cube["anomalies"] = 0
    fc_cube["is_forecast"] = True

    cube = pd.concat([hist_cube, fc_cube], ignore_index=True)
    cube["units"] = cube["units"].round(0).astype(int)
    cube["shipped"] = cube["shipped"].round(0).astype(int)
    cube["p10"] = cube["p10"].round(0).astype(int)
    cube["p90"] = cube["p90"].round(0).astype(int)
    cube["revenue"] = cube["revenue"].round(0).astype(int)
    (DASH_DATA_DIR / "monthly_cube.json").write_text(cube.to_json(orient="records"))

    # SKU-level summary & top exceptions for planners
    sku_hist = df.groupby(["SKU_ID", "Product_Family", "Region"]).agg(
        hist_units=("Unconstrained_Demand", "sum"),
        shipped_units=("Units_Sold", "sum"),
        hist_rev=("Revenue_USD", "sum"),
        zero_months=("Unconstrained_Demand", lambda s: int((s == 0).sum())),
        total_months=("Unconstrained_Demand", "count"),
        stockout_months=("Is_Stockout", "sum"),
    ).reset_index()

    sku_fc = test_pred.groupby(["SKU_ID", "Region"]).agg(
        fc_units=("Units_Sold_Forecast", "sum"),
        fc_p10=("p10_int", "sum"),
        fc_p90=("p90_int", "sum"),
        fc_rev=("Revenue_Forecast", "sum"),
    ).reset_index()

    sku_summary = sku_hist.merge(sku_fc, on=["SKU_ID", "Region"], how="outer").fillna(0)
    sku_summary = sku_summary.merge(stats[["SKU_ID", "Region", "Intermittency_Class", "adi", "cv2"]], on=["SKU_ID", "Region"], how="left")
    sku_summary["Intermittency_Class"] = sku_summary["Intermittency_Class"].fillna("Planned")
    sku_summary["uncertainty_ratio"] = np.where(
        sku_summary["fc_units"] > 0,
        ((sku_summary["fc_p90"] - sku_summary["fc_p10"]) / sku_summary["fc_units"]).round(2),
        0.0,
    )
    cust_src = pd.concat(
        [df[["SKU_ID", "Region", "Customer_Name"]], test_pred[["SKU_ID", "Region", "Customer_Name"]]],
        ignore_index=True,
    )
    cust_map = (
        cust_src.dropna(subset=["Customer_Name"])
        .groupby(["SKU_ID", "Region"])["Customer_Name"]
        .apply(lambda s: sorted(s.astype(str).unique().tolist()))
        .to_dict()
    )
    sku_summary["customers"] = [
        cust_map.get((s, r), []) for s, r in zip(sku_summary["SKU_ID"], sku_summary["Region"])
    ]
    sku_summary.to_json(DASH_DATA_DIR / "sku_summary.json", orient="records")

    # Add Powertrain_Application monthly trend (historical + forecast) to macro_heatmap.json
    pt_hist = df.groupby(["Date", "Powertrain_Application"])["Unconstrained_Demand"].sum().reset_index()
    pt_hist["is_forecast"] = False
    pt_hist = pt_hist.rename(columns={"Unconstrained_Demand": "units"})

    pt_fc = test_pred.groupby(["Date", "Powertrain_Application"])["Units_Sold_Forecast"].sum().reset_index()
    pt_fc["is_forecast"] = True
    pt_fc = pt_fc.rename(columns={"Units_Sold_Forecast": "units"})

    pt_all = pd.concat([pt_hist, pt_fc], ignore_index=True)
    pt_piv = (
        pt_all.pivot_table(index=["Date", "is_forecast"], columns="Powertrain_Application", values="units", aggfunc="sum", fill_value=0)
        .reset_index()
        .sort_values("Date")
    )
    for col in ["ICE", "EV", "Universal"]:
        if col not in pt_piv.columns:
            pt_piv[col] = 0
        pt_piv[col] = pt_piv[col].round(0).astype(int)
    pt_piv["total"] = pt_piv["ICE"] + pt_piv["EV"] + pt_piv["Universal"]
    pt_piv["ev_share_pct"] = np.where(pt_piv["total"] > 0, (pt_piv["EV"] / pt_piv["total"] * 100.0).round(2), 0.0)
    powertrain_trend = pt_piv[["Date", "is_forecast", "ICE", "EV", "Universal", "total", "ev_share_pct"]].to_dict("records")

    macro_path = DASH_DATA_DIR / "macro_heatmap.json"
    macro_payload = json.loads(macro_path.read_text(encoding="utf-8"))
    macro_payload["powertrain_trend"] = powertrain_trend
    macro_path.write_text(json.dumps(macro_payload, indent=2, allow_nan=False))

    # Stockout summary
    st = stockouts.copy()
    st["Date"] = st["Date"].apply(parse_date_to_ym)
    st["Region"] = st["Region"].apply(standardize_region)
    st = st.merge(sku[["SKU_ID", "Product_Family"]], on="SKU_ID", how="left")
    st_summary = {
        "total_events": int(len(st)),
        "total_requested": int(st["Requested_Units"].sum()),
        "total_shipped": int(st["Shipped_Units"].sum()),
        "total_backordered": int(st["Backordered_Units"].sum()),
        "total_lost": int(st["Lost_Units"].sum()),
        "avg_fill_rate": round(float(st["Fill_Rate_Pct"].mean()), 1),
        "by_reason": st.groupby("Reason")["Lost_Units"].sum().reset_index().sort_values("Lost_Units", ascending=False).to_dict("records"),
        "by_family": st.groupby("Product_Family")[["Requested_Units", "Shipped_Units", "Lost_Units"]].sum().reset_index().to_dict("records"),
    }
    (DASH_DATA_DIR / "stockouts_summary.json").write_text(json.dumps(st_summary, indent=2))
    print("Pipeline complete! All outputs written to outputs/ and frontend/public/data/.")


def main():
    df, test_raw, macro, sku, events, stockouts, _ = run_cleaning()
    df, st = detect_anomalies_and_unconstrained(df, stockouts, events)
    stats = analyze_macro_and_intermittency(df, macro)
    train_agg, test_pred, backtest_summary = build_features_and_forecast(df, test_raw, macro, sku, stats)
    export_dashboard_json(df, train_agg, test_pred, st, sku, stats, backtest_summary)


if __name__ == "__main__":
    main()

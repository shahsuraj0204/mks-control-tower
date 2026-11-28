import json
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "extracted" / "student_data"
OUT_DIR = ROOT / "outputs"
DASH_DATA_DIR = ROOT / "frontend" / "public" / "data"


def _reject_invalid_json_const(val: str):
    raise ValueError(f"Invalid JSON constant encountered: {val}")


def test_submission_schema_and_values():
    sub_path = OUT_DIR / "submission.csv"
    assert sub_path.exists(), "outputs/submission.csv is missing"

    sub = pd.read_csv(sub_path)
    test_df = pd.read_csv(DATA_DIR / "test.csv")
    sample_sub = pd.read_csv(DATA_DIR / "sample_submission.csv")

    assert len(sub) == 58219
    assert len(sub) == len(test_df)
    assert list(sub.columns) == list(sample_sub.columns)
    assert sub.isna().sum().sum() == 0
    assert pd.api.types.is_integer_dtype(sub["Units_Sold_Forecast"])
    assert (sub["Units_Sold_Forecast"] >= 0).all()


def test_data_quality_report():
    dq_path = OUT_DIR / "data_quality_report.json"
    assert dq_path.exists(), "outputs/data_quality_report.json is missing"

    dq = json.loads(dq_path.read_text(encoding="utf-8"), parse_constant=_reject_invalid_json_const)
    assert dq["total_issues_resolved"] > 0
    issue_types = {item["issue_type"] for item in dq["issues"]}
    assert "Out-of-Range Date Corrected (Year-Typo Recovery)" in issue_types


def test_all_dashboard_jsons_valid():
    json_files = sorted(DASH_DATA_DIR.glob("*.json"))
    expected = {
        "anomalies.json",
        "backtest_summary.json",
        "data_quality_report.json",
        "filters.json",
        "macro_heatmap.json",
        "monthly_cube.json",
        "sku_summary.json",
        "stockouts_summary.json",
    }
    assert expected.issubset({p.name for p in json_files})

    for jf in json_files:
        parsed = json.loads(jf.read_text(encoding="utf-8"), parse_constant=_reject_invalid_json_const)
        assert parsed is not None


def test_monthly_cube_date_windows():
    cube = json.loads(
        (DASH_DATA_DIR / "monthly_cube.json").read_text(encoding="utf-8"),
        parse_constant=_reject_invalid_json_const,
    )
    hist_dates = sorted({r["Date"] for r in cube if not r["is_forecast"]})
    fc_dates = sorted({r["Date"] for r in cube if r["is_forecast"]})

    assert hist_dates[0] >= "2019-01"
    assert hist_dates[-1] <= "2026-10"
    assert fc_dates[0] == "2026-11"
    assert fc_dates[-1] == "2028-05"


def test_backtest_lgb_beats_seasonal_naive():
    bt = json.loads(
        (DASH_DATA_DIR / "backtest_summary.json").read_text(encoding="utf-8"),
        parse_constant=_reject_invalid_json_const,
    )
    models = {m["model"]: m for m in bt["models"]}
    lgb_wape = models["Global LightGBM (Multi-Horizon)"]["wape"]
    naive_wape = models["Seasonal Naive (Baseline 1)"]["wape"]
    assert lgb_wape < naive_wape


def test_submission_lifecycle_rules():
    sub = pd.read_csv(OUT_DIR / "submission.csv")
    sku = pd.read_csv(DATA_DIR / "sku_master.csv")

    merged = sub.merge(sku[["SKU_ID", "Launch_Date", "EOL_Date"]], on="SKU_ID", how="left")
    merged["Date_ym"] = merged["Date"].astype(str).str.slice(0, 7)

    pre_launch = merged["Launch_Date"].notna() & (merged["Date_ym"] < merged["Launch_Date"].astype(str).str.slice(0, 7))
    post_eol = merged["EOL_Date"].notna() & (merged["Date_ym"] > merged["EOL_Date"].astype(str).str.slice(0, 7))

    assert (merged.loc[pre_launch, "Units_Sold_Forecast"] == 0).all()
    assert (merged.loc[post_eol, "Units_Sold_Forecast"] == 0).all()


def test_enriched_dashboard_fields():
    sku_summary = json.loads(
        (DASH_DATA_DIR / "sku_summary.json").read_text(encoding="utf-8"),
        parse_constant=_reject_invalid_json_const,
    )
    assert len(sku_summary) > 0
    assert all(isinstance(row.get("customers"), list) for row in sku_summary)

    macro = json.loads(
        (DASH_DATA_DIR / "macro_heatmap.json").read_text(encoding="utf-8"),
        parse_constant=_reject_invalid_json_const,
    )
    assert len(macro.get("lag_stability", [])) > 0
    assert len(macro.get("powertrain_trend", [])) > 0

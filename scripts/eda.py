import pandas as pd
import numpy as np
from pathlib import Path

DATA_DIR = Path(r"C:\Users\shahs\.gemini\antigravity\scratch\mks-control-tower\data\extracted\student_data")

train = pd.read_csv(DATA_DIR / "train.csv", dtype=str)
test = pd.read_csv(DATA_DIR / "test.csv", dtype=str)
macro = pd.read_csv(DATA_DIR / "macro_indicators.csv", dtype=str)
sku = pd.read_csv(DATA_DIR / "sku_master.csv", dtype=str)
events = pd.read_csv(DATA_DIR / "events_calendar.csv", dtype=str)
stockouts = pd.read_csv(DATA_DIR / "inventory_stockouts.csv", dtype=str)

print("=== SHAPES ===")
for name, df in [("train", train), ("test", test), ("macro", macro), ("sku", sku), ("events", events), ("stockouts", stockouts)]:
    print(f"{name}: {df.shape}")

print("\n=== TRAIN NULLS ===")
print(train.isna().sum()[train.isna().sum() > 0])

print("\n=== TRAIN RECORD_ID DUPLICATES ===")
print("Total rows:", len(train), "Unique Record_ID:", train["Record_ID"].nunique())

print("\n=== TRAIN DATE FORMATS ===")
bad_dates = train[~train["Date"].str.match(r"^\d{4}-\d{2}$", na=False)]
print("Non YYYY-MM Date count:", len(bad_dates))
if len(bad_dates) > 0:
    print(bad_dates["Date"].value_counts().head(10))

print("\n=== TRAIN CATEGORICALS ===")
for col in ["Product_Family", "Business_Unit", "Sales_Channel", "Region"]:
    print(f"\n-- {col} --")
    print(train[col].value_counts(dropna=False))

print("\n=== NUMERIC CHECKS IN TRAIN ===")
for col in ["Units_Sold", "Unit_Price_USD", "Revenue_USD"]:
    s = pd.to_numeric(train[col], errors="coerce")
    print(f"{col}: nulls={s.isna().sum()}, neg={(s < 0).sum()}, zero={(s == 0).sum()}, min={s.min()}, max={s.max()}")

print("\n=== TEST DATE RANGE & KEYS ===")
print("test Date min/max:", test["Date"].min(), test["Date"].max(), "n_dates:", test["Date"].nunique())
print("test SKU-Region pairs:", test.groupby(["SKU_ID", "Region"]).ngroups)
print("test total rows:", len(test))

print("\n=== MACRO NULLS & ANOMALIES ===")
print(macro.isna().sum()[macro.isna().sum() > 0])
for col in macro.columns[3:]:
    s = pd.to_numeric(macro[col], errors="coerce")
    print(f"{col}: nulls={s.isna().sum()}, min={s.min()}, max={s.max()}")

print("\n=== SKU MASTER LIFECYCLE ===")
print(sku["Lifecycle_Status"].value_counts(dropna=False))
print("Replaces_SKU non-null:", sku["Replaces_SKU"].notna().sum())

print("\n=== EVENTS TYPES ===")
print(events["Event_Type"].value_counts(dropna=False))
print(events["Scope_Type"].value_counts(dropna=False))

"""Map source-specific facility labels to a small set of normalized keys used by the filters."""

LABELS = {
    "km_dalam": "K. mandi dalam",
    "ac": "AC",
    "wifi": "WiFi",
    "dapur": "Dapur",
    "laundry": "Laundry",
    "kulkas": "Kulkas",
    "water_heater": "Air panas",
    "listrik": "Listrik termasuk",
    "parkir_motor": "Parkir motor",
    "kasur": "Kasur",
    "lemari": "Lemari",
    "cctv": "CCTV",
    "akses_24": "Akses 24 jam",
}

# (key, substrings matched case-insensitively against a label or free text)
RULES = [
    ("km_dalam", ["k. mandi dalam", "kamar mandi dalam", "ensuite", "en-suite", "private bathroom", "km dalam"]),
    ("ac", ["ac", "air conditioning", "air conditioner"]),
    ("wifi", ["wifi", "wi-fi", "internet"]),
    ("dapur", ["dapur", "kitchen"]),
    ("laundry", ["laundry", "cuci"]),
    ("kulkas", ["kulkas", "refrigerator", "fridge"]),
    ("water_heater", ["water heater", "air panas", "pemanas air"]),
    ("listrik", ["termasuk listrik", "include listrik", "listrik termasuk", "electricity included", "free listrik"]),
    ("parkir_motor", ["parkir motor", "motorcycle parking"]),
    ("kasur", ["kasur", "bed"]),
    ("lemari", ["lemari", "wardrobe"]),
    ("cctv", ["cctv"]),
    ("akses_24", ["akses 24", "24 jam", "24 hours"]),
]


def normalize_labels(labels):
    """Labels are short facility names (e.g. Mamikos tags); match AC exactly to avoid false hits."""
    out = set()
    for lab in labels:
        low = lab.lower().strip()
        if low.startswith(("tidak ", "tanpa ", "non ", "non-")):
            continue  # e.g. "Tidak termasuk listrik"
        for key, pats in RULES:
            for p in pats:
                if (p == "ac" and (low == "ac" or low.startswith("ac ") or "(ac)" in low)) or (p != "ac" and p in low):
                    out.add(key)
    return sorted(out)


def from_text(text):
    """Free text (descriptions, reviews): word-boundary match for AC."""
    import re
    low = (text or "").lower()
    out = set()
    for key, pats in RULES:
        for p in pats:
            if p == "ac":
                if re.search(r"\bac\b", low):
                    out.add(key)
            elif p in low:
                out.add(key)
    # weak signals that cause false positives in free text
    out.discard("kasur")
    return sorted(out)

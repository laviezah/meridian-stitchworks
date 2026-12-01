import json

with open("workbook_extracted.json", "r", encoding="utf-8") as f:
    data = json.load(f)

print("=== 18 LAUNCH PAGES ===")
for r in data["Launch Pages"][3:]:
    if r.get("A") and str(r.get("A")).isdigit():
        print(f"[{r.get('A')}] {r.get('B')} | URL: {r.get('C')} | Title: {r.get('F')} | H1: {r.get('G')}")
        print(f"    Primary KW: {r.get('D')}")
        print(f"    Meta: {r.get('H')}")
        print(f"    Outline: {r.get('J')}")
        print()

print("=== SERVICE ROADMAP SUMMARY ===")
for r in data["Service Roadmap"][1:20]:
    if any(r.values()):
        print(r)

print("=== CONTENT CALENDAR SAMPLES ===")
for r in data["Content Calendar"][1:15]:
    if any(r.values()):
        print(r)

print("=== TECHNICAL CHECKLIST SAMPLES ===")
for r in data["Technical Checklist"][1:15]:
    if any(r.values()):
        print(r)

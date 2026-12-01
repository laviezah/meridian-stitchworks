import json
from collections import defaultdict

data = json.load(open("workbook_extracted.json", encoding="utf-8"))
lp = data["Launch Pages"]
headers = lp[2]
km = data["Keyword Map"]

url_kws = defaultdict(list)
for r in km[3:]:
    u = r.get("D")
    k = r.get("B")
    if u and k:
        url_kws[u].append(k)

pages = []
for r in lp[3:21]:
    if not r.get("A"):
        continue
    pid = r.get("A")
    name = r.get("B")
    url = r.get("C")
    pkw = r.get("D")
    intent = r.get("E")
    title = r.get("F")
    h1 = r.get("G")
    meta = r.get("H")
    purpose = r.get("I")
    outline = r.get("J")
    cta = r.get("K")
    internal_links = r.get("L")
    gate = r.get("N")
    
    kws = url_kws.get(url, [])
    sec_kws = [k for k in kws if k.lower() != pkw.lower()]
    
    pages.append({
        "id": pid,
        "name": name,
        "url": url,
        "pkw": pkw,
        "sec_kws": sec_kws,
        "intent": intent,
        "title": title,
        "h1": h1,
        "meta": meta,
        "purpose": purpose,
        "outline": outline,
        "cta": cta,
        "internal_links": internal_links,
        "gate": gate
    })

print(f"Extracted {len(pages)} pages successfully.")
with open("extracted_pages.json", "w", encoding="utf-8") as f:
    json.dump(pages, f, indent=2)

print("Saved to extracted_pages.json")

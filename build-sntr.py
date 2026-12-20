"""Package Overture footprints for the SNTR test area."""
import sys, json, datetime, math
from pathlib import Path

src=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
features=[]
vertices=0
for f in src["features"]:
    g=f.get("geometry") or {}
    if g.get("type") not in ("Polygon","MultiPolygon"):
        continue
    for poly in ([g["coordinates"]] if g["type"]=="Polygon" else g["coordinates"]):
        rings=[[[round(x,7),round(y,7)] for x,y,*_ in r] for r in poly]
        if not rings or any(len(r)<4 or r[0]!=r[-1] for r in rings):
            raise ValueError("Invalid ring")
        if any(not (3.15<x<3.28 and 36.69<y<36.81) for r in rings for x,y in r):
            continue
        xs,ys=zip(*rings[0])
        if max(xs)<3.202 or min(xs)>3.225 or max(ys)<36.742 or min(ys)>36.759:
            continue
        vertices+=sum(map(len,rings))
        features.append(dict(type="Feature",properties={"id":f.get("properties",{}).get("id")},geometry=dict(type="Polygon",coordinates=rings)))
data=dict(type="FeatureCollection",area="SNTR",prepared=datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'),
          attribution="Overture Maps Foundation, OpenStreetMap contributors and other sources https://docs.overturemaps.org/attribution/ ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/",features=features)
out=json.dumps(data,separators=(',',':'),allow_nan=False).encode()
if not features or vertices>600000 or len(out)>25000000:
    raise ValueError("Empty or oversized data")
Path("maps").mkdir(exist_ok=True)
Path("maps/SNTR.geojson").write_bytes(out)
print(len(features),"polygons",len(out),"bytes")

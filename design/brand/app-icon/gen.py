"""FolioNote app icon drafts: layered SVG + Icon Composer .icon bundles.
Layers are listed front to back. Usage: python3 gen.py <outdir>"""
import json, math, os, shutil, sys
from shapely.geometry import Polygon, LineString, Point, box
from shapely import affinity as A
from shapely.ops import unary_union

def rnd(p, r):  # round convex then concave corners
    p = p.buffer(-r, quad_segs=24).buffer(r, quad_segs=24)
    return p.buffer(r*.5, quad_segs=24).buffer(-r*.5, quad_segs=24)
def bez(p0, p1, p2, p3, n=60):
    return [tuple((1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d for a,b,c,d in zip(p0,p1,p2,p3)) for t in [i/n for i in range(n+1)]]
def path(g):
    gs = g.geoms if hasattr(g, "geoms") else [g]; o = []
    for q in gs:
        for ring in [q.exterior, *q.interiors]:
            c = list(ring.simplify(.12).coords)[:-1]
            o.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in c) + "Z")
    return "".join(o)
sq = lambda s, r, cx=512, cy=512: box(cx-s/2+r, cy-s/2+r, cx+s/2-r, cy+s/2-r).buffer(r, quad_segs=32)

TC, TC_D, CREAM, INK = "#B5532F", "#7E3418", "#FFF7EC", "#211E19"

def fold_f():
    # one strip of paper: spine folds at 45 degrees into the top arm; second sheet comes out behind
    top = rnd(Polygon([(268,404),(460,212),(806,212),(734,404)]), 26)
    spine = rnd(Polygon([(268,404),(460,212),(460,730),(268,822)]), 26)
    mid = rnd(Polygon([(380,470),(716,470),(650,640),(380,640)]), 26)
    return [(n,A.translate(q,-14,-4),c) for n,q,c in [("top",top,TC),("spine",spine,"#D98A62"),("mid",mid,TC_D)]]
def hui():
    s = sq(640,120)
    cut = 156; x1, y0 = 832, 192  # flap must stop short of the hole
    outer = s.difference(Polygon([(x1-cut,y0-9),(x1+9,y0-9),(x1+9,y0+cut)]))
    ring = rnd(outer, 18).difference(sq(344,56))
    flap = rnd(Polygon([(x1-cut,y0),(x1,y0+cut),(x1-cut,y0+cut)]), 20)
    return [("inner",sq(192,42),CREAM),("flap",flap,"#F0B48F"),("ring",ring,CREAM)]
def corner():
    # the icon itself is a page; its corner is folded back over the 45 degree crease
    q, r = 384, 84; e = 1024 + 40  # crease runs past the canvas edge
    page = Polygon([(-40,-40),(e,-40),(e,q-40),(q-40,e),(-40,e)])
    tip = Point(q+r,q+r).buffer(r,quad_segs=48)
    flap = unary_union([tip, Polygon([(q+r,q),(e+q,q),(q,e+q),(q,q+r)])]).intersection(Polygon([(0,0),(1024+q,0),(0,1024+q)]))
    c = box(0,0,1024,1024)
    return [("flap",flap.intersection(c),"#EBA680"),("page",page.intersection(c),CREAM)]
def fan():
    # cards turning around one corner; each gap is wider than the last, like review intervals
    px, py = 300, 742; card = box(px, py-500, px+300, py).buffer(-54).buffer(54, quad_segs=32); out = []
    cols = [TC, "#D27A52", "#E5A688", "#F0CDB6"]
    for i,a in enumerate([-13, -3, 17, 57]):
        out.append((f"card{i+1}", A.rotate(card, a, origin=(px+54,py-54)), cols[i]))
    x0,y0,x1,y1 = unary_union([o[1] for o in out]).bounds; k = 672/max(x1-x0,y1-y0); m = ((x0+x1)/2,(y0+y1)/2)
    return [(n,A.translate(A.scale(q,k,k,origin=m),512-m[0],512-m[1]),c) for n,q,c in out]
def no():
    w = 70
    down = bez((560,330),(556,470),(462,690),(338,696))
    left = bez((338,696),(170,696),(176,440),(322,330))
    over = bez((322,330),(494,196),(808,268),(808,508)) + bez((808,508),(808,664),(710,744),(596,766))
    front = LineString(down).buffer(w,quad_segs=32)
    back = LineString(left+over).buffer(w,quad_segs=32)
    return [("loop",back,TC),("strip",front,"#D98A62")]

D = {  # name: (layers, bg light top/bottom, bg dark top/bottom, dark layer colours)
 "fold-f": (fold_f, ("#FFFDF9","#F3E7D8"), ("#2B2823","#161412"), {"top":"#F1A37E","spine":"#C8643E","mid":"#8A4226"}),
 "hui":    (hui,    ("#C8643E","#A64725"), ("#3A2219","#1C1310"), {"inner":"#F1A37E","flap":"#8A4226","ring":"#D9774F"}),
 "corner": (corner, ("#C8643E","#A64725"), ("#C8643E","#8A3D20"), {"flap":"#4B4038","page":"#24201C"}),
 "fan":    (fan,    ("#FFFDF9","#F3E7D8"), ("#2B2823","#161412"), {"card1":"#F1A37E","card2":"#D9774F","card3":"#A85533","card4":"#713A25"}),
 "no":     (no,     ("#FFFDF9","#F3E7D8"), ("#2B2823","#161412"), {"strip":"#C8643E","loop":"#F1A37E"}),
}
def col(h, a=1): return "srgb:" + ",".join(f"{int(h[i:i+2],16)/255:.5f}" for i in (1,3,5)) + f",{a:.5f}"
def grad(t): return {"linear-gradient":[col(t[0]),col(t[1])],"orientation":{"start":{"x":.5,"y":0},"stop":{"x":.5,"y":1}}}
def lum(h): return sum(int(h[i:i+2],16)/255*w for i,w in ((1,.3),(3,.59),(5,.11)))
def main(out):
    for name,(fn,bl,bd,dk) in D.items():
        L = fn(); d = f"{out}/{name}.icon"; shutil.rmtree(d,ignore_errors=True); os.makedirs(d+"/Assets")
        g = unary_union([l[1] for l in L]); b = g.bounds
        print(name, "w %.2f h %.2f"%((b[2]-b[0])/1024,(b[3]-b[1])/1024), "center", [round((b[0]+b[2])/2),round((b[1]+b[3])/2)])
        layers = []; n = len(L)
        for i,(ln,geo,c) in enumerate(L):
            open(f"{d}/Assets/{ln}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><path fill="{c}" fill-rule="evenodd" d="{path(geo)}"/></svg>')
            m = MONO[name][i]; mh = "#%02X%02X%02X"%((round(m*255),)*3)
            layers.append({"name":ln,"image-name":ln+".svg","glass":True,"fill-specializations":[
                {"value":{"solid":col(c)}},{"appearance":"dark","value":{"solid":col(dk.get(ln,c))}},{"appearance":"tinted","value":{"solid":col(mh)}}]})
        icon = {"fill-specializations":[{"value":grad(bl)},{"appearance":"dark","value":grad(bd)}],
          "groups":[{"layers":[l],"shadow":{"kind":"neutral","opacity":.4},"specular":True,"translucency":{"enabled":False,"value":.5}} for l in layers],
          "supported-platforms":{"squares":"shared"}}
        json.dump(icon,open(d+"/icon.json","w"),indent=2)
        for mode in ("light","dark"):
            t = bl if mode=="light" else bd
            body = "".join(f'<path fill="{c if mode=="light" else dk.get(ln,c)}" fill-rule="evenodd" d="{path(geo)}"/>' for ln,geo,c in reversed(L))
            open(f"{out}/{name}-{mode}.svg","w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="{t[0]}"/><stop offset="1" stop-color="{t[1]}"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/>{body}</svg>')
MONO = {"fold-f":[1,.62,.4],"hui":[1,.5,.9],"corner":[.95,.35],"fan":[1,.72,.48,.3],"no":[1,.6]}
if __name__ == "__main__": main(sys.argv[1])

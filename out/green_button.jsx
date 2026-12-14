// Redraws the green glossy button (208x88) as layers. Set SW (handle swap) and OUT before including.
app.preferences.rulerUnits = Units.PIXELS;
var doc = app.documents.add(208, 88, 72, "GreenButton", NewDocumentMode.RGB, DocumentFill.TRANSPARENT);
function col(r,g,b){var x=new SolidColor();x.rgb.red=r;x.rgb.green=g;x.rgb.blue=b;return x;}
function pt(a,i,o){var p=new PathPointInfo();p.kind=PointKind.SMOOTHPOINT;p.anchor=a;p.leftDirection=SW?i:o;p.rightDirection=SW?o:i;return p;}
function rr(l,t,R,B,r){ // rounded-rect selection via path: PS 2021 ignores the marquee radius
  var k=r*0.5523,P=[];
  P.push(pt([l+r,t],[l+r-k,t],[l+r,t]));P.push(pt([R-r,t],[R-r,t],[R-r+k,t]));
  P.push(pt([R,t+r],[R,t+r-k],[R,t+r]));P.push(pt([R,B-r],[R,B-r],[R,B-r+k]));
  P.push(pt([R-r,B],[R-r+k,B],[R-r,B]));P.push(pt([l+r,B],[l+r,B],[l+r-k,B]));
  P.push(pt([l,B-r],[l,B-r+k],[l,B-r]));P.push(pt([l,t+r],[l,t+r],[l,t+r-k]));
  var s=new SubPathInfo();s.closed=true;s.operation=ShapeOperation.SHAPEXOR;s.entireSubPath=P;
  var pi=doc.pathItems.add("tmp",[s]);pi.makeSelection(0,true,SelectionType.REPLACE);pi.remove();
}
function layer(name){var L=doc.artLayers.add();L.name=name;return L;}
function solid(name,l,t,r,b,rad,cl){var L=layer(name);rr(l,t,r,b,rad);doc.selection.fill(cl);doc.selection.deselect();return L;}
function rows(y0,y1,a,b){ // vertical gradient row by row, alpha kept so the corners stay antialiased
  for(var y=y0;y<=y1;y++){var k=(y1==y0)?0:(y-y0)/(y1-y0);
    doc.selection.select([[0,y],[208,y],[208,y+1],[0,y+1]]);
    doc.selection.fill(col(Math.round(a[0]+(b[0]-a[0])*k),Math.round(a[1]+(b[1]-a[1])*k),Math.round(a[2]+(b[2]-a[2])*k)),ColorBlendMode.NORMAL,100,true);}
  doc.selection.deselect();
}
var S=solid("Shadow",3,3,202,85,RAD,col(20,18,25));S.applyGaussianBlur(2);S.opacity=45;
solid("Outline",2,0,201,82,RAD,col(21,17,20));
solid("Bottom",4,2,199,79,RAD-2,col(67,199,12));
solid("Rim",4,2,199,75,RAD-2,col(170,251,47));rows(2,3,[255,253,246],[253,253,240]);rows(4,40,[228,255,150],[170,251,47]);
solid("Body",6,4,197,75,RAD-4,col(132,243,46));rows(4,74,[132,243,46],[124,241,32]);
solid("Gloss",8,6,195,39,RAD-6,col(225,254,139));rows(6,38,[225,254,139],[170,254,72]);
layer("Sparkle");
doc.selection.select([[34,4],[44,4],[41,7],[31,7]]);doc.selection.fill(col(240,250,210));
doc.selection.select([[50,4],[61,4],[58,7],[47,7]]);doc.selection.fill(col(240,250,210));
doc.selection.deselect();
var o=new ExportOptionsSaveForWeb();o.format=SaveDocumentType.PNG;o.PNG8=false;o.transparency=true;
doc.exportDocument(new File(OUT+".png"),ExportType.SAVEFORWEB,o);
doc.saveAs(new File(OUT+".psd"));

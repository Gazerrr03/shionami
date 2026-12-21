import AppKit
// Native-resolution inspection contact sheets. No painting/retouching of the inputs.
let root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
func col(_ n:Int)->NSColor{NSColor(srgbRed:CGFloat(n>>16)/255,green:CGFloat((n>>8)&255)/255,blue:CGFloat(n&255)/255,alpha:1)}
let ink=col(0x232942), accent=col(0x635d90), soft=col(0x747c94), divider=col(0xdce0ec), frost=col(0xf4f6fb)
func txt(_ value:String,_ x:CGFloat,_ y:CGFloat,_ pt:CGFloat,_ color:NSColor,_ weight:NSFont.Weight = .regular,_ center:Bool = false) {
    let st=NSAttributedString(string:value,attributes:[.font:NSFont.systemFont(ofSize:pt,weight:weight),.foregroundColor:color])
    st.draw(at:NSPoint(x:x-(center ? st.size().width/2:0),y:y-st.size().height/2))
}
func box(_ x:CGFloat,_ y:CGFloat,_ w:CGFloat,_ h:CGFloat,_ color:NSColor){
    color.setFill();NSBezierPath(rect:CGRect(x:x,y:y,width:w,height:h)).fill()
}
func asset(_ name:String) -> NSImage{guard let a=NSImage(contentsOf:root.appendingPathComponent(name+".png")) else{print("Missing export",name);exit(1)};return a}
func page(_ name:String,_ w:Int,_ h:Int,_ draw:()->Void){
    let dest=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:w,pixelsHigh:h,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.saveGraphicsState()
    let raw=NSGraphicsContext(bitmapImageRep:dest)!
    let ctx=raw.cgContext;ctx.translateBy(x:0,y:CGFloat(h));ctx.scaleBy(x:1,y:-1)
    NSGraphicsContext.current=NSGraphicsContext(cgContext:ctx,flipped:true)
    box(0,0,CGFloat(w),CGFloat(h),.white)
    draw();raw.flushGraphics()
    NSGraphicsContext.restoreGraphicsState()
    try! dest.representation(using:.png,properties:[:])!.write(to:root.appendingPathComponent("review/"+name+".png"))
}
let source1=asset("source/01"),source2=asset("source/02")
source1.size=NSSize(width:1536,height:1024);source2.size=source1.size
func paste(_ img:NSImage,_ rect:CGRect) {
    img.draw(in:rect,from:.zero,operation:.sourceOver,fraction:1,respectFlipped:true,hints:[.interpolation:NSImageInterpolation.high.rawValue])
}
func paint(_ row:String, _ key:String,_ cx:CGFloat,_ top:CGFloat,_ scale:CGFloat) {
    if row=="ref" {
        let axis:[String:CGFloat]=["front":231.5,"left":560,"back":918.5]
        let span:[String:CGFloat]=["front":971,"left":967,"back":969]
        let lx:[String:CGFloat]=["front":0,"left":432,"back":721]
        let rx:[String:CGFloat]=["front":432,"left":721,"back":1104]
        let x1:[String:CGFloat]=["front":151,"left":496,"back":841]
        let x2:[String:CGFloat]=["front":309,"left":593,"back":998]
        let f=scale*971/span[key]!,x=cx-(axis[key]!+0.5)*f,y=top+14.5*(scale-f)
        let box=CGRect(x:x,y:y,width:1536*f,height:1024*f)
        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(rect:CGRect(x:cx-189*scale,y:top,width:378*scale,height:1024*scale)).addClip()
        NSBezierPath(rect:CGRect(x:x+lx[key]!*f,y:y,width:(rx[key]!-lx[key]!)*f,height:1024*f)).addClip()
        paste(source1,box)
        NSBezierPath(rect:CGRect(x:x+x1[key]!*f,y:y+604*f,width:(x2[key]!-x1[key]!)*f,height:116*f)).addClip()
        paste(source2,box)
        NSGraphicsContext.restoreGraphicsState()
    }else{
        let a=asset((row=="A" ? "source/DRESS-" : "review/"+(row=="B" ? "DRESS" : row)+"-")+key)
        paste(a,CGRect(x:cx-216*scale,y:top,width:432*scale,height:1024*scale))
    }
}
func heading(_ w:CGFloat,_ title:String,_ label:String) {
    box(0,0,w,96,frost)
    box(39,32,5,34,accent)
    txt("叶瑄   /   白银骑士",65,47,29,ink,.semibold)
    txt(title,365,48,25,accent,.medium)
    txt(label,w-204,49,18,soft,.medium,true)
}
let names=["front":"正面","left":"左侧","back":"背面","check":"斜侧"]
let cols=["原画   01 ＋ 02 膝部","身体 A","细化 B"]
for k in ["front","left","back"]{
    page("Study-"+k,1440,1410){
        heading(1440,"整装比对    /    "+names[k]!,"SILVER     /     A    +    B")
        for (i,p) in ["ref","A","B"].enumerated(){
            let cx=CGFloat(240+480*i)
            if i>0 {box(cx-240,115,1,1225,divider)}
            txt(cols[i],cx,137,24,i==2 ? accent : ink,.semibold,true)
            paint(p,k,cx,166,1.16)
        }
        box(40,1356,1360,1,divider)
        txt("按发顶、鞋底和中轴等比对齐  ·  同机位整装  ·  风动关闭",49,1382,20,soft)
    }
}
page("Details",1440,1540) {
    heading(1440,"局部比对    /    正面","SILVER     /     DETAILS")
    for (i,p) in ["ref","A","B"].enumerated() {
        let cx=CGFloat(240+480*i)
        txt(cols[i],cx,137,24,i==2 ? accent : ink,.semibold,true)
        if i>0 {box(cx-240,115,1,1369,divider)}
        for (j,top) in [141,366,715].enumerated(){
            let y=CGFloat(173+440*j)
            NSGraphicsContext.saveGraphicsState()
            NSBezierPath(rect:CGRect(x:cx-216,y:y,width:432,height:419)).addClip()
            paint(p,"front",cx,y-CGFloat(top)*2.28,2.28)
            NSGraphicsContext.restoreGraphicsState()
            box(cx-216,y+428,432,1,divider)
        }
    }
    txt("同一张全身图等比放大，依次查看领巾和胸针、腰封和链饰、靴筒与金边。",48,1511,20,soft)
}
for (view,title) in [("DRESS","整装"),("FIT","贴身体型"),("SUIT","礼服")]{
page(view+"-Three",1440,1410){
    heading(1440,"细化 B    /    "+title,"SILVER     /     BODY B")
    for (i,k) in ["front","left","back"].enumerated(){
        let cx=CGFloat(240+480*i)
        txt(names[k]!,cx,138,24,ink,.medium,true)
        if i>0 {box(cx-240,118,1,1230,divider)}
        paint(view,k,cx,168,1.16)
    }
    box(40,1356,1360,1,divider)
    txt(view=="DRESS" ? "V08 头模、发顶和刘海保留，调整长发走向、礼服、披风和后摆。" : "三视图使用完整发型，隐藏披风和后摆。3D 查看可以单独隐藏头发。",49,1382,20,soft)
}
}
page("Test",1440,1410){
    heading(1440,"细化 B    /    关节试弯","SILVER     /     SKINNING")
    for (i,p) in ["B","FIT","SUIT"].enumerated(){
        let cx=CGFloat(240+480*i)
        txt(["整装站姿","贴身体型","礼服"][i],cx,138,24,ink,.medium,true)
        if i>0 {box(cx-240,118,1,1230,divider)}
        paint(p,i==0 ? "left":"test",cx,168,1.16)
    }
    box(40,1356,1360,1,divider)
    txt("左肘弯曲 44°，左膝弯曲 35°。两种试弯均保留完整发型并关闭披风和后摆。",49,1382,20,soft)
}
let palette = [0xffffff,0x98cfc4,0xf9d294,0xcc6d35,0xc93968,0x4143ad]
let tags = ["通道差 ≤ 24","24 ＜ 差 ≤ 48","差 ＞ 48","模型缺失","模型外溢"]
func drawChart(_ variant:String,_ key:String,_ x:CGFloat,_ y:CGFloat) {
    let bytes=[UInt8](try! Data(contentsOf:root.appendingPathComponent("qa/"+variant+"-"+key+".classes")))
    precondition(bytes.count==432*1024)
    let img=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:432,pixelsHigh:1024,bitsPerSample:8,samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:432*3,bitsPerPixel:24)!
    let dest=img.bitmapData!
    for (i,b) in bytes.enumerated(){
        let c=palette[Int(b)]
        dest[3*i]=UInt8(c>>16);dest[3*i+1]=UInt8((c>>8)&255);dest[3*i+2]=UInt8(c&255)
    }
    let graph=NSImage(size:NSSize(width:432,height:1024))
    graph.addRepresentation(img)
    graph.draw(in:CGRect(x:x-216,y:y,width:432,height:1024),from:.zero,operation:.sourceOver,fraction:1,respectFlipped:true,hints:[.interpolation:NSImageInterpolation.none.rawValue])
}
let metrics=try! JSONSerialization.jsonObject(with:Data(contentsOf:root.appendingPathComponent("review/metrics.json"))) as! [String:[String:[String:Any]]]
for key in ["front","left","back"]{
    page("Errors-"+key,1350,1318){
        heading(1350,"逐像素误差    /    "+names[key]!,"432 × 1024     /     RGB")
        for (i,v) in ["ref","A","B"].enumerated(){
            let x=CGFloat(225+i*450)
            if i==0 {
                txt("原画   01 ＋ 02 膝部",x,135,23,ink,.medium,true)
                paint(v,key,x,165,1)
            }else{
                box(x-225,118,1,1077,divider)
                let value=metrics[key]![v]!["rgb24"] as! Double
                txt((v=="A" ? "身体 A" : "细化 B")+String(format:"     %.2f%% 达标",value),x,135,23,ink,.medium,true)
                drawChart(v,key,x,165)
            }
        }
        box(36,1196,1278,1,divider)
        for i in 0..<5{
            let x=CGFloat(92+i*248)
            box(x,1228,22,22,col(palette[i+1]))
            txt(tags[i],x+32,1239,20,ink,.medium)
        }
        txt("同一坐标下取 R、G、B 三通道中的最大绝对差。分母为两幅图的前景并集，空白背景不计分。",675,1283,18,soft,.regular,true)
    }
}


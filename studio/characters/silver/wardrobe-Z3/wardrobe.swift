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

func paste(_ img:NSImage,_ rect:CGRect) {
    img.draw(in:rect,from:.zero,operation:.sourceOver,fraction:1,respectFlipped:true,hints:[.interpolation:NSImageInterpolation.high.rawValue])
}
let paper=asset("source/turnaround")
let paperScale:CGFloat=1
func title(_ value:String,_ note:String,_ w:Int){
    box(0,0,CGFloat(w),90,frost)
    box(28,26,4,39,col(0xbd9a65))
    txt(value,49,46,28,ink,.semibold)
    txt(note,CGFloat(w)-164,46,18,accent,.medium,true)
}
let targets=["waist":"waist","seam":"shoulder","flank":"shoulder","rightHigh":"shoulder","offset":"waist","lift":"waist","under":"shoulder","check":"jewel","report":"hem"]
let names:[String:String]=["waist":"腰扣","seam":"肩发","offset":"腰侧","lift":"腰仰","rightHigh":"肩俯","under":"肩仰","flank":"肩侧","report":"披风仰角","rimA":"143° 仰","rimB":"163° 仰","rimC":"153° 深仰","rimD":"153° 仰","front":"正面","drift":"18°","quarter":"30°","check":"胸针 45°","sixty":"60°","lookside":"77°","left":"90°","reverse120":"120°","elbow":"138°","elbowUp":"138° 仰","elbowDown":"138° 俯","away":"147°","underArm":"150° 低机位","lowSide":"138° 深仰","lowRear":"155° 仰","lowDeep":"164° 深仰","nearBack":"168°","back":"背面","pastBack":"−165°","farTurn":"−153°","backHigh":"后俯","backLow":"后仰","minus45":"−45°","other":"−90°","top":"斜俯","undertilt":"斜仰"]
func card(_ path:String,_ x:CGFloat,_ y:CGFloat,_ w:CGFloat,_ h:CGFloat,_ art:Bool=false){
    NSGraphicsContext.saveGraphicsState()
    let r=CGRect(x:x,y:y,width:w,height:h)
    NSBezierPath(rect:r).addClip()
    box(x,y,w,h,col(0xf6f7fc))
    if art{
        let s=h/389
        paste(paper,CGRect(x:r.midX-231.5*s,y:r.midY-321*s,width:1536*s,height:1024*s))
    }else{
        let img=asset("qa/"+path)
        let f=min(w/img.size.width,h/img.size.height)
        let size=CGSize(width:img.size.width*f,height:img.size.height*f)
        paste(img,CGRect(x:r.midX-size.width/2,y:r.midY-size.height/2,width:size.width,height:size.height))
    }
    NSGraphicsContext.restoreGraphicsState()
}
func headers(_ w:CGFloat,_ y:CGFloat,_ items:[String]){
    for (j,lab)in items.enumerated(){
        let x=24+(w+16)*CGFloat(j)
        txt(lab,x+w/2,y+27,21,j==0 ? soft : accent,.semibold,true)
        box(x,y+50,w,1,divider)
    }
}
for (k,label) in names{
    let part=targets[k] ?? "torso"
    let im=asset("qa/compare2-standard_"+part+"-"+k)
    let w=Int(im.size.width),h=Int(im.size.height)
    let width=2*w+64
    page("Compare-"+k,width,178+h) {
        title("礼服分层   /   "+label,"S I L V E R     /     Z3",width)
        headers(CGFloat(w),90,["Z2   上一版","Z3   新版"])
        for v in 2...3{
            card("compare"+String(v)+"-standard_"+part+"-"+k,24+CGFloat((v-2)*(w+16)),154,CGFloat(w),CGFloat(h))
        }
    }
}
func pair(_ file:String,_ caption:String,_ rows:[(String,String,CGFloat)],_ w:CGFloat){
    let width=Int(2*w+64)
    page(file,width,Int(165+rows.reduce(CGFloat(0),{$0+$1.2+56}))){
        title(caption,"S I L V E R     /     Z3",width)
        headers(w,90,["Z2    上一版","Z3    新版"])
        var y=CGFloat(150)
        for (label,id,h) in rows{
            txt(label,25,y+19,17,accent,.medium)
            for v in 2...3{
                card("Z"+String(v)+"-standard_"+id,24+CGFloat(v-2)*(w+16),y+39,w,h)
            }
            y+=h+56
        }
    }
}
pair("Details","腰扣与肩发   /   反馈近景",[("01     腰带 · 金属袢 · 红穗","waist-waist",438),("02     肩章 · 发束 · 翻领","shoulder-seam",589)],716)
pair("Waist","腰部   /   分层与扣件",[("正面","waist-front",402),("斜侧","waist-offset",402),("反侧","waist-minus45",402),("仰角","waist-lift",402)],657)
pair("Shoulder","肩发   /   转面与衔接",[("斜侧","shoulder-seam",486),("斜俯","shoulder-rightHigh",486),("正侧","shoulder-flank",486)],495)
page("Uniform",1694,830){
    title("礼服   /   正面整体","S I L V E R     /     Z3",1694)
    headers(538,90,["原画","Z2    上一版","Z3    新版"])
    card("",24,152,538,654,true)
    for v in 2...3{card("Z"+String(v)+"-standard_torso-front",24+CGFloat(v-1)*554,152,538,654)}
}
page("Wind",1514,1160){
    title("贴肩发束   /   同机位受风","S I L V E R     /     Z3",1514)
    headers(478,90,["重力静置","顺风   0.20 s","逆风   0.23 s"])
    for (row,k)in ["seam","flank"].enumerated(){
        for (i,state) in ["standard","gust","backwind"].enumerated(){
            card("pressure-"+state+"_shoulder-"+k,24+CGFloat(i)*494,154+CGFloat(row)*494,478,474)
        }
    }
}


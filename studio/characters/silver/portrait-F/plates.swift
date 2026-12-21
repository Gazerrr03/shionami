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
let sheet=asset("source/head")
func face(_ ref:String,_ k:String,_ cx:CGFloat,_ top:CGFloat,_ scale:CGFloat){
 let shift:CGFloat=k=="front" ? 0 : k=="quarter" ? 1540 : 500
 if ref=="art"{paste(sheet,CGRect(x:cx-shift*scale,y:top,width:2060*scale,height:763*scale))}
 else{paste(asset(ref+"-"+k),CGRect(x:cx,y:top,width:520*scale,height:620*scale))}
}

let items = ["front":"正面   0°","quarter":"原画斜侧   30°","left":"正侧   90°","check":"斜侧   45°","top":"俯视   18°","lower":"仰视   12°","reverse":"反侧   35°","side":"侧转   62°","back":"背面   180°"]
let refViews = ["front","quarter","left"]
let refRows = ["art","qa/HiE-head","qa/HiF-head"]
let stress = ["check","top","lower","reverse"]
func board(_ stem:String,_ title:String,_ caption:String,_ views:[String],_ rows:[String],_ w:Int,_ h:Int,_ scale:CGFloat,_ xx:[CGFloat]=[],_ cutY:CGFloat=0) {
 let g=16, top=152, prev=128, W=prev+(w+g)*views.count+14, H=top+(h+g)*rows.count+12
 page(stem,W,H){
    box(0,0,CGFloat(W),98,frost)
    box(28,22,5,54,accent)
    txt(title,53,47,33,ink,.semibold)
    txt(caption,479,48,20,soft,.regular)
    txt("S I L V E R    /    F",CGFloat(W)-130,48,18,accent,.semibold,true)
    for (j,k) in views.enumerated() {
       let x=CGFloat(prev+j*(w+g))
       txt(items[k]!,x+CGFloat(w)*0.5,125,21,ink,.medium,true)
       if j>0{box(x-9,113,1,CGFloat(H-139),divider)}
    }
    for (i,label) in rows.enumerated() {
        let y=CGFloat(top+i*(h+g))
        box(25,y-8,CGFloat(W)-50,1,divider)
        let isArt=label=="art",new=label.contains("HiF"),look=label.contains("look")
        let midY=y+CGFloat(h)*0.5
        box(19,midY-44,88,88,new ? accent : frost)
        txt(isArt ? "01":new ? "F":"E",63,midY-12,32,new ? .white : ink,.semibold,true)
        txt(isArt ? "原画":new ? "新版":"上版",63,midY+21,16,new ? .white : soft,.medium,true)
        for (j,k) in views.enumerated() {
            let x=CGFloat(prev+j*(w+g)), rect=CGRect(x:x,y:y,width:CGFloat(w),height:CGFloat(h))
            NSGraphicsContext.saveGraphicsState()
            NSBezierPath(rect:rect).addClip()
            if label.contains("collar"){
               paste(asset(label+"-"+k),CGRect(x:x,y:y,width:780*scale,height:620*scale))
            }else if look {
               let f=CGFloat(h)/620
               face(label,k,x+(CGFloat(w)-520*f)*0.5,y,f)
            }else{
               let shown = stem=="Recheck" && k=="check" ? label.replacingOccurrences(of:"-head",with:"-look") : label
               face(shown,k,x-(xx.isEmpty ? 0:xx[j])*scale,y-cutY*scale,scale)
            }
            NSGraphicsContext.restoreGraphicsState()
        }
    }
 }
}
func crop(_ ref:String,_ k:String,_ x:Int,_ y:Int,_ w:Int,_ h:Int,_ left:CGFloat,_ top:CGFloat,_ factor:CGFloat){
    NSGraphicsContext.saveGraphicsState()
    NSBezierPath(rect:CGRect(x:x,y:y,width:w,height:h)).addClip()
    face(ref,k,CGFloat(x)-left*factor,CGFloat(y)-top*factor,factor)
    NSGraphicsContext.restoreGraphicsState()
}

board("Portrait","叶瑄    /    银发三视","固定 01 原画机位，检查分缝、刘海方向和耳后发束与脸部的衔接。",refViews,refRows,520,620,1)
board("Silver","叶瑄    /    发冠与高光","同一机位下比较发根暗部、迎光面和跨过发束的银白高光。",refViews,refRows,576,430,1.14,[9,1,7],1)
board("Angles","叶瑄    /    转面检查","没有同机位原画。检查转面时的耳侧衔接、发梢和眼睛遮挡。",stress,["qa/HiE-head","qa/HiF-head"],442,527,0.85)
board("Hair","叶瑄    /    发型拆件","隐藏头颈与衣物，观察前发、发冠和长发的分层。",["front","quarter","left","back"],["qa/HiE-locks","qa/HiF-locks"],442,527,0.85)
board("Length","叶瑄    /    耳后与长发","同机位检查长发到肩部的走向，保留 E 版服装。",["front","quarter","left","back"],["qa/HiE-look","qa/HiF-look"],456,554,0.88)
page("Quarter",1704,1056){
    box(0,0,1704,82,frost)
    for (j,label) in ["01    头部原画","E    上版","F    新版"].enumerated(){
        let x=20+558*j
        txt(label,CGFloat(x)+274,41,25,j==2 ? accent:ink,.semibold,true)
        if j>0{box(CGFloat(x)-6,94,1,940,divider)}
        crop(refRows[j],"quarter",x,95,548,619,0,0,1.055)
        crop(refRows[j],"quarter",x,729,548,305,115,217,1.95)
    }
    box(20,721,1664,1,divider)
}
page("Texture",1536,930){
    box(0,0,1536,86,frost)
    box(25,20,5,48,accent)
    txt("叶瑄    /    银发细节",50,42,29,ink,.semibold)
    txt("斜侧 30°    同一机位与光位，直接截取头部渲染。",439,44,20,soft)
    txt("S I L V E R    /    F",1408,44,18,accent,.semibold,true)
    for (j,label) in ["发根与反光","刘海与眼尾","耳后发束"].enumerated(){
        let x=109+472*j
        txt(label,CGFloat(x)+230,118,21,ink,.medium,true)
        if j>0{box(CGFloat(x)-6,144,1,676,divider)}
        for i in 0..<2 {
            let y=148+i*342
            crop(refRows[i+1],"quarter",x,y,460,330,[118,186,279][j],[77,191,351][j],2)
        }
    }
    box(20,484,1496,1,divider)
    for (i,label) in ["E","F"].enumerated(){
      let mid:CGFloat=313+CGFloat(i)*342
      box(18,mid-34,70,68,i==0 ? frost:accent)
      txt(label,53,mid,29,i==0 ? ink:.white,.semibold,true)
    }
    let counts=try! JSONSerialization.jsonObject(with:Data(contentsOf:root.appendingPathComponent("review/diagnostic.json"))) as! [String:Any]
    let headCounts=try! JSONSerialization.jsonObject(with:Data(contentsOf:root.appendingPathComponent("review/results.json"))) as! [String:[String:[String:[Double]]]]
    func jumps(_ v:String,_ a:String) -> Int{
        let row=counts[v] as! [String:[String:Any]]
        return row[a]!["jumps_above_3"] as! Int
    }
    box(0,840,1536,90,frost)
    let crown="刘海  \(jumps("E","forelock")) → \(jumps("F","forelock"))"
    let ear="耳后  \(jumps("E","ear")) → \(jumps("F","ear"))"
    let old=headCounts["HiE"]!["quarter"]!["head"]![1]
    let current=headCounts["HiF"]!["quarter"]!["head"]![1]
    txt("局部侧光突跳    "+crown+"     "+ear,45,870,21,ink,.medium)
    txt(String(format:"斜侧整头像素匹配率    %.2f%%  →  %.2f%%",old,current),877,870,21,ink,.medium)
    txt("取两块固定区域，统计开关侧光后相邻行亮度差变化大于 3 的像素对。",45,903,17,soft)
    txt("与 01 原画对照，三个颜色通道的绝对误差均不超过 24。",877,903,17,soft)
}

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
 let shift:CGFloat=k=="front" ? 0 : k=="quarter" ? 1540 : k=="back" ? 1020 : 500
 if ref=="art"{paste(sheet,CGRect(x:cx-shift*scale,y:top,width:2060*scale,height:763*scale))}
 else{paste(asset(ref+"-"+k),CGRect(x:cx,y:top,width:520*scale,height:620*scale))}
}

let items = ["raw":"仅贴图","default":"默认光","west":"左侧光","east":"右侧光","above52":"俯视   52°","peak":"高俯视   81°","diveR":"−38°   俯视 62°","diveL":"38°   俯视 62°","other":"反侧   −90°","minus30":"反斜侧   −30°","minus45":"转面   −45°","minus60":"转面   −60°","above":"俯视   36°","over":"高俯视   68°","highR":"斜上   −45°","highL":"斜上   45°","front":"正面   0°","quarter":"原画斜侧   30°","left":"正侧   90°","check":"斜侧   45°","top":"俯视   18°","lower":"仰视   12°","reverse":"反侧   35°","side":"侧转   62°","back":"背面   180°"]
let refViews = ["front","quarter","left","back"]
let refRows = ["art","qa/HiO-head","qa/HiP-head"]
let stress = ["minus60","minus30","quarter","side"]
func board(_ stem:String,_ title:String,_ caption:String,_ views:[String],_ rows:[String],_ w:Int,_ h:Int,_ scale:CGFloat,_ xx:[CGFloat]=[],_ cutY:CGFloat=0) {
 let g=16, top=152, prev=128, W=prev+(w+g)*views.count+14, H=top+(h+g)*rows.count+12
 page(stem,W,H){
    box(0,0,CGFloat(W),98,frost)
    box(28,22,5,54,accent)
    txt(title,53,47,33,ink,.semibold)
    txt(caption,479,48,20,soft,.regular)
    txt("S I L V E R    /    P",CGFloat(W)-130,48,18,accent,.semibold,true)
    for (j,k) in views.enumerated() {
       let x=CGFloat(prev+j*(w+g))
       txt(items[k]!,x+CGFloat(w)*0.5,125,21,ink,.medium,true)
       if j>0{box(x-9,113,1,CGFloat(H-139),divider)}
    }
    for (i,label) in rows.enumerated() {
        let y=CGFloat(top+i*(h+g))
        box(25,y-8,CGFloat(W)-50,1,divider)
        let isArt=label=="art", look=label.contains("look") || label.contains("fall")
        let light=stem=="Hair"
        let code=light ? (i==0 ? "左":"右") : (label.contains("P-") ? "P":"O")
        let new=light || code=="P"
        let tag=light ? "侧光" : (new ? "精调":"原版")
        let midY=y+CGFloat(h)*0.5
        box(19,midY-44,88,88,new ? accent : frost)
        txt(isArt ? "01":code,63,midY-12,32,new ? .white : ink,.semibold,true)
        txt(isArt ? "原画":tag,63,midY+21,16,new ? .white : soft,.medium,true)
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
               let shown=stem=="Surface" ? (["raw":"qa/Raw","default":"qa/Hi","west":"qa/West","east":"qa/East"][k]!+code+"-head") : label
               face(shown,stem=="Surface" ? "front":k,x-(xx.isEmpty ? 0:xx[j])*scale,y-cutY*scale,scale)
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

board("Portrait","叶瑄    /    银发四视","固定机位与光照，观察刘海、耳后和后发的明暗与边缘。",refViews,refRows,520,620,1)
board("Hair","叶瑄    /    两侧来光","P 版，同一机位与曝光。沿着发束比较高光位置。",refViews,["qa/WestP-head","qa/EastP-head"],442,527,0.85)
board("Angles","叶瑄    /    转面检查","检查分缝、发梢和鬓角在不同角度下的衔接。",stress,["qa/HiO-head","qa/HiP-head"],442,527,0.85)
board("Length","叶瑄    /    耳后与长发","比较长发从耳后垂到衣肩的走向，服装维持不变。",refViews,["qa/HiO-look","qa/HiP-look"],468,558,0.9)
let body=asset("source/turnaround")
page("Fall",1190,930){
    box(0,0,1190,81,frost)
    box(28,19,4,43,accent)
    txt("叶瑄    /    背面发流",50,40,28,ink,.semibold)
    txt("同高取景，观察后脑分缝、中段交叉和发尾的留空。",431,41,19,soft)
    for (k,label) in ["01   全身设定","O   原版","P   精调"].enumerated(){
      let x=CGFloat(13+k*390)
      txt(label,x+192,115,22,k==2 ? accent:ink,.medium,true)
      if k>0{box(x-4,95,1,802,divider)}
      NSGraphicsContext.saveGraphicsState()
      NSBezierPath(rect:CGRect(x:x,y:146,width:384,height:760)).addClip()
      if k==0{
          let scale:CGFloat=760/(0.751*971)
          paste(body,CGRect(x:x+192-920*scale,y:146+760*0.0305/0.751-14*scale,width:1536*scale,height:1024*scale))
      }else{
          face(["","qa/HiO-fall","qa/HiP-fall"][k],"back",x+192-260*760/620,146,760/620)
      }
      NSGraphicsContext.restoreGraphicsState()
    }
}


func header(_ title:String,_ note:String,_ w:Int,_ first:CGFloat,_ pitch:CGFloat,_ labels:[String]) {
    box(0,0,CGFloat(w),85,frost)
    box(27,19,4,47,accent)
    txt(title,48,42,29,ink,.semibold)
    txt(note,427,42,18,soft,.regular)
    txt("S I L V E R    /    P",CGFloat(w)-120,42,17,accent,.semibold,true)
    for (i,k) in labels.enumerated() {
       let x=first+pitch*CGFloat(i)
       txt(k,x+pitch/2,120,22,i==2 ? accent:ink,.semibold,true)
       if i==2{box(x+pitch/2-23,142,46,3,accent)}
    }
}
func close(_ name:String,_ title:String,_ note:String,_ rows:[(String,String,CGFloat,CGFloat)],_ h:Int,_ scale:CGFloat,_ faces:[String]=refRows,_ labels:[String]=["01    原画","O    原版","P    精调"]) {
    let w=1692,total=173+rows.count*(h+17),dx:CGFloat=532
    page(name,w,total) {
        header(title,note,w,83,dx,labels)
        for (j,r) in rows.enumerated(){
            let y=CGFloat(151+j*(h+17))
            box(24,y-5,CGFloat(w)-48,1,divider)
            txt(r.1,44,y+CGFloat(h)*0.5-13,18,ink,.semibold,true)
            txt(r.0=="front" ? "0°" : r.0=="quarter" ? "30°" : "90°",44,y+CGFloat(h)*0.5+12,16,soft,.medium,true)
            for (i,v) in faces.enumerated() {
                let x=89+dx*CGFloat(i)
                if i>0{box(x-6,y+11,1,CGFloat(h)-22,divider)}
                NSGraphicsContext.saveGraphicsState()
                NSBezierPath(rect:CGRect(x:x,y:y,width:520,height:CGFloat(h))).addClip()
                face(v,r.0,x-r.2*scale,y-r.3*scale,scale)
                NSGraphicsContext.restoreGraphicsState()
            }
        }
    }
}
close("Focus","叶瑄    /    双鬓与分缝","同机位、同光照。比较双鬓厚度、接缝与两边高光的笔触。",[("front","正面",0,0),("quarter","斜侧",0,0),("left","正侧",0,0)],524,1)
close("Crown","叶瑄    /    鬓发与耳前留白","比较耳前主发束由宽到窄的过渡，留意外眼角附近的分界。",[("front","正面",192,99),("quarter","斜侧",128,99),("left","正侧",56,99)],555,1.45)
board("Sides","叶瑄    /    正反侧面","反侧没有同机位原画。对照两版的耳后接缝及发束分层。",["other","minus45","check","left"],["qa/HiO-head","qa/HiP-head"],468,494,0.90)
board("Turn","叶瑄    /    俯视检查","补充机位，用于观察转面时的分缝连续性。",["highR","above","highL","over"],["qa/HiO-head","qa/HiP-head"],468,428,0.90)
board("Geometry","叶瑄    /    发束分色","同一发束在两版中使用相同颜色。检查发块是否打断相邻发束的边缘。",["front","left","other","over"],["qa/ZoneO-head","qa/ZoneP-head"],468,482,0.90)
board("Clay","叶瑄    /    白模对照","关闭银发贴图，观察发根交叠、耳前的收尖与鬓发厚度。",["front","quarter","left","other"],["qa/PlainO-head","qa/PlainP-head"],468,494,0.90)
page("Tips",1692,1347){
 header("叶瑄    /    双鬓放大","每格取自同一机位，中间浅色条分隔画面左右两侧的鬓发。",1692,83,532,["01    原画","O    原版","P    精调"])
 for (j,k) in ["front","quarter"].enumerated(){
  let y=151+j*592
  box(24,CGFloat(y)-5,1644,1,divider)
  txt(j==0 ? "正面":"斜侧",44,CGFloat(y+274),18,ink,.semibold,true)
  txt(j==0 ? "0°":"30°",44,CGFloat(y+300),16,soft,.medium,true)
  for (i,v) in refRows.enumerated(){
   let x=89+532*i
   crop(v,k,x,y,248,574,j==0 ? 16:0,86,1.32)
   crop(v,k,x+272,y,248,574,j==0 ? 308:240,86,1.32)
   box(CGFloat(x+248),CGFloat(y),24,574,frost)
   box(CGFloat(x+259),CGFloat(y),1,574,divider)
  }
 }
}
let sequence=[
 ("other","−90°"),("minus72","−72°"),("minus60","−60°"),
 ("minus45","−45°"),("yawMinus43","−43°"),("reverse","−35°"),
 ("minus30","−30°"),("yawMinus21","−21°"),("front","正面  0°"),
 ("yaw15","15°"),("yaw24","24°"),("quarter","原画斜侧  30°"),
 ("yaw35","35°"),("check","45°"),("yaw52","52°"),
 ("side","62°"),("yaw72","72°"),("left","90°"),
 ("awayR","−147°"),("back","背面  180°"),("away","147°"),
 ("lower","−26°   仰视 12°"),("top","24°   俯视 18°"),("above","正面   俯视 36°"),
 ("highR","−45°   俯视 37°"),("over","正面   俯视 68°"),("highL","45°   俯视 37°"),
 ("above52","正面   俯视 52°"),("peak","正面   俯视 81°"),
 ("diveR","−38°   俯视 62°"),("diveL","38°   俯视 62°")]
page("Sequence",2484,5764){
    box(0,0,2484,100,frost)
    box(26,23,6,54,accent)
    txt("叶瑄    /    31 个机位",52,50,34,ink,.semibold)
    txt("每组左侧为 O，右侧为 P。前六行从反侧转至正侧，后五行检查后脑、发根和双鬓。",505,50,23,soft)
    txt("S I L V E R    /    P",2340,50,21,accent,.semibold,true)
    for (i,v) in sequence.enumerated(){
       let x = i<27 ? 25+816*(i%3) : 433+816*((i-27)%2)
       let y = i<27 ? 114+512*(i/3) : 114+512*(9+(i-27)/2)
       box(CGFloat(x),CGFloat(y),800,46,frost)
       txt(v.1,CGFloat(x+400),CGFloat(y+23),22,ink,.semibold,true)
       for (k,version) in ["O","P"].enumerated(){
          let a=x+404*k
          txt(version,CGFloat(a+(k==0 ? 29:367)),CGFloat(y+23),21,k==0 ? soft:accent,.bold,true)
          crop("qa/Hi"+version+"-head",v.0,a,y+46,396,451,0,0,396.0/520.0)
       }
       box(CGFloat(x+399),CGFloat(y+52),1,442,divider)
       if (i<27 && i%3<2) || (i>=27 && (i-27)%2==0){box(CGFloat(x+808),CGFloat(y+3),1,494,divider)}
    }
}

board("Roots","叶瑄    /    高俯视发根","相同灯位和相机。没有同角度原画，按列观察发根分界。",["above52","diveR","diveL","peak"],["qa/HiO-head","qa/HiP-head"],468,327,0.90)
board("Surface","叶瑄    /    银发笔触","第一列只看贴图。其余三列保留描线，检查换光后的发丝与高光。",["raw","default","west","east"],["qa/HiO-head","qa/HiP-head"],468,365,0.9,[],12)

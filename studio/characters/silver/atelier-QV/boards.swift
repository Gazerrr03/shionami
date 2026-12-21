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



let faceViews=["front","quarter","check","sixty","left","minus30","minus45","minus60","other","top","lower","above"]
let wardrobe=["front","quarter","check","sixty","left","minus45","other","back","top","away"]
let expressions=["front","quarter","check","sixty","left","minus45","other","top","lower"]
let ids=["front":"正面  0°","quarter":"斜侧  30°","check":"斜侧  45°","sixty":"斜侧  60°","left":"正侧  90°","minus30":"反侧  −30°","minus45":"反侧  −45°","minus60":"反侧  −60°","other":"反侧  −90°","top":"斜俯  24° / 18°","lower":"斜仰  −26° / 12°","above":"俯视  36°","away":"后侧  147°","back":"背面  180°"]
let title=["Q":"眉眼与视线","R":"面部几何","S":"面部着色","T":"领巾与肩饰","U":"全身衣装","V":"表情叠加","Wind":"衣发跟随"]
let turn=asset("source/turnaround"),knee=asset("source/knee")
let markers:[String:[CGFloat]]=["front":[231.5,971,0,432,151,309],"left":[560,967,432,721,496,593],"back":[918.5,969,721,1104,841,998],"quarter":[1260.5,971,1104,1536,0,0]]
func artBody(_ k:String,_ x:CGFloat,_ y:CGFloat,_ w:CGFloat,_ h:CGFloat,_ full:Bool) {
    let a=markers[k]!,z=971/a[1]
    let s=full ? h/1024 : h/347
    let mid=x+w/2,dy=y+(full ? 14.5:14.5-209.5+173.5)*s,dx=mid-(a[0]+0.5)*s*z
    let rect=CGRect(x:dx,y:dy-14.5*s*z,width:1536*s*z,height:1024*s*z)
    NSGraphicsContext.saveGraphicsState()
    NSBezierPath(rect:CGRect(x:dx+a[2]*s*z,y:y,width:(a[3]-a[2])*s*z,height:h)).addClip()
    paste(turn,rect)
    if full && a[5]>a[4]{
        NSBezierPath(rect:CGRect(x:dx+a[4]*s*z,y:rect.minY+604*s*z,width:(a[5]-a[4])*s*z,height:116*s*z)).addClip()
        paste(knee,rect)
    }
    NSGraphicsContext.restoreGraphicsState()
}
func tile(_ source:String,_ k:String,_ focus:String,_ x:CGFloat,_ y:CGFloat,_ w:CGFloat,_ h:CGFloat) {
    NSGraphicsContext.saveGraphicsState()
    NSBezierPath(rect:CGRect(x:x,y:y,width:w,height:h)).addClip()
    if source=="art"{
        if focus=="head"{face("art",k,x,y,w/520)}
        else{artBody(k,x,y,w,h,focus=="full")}
    }else{
        let name="qa/"+source+"-"+focus+"-"+k
        paste(asset(name),CGRect(x:x,y:y,width:w,height:h))
    }
    NSGraphicsContext.restoreGraphicsState()
}
func banner(_ label:String,_ note:String,_ w:CGFloat){
    box(0,0,w,100,frost)
    box(25,24,5,50,accent)
    txt(label,50,48,31,ink,.semibold)
    txt(note,w-34,49,20,accent,.medium,false)
}
func line(_ value:String,_ right:CGFloat,_ y:CGFloat,_ pt:CGFloat){
    let f=NSFont.systemFont(ofSize:pt,weight:.medium)
    let t=NSAttributedString(string:value,attributes:[.font:f,.foregroundColor:accent])
    txt(value,right-t.size().width,y,pt,accent,.medium)
}
let table=["Q":"P","R":"Q","S":"R","T":"S","U":"T"]
func study(_ stage:String,_ k:String){
    let isFace=["Q","R","S"].contains(stage),isT=stage=="T",long=stage=="U"||stage=="Wind",action=stage=="Wind"||stage=="V"
    let part=isFace||stage=="V" ? "head":isT ? "bust":"full"
    let art=markers[k] != nil && !action, w:CGFloat=long ? 486:(action ? 470:624)
    let h=w*(long ? 1024.0/432.0:620.0/520.0)
    let extra=stage=="Q"||stage=="R"||isT
    let list=stage=="Wind" ? ["V","Gust","Return"] : stage=="V" ? ["V","Half","Shut","Watch","Pensive"] : (art ? ["art"]:[])+[table[stage]!,stage]
    let labels=["art":!isFace && k=="quarter" ? "原画 · 近似角度":"原画","V":"V   静止","Half":"半闭","Shut":"闭眼","Pensive":"蹙眉  /  左下","Watch":"微笑  /  右上","Gust":"阵风  /  0.26 秒","Return":"回弹  /  0.71 秒"]
    let width=CGFloat(list.count)*(w+14)+46
    let hh=extra ? (isT ? w*620/780 : h):0
    let height=ceil(h+186+hh+(extra ? 52:0))
    page(stage+"-"+k,Int(width),Int(height)){
        banner("叶瑄    /    "+stage+"    ·    "+title[stage]!,"",width)
        line(ids[k]!,width-34,48,23)
        for (i,label) in list.enumerated(){
            let x=30+CGFloat(i)*(w+14)
            let name=labels[label] ?? (label+"    "+(label==stage ? "精调":"上一版"))
            txt(name,x+w/2,131,23,label==stage ? accent:ink,.semibold,true)
            box(x,153,w,2,divider)
            tile(label,k,part,x,158,w,h)
            if i>0{box(x-8,119,1,height-148,divider)}
            if extra{
                box(x,165+h,w,1,divider)
                if label=="art"{
                    let pad:CGFloat=29
                    txt(isT ? "去发观察领边和肩链" : "去发观察眼型与面部轮廓",x+pad,224+h,26,ink,.medium)
                    txt("右侧两格使用相同的相机与光照。",x+pad,270+h,21,soft)
                    txt("下排只作遮挡检查。",x+pad,306+h,21,soft)
                }else{
                    txt(label+(isT ? "    去发看领肩":"    去发"),x+w/2,190+h,22,ink,.medium,true)
                    tile(label,k,isT ? "collar":"clear",x,217+h,w,hh)
                }
            }
        }
    }
}
func keyplate(_ name:String,_ label:String,_ part:String,_ list:[String],_ views:[String],_ h:CGFloat){
    let w:CGFloat=part=="full" ? 432:520
    let W=125+CGFloat(list.count)*(w+12),H=164+CGFloat(views.count)*(h+14)
    page(name,Int(W),Int(H)){
        banner("白银骑士   /   "+label,"",W)
        line("S I L V E R     ／     Q – V",W-35,50,18)
        for (i,l) in list.enumerated(){
            let x=106+CGFloat(i)*(w+12)
            let cap=([ "art":"原画","P":"P    基准","V":"V    新版","U":"U    衣装","T":"T    领饰","Watch":"微笑  /  看向右上","Shut":"闭眼","Pensive":"蹙眉  /  看向左下","Gust":"阵风","Return":"回弹"] as [String:String])[l] ?? l
            txt(cap,x+w/2,130,23,l=="V" ? accent:ink,.semibold,true)
            if i>0{box(x-7,115,1,H-140,divider)}
            for (j,k) in views.enumerated(){
                let y=154+CGFloat(j)*(h+14)
                box(22,y-3,W-46,1,divider)
                if i==0 {
                    txt(ids[k]!.components(separatedBy:"  ")[0],55,y+h/2-13,19,ink,.medium,true)
                    txt(ids[k]!.components(separatedBy:"  ").last!,55,y+h/2+14,17,soft,.regular,true)
                }
                NSGraphicsContext.saveGraphicsState()
                NSBezierPath(rect:CGRect(x:x,y:y,width:w,height:h)).addClip()
                tile(l,k,part,x,y,w,part=="full" ? 1024:620)
                NSGraphicsContext.restoreGraphicsState()
            }
        }
    }
}
for stage in CommandLine.arguments.dropFirst(){
 if stage=="Index" {
    keyplate("Portrait","脸部对照","head",["art","P","V"],["front","quarter","left"],564)
    keyplate("Shoulder","领肩与衣饰","bust",["art","P","V"],["front","quarter","left"],610)
    keyplate("Full","全身对照","full",["art","P","V"],["front","left","back"],1024)
    keyplate("Acting","表情与视线","head",["V","Watch","Shut","Pensive"],["front","quarter","left"],561)
    keyplate("Breeze","衣发动态","full",["V","Gust","Return"],["front","left","back"],1024)
 }else{
    let views=stage=="V" ? expressions: (["T","U","Wind"].contains(stage) ? wardrobe:faceViews)
    for k in views{autoreleasepool{study(stage,k)}}
 }
}


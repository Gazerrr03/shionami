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
let anchors:[String:[CGFloat]]=["front":[231.5,971,0,0,432],"left":[560,967,90,432,721],"back":[918.5,969,180,721,1104],"quarter":[1260.5,971,30,1104,1536]]
func imageRect(_ label:String,_ k:String,_ rect:CGRect,_ pin:Bool=false){
  let w:CGFloat=pin ? 204:360, dx:CGFloat=pin ? 87:90, d:CGFloat=pin ? 13:30, y:CGFloat=pin ? 226:336
  NSGraphicsContext.saveGraphicsState()
  NSBezierPath(rect:rect).addClip()
  if label=="art" {
    if let a=anchors[k]{
      let rot=a[2]*CGFloat.pi/180, z=971/a[1], r=rect.width/w, s=z*r
      let left=rect.midX-(a[0]+0.5)*s-(dx*cos(rot)+d*sin(rot))*r, top=rect.midY-(y-14.5)*r-14.5*s
      NSBezierPath(rect:CGRect(x:left+a[3]*s,y:top,width:(a[4]-a[3])*s,height:1024*s)).addClip()
      paste(paper,CGRect(x:left,y:top,width:1536*s,height:1024*s))
    }
  }else{
    paste(asset("qa/"+label+(pin ? "_pin":"")+"-"+k),rect)
  }
  NSGraphicsContext.restoreGraphicsState()
}

let views=["report","rimA","rimB","rimC","rimD","front","quarter","check","sixty","left","reverse120","away","back","minus45","other","top","undertilt","nearBack","pastBack","backHigh","backLow","elbow","elbowDown","elbowUp","lookside","underArm","lowSide","lowRear","lowDeep","drift","farTurn"]
let names=["report":"反馈机位　约 157° / −59°","rimA":"后仰　143° / −60°","rimB":"后仰　163° / −60°","rimC":"后仰　153° / −67°","rimD":"后仰　153° / −53°","underArm":"仰拍　150° / −49°","lowSide":"仰拍　138° / −41°","lowRear":"仰拍　155° / −35°","lowDeep":"仰拍　164° / −55°","drift":"斜侧　18°","farTurn":"后侧　−153°","elbow":"折返　138°","elbowDown":"后俯　138° / 16°","elbowUp":"后仰　138° / −12°","lookside":"斜侧　77°","nearBack":"后侧　168°","pastBack":"后侧　−165°","backHigh":"后俯　164° / 23°","backLow":"后仰　173° / −20°","front":"正面　0°","quarter":"斜侧　30°","check":"斜侧　45°","sixty":"斜侧　60°","left":"正侧　90°","reverse120":"后侧　120°","away":"后侧　147°","back":"背面　180°","minus45":"反侧　−45°","other":"反侧　−90°","top":"斜俯　24° / 18°","undertilt":"斜仰　52° / −19°"]
let old="Z1-standard",newer="Z2-standard"
let tags=["art":"原画","Z1-standard":"Z1   原始裁片","Z2-standard":"Z2   重力静置","Z2-gust":"Z2   顺风  ·  0.20 s","Z2-backwind":"Z2   逆风  ·  0.23 s"]
func head(_ w:CGFloat,_ t:String,_ sub:String){
    box(0,0,w,94,frost);box(27,25,5,44,col(0xbca274))
    txt(t,48,46,28,ink,.semibold);txt(sub,w-165,46,19,accent,.medium,true)
}
func row(_ k:String,_ cols:[String],_ yp:CGFloat,_ width:CGFloat,_ height:CGFloat,_ type:String="cloth"){
    for (i,lab) in cols.enumerated(){
        let x=37+(width+24)*CGFloat(i)
        var name=tags[lab]!
        if lab=="art" && k=="quarter"{name+="  ·  近似角度"}
        
        txt(name,x+width/2,yp+29,22,lab.hasPrefix("Z2") ? accent:ink,.semibold,true)
        box(x,yp+53,width,1,divider)
        let rect=CGRect(x:x,y:yp+63,width:width,height:height)
        if i>0{box(x-12,yp+14,1,height+43,divider)}
        if type=="lining"{
            paste(asset("qa/"+lab+"_hem-"+k),rect)
        }else if type=="frontTrim" {
            NSGraphicsContext.saveGraphicsState()
            NSBezierPath(rect:rect).addClip()
            let r=height/196
            imageRect(lab,k,CGRect(x:rect.midX-210*r,y:rect.minY-46*r,width:360*r,height:432*r))
            NSGraphicsContext.restoreGraphicsState()
        }else if type=="full" {
            if lab=="art"{
                let a=anchors[k]!,z=971/a[1],s=height/1024,w=s*z
                let dx=rect.midX-(a[0]+0.5)*w,dy=rect.minY+14.5*(s-w)
                NSGraphicsContext.saveGraphicsState();NSBezierPath(rect:rect).addClip()
                NSBezierPath(rect:CGRect(x:dx+a[3]*w,y:dy,width:(a[4]-a[3])*w,height:1024*w)).addClip()
                paste(paper,CGRect(x:dx,y:dy,width:1536*w,height:1024*w))
                NSGraphicsContext.restoreGraphicsState()
            }else{paste(asset("qa/"+lab+"_full-"+k),rect)}
        }else if type=="pin"{imageRect(lab,k,rect,true)}
        else {
            NSGraphicsContext.saveGraphicsState();NSBezierPath(rect:rect).addClip()
            let scale=height/394
            let offset:CGFloat=k=="front" ? 21 : k=="quarter" ? 18 : k=="back" ? -17:0
            let dx=rect.midX-(180+offset)*scale,dy=rect.minY-28*scale
            imageRect(lab,k,CGRect(x:dx,y:dy,width:360*scale,height:432*scale))
            NSGraphicsContext.restoreGraphicsState()
        }
    }
}
func board(_ file:String,_ title:String,_ type:String,_ keys:[String],_ cols:[[String]],_ w:CGFloat,_ h:CGFloat) {
    let n=CGFloat(cols[0].count)
    let width=n*(w+24)+50, hd:CGFloat=keys.count>1 ? 42:0
    let count=CGFloat(max(keys.count,cols.count))
    let step=hd+76+h
    page(file,Int(width),Int(108+step*count)){
        head(width,title,keys.count>1 ? "S I L V E R     /     Z2" : names[keys[0]]!)
        for j in 0..<Int(count){
            let key=keys.count>1 ? keys[j]:keys[0]
            let top=98+step*CGFloat(j)
            if hd>0{box(37,top+9,242,32,col(0xf0eff8));txt(names[key]!,158,top+25,17,accent,.semibold,true);box(290,top+25,width-333,1,divider)}
            let subs=cols.count>1 ? cols[j] : cols[0]
            row(key,subs,top+hd,w,h,type)
        }
    }
}

let all=[old,newer,"Z2-gust","Z2-backwind"]
for key in views {
    let cols=anchors.keys.contains(key) ? ["art"]+all : all
    board("Compare-"+key,"披风  /  布料模拟","cloth",[key],[cols],481,640)
}
board("Cloth","披风  /  重力下的垂坠","cloth",["front","left","back"],[["art",old,newer]],435,495)
board("Breeze","披风  /  两个方向的风压","cloth",["quarter","back","report"],[all],372,431)


import {mkdirSync,writeFileSync} from 'node:fs'
import {preview} from './server.mjs'
import {chromium} from 'playwright-core'
const out=process.env.OUT??'output/quest3/home/views'
const directory=out.replace(/\/$/,'')
mkdirSync(directory,{recursive:true})
const shots={
 table:{eye:[.358,4.472,.579],focus:[1.038,4.32,1.634],fov:46},
 tea:{eye:[.271,4.418,.469],focus:[2.451,3.98,2.166],fov:61},
 living:{eye:[3.413,4.524,-.818],focus:[.137,4.38,1.983]},
 void:{eye:[.073,4.353,2.116],focus:[1.689,5.51,-.983],fov:72},
 kitchen:{eye:[2.055,4.448,.98],focus:[2.364,4.25,-2.895],fov:64},
 cook:{eye:[.204,4.338,-1.418],focus:[2.933,4.011,-2.955],fov:62},
 seat:{eye:[.045,4.375,1.612],focus:[-2.74,3.92,.01],fov:52},
 bedroom:{eye:[2.776,6.618,-.647],focus:[3.806,5.806,-2.357],fov:71},
 gallery:{eye:[3.223,6.676,-.813],focus:[1.435,4.333,2.267],fov:66},
 up:{eye:[2.981,8.846,-.726],focus:[2.414,8.186,1.836],fov:68},
 entrance:{eye:[2.469,1.488,4.369],focus:[2.137,1.23,-1.08],fov:65},
 door:{eye:[2.214,1.423,1.241],focus:[1.585,1.318,-2.453],fov:63},
 atelier:{eye:[-.226,1.529,-2.247],focus:[-3.134,1.224,.21],fov:67},
 approach:{eye:[3.61,.72,12.872],focus:[0,4.8,0],fov:59},
 street:{eye:[-7.719,1.318,11.473],focus:[0,4.443,0],fov:62},
 steps:{eye:[3.354,4.277,-.798],focus:[1.23,4.293,-.7],fov:79},
 passage:{eye:[2.737,4.422,1.042],focus:[2.949,4.111,-1.862],grey:true,marks:[[2.921,2.94,-.641],[3.448,2.94,-.819]]},
 night:{eye:[.204,4.342,.541],focus:[2.368,4.135,2.274],fov:51,night:1},
 moon:{eye:[1.108,4.228,1.981],focus:[-2.571,4.218,.466],fov:58,night:1},
}
const size=Number(process.env.W??1104)
const server=await preview({dev:true,secure:false,graphics:true})
let browser
try{
 browser=await chromium.launch({channel:'chrome',args:server.args})
 const p=await browser.newPage({viewport:{width:size,height:Math.round(size*9/16)}})
 p.setDefaultTimeout(45000)
 let errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.on('console',e=>{if(e.type()==='error'){console.error(e.text().slice(0,500));errors.push(e.text().slice(0,500))}})
 await p.goto(server.local+'/tests/browser/space.html')
 await p.waitForFunction(()=>typeof window.space==='function')
 const cases=process.env.SHOTS?JSON.parse(process.env.SHOTS):shots
 const report={}
 for(const k of process.argv.length>2?process.argv.slice(2):Object.keys(cases)){
   const args=cases[k]
   const {data,...r}=await p.evaluate(arg=>window.space(arg),args)
   writeFileSync(directory+'/'+k+'.png',Buffer.from(data,'base64'))
   report[k]={...args,...r}
   console.log(k,r.calls,r.triangles)
 }
 if(errors.length)throw Error(errors.join(' | '))
 writeFileSync(directory+'/camera.json',JSON.stringify({engine:'Three.js + project shaders, desktop Chromium, scripted views',shots:report},null,2)+'\n')
} finally {await browser?.close();await server.close()}

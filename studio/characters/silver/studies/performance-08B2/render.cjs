const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),root=path.resolve(process.env.SILVER_ATELIER||path.join(__dirname,'../../atelier-QV'))+path.sep;
if(!fs.existsSync(root+'bench.html'))throw Error('Set SILVER_ATELIER to the atelier-QV directory');
(async()=>{
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=metal','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});try{

let p=await b.newPage();p.on('pageerror',console.error);p.on('console',m=>{if(m.type()==='error')console.error(m.text())});
const server=require('http').createServer((r,res)=>{let u=new URL(r.url,'http://localhost/'),n=path.resolve(root,'.'+u.pathname);
if(!n.startsWith(root))return res.writeHead(404).end()
if(n.endsWith('/test.glb'))n='../../outputs/Silver-DRESS-Z7-F08B2.glb';
if(!fs.existsSync(n))return res.writeHead(404).end()
if(n.endsWith('bench.html')){
let txt=fs.readFileSync(n,'utf8').replace('window.shot=',fs.readFileSync('play.js','utf8').replace('toDataURL()',"toDataURL('image/webp',.976)")+'\nwindow.shot=');
return res.writeHead(200,{'Content-Type':'text/html'}).end(txt.replace("const model=(await new GLTFLoader().loadAsync(file+'.glb')).scene;","const gltf=await new GLTFLoader().loadAsync(file+'.glb');const model=gltf.scene;"))}
res.writeHead(200,{'Content-Type':n.endsWith('.js')?'text/javascript':'application/octet-stream','Content-Length':fs.statSync(n).size});fs.createReadStream(n).pipe(res)});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
await p.goto('http://127.0.0.1:'+server.address().port+'/bench.html?file=test');await p.waitForFunction(()=>window.shot,null,{timeout:60000});server.close();
console.log(await p.evaluate(()=>{let gl=document.querySelector('canvas').getContext('webgl2');return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}));
const scenes=JSON.parse(fs.readFileSync('score.json'))
const sample=process.argv[2]==='sample'
for(let [j,c] of scenes.slice(0,4).entries()){
 let target=sample?[[32,90,147,219,295,375],[24,76,135,187],[33,126,182,258],[38,69,156,182]][j]:Array.from(c.states.keys())
 for(let a of [0]){
 let folder='frames/'+c.name+a;fs.mkdirSync(folder,{recursive:true})
 for(let i of target){
 let f=folder+'/'+String(i).padStart(4,'0')+'.jpg'
 let data=await p.evaluate(([j,i,a])=>window.sample(j,i,a),[j,i,a])
 fs.writeFileSync(f,Buffer.from(data,'base64'))
 }
 console.log(folder,target.length)
 }
}
await p.close();

}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)})

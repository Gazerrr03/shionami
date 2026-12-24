import {writeFileSync} from 'node:fs'
import {modes} from '../relationship-08C/relationship.mjs'
import {messages} from './persona.mjs'
const profiles=Object.entries(modes).map(([mode,{name,note}])=>({
  id:mode,name,note,
  system:messages({mode,art:'original',notes:[],recent:[],user:'你在画室画什么？'})[0].content
}))
writeFileSync(process.argv[2],JSON.stringify({
  resident:'silver',version:'09C',scene:'雪山画室',defaultMode:'guardian',profiles,
  usage:'一次选择一个 system，按 resident 与 id 分开保存对话。手动切换，不从对话推断。回复开头的方括号标记仅用于表演。'
},null,2)+'\n')

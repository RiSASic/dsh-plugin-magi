/* Native Plugin Manager contributions only: no configuration authority, mutations or alternate switches. */
window.__ModuleLoader__.load({id:'dsh-plugin-magi-suite',factory(require){
 const React=require('react'),h=React.createElement
 const parts=[['core','magi-core'],['bridge','magi-agent-bridge'],['synthesis','magi-synthesis'],['code','magi-code-review'],['ui','magi-ui'],['suite','magi-suite']]
 const packageOf=id=>'dsh-plugin-'+id
 const dictionaries={
  zh:{suiteActive:'组合运行中',suiteEntry:'主入口',suiteHelp:'组合管理负责组件装载、依赖、版本兼容及统一安装管理。',heading:'组件装载说明',suite:'组合管理',managed:'已随 MAGI 运行',standalone:'独立启用',both:'已随 MAGI 运行；独立入口亦开启',stopped:'未运行',waiting:'等待依赖或装载',failed:'装载失败',unknown:'状态暂不可读',duplicate:'检测到重复实例，请只保留一个装载入口',legacy:'旧版回滚包',legacyHelp:'保留旧版安装包供回滚使用。此入口与 MAGI 3.4 界面不同；停用不会删除历史。',help:'外层开关仅选择独立 Bundle，不代表组件的实际运行状态。使用 MAGI 时，请用 MAGI 详情中的原生组件开关启停；无需再开启外层独立入口。',limit:'DSH 当前按独立安装的 Bundle 列出卡片，不能自动折叠依赖。这里只解释状态，不另设开关。磁盘包更新或回滚须按宿主提示重启。',coreHelp:'停用三贤人核心后，依赖它的组件将等待服务；恢复核心后再检查运行状态。',refresh:'刷新状态',runtime:'实际状态',entry:'独立入口',on:'开启',off:'关闭',loaded:'组件',core:'三贤人核心',bridge:'Agent 联动',synthesis:'第四综合器',code:'代码审查',ui:'MAGI 界面',version:'版本',reason:'装载入口',notInstalled:'未安装或不可见',dependency:'等待核心服务',error:'无法读取宿主状态；不能确认是否运行。'},
  en:{suiteActive:'Suite running',suiteEntry:'Main entry',suiteHelp:'Suite Management handles component loading, dependencies, version compatibility and unified installation.',heading:'Component loading',suite:'Suite Management',managed:'Running with MAGI',standalone:'Standalone enabled',both:'Running with MAGI; standalone also selected',stopped:'Not running',waiting:'Waiting for dependencies or loading',failed:'Loading failed',unknown:'State unavailable',duplicate:'Duplicate instances detected; keep one loading entry',legacy:'Legacy rollback package',legacyHelp:'The old installation is retained for rollback. This is separate from the MAGI 3.4 interface; disabling it does not delete history.',help:'The outer switch selects a standalone Bundle; it is not the component runtime state. With MAGI, use the native component switches in MAGI details, without enabling each standalone entry.',limit:'DSH lists independently installed Bundles as separate cards and cannot collapse dependencies. This section explains state without adding switches. Restart for disk updates or rollbacks when the Host requires it.',coreHelp:'When Triad Core is disabled, dependent components wait for its service. Check runtime state after restoring Core.',refresh:'Refresh state',runtime:'Runtime state',entry:'Standalone entry',on:'On',off:'Off',loaded:'Component',core:'Triad Core',bridge:'Agent Bridge',synthesis:'Fourth-model Synthesis',code:'Code Review',ui:'MAGI Interface',version:'Version',reason:'Loading entry',notInstalled:'Not installed or not visible',dependency:'Waiting for Core service',error:'Cannot read Host state; runtime availability is unconfirmed.'},
  ja:{suiteActive:'構成を実行中',suiteEntry:'メイン入口',suiteHelp:'構成管理はコンポーネントの読み込み、依存関係、互換性、統一インストールを管理します。',heading:'コンポーネントの読み込み',suite:'構成管理',managed:'MAGI と共に実行中',standalone:'単独で有効',both:'MAGI と共に実行中・単独入口もオン',stopped:'停止中',waiting:'依存関係または読み込みを待機',failed:'読み込み失敗',unknown:'状態を取得できません',duplicate:'重複インスタンスを検出。読み込み入口を1つにしてください',legacy:'旧版ロールバック用パッケージ',legacyHelp:'旧版のインストールはロールバック用に保持しています。MAGI 3.4 の画面とは別です。無効にしても履歴は削除されません。',help:'外側のスイッチは単独 Bundle の選択であり、実行状態ではありません。MAGI 利用時は MAGI 詳細の標準コンポーネント一覧で切り替え、各単独入口をオンにする必要はありません。',limit:'DSH は単独インストールされた Bundle を別カードに表示し、依存を自動でまとめられません。ここは状態の説明だけで、スイッチは追加しません。ファイル更新・ロールバック時は宿主の案内に従って再起動してください。',coreHelp:'三賢人コアを無効にすると、依存コンポーネントはサービスを待機します。コア復帰後に実行状態を確認してください。',refresh:'状態を更新',runtime:'実行状態',entry:'単独入口',on:'オン',off:'オフ',loaded:'コンポーネント',core:'三賢人コア',bridge:'Agent 連携',synthesis:'第4モデル統合器',code:'コード審査',ui:'MAGI 画面',version:'バージョン',reason:'読み込み入口',notInstalled:'未インストールまたは非表示',dependency:'コアサービスを待機中',error:'宿主の状態を取得できず、実行中か確認できません。'}
 }
 /** Use fresh Host inventory, never bundle-selection booleans as proof of execution. */
 function projectState(bundles,plugins){
  const suite=bundles.find(p=>p.name==='dsh-plugin-magi-suite')
  return parts.map(([key,id])=>{
   const pkg=bundles.find(p=>p.name===packageOf(id)),instances=plugins.filter(p=>p.moduleName===packageOf(id)),active=instances.filter(p=>p.enabled&&p.fiberPhase==='active')
   const suiteRow=suite?.rows?.find(r=>r.rowId===id&&r.moduleName===packageOf(id))
   const managed=!!(suite?.enabled&&active.some(p=>p.entryId===suiteRow?.entryId))
   const independent=!!pkg?.enabled
   let status=active.length>1?'duplicate':active.length?(id==='magi-suite'?'suiteActive':managed?(independent?'both':'managed'):'standalone'):instances.some(p=>p.enabled&&p.fiberPhase==='failed')?'failed':instances.some(p=>p.enabled)?'waiting':'stopped'
   return {key,id,package:packageOf(id),version:pkg?.version,independent,managed,status,activeInstances:active.length,instances:instances.map(p=>({entryId:p.entryId,enabled:p.enabled,phase:p.fiberPhase}))}
  })
 }
 let context
 function language(){const active=context.locale.getSnapshot().active;return /^ja/i.test(active)?'ja':/^zh/i.test(active)?'zh':'en'}
 function useFacts(){
  const [facts,setFacts]=React.useState(null),[error,setError]=React.useState(false),[lang,setLang]=React.useState(language)
  const refresh=React.useRef(()=>{})
  React.useEffect(()=>{
   let live=true,busy=false
   const read=async()=>{if(busy)return;busy=true;try{const responses=await Promise.all([context.remote.pluginManager.listBundles(),context.remote.pluginManager.listPlugins()]);if(responses.some(r=>!r.ok))throw Error('INVENTORY_UNAVAILABLE');const [bundles,plugins]=responses.map(r=>r.value);if(live){setFacts({bundles,plugins,rows:projectState(bundles,plugins)});setError(false)}}catch(_){if(live){setFacts(null);setError(true)}}finally{busy=false}}
   refresh.current=read;read();const timer=setInterval(read,2000),off=context.locale.subscribe(()=>setLang(language()))
   return()=>{live=false;clearInterval(timer);off();refresh.current=()=>{}}
  },[])
  return {facts,error,t:dictionaries[lang],refresh:()=>refresh.current()}
 }
 function selected(subject){return subject?.kind==='bundle'?subject.pkg.name:subject?.kind==='row'?subject.row.moduleName:undefined}
 function relevant(name){return name==='dsh-plugin-magi'||parts.some(([,id])=>name===packageOf(id))}
 function Facts({subject}){
  const name=selected(subject);return relevant(name)?h(FactsBody,{name}):null
 }
 function FactsBody({name}){
  const {facts,error,t,refresh}=useFacts(),legacy=name==='dsh-plugin-magi',rows=name==='dsh-plugin-magi-suite'?facts?.rows:facts?.rows.filter(r=>r.package===name)
  return h('section',{'data-magi-component-explanation':name,'aria-live':'polite',style:{fontSize:13,lineHeight:1.6}},
   h('h4',null,t.heading),h('p',null,legacy?t.legacyHelp:t.help),h('p',null,t.limit),name==='dsh-plugin-magi-suite'&&h('p',null,t.suiteHelp),!legacy&&h('p',null,t.coreHelp),
   h('button',{type:'button',onClick:refresh,style:{border:'1px solid var(--dsw-alias-border-l2)',borderRadius:6,padding:'6px 12px',background:'transparent',color:'inherit',cursor:'pointer'}},t.refresh),
   error?h('p',{role:'status'},t.error):!facts?h('p',{role:'status'},t.unknown):legacy?h('p',{'data-magi-legacy-state':true},t.legacy+' · '+(facts.plugins.some(p=>p.moduleName===name&&p.enabled&&p.fiberPhase==='active')?t.standalone:t.stopped)):
   h('table',{style:{width:'100%',textAlign:'left',marginTop:12}},h('thead',null,h('tr',null,h('th',null,t.loaded),h('th',null,t.runtime),h('th',null,t.entry))),h('tbody',null,...rows.map(r=>h('tr',{key:r.id,'data-magi-component':r.id,'data-runtime':r.status,'data-active-instances':r.activeInstances},h('td',null,h('strong',null,t[r.key]),h('br'),h('code',null,r.id),r.version&&h('small',null,' · '+r.version)),h('td',null,t[r.status]),h('td',null,(r.id==='magi-suite'?t.suiteEntry+' · ':'')+t[r.independent?'on':'off'])))))
  )
 }
 function Badge({subject}){const name=selected(subject);return relevant(name)?h(BadgeBody,{name}):null}
 function BadgeBody({name}){const {facts,t}=useFacts();const row=facts?.rows.find(r=>r.package===name);return h('span',{'data-magi-management-badge':true,style:{fontSize:12}},name==='dsh-plugin-magi'?t.legacy:row?t[row.status]:t.unknown)}
 function apply(ctx){
  context=ctx
  for(const [name,Component]of [['plugins.bundle.config',Facts],['plugins.detail.section',Facts],['plugins.detail.badge',Badge]]){
   // Bundle config receives no subject; only Suite owns this early explanation before its native rows.
   if(name==='plugins.bundle.config')ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,key:'dsh-plugin-magi-suite'},()=>h(Facts,{subject:{kind:'bundle',pkg:{name:'dsh-plugin-magi-suite'}}}))))
   else ctx.effect(()=>ctx.slots.inject(name,()=>ctx.slots.register({name,id:'magi-component-state',order:10},props=>name==='plugins.detail.section'&&selected(props.subject)==='dsh-plugin-magi-suite'?null:h(Component,props))))
  }
 }
 return {inject:['slots','locale','remote','remote.pluginManager'],apply,projectState}
}})

"use strict";var __tinkRare=(()=>{var Ke=Object.defineProperty;var Rn=Object.getOwnPropertyDescriptor;var Pn=Object.getOwnPropertyNames;var Nn=Object.prototype.hasOwnProperty;var _n=(e,t)=>{for(var o in t)Ke(e,o,{get:t[o],enumerable:!0})},On=(e,t,o,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let r of Pn(t))!Nn.call(e,r)&&r!==o&&Ke(e,r,{get:()=>t[r],enumerable:!(n=Rn(t,r))||n.enumerable});return e};var Dn=e=>On(Ke({},"__esModule",{value:!0}),e);var ar={};_n(ar,{BLUEPRINTS_STORAGE_KEY:()=>Le,STARTER_BLUEPRINTS:()=>kt,VoiceNoteRecorder:()=>He,backdropRow:()=>ht,blueprintBounds:()=>Ue,buildPresentationItems:()=>qe,cardPresentTitle:()=>se,computeAudioWaveform:()=>it,deleteUserBlueprint:()=>Et,downloadBlueprintJson:()=>Ve,drawStyle:()=>er,extractBlueprintFromSelection:()=>We,extractOfficePagesFromZip:()=>Yt,findOpenBlueprintSpot:()=>It,formatPresentationMarkdown:()=>At,handleDroppedBlueprintText:()=>Sn,hydrateAppleNote:()=>rr,instantiateBlueprint:()=>vt,loadSavedBlueprints:()=>he,openAppleNotes:()=>ir,openBlueprintsSheet:()=>In,openKeys:()=>or,openPresentMode:()=>Mn,openSaveBlueprintDialog:()=>$t,parseBlueprintJson:()=>ge,pickThought:()=>sn,presentKindPill:()=>Mt,receiptPop:()=>xn,recordLocalVideo:()=>sr,retinkWall:()=>an,sanitizeBlueprintCardText:()=>Te,saveUserBlueprint:()=>Me,scopePop:()=>bn,sketchBar:()=>tr,slugifyBlueprintFilename:()=>ze,stampBlueprint:()=>je,stampPop:()=>hn,thoughtMenu:()=>cn});var Hn=[{name:"data",aliases:["records","types"],kind:"data",primary:!0,summary:"Holds a table other Tinks can use",hint:"Holds a table. Paste rows, or point at a file.",skeleton:`/data
| item | qty |
| --- | --- |
| | |`,example:"/data  | item | qty |"},{name:"table",aliases:["csv","sheet"],kind:"data",primary:!0,summary:"CSV or spreadsheet rows as a live table",hint:"Holds a CSV or table ready to wire into /compute.",skeleton:`/table
item,qty
|`,example:"/table  item,qty"},{name:"compute",aliases:[],kind:"compute",primary:!0,needsInput:!0,summary:"Filters, sorts and adds up a table",hint:"Works on a table. Needs a data Tink wired in.",skeleton:"/compute |",example:"/compute filter qty > 2 | sum qty"},{name:"?",aliases:["if"],kind:"condition",primary:!0,needsInput:!0,summary:"A yes or no that picks a path",hint:"Answers yes or no, then follows the yes or no wire.",skeleton:"? |",example:"? count > 0"},{name:"every",aliases:["trigger","cron"],kind:"trigger",primary:!0,summary:"Fires wired Tinks on a schedule",hint:"Fires wired Tinks on a timer (/every 15m or /cron 0 9 * * 1-5).",skeleton:"/every |15m",example:"/every 15m"},{name:"ask",aliases:[],kind:"ask",primary:!0,summary:"Asks you, and waits for the answer",hint:"Stops and asks you. List choices as 1. 2. 3., or leave them out to type an answer.",skeleton:"/ask |",example:"/ask Ship it?  1. Yes  2. No"},{name:"ai",aliases:["agent"],kind:"agent",primary:!0,summary:"Asks an AI; can read & build on the thought",hint:"Asks your default AI (can also add Tinks, Boxes, Wires & images to the thought).",skeleton:"/ai |",example:"/ai Summarise this box"},{name:"chat",aliases:[],kind:"chat",primary:!0,summary:"A back-and-forth with an AI",hint:"A running conversation with an AI.",skeleton:"/chat |",example:"/chat Pricing ideas"},{name:"sh",aliases:["term"],kind:"shell",primary:!0,summary:"Runs a command on your computer",hint:"Runs a shell command on this computer when you save it, and again when you press Run.",skeleton:"/sh |",example:"/sh git status"},{name:"portal",aliases:["board","field","doorway"],kind:"rich",primary:!0,summary:"A door to another thought",hint:"Opens a portal to another thought (leave blank to pick one).",skeleton:"/portal |",example:"/portal ideas"},{name:"notes",aliases:["applenotes","applenote","anote"],kind:"rich",primary:!0,summary:"Apple Note \u2014 sync from Notes, paste iCloud link, or write",hint:"Save blank to pick from macOS Apple Notes, paste an icloud.com/notes link, or write a note.",skeleton:"/notes |",example:"/notes  (Save to browse Apple Notes)"},{name:"voice",aliases:["audio","mic","record"],kind:"rich",primary:!0,summary:"Record a voice note or attach audio",hint:"Save to record a voice note with waveform & transcript, or paste an audio link.",skeleton:"/voice |",example:"/voice  (Save to record)"},{name:"video",aliases:["cam","camera"],kind:"rich",primary:!0,summary:"Record a video or attach video",hint:"Save to record a video from your camera, or paste a video link.",skeleton:"/video |",example:"/video  (Save to record)"},{name:"sketch",aliases:["draw","whiteboard"],kind:"rich",primary:!0,summary:"Draw freehand ink on the thought",hint:"Save to start drawing freehand ink on the thought (or press D, or Create \u2192 Sketch).",skeleton:"/sketch|",example:"/sketch  (or press D to draw)"},{name:"3d",aliases:["glb","model","tink3d"],kind:"rich",primary:!0,summary:"Spinning 3D Tink or .glb model",hint:"Save to drop spinning 3D Tink, or type /glb to pick a .glb 3D model file.",skeleton:"/3d |",example:"/3d  (or /glb to upload)"},{name:"cite",aliases:["paper","arxiv","doi","pubmed"],kind:"rich",primary:!0,summary:"Paper card from DOI, arXiv or PubMed",hint:"Enter an arXiv ID, DOI, PubMed ID or paper link for authors, abstract & BibTeX.",skeleton:"/cite |",example:"/cite arxiv:1706.03762"},{name:"pdf",aliases:["quote"],kind:"rich",primary:!0,summary:"Inline PDF viewer with pull-out quotes",hint:"Save to pick a PDF file (with Highlight & Quote), or paste a PDF link.",skeleton:"/pdf |",example:"/pdf  (pick PDF or paste link)"},{name:"code",aliases:["snippet","github","gh"],kind:"rich",primary:!0,summary:"Syntax-highlighted code or GitHub card",hint:"Write syntax-highlighted code, or enter owner/repo or a GitHub PR/issue/file link.",skeleton:`/code ts
|`,example:"/code ts  or  /github owner/repo"},{name:"math",aliases:["latex","eq"],kind:"rich",primary:!0,summary:"LaTeX math equation rendered inline",hint:"Renders LaTeX math natively (write an equation after /math or inside $$ ... $$).",skeleton:"/math |",example:"/math e^{i\\pi} + 1 = 0"},{name:"map",aliases:["location","place","geo"],kind:"rich",primary:!0,summary:"Street map from coordinates or map link",hint:"Enter lat, lon (Label), a city/place, or a Google, Apple or OpenStreetMap link.",skeleton:"/map |",example:"/map 38.7223, -9.1393 (Lisbon)"},{name:"social",aliases:["post","tweet","bsky","reddit"],kind:"rich",primary:!0,summary:"Native X, Bluesky, Reddit, TikTok or IG post",hint:"Paste an X, Bluesky, Reddit, TikTok or Instagram link to render a post Tink.",skeleton:"/social |",example:"/social bsky.app/profile/..."},{name:"music",aliases:["podcast","spotify","soundcloud"],kind:"rich",primary:!0,summary:"Inline Spotify, SoundCloud or Podcast player",hint:"Paste a Spotify, SoundCloud or Apple Podcasts link to play inline.",skeleton:"/music |",example:"/music open.spotify.com/track/..."},{name:"slides",aliases:["deck","pptx","docx"],kind:"rich",primary:!0,summary:"Slide or doc strip (.pptx, .key, .docx, Docs)",hint:"Save to pick a .pptx, .key, .docx or .pages file, or paste a Google Docs/Slides link.",skeleton:"/slides |",example:"/slides  (pick deck or Docs link)"},{name:"web",aliases:["article","link"],kind:"rich",primary:!0,summary:"Web link card with AI-readable article text",hint:"Paste a web address to unfurl it and save the article's readable text for AI Tinks.",skeleton:"/web |",example:"/web en.wikipedia.org/wiki/..."},{name:"browser",aliases:["preview","site","iframe"],kind:"rich",primary:!0,summary:"Live web page or localhost preview",hint:"Enter any web address or localhost:PORT to preview and interact right on the thought.",skeleton:"/browser |",example:"/browser localhost:3000"},{name:"button",aliases:["btn"],kind:"rich",primary:!0,summary:"A button that opens a link or a Tink",hint:"The label after /button; on the next line a web address, [[tink:id]] or [[field:name]].",skeleton:`/button |
https://`,example:"/button Sign up  https://\u2026"},{name:"claude",aliases:["claude-code"],kind:"agent",summary:"Asks Claude Code",hint:"Asks Claude Code.",skeleton:"/claude |",example:"/claude Review this plan"},{name:"codex",aliases:["openai-codex"],kind:"agent",summary:"Asks Codex",hint:"Asks Codex.",skeleton:"/codex |",example:"/codex Write the tests"},{name:"agy",aliases:["antigravity"],kind:"agent",summary:"Asks Antigravity",hint:"Asks Antigravity.",skeleton:"/agy |",example:"/agy Draft the page"},{name:"gemini",aliases:["gemini-cli"],kind:"agent",summary:"Asks Gemini CLI",hint:"Asks Gemini CLI.",skeleton:"/gemini |",example:"/gemini Brainstorm options"}],ce=new Map;for(let e of Hn){ce.set(e.name,e);for(let t of e.aliases)ce.set(t,e)}function Pe(e){let t=ce.get(e.toLowerCase());return!t||t.kind!=="agent"?null:t.name==="claude"||t.name==="codex"||t.name==="agy"||t.name==="gemini"?t.name:null}function oe(e){let t=e.trimStart();if(/^\?(\s|$)/.test(t))return{word:"?",command:ce.get("?"),suggestion:null};let o=t.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*|3[dD](?=\s|$))/);if(!o)return null;let n=o[1].toLowerCase(),r=ce.get(n)??null;return{word:n,command:r,suggestion:r?null:Fn(n)}}function Fn(e){let t=null,o=3;for(let n of ce.keys()){if(n==="?")continue;let r=Wn(e,n);r<o&&(o=r,t=n)}return t}function Wn(e,t){if(Math.abs(e.length-t.length)>2)return 3;let o=Array.from({length:t.length+1},(n,r)=>r);for(let n=1;n<=e.length;n++){let r=[n];for(let i=1;i<=t.length;i++)r[i]=Math.min(o[i]+1,r[i-1]+1,o[i-1]+(e[n-1]===t[i-1]?0:1));o=r}return o[t.length]}function Xe(e){let t=e.trim();if(!t)return null;let o=t.match(/^(\d+)$/);if(o){let c=Number(o[1]);return Number.isFinite(c)&&c>0?c:null}let n=t.match(/^(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/i);if(!n)return null;let r=Number(n[1]),i=n[2].toLowerCase(),s=i==="ms"?1:i.startsWith("s")?1e3:i.startsWith("m")?6e4:i.startsWith("h")?36e5:864e5,a=Math.round(r*s);return Number.isFinite(a)&&a>0?a:null}function Nt(e){let t=e.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);if(!t)return null;let o=Number(t[1]),n=t[2]!==void 0?Number(t[2]):0,r=t[3]?.toLowerCase();if(n<0||n>59)return null;if(r){if(o<1||o>12)return null;r==="pm"&&o!==12&&(o+=12),r==="am"&&o===12&&(o=0)}else if(o<0||o>23)return null;return{hour:o,minute:n}}function _t(e,t){return`${String(e).padStart(2,"0")}:${String(t).padStart(2,"0")}`}function we(e,t,o){let n=new Set;for(let r of e.split(",")){let i=r.trim();if(!i)return null;let[s,a]=i.split("/"),c=a!==void 0?Number(a):1;if(!Number.isInteger(c)||c<1)return null;let h=t,g=o;if(s!=="*")if(s.includes("-")){let[f,d]=s.split("-").map(Number);if(!Number.isInteger(f)||!Number.isInteger(d)||f<t||d>o||f>d)return null;h=f,g=d}else{let f=Number(s);if(!Number.isInteger(f)||f<t||f>o)return null;h=f,g=a!==void 0?o:f}for(let f=h;f<=g;f+=c)n.add(f)}return n.size>0?n:null}function zn(e){let t=e.trim().split(/\s+/);if(t.length!==5)return null;let o=we(t[0],0,59),n=we(t[1],0,23),r=we(t[2],1,31),i=we(t[3],1,12),s=we(t[4],0,7);if(!o||!n||!r||!i||!s)return null;let a=new Set;for(let c of s)a.add(c===7?0:c);return{min:o,hour:n,dom:r,month:i,dow:a}}function Ot(e){let t=e.trim(),o=t.match(/^\/(every|trigger|cron)(?:\s+([\s\S]*))?$/i),n=o?.[1]?.toLowerCase()??"every",r=(o?.[2]??"").trim(),i=!1;if(r=r.replace(/\[([^\]]+)\]/g,(d,u)=>(/\bpaused\b/i.test(u)&&(i=!0)," ")).replace(/\s+/g," ").trim(),!r)return{raw:t,kind:"interval",paused:i,label:"Every (unset)",error:"Add a schedule, e.g. /every 15m, /every day at 09:00, or /cron 0 9 * * 1-5."};let s=r.replace(/^cron\s+/i,"").trim();if(n==="cron"||s.split(/\s+/).length===5&&/^[\d*,/-]+$/.test(s.split(/\s+/)[0]))return zn(s)?{raw:t,kind:"cron",cronExpr:s,paused:i,label:`Cron ${s}`}:{raw:t,kind:"cron",paused:i,label:`Cron ${s}`,error:`Invalid 5-field cron expression: "${s}".`};let a=r.match(/^(?:every\s+)?(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)\b/i);if(a){let d=Number(a[1]),u=a[2].toLowerCase(),b=u.startsWith("s")?1e3:u.startsWith("m")?6e4:u.startsWith("h")?36e5:864e5,m=d*b;if(!Number.isFinite(m)||m<3e4)return{raw:t,kind:"interval",paused:i,label:`Every ${r}`,error:"Minimum interval is 30 seconds (e.g. /every 30s or /every 15m)."};let p=u.startsWith("s")?"s":u.startsWith("m")?"m":u.startsWith("h")?"h":"d";return{raw:t,kind:"interval",intervalMs:m,paused:i,label:`Every ${d}${p}`}}let c=r.match(/^(?:every\s+)?(?:day|daily)(?:\s+at)?\s+(\S+(?:\s*[ap]m)?)$/i);if(c){let d=Nt(c[1]);return d?{raw:t,kind:"daily",hour:d.hour,minute:d.minute,paused:i,label:`Daily at ${_t(d.hour,d.minute)}`}:{raw:t,kind:"daily",paused:i,label:`Every ${r}`,error:`Could not read time "${c[1]}". Try 09:00 or 9am.`}}let h={sun:0,sunday:0,mon:1,monday:1,tue:2,tues:2,tuesday:2,wed:3,wednesday:3,thu:4,thur:4,thurs:4,thursday:4,fri:5,friday:5,sat:6,saturday:6,weekday:-1,weekdays:-1},g=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],f=r.match(/^(?:every\s+)?([a-z]+)(?:\s+at)?\s+(\S+(?:\s*[ap]m)?)$/i);if(f&&f[1].toLowerCase()in h){let d=f[1].toLowerCase(),u=h[d],b=Nt(f[2]);if(!b)return{raw:t,kind:"weekly",paused:i,label:`Every ${r}`,error:`Could not read time "${f[2]}". Try 09:00 or 9am.`};let m=u===-1?"Weekdays":g[u];return{raw:t,kind:"weekly",weekday:u,hour:b.hour,minute:b.minute,paused:i,label:`${m} at ${_t(b.hour,b.minute)}`}}return{raw:t,kind:"interval",paused:i,label:`Every ${r}`,error:`Unrecognized schedule "${r}". Try /every 15m, /every day at 09:00, /every mon at 08:30, or /cron 0 9 * * 1-5.`}}var Un=new Set(["claude","claude-code","agy","antigravity","codex","openai-codex","gemini","gemini-cli"]);function Vn(e){if(!e)return null;let t=e.toLowerCase().trim();return Un.has(t)?t:null}var jn=/^\/([a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/,Gn=/[\r\u2028\u2029]/;function Ze(e,t,o){let n=e.replace(/[\r\u2028\u2029]/g," ").match(t);if(!n||n[0]===e)return n;let r=n.length-1,i=n[r]&&e.slice(-n[r].length);if(i&&Gn.test(i))return null;for(let s=1;s<r;s++)n[s]!==void 0&&(o+=(n[s]=e.substr(o,n[s].length)).length);return i&&(n[r]=i),n[0]=e,n}function Dt(e){let t=e.match(/\*\*([^*]+)\*\*/);if(t?.[1])return t[1].trim().slice(0,60);let o=e.replace(/^#+\s*/,"").replace(/\s+/g," ").trim();return o.length<=60?o:`${o.slice(0,57)}...`}function _e(e){let t={},o=/[\s,[]([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))/g,n;for(;(n=o.exec(e))!==null;){let s=n[1].toLowerCase(),a=(n[2]??n[3]??n[4]??"").trim(),c=n[4]!==void 0?a.replace(/,+$/,""):a;s&&c&&(t[s]=c)}if(!t.sees){for(let s of e.replace(o," ").toLowerCase().split(/[\s,\[\]]+/))if(s==="all"||s==="field"?t.sees="field":(s==="box"||s==="wired"||s==="none")&&(t.sees=s),t.sees)break}let r={rawAttrs:t};t.harness&&(r.harness=t.harness.toLowerCase()),t.model&&(r.model=t.model),t.effort&&(r.effort=t.effort.toLowerCase()),t.session==="resume"||t.session==="fresh"?r.sessionMode=t.session:(t.sessionmode==="resume"||t.sessionmode==="fresh")&&(r.sessionMode=t.sessionmode);let i=t.cwd||t.dir||t.repo;return i&&(r.cwd=i),(t.mode==="plan"||t.mode==="accept-edits"||t.mode==="auto")&&(r.mode=t.mode),r}var qn=new Set(["after","when","timeout","retries","ttl","parent","tags"]);function Ye(e){let t={};if(e.after){let o=e.after.split(",").map(n=>n.trim()).filter(n=>/^[A-Za-z0-9_.:-]{1,80}$/.test(n));o.length>0&&(t.after=[...new Set(o)])}if(e.when&&(t.when=e.when.trim()),e.timeout){let o=Xe(e.timeout);o!==null&&(t.timeoutMs=Math.min(o,36e5))}if(e.retries!==void 0){let o=Number(e.retries);Number.isInteger(o)&&o>=0&&(t.retries=Math.min(o,5))}if(e.ttl){let o=Xe(e.ttl);o!==null&&(t.ttlMs=o)}if(e.parent&&/^[A-Za-z0-9_.:-]{1,80}$/.test(e.parent.trim())&&(t.parentId=e.parent.trim()),e.tags){let o=e.tags.split(",").map(n=>n.trim()).filter(Boolean);o.length>0&&(t.tags=[...new Set(o)])}return Object.keys(t).length>0?t:void 0}function Ne(e){let t=_e(e);return Ye(t.rawAttrs??{})}function Ht(e){let t=_e(e);return Object.keys(t.rawAttrs??{}).some(o=>qn.has(o))}function Kn(e){return e.split(/\r?\n---\r?\n/).map((o,n)=>{let r=o.trim();return n===0?r:r.replace(/^>\s*/,"").trim()})}var Ft=65536,Xn=16384,Zn=new Map,Yn=64,Jn=new Map;function Je(e){let t=e.length>Xn,o=t?Jn:Zn,n=o.get(e);if(n!==void 0)return n;let r=no(e);if(t)o.size>=Yn&&o.delete(o.keys().next().value);else if(o.size>=Ft){let i=Ft>>1;for(let s of o.keys())if(o.delete(s),--i<=0)break}return o.set(e,r),r}function Qn(e){let t=[],o=-1,n=e.indexOf("[[");for(;n!==-1&&(o<n+2&&(o=e.indexOf("]",n+2)),o!==-1);)o>n+2&&e.charCodeAt(o+1)===93?(t.push(e.slice(n+2,o)),n=e.indexOf("[[",o+2)):n=e.indexOf("[[",n+1);return t}var Wt=e=>e===10||e===13||e===8232||e===8233;function eo(e){let t=-1;for(let o=e.indexOf("\u2234");o!==-1;o=e.indexOf("\u2234",o+1)){if(t<o+1&&(t=e.indexOf(":",o+1)),t===-1)return null;if(t>o+1&&e.charCodeAt(t+1)===58){let n=t+2;for(;n<e.length&&!Wt(e.charCodeAt(n));)n++;if(n>t+2){let r=o+1;for(;r<t-1&&/\s/.test(e[r]);)r++;return[e.slice(r,t),e.slice(t+2,n)]}}}return null}function to(e){let t=-1;for(let o=e.indexOf("[");o!==-1;o=e.indexOf("[",o+1)){if(t<o+1&&(t=e.indexOf("]",o+1)),t===-1)return null;if(t>o+1)return e.slice(o,t+1)}return null}function no(e){let t=e.trim(),o=e.includes(`
`),n=t.indexOf(`
`),r=(n===-1?t:t.slice(0,n)).trim(),i=n===-1?"":t.slice(n+1).trim(),s=[];if(e.includes("[")){let C=o?e.split(/\r?\n/):[e];for(let L=0;L<C.length;L++){let B=C[L];if(!B.includes("["))continue;let F=B.trimStart(),H=F.match(/^[-*]?\s*\[([ xX])\]/);if(H){let N=F.slice(H[0].length),G=N.length;for(;G--&&!Wt(N.charCodeAt(G)););G<N.length-1&&!N.slice(0,G+1).trim()&&s.push({checked:H[1].toLowerCase()==="x",text:N.trim(),lineIndex:L})}}}let a=[];if(e.includes("[[")){let C=new Set;for(let L of Qn(e)){let B=L.trim();B&&!C.has(B)&&(C.add(B),a.push(B))}}let c=[];if(e.includes("@")){let C=new Set,L=/(?:^|[\s(])@([a-zA-Z][a-zA-Z0-9_-]*)/g,B;for(;(B=L.exec(e))!==null;){let F=B[1];C.has(F)||(C.add(F),c.push(F))}}let h=[];if(e.includes("://")&&!/^\s*\/(?:button|btn)(?:\s|$)/i.test(e)){let C=new Set,L=/https?:\/\/[^\s)\]>]+/gi,B;for(;(B=L.exec(e))!==null;){let F=B[0],H=F.length;for(;H&&".,;:!?".includes(F[H-1]);)H--;let N=F.slice(0,H);N&&!C.has(N)&&(C.add(N),h.push(N))}}let g=[];if(e.includes("\u2234")){let C=o?e.split(/\r?\n/):[e];for(let L of C){if(!L.includes("\u2234"))continue;let B=eo(L);B&&g.push({label:B[0].trim(),body:B[1].trim()})}}let f=Dt(r||"(empty)"),d="idea",u=!1,b,m,p,x,v,S=t,y,k,E,$=null,T=t.includes("```")?t.match(/```compute[^\S\n]*\n([\s\S]*?)```/i):null;if(T&&(T[1]=T[1].replace(/^\s*\n/,"")),r.startsWith("\u2234"))d="result",u=!1,S=t.slice(1).trim();else if(/^\/(?:data|records|types|table|csv|sheet)(?:\s|$|\(|\[)/i.test(r)){d="data",u=!0;let C=r.replace(/^\/(?:data|records|types|table|csv|sheet)\s*/i,"");y=C.match(/\((shallow|deep)\)/i)?.[1]?.toLowerCase()==="shallow"?"shallow":"deep";let B=C.match(/\bfile:([^\s\]]+)/i);B?.[1]&&(k=B[1].trim());let F=to(C),H=[];F&&H.push(F),i&&H.push(i),S=H.join(`
`).trim()}else if(/^\/compute(?:\s|$)/i.test(r)||T){d="compute",u=!0;let C=[];if(/^\/compute(?:\s|$)/i.test(r)){let L=r.replace(/^\/compute\s*/i,"").trim(),B=L.match(/^((?:\[[^\]]*\]\s*)+)(.*)$/);B&&Ht(B[1])&&(p=Ne(B[1]),L=(B[2]??"").trim()),L&&C.push(L),T?.[1]?C.push(T[1].trim()):i&&C.push(i)}else T?.[1]&&C.push(T[1].trim());S=C.join(`
`).trim()}else if(/^(?:\?|\/if)(?:\s+|$)/i.test(r)){d="condition",u=!0;let C=r.replace(/^(?:\?|\/if)\s*/i,"").trim(),L=C.match(/^((?:\[[^\]]*\]\s*)+)(.*)$/);L&&Ht(L[1])&&(p=Ne(L[1]),C=(L[2]??"").trim()),S=[C,i].filter(Boolean).join(" ").trim()}else if(/^\/(?:every|trigger|cron)(?:\s|$)/i.test(r)){d="trigger",u=!0,x=Ot(r);let C=r.match(/\[[^\]]*\]/g);C&&(p=Ne(C.join(" "))),f=x.label,S=i}else if(/^\/(?:sh|term)(?:\s|$)/i.test(r)){d="shell",u=!0;let C=Ze(r,/^\/(?:sh|term)((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/i,1);C?.[1]&&(p=Ne(C[1])),S=[C?(C[2]??"").trim():r.replace(/^\/(?:sh|term)(?:\s*\[[^\]]*\])*\s*/i,"").trim(),i].filter(Boolean).join(`
`).trim()}else if(/^\/ask(?:\s|$)/i.test(r))d="ask",u=!1,S=[r.replace(/^\/ask\s*/i,"").trim(),i].filter(Boolean).join(`
`).trim();else if(/^\/chat(?:\s|$|\[)/i.test(r)){let C=Ze(r,/^\/chat((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/i,5);d="chat",b="chat",u=!0,C?.[1]&&(m=_e(C[1]),p=Ye(m.rawAttrs??{}));let L=(C?.[2]??"").trim();f=L?Dt(L):"Live Chat",S=i}else{let C=Ze(r,jn,1),L=oe(r);if(C&&L?.command?.kind==="agent"){d="agent",u=!0,C[2]&&(m=_e(C[2]),p=Ye(m.rawAttrs??{}));let B=C[1].toLowerCase();$=Pe(B),b=m?.rawAttrs?.role?.toLowerCase()||B,S=[(C[3]??"").trim(),i].filter(Boolean).join(`
`).trim(),v=Kn(S)}else L&&L.word!=="?"&&!L.command?(d="idea",u=!1,S=t,E={word:L.word,suggestion:L.suggestion}):(d="idea",u=!1,S=t)}let M=d==="agent"||d==="chat",I=M?m?.harness?m.harness.toLowerCase():$:null;if(!I&&M)for(let C of c){let L=Vn(C);if(L){I=L;break}}if(p?.tags?.length)for(let C of p.tags)a.includes(C)||a.push(C);return{kind:d,title:f,role:b,targetHarness:I,...m?{agentSpec:m}:{},...p?{runOptions:p}:{},...x?{triggerSpec:x}:{},...v?{turns:v}:{},body:S,dataDepth:y,dataFile:k,todos:s,tags:a,mentions:c,urls:h,foldedNotes:g,isActionable:u,...E?{unknownCommand:E}:{}}}function Qe(e,t,o=!0){let n=0,r=e.length;for(;o&&n<r&&t.includes(e[n]);)n++;for(;r>n&&t.includes(e[r-1]);)r--;return e.slice(n,r)}function zt(e){return Math.max(e.lastIndexOf(`
`),e.lastIndexOf("\r"),e.lastIndexOf("\u2028"),e.lastIndexOf("\u2029"))}var Ut=e=>Number.isFinite(e)&&e>0&&e<=1114111?String.fromCodePoint(e):"";function et(e,t){let o=-1;for(let n of e.matchAll(new RegExp(`</(?:${t})>`,"gi")))o=n.index;return e.slice(0,o+1)+e.slice(o+1).replace(new RegExp(`<(?=(?:${t})\\b)`,"gi"),"<\uE000")}function ve(e){return e.replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#x([0-9a-f]+);/gi,(t,o)=>Ut(parseInt(o,16))).replace(/&#(\d+);/g,(t,o)=>Ut(parseInt(o,10)))}function Vt(e,t="Apple Note"){if(!e||!e.trim())return{title:t,markdown:""};let o=e.replace(/\r\n/g,`
`),n=o.lastIndexOf(">");o=o.slice(0,n+1)+o.slice(n+1).replace(/</g,"&lt;");let r=h=>o=et(o,h);r("head|style|script|noscript"),r("object"),o=o.replace(/<(?:head|style|script|noscript)\b[^<>]*>[\s\S]*?<\/(?:head|style|script|noscript)>/gi,"").replace(/<img\b[^<>]*alt=["']([^"'<>]+)["'][^>]*>/gi,(h,g)=>`[Image: ${g}]`).replace(/<img\b[^<>]*>/gi,"").replace(/<object\b[^<>]*>[\s\S]*?<\/object>/gi,"");for(let h of["b|strong","i|em","s|strike|del","code","a"])r(h);o=o.replace(/<(?:b|strong)\b[^<>]*>([\s\S]*?)<\/(?:b|strong)>/gi,(h,g)=>{let f=g.trim();return f?`**${f}**`:""}).replace(/<(?:i|em)\b[^<>]*>([\s\S]*?)<\/(?:i|em)>/gi,(h,g)=>{let f=g.trim();return f?`*${f}*`:""}).replace(/<(?:s|strike|del)\b[^<>]*>([\s\S]*?)<\/(?:s|strike|del)>/gi,(h,g)=>{let f=g.trim();return f?`~~${f}~~`:""}).replace(/<code\b[^<>]*>([\s\S]*?)<\/code>/gi,(h,g)=>`\`${g.trim()}\``).replace(/<a\b[^<>]*href=["']([^"'<>]+)["'][^>]*>([\s\S]*?)<\/a>/gi,(h,g,f)=>{let d=ve(f.replace(/<[^>]+>/g,"")).trim(),u=ve(g).trim();return!u||u.startsWith("javascript:")?d:d&&d!==u?`[${d}](${u})`:u});for(let h of["h1","h2","h3","h4|h5|h6","pre","table","li"])r(h);o=o.replace(/<h1\b[^<>]*>([\s\S]*?)<\/h1>/gi,`
# $1
`).replace(/<h2\b[^<>]*>([\s\S]*?)<\/h2>/gi,`
## $1
`).replace(/<h3\b[^<>]*>([\s\S]*?)<\/h3>/gi,`
### $1
`).replace(/<h[4-6]\b[^<>]*>([\s\S]*?)<\/h[4-6]>/gi,`
#### $1
`),o=o.replace(/<pre\b[^<>]*>([\s\S]*?)<\/pre>/gi,(h,g)=>`
\`\`\`
${ve(g.replace(/<br\s*\/?>/gi,`
`).replace(/<[^>]+>/g,"")).trimEnd()}
\`\`\`
`),o=o.replace(/<table\b[^<>]*>([\s\S]*?)<\/table>/gi,(h,g)=>{let f=[];for(let x of et(g,"tr").matchAll(/<tr\b[^<>]*>([\s\S]*?)<\/tr>/gi)){let v=[...et(x[1],"th|td").matchAll(/<t[hd]\b[^<>]*>([\s\S]*?)<\/t[hd]>/gi)].map(S=>ve(S[1].replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim());v.length>0&&f.push(v)}if(f.length===0)return"";let d=Math.max(...f.map(x=>x.length)),u=x=>Array.from({length:d},(v,S)=>(x[S]||"").replace(/\|/g,"\\|")),b=`| ${u(f[0]).join(" | ")} |`,m=`| ${Array.from({length:d},()=>"---").join(" | ")} |`,p=f.slice(1).map(x=>`| ${u(x).join(" | ")} |`);return`
${[b,m,...p].join(`
`)}
`}),o=o.replace(/<li\b([^<>]*)>([\s\S]*?)<\/li>/gi,(h,g,f)=>{let d=/<input\b[^<>]*type=["']checkbox["'][^>]*checked/i.test(f)||/checked/i.test(g),u=/<input\b[^<>]*type=["']checkbox["']/i.test(f),b=f.replace(/<input\b[^<>]*>/gi,"").trim();return d||/^[☑✓✔]/.test(b)?`
- [x] ${b.replace(/^[☑✓✔]\s*/,"")}
`:u||/^[☐□○]/.test(b)?`
- [ ] ${b.replace(/^[☐□○]\s*/,"")}
`:`
- ${b.replace(/^[•◦▪-]\s+/,"")}
`}),o=o.replace(/<br\s*\/?>/gi,`
`).replace(/<\/(?:div|p|ul|ol|blockquote|section|article|tr)>/gi,`
`).replace(/<[^>]+>/g,""),o=ve(o);let i=o.split(`
`).map(h=>Qe(h.replace(/\u00a0/g," ")," 	",!1).replace(/^\s*[☑✓✔]\s+/,"- [x] ").replace(/^\s*[☐□]\s+/,"- [ ] ").replace(/^\s*[•◦▪]\s+/,"- ")),s=[],a=0;for(let h of i)h.trim()?(a=0,s.push(h)):(a++,a<=1&&s.length>0&&s.push(""));for(;s.length>0&&!s[s.length-1].trim();)s.pop();let c=(t||"").trim();if(s.length>0){let h=s[0].replace(/^#+\s*/,"").replace(/^\*\*|\*\*$/g,"").trim();if((!c||c==="Apple Note")&&(c=h.slice(0,90)||"Apple Note"),h&&h.toLowerCase()===c.toLowerCase())for(s.shift();s.length>0&&!s[0].trim();)s.shift()}return{title:c||"Apple Note",markdown:s.join(`
`).trim()}}function tt(e,t){let o=(e.title||"Apple Note").replace(/\r?\n/g," ").trim(),n=(t||"").trim();return n?`/notes ${o}
${n}`:`/notes ${o}`}function nt(e){let t=(e||"").trim();if(!/^https?:\/\//i.test(t))return null;try{let o=new URL(t),n=o.hostname.toLowerCase().replace(/^www\./,""),r=o.pathname.split("/").filter(Boolean);if(n==="icloud.com"&&r[0]==="notes"&&r[1])return{url:t,token:r[1]}}catch{}return null}function l(e,t=null,...o){let n=document.createElement(e);if(t)for(let[r,i]of Object.entries(t))r==="class"?n.className=i:r==="text"?n.textContent=i:n.setAttribute(r,i);for(let r of o)r&&n.append(r);return n}var ot=null,jt=null,rt=null;function re(){rt?.(),rt=null,ot?.remove(),ot=null,jt=null}function Oe(e,t,o){re();let n=l("div",{class:"pop",role:"dialog","aria-label":o});t(n),document.body.append(n),ot=n,jt=e;let r=e.getBoundingClientRect(),i=n.offsetWidth,s=n.offsetHeight,a=Math.max(8,Math.min(window.innerWidth-i-8,r.left)),c=r.bottom+6;n.style.left=`${a}px`,n.style.top=`${c+s>window.innerHeight-8?Math.max(8,r.top-s-6):c}px`;let h=f=>{let d=f.target;!n.contains(d)&&!e.contains(d)&&re()},g=f=>{f.key==="Escape"&&(f.stopPropagation(),re())};return document.addEventListener("pointerdown",h,!0),document.addEventListener("keydown",g,!0),rt=()=>{document.removeEventListener("pointerdown",h,!0),document.removeEventListener("keydown",g,!0)},n}function De(e,t,o){if(o.key!=="ArrowDown"&&o.key!=="ArrowUp")return!1;let n=Array.from(e.querySelectorAll(t)).filter(s=>!s.disabled);if(n.length===0)return!1;let r=n.indexOf(document.activeElement),i=o.key==="ArrowDown"?(r+1)%n.length:r<=0?n.length-1:r-1;return n[i].focus(),o.preventDefault(),!0}function te(e){let t=l("button",{type:"button",class:"srch-x",text:"\u2715","aria-label":"Clear search"}),o=()=>t.hidden=!e.value;return e.addEventListener("input",o),t.addEventListener("pointerdown",n=>n.preventDefault()),t.addEventListener("click",()=>{e.value="",e.dispatchEvent(new Event("input",{bubbles:!0})),e.focus()}),e.addEventListener("keydown",n=>{n.key!=="Escape"||!e.value||(n.preventDefault(),n.stopImmediatePropagation(),t.click())}),o(),queueMicrotask(o),l("span",{class:"srch"},e,t)}function X(e){let t=e instanceof Error?e.name:"",o=t?e.message:String(e??""),n=/^(\w*(?:Error|Exception)): ([\s\S]*)$/.exec(o);n&&(!t||t==="Error")&&([,t="",o=""]=n);try{let i=JSON.parse(o);typeof i?.error=="string"&&(o=i.error)}catch{}let r="That did not work. Try again.";return!t||t==="Error"?o.length>240||o[0]==="<"?r:o.trim():/^(?:NotAllowed|Security)/.test(t)?"This browser did not allow it.":t==="AbortError"?"":t==="TypeError"&&/fetch|network|load failed/i.test(o)?"Could not reach Tinking. Try again.":r}var Gt=["#1e1e1c","#2563eb","#dc2626","#16a34a","#d97706","#7c3aed"],qt=[{w:2.5,label:"S"},{w:4.5,label:"M"},{w:8.5,label:"L"}];async function it(e,t=44){let o=globalThis.AudioContext??globalThis.webkitAudioContext;if(o&&e.byteLength>0){let c=null;try{c=new o;let h=e.slice(0),g=await c.decodeAudioData(h),f=g.getChannelData(0),d=Math.max(1,Math.floor(f.length/t)),u=[],b=.001;for(let p=0;p<t;p++){let x=p*d,v=Math.min(f.length,x+d),S=0,y=0,k=Math.max(1,Math.floor((v-x)/256)),E=0;for(let M=x;M<v;M+=k){let I=Math.abs(f[M]||0);S+=I*I,I>y&&(y=I),E++}let T=(E>0?Math.sqrt(S/E):0)*.65+y*.35;u.push(T),T>b&&(b=T)}return{waveform:u.map(p=>Math.max(.1,Math.min(1,Math.round(p/b*1e3)/1e3))),durationSec:Math.round(g.duration*100)/100}}catch{}finally{c&&c.close().catch(()=>{})}}let n=new Uint8Array(e),r=[];if(n.length===0){for(let c=0;c<t;c++)r.push(.25+.4*Math.abs(Math.sin(c*.45)));return{waveform:r,durationSec:0}}let i=Math.max(1,Math.floor(n.length/t)),s=1,a=[];for(let c=0;c<t;c++){let h=Math.min(n.length-1,c*i),g=0,f=Math.min(32,n.length-h);for(let u=0;u<f;u++)g+=Math.abs((n[h+u]||128)-128);let d=f>0?g/f:16;a.push(d),d>s&&(s=d)}for(let c of a)r.push(Math.max(.12,Math.min(1,Math.round(c/s*1e3)/1e3)));return{waveform:r,durationSec:0}}var He=class{stream=null;recorder=null;chunks=[];recognition=null;finalTranscript="";interimTranscript="";startedAt=0;tickTimer=null;active=!1;async start(t){if(this.active)return;if(!navigator.mediaDevices?.getUserMedia)throw new Error("Microphone recording is not available in this browser.");this.stream=await navigator.mediaDevices.getUserMedia({audio:!0});let n=typeof MediaRecorder<"u"&&["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus"].find(i=>MediaRecorder.isTypeSupported(i))||"";this.chunks=[],this.finalTranscript="",this.interimTranscript="",this.recorder=n?new MediaRecorder(this.stream,{mimeType:n}):new MediaRecorder(this.stream),this.recorder.addEventListener("dataavailable",i=>{i.data&&i.data.size>0&&this.chunks.push(i.data)}),this.recorder.start(200),this.startedAt=performance.now(),this.active=!0;let r=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;if(r)try{let i=new r;i.continuous=!0,i.interimResults=!0,i.lang=navigator.language||"en-US",i.onresult=s=>{let a="",c="";for(let h=0;h<s.results.length;h++){let g=s.results[h],f=g?.[0]?.transcript||"";g.isFinal?a+=f+" ":c+=f}this.finalTranscript=a.trim(),this.interimTranscript=c.trim()},i.onerror=()=>{},i.start(),this.recognition=i}catch{this.recognition=null}t&&(this.tickTimer=window.setInterval(()=>{let i=(performance.now()-this.startedAt)/1e3,s=[this.finalTranscript,this.interimTranscript].filter(Boolean).join(" ").trim();t(i,s)},250))}async stop(){if(!this.active||!this.recorder)throw new Error("No active voice recording.");if(this.active=!1,this.tickTimer!==null&&(window.clearInterval(this.tickTimer),this.tickTimer=null),this.recognition){try{this.recognition.stop()}catch{}this.recognition=null}let t=this.recorder,o=Math.max(.4,(performance.now()-this.startedAt)/1e3),n=await new Promise(d=>{t.addEventListener("stop",()=>{d(new Blob(this.chunks,{type:t.mimeType||"audio/webm"}))},{once:!0});try{t.stop()}catch{d(new Blob(this.chunks,{type:"audio/webm"}))}});if(this.stream){for(let d of this.stream.getTracks())d.stop();this.stream=null}this.recorder=null;let r=await n.arrayBuffer(),{waveform:i,durationSec:s}=await it(r,44),a=(n.type||"audio/webm").split(";")[0].trim(),c=a.includes("mp4")?"m4a":a.includes("ogg")?"ogg":"webm",h=new Date().toTimeString().slice(0,8).replace(/:/g,"-"),g=new File([n],`voice-note-${h}.${c}`,{type:a}),f=[this.finalTranscript,this.interimTranscript].filter(Boolean).join(" ").trim();return{file:g,transcript:f,waveform:i,durationSec:s>0?s:Math.round(o*10)/10}}cancel(){if(this.active=!1,this.tickTimer!==null&&(window.clearInterval(this.tickTimer),this.tickTimer=null),this.recognition){try{this.recognition.abort()}catch{}this.recognition=null}if(this.recorder&&this.recorder.state!=="inactive")try{this.recorder.stop()}catch{}if(this.stream){for(let t of this.stream.getTracks())t.stop();this.stream=null}this.recorder=null}};var Sr=new Set("sin cos tan cot sec csc ln log exp lim max min sup inf arg det dim gcd".split(" "));var Xt=(e,t)=>e.slice(0,e.lastIndexOf(`</${t}>`)+t.length+3);function Zt(e,t){let o=[],n=`</${t}>`;for(let r=0,i=-1,s=-1,a;(a=e.indexOf(`<${t}`,r))>=0&&(r=a+t.length+1,!(i<r&&(i=e.indexOf(">",r))<0||s<=i&&(s=e.indexOf(n,i+1))<0));)o.push(e.slice(i+1,s)),r=s+n.length;return o}async function ro(e){let t=globalThis.DecompressionStream;if(!t)throw new Error("DecompressionStream unavailable");let o=new t("deflate-raw"),n=o.writable.getWriter();n.write(e),n.close();let r=await new Response(o.readable).arrayBuffer();return new Uint8Array(r)}async function Yt(e,t){let o=new Uint8Array(e),n=new DataView(e),r=-1;for(let m=o.length-22;m>=Math.max(0,o.length-65558);m--)if(n.getUint32(m,!0)===101010256){r=m;break}if(r<0)return[];let i=n.getUint16(r+10,!0),s=n.getUint32(r+16,!0),a=new Map,c=s,h=new TextDecoder;for(let m=0;m<i&&c+46<=o.length&&n.getUint32(c,!0)===33639248;m++){let p=n.getUint16(c+10,!0),x=n.getUint32(c+20,!0),v=n.getUint16(c+28,!0),S=n.getUint16(c+30,!0),y=n.getUint16(c+32,!0),k=n.getUint32(c+42,!0),E=h.decode(o.subarray(c+46,c+46+v));a.set(E,{method:p,compSize:x,localOffset:k}),c+=46+v+S+y}let g=async m=>{let p=a.get(m);if(!p||p.localOffset+30>o.length||n.getUint32(p.localOffset,!0)!==67324752)return null;let x=n.getUint16(p.localOffset+26,!0),v=n.getUint16(p.localOffset+28,!0),S=p.localOffset+30+x+v;if(S+p.compSize>o.length)return null;let y=o.subarray(S,S+p.compSize);return p.method===0?y:p.method===8?ro(y):null},f=m=>m.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&"),d=t.toLowerCase();if(d.endsWith(".pptx")){let m=[...a.keys()].filter(x=>/^ppt\/slides\/slide\d+\.xml$/i.test(x)).sort((x,v)=>Number(x.match(/\d+/)[0])-Number(v.match(/\d+/)[0])),p=[];for(let x=0;x<Math.min(m.length,40);x++){let v=await g(m[x]);if(!v)continue;let S=h.decode(v),y=[];for(let k of Xt(S,"a:p").matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)){let E=Zt(k[0],"a:t").map(f).join("").trim();E&&y.push(E)}p.push({index:x+1,title:y[0]||`Slide ${x+1}`,lines:y.slice(1,10)})}return p}if(d.endsWith(".docx")){let m=await g("word/document.xml");if(!m)return[];let p=h.decode(m),x=[];for(let k of Xt(p,"w:p").matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)){let E=Zt(k[0],"w:t").map(f).join("").trim();E&&x.push(E)}let v=[],S=[],y=0;for(let k of x)S.push(k),y+=k.length,y>=750&&v.length<30&&(v.push({index:v.length+1,title:S[0].slice(0,72),lines:S}),S=[],y=0);return S.length>0&&v.push({index:v.length+1,title:S[0].slice(0,72),lines:S}),v}let u=[...a.keys()].filter(m=>/\.(?:jpe?g|png)$/i.test(m)&&/preview|thumbnail/i.test(m.slice(zt(m)+1))),b=[];for(let m=0;m<Math.min(u.length,12);m++){let p=await g(u[m]);if(!p)continue;let x=/\.png$/i.test(u[m])?"image/png":"image/jpeg",v=typeof URL.createObjectURL=="function"?URL.createObjectURL(new Blob([p],{type:x})):void 0;b.push({index:m+1,title:`${d.endsWith(".key")?"Slide":"Page"} ${m+1}`,lines:[],imageBlobUrl:v})}return b}var K=e=>typeof e=="number"&&Number.isFinite(e)?e:0,st=(e,t)=>K(e.y)-K(t.y)||K(e.x)-K(t.x)||(e.id<t.id?-1:e.id>t.id?1:0);function io(e){let t=[...e].sort(st),o=[],n=[],r=0,i=()=>{n.sort((s,a)=>K(s.x)-K(a.x)||K(s.y)-K(a.y)||(s.id<a.id?-1:s.id>a.id?1:0)),o.push(...n),n=[]};for(let s of t)n.length&&K(s.y)-r>60&&i(),n.length||(r=K(s.y)),n.push(s);return i(),o}function Jt(e){let t=new Set,o=(e.cards??[]).filter(m=>typeof m?.id=="string"&&!t.has(m.id)&&!!t.add(m.id));if(!o.length)return[];let n=new Map(o.map(m=>[m.id,m])),r=io(o),i=new Map(r.map((m,p)=>[m.id,p])),s=new Map;for(let m of o){let p=m.meta?.sourceStepId;if(typeof p=="string"&&p!==m.id&&n.has(p)){let x=s.get(p)??[];x.push(m),s.set(p,x)}}for(let m of s.values())m.sort((p,x)=>K(p.meta?.sourceTurn)-K(x.meta?.sourceTurn)||i.get(p.id)-i.get(x.id));let a=m=>{let p=m.meta?.sourceStepId;return typeof p=="string"&&p!==m.id&&n.has(p)},c=new Map;for(let m of e.wires??[]){let p=n.get(m?.toId);if(!p||!n.has(m.fromId)||m.fromId===m.toId)continue;let x=c.get(m.fromId)??[];x.includes(p)||x.push(p),c.set(m.fromId,x)}for(let m of c.values())m.sort(st);let h=new Set,g=[],f=m=>{let p=[m];for(;p.length;){let x=p.pop();if(h.has(x))continue;h.add(x),g.push(x);let v=[...s.get(x)??[],...(c.get(x)??[]).filter(S=>!a(S)||S.meta.sourceStepId===x)];for(let S=v.length-1;S>=0;S--)h.has(v[S].id)||p.push(v[S].id)}},d=[...o].sort(st).find(m=>/^# /.test((m.text??"").split(`
`,1)[0]??""));f((d??r.find(m=>!a(m))??r[0]).id);let u=0,b=0;for(;;){for(;u<r.length&&(h.has(r[u].id)||a(r[u]));)u++;for(;b<r.length&&h.has(r[b].id);)b++;let m=r[u]??r[b];if(!m)break;f(m.id)}return g}var so=120;var en=1e3,ao=200;function lo(e){let t=[],o=0;for(;t.length<ao&&o<=e.length;){let n=e.indexOf(`
`,o);n===-1&&(n=e.length),t.push(e.slice(o,Math.min(n,o+en))),o=n+1}return t}function at(e){return e.slice(0,en).trim().replace(/^#{1,6}\s+/,"").replace(/^>\s?/,"").replace(/^[-*+]\s+\[[ xX]\]\s+/,"").replace(/^[-*+]\s+/,"").replace(/^\d+[.)]\s+/,"").replace(/!?\[([^[\]]{0,500})\]\([^()\s]{0,2000}\)/g,"$1").replace(/\*\*|__|~~|[*`]/g,"").replace(/\s+/g," ").trim()}var co=(e,t)=>e.length>t?`${e.slice(0,t-1).trimEnd()}\u2026`:e,Qt=e=>e.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,""),po=/^#{1,6}\s+\S/;function uo(e){let t=lo(e).find(o=>o.trim())??"";return po.test(t.trim())?at(t):null}function mo(e,t,o){let n=(e.title??"").trim(),i=n&&Qt(n)!==Qt(e.name)?n:"";if(!i&&e.cards.some(s=>o(s)!==null))for(let s of typeof t=="function"?t():t){let a=o(s);if(a!==null){i=a;break}}return i||(i=n&&n!==e.name?n:e.name.replace(/-+/g," ")),co(i,so)}function lt(e,t=o=>uo(o.text)){return mo(e,()=>{let o=new Map(e.cards.map(n=>[n.id,n]));return Jt({cards:e.cards,wires:e.wires}).map(n=>o.get(n)).filter(n=>!!n)},t)}var fo=/\[\[(?:file|asset|field)[^\]]{0,400}\]\]/gi,go={image:"picture",audio:"sound",video:"video"};function ke(e){return String(e||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/^.*[\\/]/,"").replace(/^[0-9a-f]{10}-/,"").replace(/\.[A-Za-z0-9]{1,5}$/,"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim()}var nn=/^(?:image|img|photo|picture|pic|pxl|dsc[nf]?|dcim|mvimg|vid|screenshot|screen ?shot|screen recording|pasted(?: image| file)?|clipboard|untitled|blob|file|download|audio|sound|recording|voice(?: memo| note)?|video|movie|clip|scan|document|doc|attachment|wa|signal|whatsapp image)?[\s\d_.:()+-]*(?:at[\s\d_.:apm-]*)?$/i;function ho(e){let t=ke(e);return nn.test(t)?"":t}var tn=(e,t=60)=>e.length>t?`${e.slice(0,t-1).trimEnd()}\u2026`:e;function bo(e){for(let t of e.slice(0,4e3).split(`
`,40)){let o=at(t.replace(fo," "));if(o)return o.replace(/^[/?]\S+\s+(?=\S)/,"")}return""}function Ce(e){if(!e)return{kind:"empty",words:"Empty Tink"};let t=e.meta?.textStyle,o=(e.meta?.attachments??[]).filter(i=>i&&typeof i.assetId=="string"),n=o.find(i=>!i.missing)??o[0],r=bo(String(e.text||""));if(n){let i=go[n.kind||""]??(/^image\//.test(n.mimeType||"")?"picture":/^audio\//.test(n.mimeType||"")?"sound":/^video\//.test(n.mimeType||"")?"video":"file"),s=i==="picture"&&n.about?n.about.split(" \xB7 ")[0].trim():"",a=r&&[n.name,n.originalName].some(h=>h&&h.toLowerCase()===r.toLowerCase())?"":r,c=a&&!nn.test(ke(a))?a:s||ho(n.originalName||n.name);return{kind:i,words:tn(c||on[i]),...n.missing?{}:{assetId:n.assetId},...t?{textStyle:t}:{}}}return r?{kind:"text",words:tn(r),...t?{textStyle:t}:{}}:String(e.text||"").trim()?{kind:"text",words:xo(e.id)}:{kind:"empty",words:"Empty Tink"}}var xo=e=>e?`Tink ${e.slice(-6)}`:"Tink",on={picture:"Picture",sound:"Sound",video:"Video",file:"File"};function pe(e,t={}){let o=on[e.kind],n=[o?`${o}: ${e.words}`:e.words];return t.by&&n.push(`by @${t.by.replace(/^@/,"")}`),t.tinks!==void 0&&n.push(`${t.tinks} Tink${t.tinks===1?"":"s"}`),t.retinks&&n.push(`re-tinked ${t.retinks} time${t.retinks===1?"":"s"}`),n.join(", ")}var dt={picture:"\u25A3",sound:"\u266A",video:"\u25B6",file:"\u25A4"};function Ee(e,t,o="tk-face"){let n=e.textStyle?.preset,r=l("span",{class:`tk-face-w${n?` tsp-${n}`:""}`,text:e.words}),i=e.kind==="picture"&&t?l("img",{class:"tk-face-p",src:t,alt:"",loading:"lazy",decoding:"async"}):dt[e.kind]?l("span",{class:"tk-face-m","aria-hidden":"true",text:dt[e.kind]}):null;return i instanceof HTMLImageElement&&(i.onerror=()=>i.replaceWith(l("span",{class:"tk-face-m","aria-hidden":"true",text:dt.picture}))),l("span",{class:o},i,r)}function rn(e,t,o=!0){let n=document.activeElement,r=l("button",{type:"button",class:"btn","aria-label":"Close",text:"\u2715"}),i=l("input",{class:"dialog-input",type:"search",placeholder:t,"aria-label":t,autocomplete:"off"}),s=l("div",{class:"menu-list tk-pick",role:"list"}),a=`tk-pick-t-${Math.random().toString(36).slice(2,7)}`,c=l("dialog",{class:"fw-dialog","aria-labelledby":a},l("div",{class:"dialog-head"},l("span",{id:a,text:e}),r),l("div",{class:"dialog-body"},te(i),s)),h=()=>c.open&&c.close();return r.addEventListener("click",h),c.addEventListener("keydown",g=>{if(g.stopPropagation(),g.target===i){if(g.key==="ArrowDown")g.preventDefault(),s.querySelector(".menu-row")?.focus();else if(g.key==="Enter"){let f=s.querySelector(".menu-row");f&&(g.preventDefault(),f.click())}return}if(g.key==="ArrowUp"&&document.activeElement===s.querySelector(".menu-row")){g.preventDefault(),i.focus();return}De(s,".menu-row",g)}),c.addEventListener("click",g=>g.target===c&&h()),c.addEventListener("close",()=>(c.remove(),n?.focus?.())),document.body.append(c),c.showModal(),o?i.focus():r.focus(),{dlg:c,input:i,list:s,close:h}}var ct=(e,t,o,n,r=pe(e))=>{let i=l("button",{type:"button",class:"menu-row tk-face-row",role:"listitem","aria-label":o?`${r}, ${o}`:r},Ee(e,t),o?l("span",{class:"tk-face-s",text:o}):null);return i.addEventListener("click",n),i};function sn(e,t,o,n){let{input:r,list:i,close:s}=rn(t,"Search your thoughts"),a=()=>{let c=r.value.trim().toLowerCase(),h=e.faces(),g=(h??[]).filter(f=>f.id!==e.field()&&e.matches(f,c));i.replaceChildren(...n&&!c?[ct({kind:"text",words:"A new thought"},null,"",()=>(s(),n()))]:[],...g.slice(0,60).map(f=>ct(f.face,e.src(f.face),`${f.tinks} Tink${f.tinks===1?"":"s"}`,()=>(s(),o(f.id)),pe(f.face,{tinks:f.tinks})))),h?!g.length&&!(n&&!c)&&i.append(l("div",{class:"menu-empty",text:c?"No thought with those words.":"You have no other thoughts yet."})):i.append(l("div",{class:"menu-empty",text:"Loading thoughts\u2026"}))};r.addEventListener("input",a),a(),e.loadFaces().then(a)}function an(e,t){let{input:o,list:n,close:r}=rn("Re-tink a Tink here","Words, a file\u2019s name, \u201Cphoto\u201D",!e.coarse());n.classList.add("tk-wall");let i=l("div",{class:"tk-kinds",role:"group","aria-label":"Kind"});n.before(i);let s=null,a="",c={pictures:/^(photos?|pictures?|images?|pics?)$/,media:/^(voice|sounds?|audio|videos?|clips?)$/,files:/^(files?|pdfs?|documents?)$/,sketches:/^(sketch(es)?|drawings?)$/},h=()=>{let g=o.value.trim().toLowerCase(),f=(s??[]).filter(u=>(!a||u.kind===a)&&(!g||u.find.includes(g)||c[u.kind]?.test(g))),d=new Set((s??[]).map(u=>u.kind));if(i.replaceChildren(...[["","All"],["words","Words"],["pictures","Pictures"],["media","Voice and video"],["files","Files"],["sketches","Sketches"]].filter(([u])=>!u||d.has(u)||u===a).map(([u,b])=>{let m=l("button",{type:"button",class:"btn","aria-pressed":String(a===u),text:b});return m.addEventListener("click",()=>(a=u,h())),m})),i.hidden=i.childElementCount<3,n.replaceChildren(...f.slice(0,120).map(u=>ct(u.face,e.src(u.face),u.field===e.field()?"In this thought":u.title,()=>(r(),t({handle:"",field:u.field,cardId:u.card.id}))))),!s)n.append(l("div",{class:"menu-empty",text:"Loading Tinks\u2026"}));else if(!f.length){let u=l("button",{type:"button",class:"menu-row",text:g?"Clear the search":"Show all kinds"});u.addEventListener("click",()=>(o.value="",a="",h(),o.focus())),n.append(l("div",{class:"menu-empty",text:s.length?g?`Nothing matches \u201C${o.value.trim()}\u201D.`:"None of this kind yet.":"You have no Tinks yet."}),...s.length?[u]:[])}};o.addEventListener("input",h),h(),e.call({action:"wall",field:e.field(),limit:600}).then(g=>{s=[];for(let f of Array.isArray(g.tinks)?g.tinks:[]){let d=Ce(f.card);if(d.kind==="empty")continue;let u=(f.card.meta?.attachments??[]).map(m=>`${m.originalName??""} ${m.name}`).join(" "),b=d.kind==="picture"?"pictures":d.kind==="sound"||d.kind==="video"?"media":d.kind==="file"?"files":f.card.meta?.sketch?"sketches":"words";s.push({...f,face:d,kind:b,find:`${d.words}
${f.card.text}
${u}
${f.title}`.toLowerCase()})}h()},g=>e.toast(e.err(g)))}var ut={line:["solid","dashed","dotted","none"],weight:["thin","medium","thick"],corners:["rounded","square"],fill:["off","soft"]};function yo(e){let t={};if(e&&typeof e=="object"&&!Array.isArray(e))for(let[o,n]of Object.entries(ut)){let r=e[o];n.includes(r)&&(t[o]=r)}return t}function Ie(e){let t=yo(e);for(let[o,n]of Object.entries(ut))t[o]===n[0]&&delete t[o];return Object.keys(t).length?t:void 0}var dn=[{id:"white",label:"White",color:"#ffffff"},{id:"bone",label:"Bone",color:"#ebe6da"},{id:"fog",label:"Fog",color:"#d9dcde"},{id:"sky",label:"Sky",color:"#cfe1f2"},{id:"sage",label:"Sage",color:"#d3e0cf"},{id:"butter",label:"Butter",color:"#f6e7a6"},{id:"rose",label:"Rose",color:"#f3cfd3"},{id:"clay",label:"Clay",color:"#c9a27c"},{id:"blueprint",label:"Blueprint",color:"#1f4e8c"},{id:"forest",label:"Forest",color:"#22382c"},{id:"graphite",label:"Graphite",color:"#2b2b29"},{id:"black",label:"Black",color:"#0c0c0b"}];var mt=["classic","typewriter","strong","serif","neon","marker"],ft=["solid","soft","outline"],gt=["pill","rounded","square","circle"],ln=/^#[0-9a-fA-F]{6}$/,pt=(e,t)=>e.includes(t)?t:void 0;function Se(e){if(!e||typeof e!="object")return;let t=e,o={};typeof t.size=="number"&&Number.isFinite(t.size)&&(o.size=Math.round(Math.min(96,Math.max(10,t.size)))),(t.font==="sans"||t.font==="serif"||t.font==="mono")&&(o.font=t.font),(t.weight==="normal"||t.weight==="bold")&&(o.weight=t.weight),typeof t.italic=="boolean"&&(o.italic=t.italic),(t.align==="left"||t.align==="center"||t.align==="right")&&(o.align=t.align),typeof t.color=="string"&&ln.test(t.color)&&(o.color=t.color.toLowerCase());let n=pt(mt,t.preset);n&&(o.preset=n);let r=pt(ft,t.bg);r&&(o.bg=r),typeof t.fill=="string"&&ln.test(t.fill)&&(o.fill=t.fill.toLowerCase());let i=pt(gt,t.shape);return i&&(o.shape=i),Object.keys(o).length?o:void 0}async function wo(e,t){try{if(typeof createImageBitmap!="function")return t;let o=await createImageBitmap(e),n=document.createElement("canvas");n.width=8,n.height=8;let r=n.getContext("2d");if(!r)return o.close(),t;r.drawImage(o,0,0,8,8),o.close();let i=r.getImageData(0,0,8,8).data,s=0,a=0,c=0,h=0;for(let f=0;f<i.length;f+=4)i[f+3]<32||(s+=i[f],a+=i[f+1],c+=i[f+2],h++);if(!h)return t;let g=f=>Math.round(f/h).toString(16).padStart(2,"0");return`#${g(s)}${g(a)}${g(c)}`}catch{return t}}function vo(e,t){e.choose(([o])=>{t?.(),(async()=>{let n=e.doc();try{e.toast("Uploading background\u2026");let r=await wo(o,n.backdrop?.color??"#111111");n.backdrop={color:r,...n.backdrop?.assetId?{assetId:n.backdrop.assetId}:{}},await e.transport.sync({action:"set_backdrop",field:e.field(),backdrop:r},{silent:!0}).catch(()=>{});let i=await e.base64(o);await e.transport.uploadAsset({field:e.field(),filename:o.name||"background.png",mimeType:o.type||"image/png",base64Data:i,backdrop:!0}),e.applyBackdrop(),e.toast("Background updated")}catch(r){e.toast(X(r))}})()},"image/png,image/jpeg,image/webp,image/gif,image/avif",1)}function ko(e){let t=new Blob([JSON.stringify(e.doc(),null,2)],{type:"application/json"}),o=l("a",{href:URL.createObjectURL(t),download:`${e.field()}.field.json`});document.body.append(o),o.click(),o.remove(),window.setTimeout(()=>URL.revokeObjectURL(o.href),2e3)}function cn(e){let t=e.fields(),o=l("div",{class:"menu field-menu",role:"group","aria-label":"Menu of this thought"}),n=l("div",{class:"menu-list"}),r=v=>{let S=e.faces(),y=(S??[]).filter(k=>e.matches(k,v));n.replaceChildren(...y.map(k=>{let E=k.id===e.field(),$=e.row("",()=>{E||e.go(k.id)},`tk-face-row${E?" current":""}`);return $.append(Ee(k.face,e.src(k.face))),$.setAttribute("aria-label",pe(k.face,{tinks:k.tinks})),E&&$.setAttribute("aria-current","true"),$})),S&&y.length===0&&n.append(l("div",{class:"menu-empty",text:"No thought with those words"}))},i=null,s=null;t.length>8&&(i=l("input",{class:"menu-filter",type:"search",placeholder:"Find a thought","aria-label":"Find a thought"}),i.addEventListener("input",()=>r(i.value.trim().toLowerCase())),s=te(i)),r(""),e.loadFaces().then(()=>o.isConnected&&r(i?.value.trim().toLowerCase()??""));let a=()=>l("div",{class:"menu-sep",role:"separator"}),c=void 0,h=!0,g=e.face(),f=e.doc().cards.length,d="On this computer",u=c?.runner(e.close,e.computer()),b=l("p",{class:"menu-head-m"},`${d} \xB7 ${f} ${f===1?"Tink":"Tinks"}`,...u?[" \xB7 ",u]:[]),m=[],p=l("button",{type:"button",class:"menu-row menu-sub",text:"Background"});p.addEventListener("click",()=>{let v=l("button",{type:"button",class:"menu-row menu-back",text:"Background","aria-label":"Back to thought menu"}),S=()=>{o.replaceChildren(...m),p.focus()};v.addEventListener("click",S),v.addEventListener("keydown",y=>{(y.key==="ArrowLeft"||y.key==="Backspace")&&(y.preventDefault(),S())}),o.replaceChildren(v,ht({now:()=>e.doc().backdrop,set:e.setBackdrop,pick:y=>vo(e,y),list:dn,still:e.still},e.close)),v.focus()}),m.push(l("div",{class:"menu-head"},Ee(g,e.src(g),"tk-face menu-head-f"),b),...c?.storyRow?.(e.close)??[],...h?[p]:[],...e.present?[(()=>{let v=e.row("Present",e.present);return v.dataset.key="Shift P",v.setAttribute("aria-keyshortcuts","Shift+P"),v})()]:[],...h&&e.blueprints?[e.row("Blueprints",e.blueprints)]:[],e.row("Download",()=>ko(e)),a(),...s?[s]:[],n,e.row("New thought",e.newField),e.row("Duplicate",e.duplicate),e.row("Open a file\u2026",e.openFile),...e.publishRows(),...h?[a(),e.row("Delete this thought\u2026",e.del,"danger")]:[],l("p",{class:"menu-foot",text:"Saved on this computer in ~/.tinking."})),o.replaceChildren(...m),o.addEventListener("keydown",v=>{De(o,".menu-row, .seg-btn, .menu-filter, .backdrop-swatch, .backdrop-custom",v)||v.key==="Escape"&&(v.stopPropagation(),e.close(),e.btn.focus())}),document.body.append(o);let x=e.btn.getBoundingClientRect();o.style.left=`${Math.max(8,Math.min(window.innerWidth-o.offsetWidth-8,x.left))}px`,o.style.top=`${x.bottom+6}px`,o.style.maxHeight=`${window.innerHeight-x.bottom-18}px`,e.shown(o),(i??o.querySelector(".menu-row.current")??o.querySelector(".menu-row"))?.focus()}var ue=(e,t,o=`${t}s`)=>`${e} ${e===1?t:o}`;function Co(e){return e.pictures===void 0?"":e.picturesInScope&&e.picturesInScope>e.pictures?`${e.pictures} of ${ue(e.picturesInScope,"picture")}`:ue(e.pictures,"picture")}function bt(e){let t=Co(e);return e.mode==="none"?t?`Sees nothing else (${t})`:"Sees nothing else":e.mode==="wired"?`Sees ${ue(e.count,"wired Tink")}${t?` (${t})`:""}`:e.mode==="box"?`Sees this box (${ue(e.count,"Tink")}${t?`, ${t}`:""})`:`Sees everything here (${ue(e.count,"Tink")}${t?`, ${t}`:""})`}var Eo="This Tink runs on your computer. Connect AI to run it.",Io="This came from someone else. It will not run until you adopt it.";function pn(e,t,o){switch(e){case"needs_install":return{sentence:Eo,action:{label:"Connect AI to run",id:"install"}};case"ready":return{sentence:"Ready to run.",action:{label:"Run now",id:"run"}};case"queued":return{sentence:"Queued: waiting for its turn to run.",action:{label:"Cancel",id:"cancel"}};case"running":return{sentence:"Tinking: working on it now.",action:{label:"Stop",id:"stop"}};case"ran":return{sentence:"Ran: the result below is up to date.",action:{label:"Run again",id:"run"}};case"stale":return{sentence:"Out of date: something it depends on changed.",action:{label:"Run again",id:"run"}};case"blocked_trust":return{sentence:t==="imported"?Io:`${t} wrote this. It will not run until you adopt it.`,action:{label:"Adopt",id:"adopt"}};case"blocked_permission":return{sentence:"Paused: needs your permission on your computer to run.",action:{label:"Run again",id:"run"}};case"waiting_dep":return{sentence:"Waiting for a Tink it depends on to finish."};case"waiting_ask":return{sentence:"Waiting for your answer on this Tink."};case"error":return{sentence:`It stopped with a problem${o?`: ${o.split(`
`)[0].slice(0,160)}`:"."}`,action:{label:"Run again",id:"run"}};case"skipped":return{sentence:"Skipped: the condition before it took the other path."};case"canceled":return{sentence:"Canceled before it finished.",action:{label:"Run again",id:"run"}};default:return{sentence:""}}}function un(e){let t=[];return e.effort&&t.push(`Effort ${e.effort}.`),typeof e.sawCount=="number"&&t.push(`It saw ${ue(e.sawCount,"Tink")}${e.sawTruncated?", cut short to fit":""}.`),e.sessionId&&t.push(`Session ${e.sessionId.slice(0,8)}${e.resumed?", continued":""}.`),e.finishedAt&&t.push(`Finished ${new Date(e.finishedAt).toLocaleString()}.`),t.join(" ")||"No more detail recorded."}var Qr={bytes:25*1024*1024,vertices:2e6,prims:4096,visits:1e4};var $o="tinking";var oi=`ui://${$o}/canvas.html`,ie=["paper","sky","butter","sage","peach","lavender"],mn=["flow","context","dep","yes","no","loop","watch"];var ri=20*1024*1024,ii=600*1e3;var gn=null;var Bi=!!gn&&window.parent===window;var fn=e=>e.split(" ").map(t=>`https://${t}`).join(" "),Ri=`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${fn("*.tile.openstreetmap.org tile.openstreetmap.org i.ytimg.com")}; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src ${fn("www.youtube-nocookie.com www.youtube.com open.spotify.com w.soundcloud.com embed.podcasts.apple.com www.openstreetmap.org player.vimeo.com www.loom.com")}; object-src 'none'; base-uri 'none'; form-action 'none'`;var To=".chat-transcript, .chat-composer-input, .card-text-scroll, .fw-pdf-pages, .fw-pdf-page-text, .fw-audio-tr-text, .fw-social-text, .fw-doc-excerpt, .fw-unfurl-desc, .agent-prompt-block, .user-resized-h > .card-body, .user-resized-h .fw-social-card",Mo=".fw-code-pre, .fw-math-block",Ao=".chat-table-wrap, .chat-code-block pre, .fw-table-scroll, .fw-text-preview, .card-answer, .term-face",Us=`${To}, ${Mo}, ${Ao}`;function Bo(e,t){let o=e.si.boxById.get(t);if(o)return`Box: ${o.title||"Box"}`;let n=e.title(t)||e.si.cardById.get(t)?.text.split(`
`)[0]||t;return n.length>60?`${n.slice(0,59)}\u2026`:n}function hn(e,t,o){let n=e.si.cardById.get(t.dataset.stampCard||"");if(!n)return;let r=n.author==="imported"?"imported":n.author&&n.author!=="user"?e.who(n.author):"An agent",i=pn(t.dataset.stamp,r,n.lastError);i.sentence&&(Oe(t,s=>{s.append(l("p",{text:i.sentence}));let a=i.action;if(a){let c=l("button",{type:"button",class:"btn primary",text:a.label});c.addEventListener("click",()=>{re(),a.id==="run"?e.handlers.onRunCard(n.id):a.id==="adopt"?e.handlers.onAdoptCard(n):e.handlers.onCancelCard(n.id)}),s.append(c)}},"What this status means"),e.pinned(o))}function Ro(e,t,o){let n=[],r=0,i=s=>{s!==t.id&&(r++,n.length<50&&n.push(s))};if(o==="wired")for(let s of e.si.getIncidentWires(t.id))s.toId===t.id&&i(s.fromId);else if(o==="box"&&t.boxId)for(let s of e.si.membersByBoxId.get(t.boxId)??[])i(s);else if(o==="field")for(let s of e.si.cardById.keys()){if(n.length>=50){r=e.si.cardById.size-(e.si.cardById.has(t.id)?1:0);break}i(s)}return{ids:n,total:r}}function bn(e,t){let o=e.si.cardById.get(t.dataset.scopeCard||""),n=o?e.scope(o):void 0;if(!o||!n)return;let{ids:r,total:i}=Ro(e,o,n.mode);Oe(t,s=>{if(s.append(l("p",{class:"pop-title",text:bt(n)})),r.length){let h=l("ul",{class:"pop-list"});for(let g of r)h.append(l("li",{text:Bo(e,g)}));i>r.length&&h.append(l("li",{class:"pop-more",text:`and ${i-r.length} more`})),s.append(h)}let a=l("div",{class:"pop-choices",role:"group","aria-label":"What it sees"}),c=[["none","Nothing else"],["wired","Wired Tinks"],["box","This box"],["field","Everything here"]];for(let[h,g]of c){let f=l("button",{type:"button",class:"seg-btn","aria-pressed":String(h===n.mode),text:g});h==="box"&&!o.boxId&&(f.disabled=!0,f.title="This Tink is not in a box"),f.addEventListener("click",()=>{re(),e.handlers.onAgentSpecChange(o,{sees:h})}),a.append(f)}s.append(a)},"What this Tink sees"),e.pinned(!0)}function xn(e,t){let o=e.si.cardById.get(t.dataset.receiptCard||""),n=o?.meta?.receipt;!o||!n||(Oe(t,r=>{if(r.append(l("p",{text:un(n)})),o.meta?.sessionId||n.sessionId){let i=l("button",{type:"button",class:"btn",text:"Start a new session"});i.title="The next run starts fresh instead of continuing this conversation",i.addEventListener("click",()=>{re(),e.handlers.onResetSession(o.id)}),r.append(i)}},"Run details"),e.pinned(!0))}var Po=[["Ink","#141412"],["White","#ffffff"],["Yellow","#facc15"],["Red","#dc2626"],["Blue","#2563eb"],["Green","#16a34a"],["Purple","#7c3aed"]],xt=e=>e[0].toUpperCase()+e.slice(1),yn=(e,t,o)=>Math.max(t,Math.min(o,e));function wn(e){let t=e.src();if(!t)return;let o=e.sheet,n=t.ts()??{},r=t.button(),i=o.contains(document.activeElement)?[...o.querySelectorAll("button,input")].indexOf(document.activeElement):-1,s=(u,b)=>t.setTs(Se({...n,[u]:n[u]===b?void 0:b,...u==="preset"?{font:void 0}:{}})),a=(u,...b)=>l("div",{class:"ts-row",role:"group","aria-label":u},l("span",{class:"menu-seg-label",text:u}),l("div",{class:"ts-opts"},...b)),c=(u,b,m,p="",x="")=>{let v=l("button",{type:"button",class:`ts-btn ${p}`,text:u,"aria-pressed":String(b),...x?{"aria-label":x,title:x}:{}});return v.addEventListener("click",m),v},h=(u,b,m,p="")=>c(u,n[b]===m,()=>s(b,m),p),g=(u,b)=>{let m=l("input",{type:"color",class:"backdrop-custom ts-color",title:`${b}: any colour`,"aria-label":`${b}: any colour`,value:n[u]||"#141412"});return m.addEventListener("change",()=>t.setTs(Se({...n,[u]:m.value}))),a(b,...Po.map(([p,x])=>{let v=c("",n[u]===x,()=>s(u,x),"ts-sw",`${b} ${p}`);return v.style.setProperty("--sw",x),v}),m)},f=l("button",{type:"button",class:"btn",text:"\u2715","aria-label":"Close Style",title:"Close (Esc)"});f.addEventListener("click",()=>e.close(!0));let d=[l("div",{class:"dialog-head"},l("span",{text:"Style"}),f)];if(!r){let u=t.color();d.push(a("Colour",...ie.map(b=>{let m=c("",u===b,()=>(t.paint(b),e.redraw()),"swatch",`Colour ${b}`);return m.dataset.color=b,m})))}if(!t.plain)if(d.push(a("Font",...mt.map(u=>h(xt(u),"preset",u,`ts-pre tsp-${u}`)))),r||d.push(a("Behind",...[["None",void 0],...ft.map(u=>[xt(u),u])].map(([u,b])=>h(u,"bg",b)))),d.push(g("color",r?"Text":"Ink")),r){if(d.push(a("Shape",...gt.map(u=>h(xt(u),"shape",u==="pill"&&!n.shape?void 0:u)))),d.push(a("Size",...[["S",13],["M",16],["L",22]].map(([u,b])=>h(u,"size",b)))),d.push(g("fill","Fill")),r.setLink){let u=l("datalist",{id:"tk-btn-to"});for(let[m,p]of e.targets())u.append(l("option",{value:m,label:p}));let b=l("input",{type:"text",class:"ts-link",placeholder:"https://\u2026, a Tink or a thought","aria-label":"Link: a web address, a Tink or a thought",list:"tk-btn-to",value:r.link});b.addEventListener("change",()=>r.setLink(b.value.trim())),b.addEventListener("keydown",m=>m.key==="Enter"&&(m.preventDefault(),b.blur())),d.push(a("Link",b,u))}}else{let u=n.size??14,b=m=>t.setTs(Se({...n,size:m}));d.push(a("Size",c("A\u2212",!1,()=>b(yn(u-(u>24?4:2),10,96)),"","Smaller text"),c(`${Math.round(u)}`,!1,()=>b(void 0),"ts-num",`Text size ${Math.round(u)}: press for the usual size`),c("A+",!1,()=>b(yn(u+(u>=24?4:2),10,96)),"","Larger text"))),d.push(a("Align",...[["left","Left"],["center","Centre"],["right","Right"]].map(([m,p])=>c(p,(n.align??"left")===m,()=>t.setTs(Se({...n,align:m==="left"?void 0:m}))))))}o.replaceChildren(...d),i>=0&&o.querySelectorAll("button,input")[i]?.focus({preventScroll:!0})}var No={"#1e1e1c":"Ink","#2563eb":"Blue","#dc2626":"Red","#16a34a":"Green","#d97706":"Amber","#7c3aed":"Purple"},_o=/Mac|iPhone|iPad/.test(navigator.platform)?"\u2318":"Ctrl+";function vn(e,t){let o=l("div",{class:"fw-sketch-colors",role:"group","aria-label":"Ink colour"});for(let i of Gt){let s=No[i]??i,a=l("button",{type:"button",class:"fw-sketch-swatch","data-ink":i,"aria-label":`Ink ${s}`,title:`Ink colour: ${s}`});i!=="#1e1e1c"&&(a.style.background=i),a.addEventListener("click",()=>t.ink(i)),o.appendChild(a)}let n=l("div",{class:"fw-sketch-tools",role:"group","aria-label":"Drawing tools"});for(let i of qt){let s=l("button",{type:"button",class:"fw-sketch-btn","data-w":String(i.w),"aria-label":`Pen size ${i.label}`,title:`Pen size ${i.label}`,text:i.label});s.addEventListener("click",()=>t.width(i.w)),n.appendChild(s)}let r=(i,s,a={})=>{let c=l("button",{type:"button",class:"fw-sketch-btn",text:i,...a});return c.addEventListener("click",s),c};n.append(r("Select",t.select,{"data-sketch-select":"1"}),r("Erase",t.erase,{"data-sketch-erase":"1"}),r("\u21B6 Undo",t.undo,{title:`Undo last stroke (${_o}Z)`}),r("Clear",t.clear,{title:"Clear all freehand ink here"}),r("Done",t.done,{class:"fw-sketch-btn done",title:"Finish drawing (Esc)"})),e.append(o,n)}var Le="tinking:blueprints:v1",Oo=new Set(ie),Do={mint:"sage",green:"sage",rose:"peach",pink:"peach",coral:"peach",yellow:"butter",blue:"sky",purple:"lavender",default:"paper"},wt=new Set(mn),me=new Set(["top","right","bottom","left"]),Ho=new Set(["session","sessionid","session_id","sessionmode","cwd","dir","repo"]),Fo=/^\s*\/(?:ai|agent|claude|claude-code|codex|openai-codex|agy|antigravity|gemini|gemini-cli|chat|sh|term|every|trigger|cron)(?:\s|\[|$)/i;function Wo(e){return Fo.test(e)}var kn=0;function $e(e){let t=new Uint8Array(5);if(globalThis.crypto&&typeof globalThis.crypto.getRandomValues=="function")globalThis.crypto.getRandomValues(t);else{let r=(Date.now()^++kn*2654435761)>>>0;for(let i=0;i<t.length;i++)r=r*1664525+1013904223>>>0,t[i]=r&255}let o="";for(let r=0;r<t.length;r++)o+=t[r].toString(16).padStart(2,"0");let n=(++kn&255).toString(16).padStart(2,"0");return`${e}_${o}${n}`}function fe(e,t="paper"){if(typeof e!="string")return t;let o=e.trim().toLowerCase();return Oo.has(o)?o:Do[o]??t}function zo(e){let t=[],o=/([a-zA-Z_][a-zA-Z0-9_-]*)\s*([=:])\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))|([^\s,\]=:]+)/g,n;for(;(n=o.exec(e))!==null;)if(n[1]!==void 0){let r=n[1].toLowerCase();if(Ho.has(r))continue;let i=n[2]||"=";n[3]!==void 0?t.push(`${n[1]}${i}"${n[3]}"`):n[4]!==void 0?t.push(`${n[1]}${i}'${n[4]}'`):t.push(`${n[1]}${i}${n[5]??""}`)}else n[6]&&t.push(n[6]);return t.length>0?`[${t.join(" ")}]`:""}function Te(e,t){let o=String(e??"").replace(/\r\n/g,`
`);o.includes("[[file:")&&(o=o.replace(/^[ \t]*\[\[file:[^\][]+\]\][ \t]*(?:\n|$)/gm,"").replace(/[ \t]*\[\[file:[^\][]+\]\]/g,""));let n=o.split(`
`);if(n.length>0){let i=n[0].match(/^(\s*\/[a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])+)([\s\S]*)$/);if(i){let s=i[1],a=i[2],c=i[3]??"",h=[],g=/\[([^\]]*)\]/g,f;for(;(f=g.exec(a))!==null;){let b=zo(f[1]??"");b&&h.push(b)}let d=h.length>0?` ${h.join(" ")}`:"",u=c?/^\s/.test(c)?c:` ${c}`:"";n[0]=`${s}${d}${u}`}}return o=n.join(`
`).replace(/\n{3,}/g,`

`).trimEnd(),t&&t.size>0&&o.includes("[[tink:")&&(o=o.replace(/\[\[tink:([A-Za-z0-9_.:-]+)(\|[^\][]+)?\]\]/g,(r,i,s)=>{let a=t.get(i);return a?`[[tink:${a}${s??""}]]`:r})),o}function ze(e){return`${String(e||"blueprint").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,56)||"blueprint"}.blueprint.json`}function We(e,t){let o=String(t.name??"").trim();if(!o)throw new Error("Blueprint name is required.");let n=new Set(t.cardIds??[]),r=new Map,i=new Map;if(t.boxId){let p=e.boxes.find(x=>x.id===t.boxId);if(p){r.set(p.id,p);for(let x of e.cards)x.boxId===p.id&&i.set(x.id,x)}}for(let p of e.cards)n.has(p.id)&&i.set(p.id,p);if(i.size>0)for(let p of e.boxes){if(r.has(p.id))continue;let x=e.cards.filter(v=>v.boxId===p.id);x.length>0&&x.every(v=>i.has(v.id))&&r.set(p.id,p)}let s=[...r.values()],a=[...i.values()];if(s.length===0&&a.length===0)throw new Error("Select a Box or at least one Tink to save as a Blueprint.");let c=1/0,h=1/0;for(let p of s)p.x<c&&(c=p.x),p.y<h&&(h=p.y);for(let p of a)p.x<c&&(c=p.x),p.y<h&&(h=p.y);Number.isFinite(c)||(c=0),Number.isFinite(h)||(h=0);let g=new Map,f=new Map,d=new Map;s.forEach((p,x)=>{let v=`b${x+1}`;g.set(p.id,v),d.set(p.id,v)}),a.forEach((p,x)=>{let v=`c${x+1}`;f.set(p.id,v),d.set(p.id,v)});let u=s.map(p=>{let x=Ie(p.border),v=p.collapsed&&p.expandedW?p.expandedW:p.w,S=p.collapsed&&p.expandedH?p.expandedH:p.h;return{relId:g.get(p.id),title:String(p.title||"Box").trim()||"Box",dx:Math.round(p.x-c),dy:Math.round(p.y-h),w:Math.max(140,Math.round(v||420)),h:Math.max(80,Math.round(S||280)),color:fe(p.color),...x?{border:x}:{}}}),b=a.map(p=>{let x=p.boxId&&g.has(p.boxId)?g.get(p.boxId):null;return{relId:f.get(p.id),text:Te(p.text,f),dx:Math.round(p.x-c),dy:Math.round(p.y-h),w:Math.max(140,Math.round(p.w||248)),h:Math.max(56,Math.round(p.h||98)),color:fe(p.color),boxRelId:x}}),m=[];for(let p of e.wires){let x=d.get(p.fromId),v=f.get(p.toId);!x||!v||m.push({fromRelId:x,toRelId:v,kind:wt.has(p.kind)?p.kind:"flow",label:String(p.label??""),...p.fromSide&&me.has(p.fromSide)?{fromSide:p.fromSide}:{},...p.toSide&&me.has(p.toSide)?{toSide:p.toSide}:{},...p.live?{live:!0}:{}})}return{kind:"tinking.blueprint",version:1,id:$e("bp"),name:o.slice(0,120),description:String(t.description??"").trim().slice(0,360),...t.category?{category:String(t.category).trim().slice(0,48)}:{},createdAt:new Date().toISOString(),boxes:u,cards:b,wires:m}}function Ue(e){let t=1/0,o=1/0,n=-1/0,r=-1/0;for(let i of e.boxes)i.dx<t&&(t=i.dx),i.dy<o&&(o=i.dy),i.dx+i.w>n&&(n=i.dx+i.w),i.dy+i.h>r&&(r=i.dy+i.h);for(let i of e.cards)i.dx<t&&(t=i.dx),i.dy<o&&(o=i.dy),i.dx+i.w>n&&(n=i.dx+i.w),i.dy+i.h>r&&(r=i.dy+i.h);return Number.isFinite(t)?{minX:t,minY:o,w:Math.max(140,Math.round(n-t)),h:Math.max(80,Math.round(r-o))}:{minX:0,minY:0,w:320,h:200}}function vt(e,t){let o=Math.round(Number(t.x)||0),n=Math.round(Number(t.y)||0),r=new Map,i=new Map,s=new Map;for(let d of e.boxes){let u=$e("box");r.set(d.relId,u),s.set(d.relId,u)}for(let d of e.cards){let u=$e("card");i.set(d.relId,u),s.set(d.relId,u)}let a=e.boxes.map(d=>{let u=Ie(d.border);return{id:r.get(d.relId),title:d.title||"Box",x:o+Math.round(d.dx),y:n+Math.round(d.dy),w:Math.round(d.w),h:Math.round(d.h),color:fe(d.color),...u?{border:u}:{}}}),c=e.cards.map(d=>{let u=d.boxRelId&&r.has(d.boxRelId)?r.get(d.boxRelId):null,b=Te(d.text,i);return{id:i.get(d.relId),text:b,x:o+Math.round(d.dx),y:n+Math.round(d.dy),w:Math.round(d.w),h:Math.round(d.h),color:fe(d.color),boxId:u}}),h=[];for(let d of e.wires){let u=s.get(d.fromRelId),b=i.get(d.toRelId);!u||!b||h.push({id:$e("wire"),fromId:u,toId:b,kind:wt.has(d.kind)?d.kind:"flow",label:String(d.label??""),...d.fromSide&&me.has(d.fromSide)?{fromSide:d.fromSide}:{},...d.toSide&&me.has(d.toSide)?{toSide:d.toSide}:{},...d.live?{live:!0}:{}})}let g=Ue(e),f={};for(let[d,u]of s.entries())f[d]=u;return{boxes:a,cards:c,wires:h,idMap:f,bounds:{x:o+Math.round(g.minX),y:n+Math.round(g.minY),w:g.w,h:g.h}}}function Fe(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}var yt=/^[A-Za-z0-9_.:-]{1,80}$/;function ge(e){let t=e;if(typeof e=="string"){if(e.length>2e6)throw new Error("Blueprint file is too large (over 2 MB).");try{t=JSON.parse(e)}catch{throw new Error("Invalid JSON in Blueprint file.")}}if(!Fe(t))throw new Error("Blueprint must be a JSON object.");if(t.kind!=="tinking.blueprint")throw new Error('Not a Tinking Blueprint (expected kind "tinking.blueprint").');if(t.version!==1)throw new Error(`Unsupported Blueprint version: ${String(t.version)}.`);if(typeof t.name!="string"||!t.name.trim())throw new Error("Blueprint must have a non-empty name.");if(!Array.isArray(t.boxes)||!Array.isArray(t.cards)||!Array.isArray(t.wires))throw new Error("Blueprint must include boxes, cards, and wires arrays.");if(t.boxes.length>100||t.cards.length>300||t.wires.length>600)throw new Error("Blueprint exceeds maximum item limits.");if(t.boxes.length===0&&t.cards.length===0)throw new Error("Blueprint cannot be empty (needs at least one Box or Tink).");let o=new Set,n=new Set,r=new Set,i=t.boxes.map((d,u)=>{if(!Fe(d))throw new Error(`Invalid box at index ${u}.`);let b=typeof d.relId=="string"?d.relId.trim():"";if(!yt.test(b))throw new Error(`Invalid box relId at index ${u}.`);if(o.has(b))throw new Error(`Duplicate relId "${b}" in Blueprint.`);o.add(b),n.add(b);let m=Number(d.dx),p=Number(d.dy),x=Number(d.w),v=Number(d.h);if(!Number.isFinite(m)||!Number.isFinite(p)||!Number.isFinite(x)||!Number.isFinite(v))throw new Error(`Box "${b}" has non-finite coordinates or dimensions.`);if(x<=0||v<=0||x>8e3||v>8e3||Math.abs(m)>1e5||Math.abs(p)>1e5)throw new Error(`Box "${b}" dimensions are out of bounds.`);let S=typeof d.title=="string"&&d.title.trim().slice(0,160)||"Box",y=Ie(d.border);return{relId:b,title:S,dx:Math.round(m),dy:Math.round(p),w:Math.max(120,Math.round(x)),h:Math.max(60,Math.round(v)),color:fe(d.color),...y?{border:y}:{}}}),s=t.cards.map((d,u)=>{if(!Fe(d))throw new Error(`Invalid card at index ${u}.`);let b=typeof d.relId=="string"?d.relId.trim():"";if(!yt.test(b))throw new Error(`Invalid card relId at index ${u}.`);if(o.has(b))throw new Error(`Duplicate relId "${b}" in Blueprint.`);if(o.add(b),r.add(b),typeof d.text!="string")throw new Error(`Card "${b}" is missing text.`);if(d.text.length>8e4)throw new Error(`Card "${b}" text is too long.`);let m=Number(d.dx),p=Number(d.dy),x=Number(d.w),v=Number(d.h);if(!Number.isFinite(m)||!Number.isFinite(p)||!Number.isFinite(x)||!Number.isFinite(v))throw new Error(`Card "${b}" has non-finite coordinates or dimensions.`);if(x<=0||v<=0||x>4e3||v>4e3||Math.abs(m)>1e5||Math.abs(p)>1e5)throw new Error(`Card "${b}" dimensions are out of bounds.`);let S=null;if(d.boxRelId!==void 0&&d.boxRelId!==null&&d.boxRelId!==""){if(typeof d.boxRelId!="string"||!n.has(d.boxRelId))throw new Error(`Card "${b}" references unknown boxRelId "${String(d.boxRelId)}".`);S=d.boxRelId}return{relId:b,text:Te(d.text),dx:Math.round(m),dy:Math.round(p),w:Math.max(120,Math.round(x)),h:Math.max(48,Math.round(v)),color:fe(d.color),boxRelId:S}}),a=t.wires.map((d,u)=>{if(!Fe(d))throw new Error(`Invalid wire at index ${u}.`);let b=typeof d.fromRelId=="string"?d.fromRelId.trim():"",m=typeof d.toRelId=="string"?d.toRelId.trim():"";if(!o.has(b))throw new Error(`Wire at index ${u} references unknown fromRelId "${b}".`);if(!r.has(m))throw new Error(`Wire at index ${u} must target a valid card toRelId ("${m}").`);let p=typeof d.kind=="string"?d.kind.trim().toLowerCase():"flow";if(!wt.has(p))throw new Error(`Wire at index ${u} has invalid kind "${String(d.kind)}".`);let x=p;if(b===m&&x!=="loop")throw new Error(`Self-wire on "${b}" is only allowed for loop wires.`);let v=typeof d.label=="string"?d.label.slice(0,140):"",S=typeof d.fromSide=="string"&&me.has(d.fromSide)?d.fromSide:void 0,y=typeof d.toSide=="string"&&me.has(d.toSide)?d.toSide:void 0;return{fromRelId:b,toRelId:m,kind:x,label:v,...S?{fromSide:S}:{},...y?{toSide:y}:{},...d.live===!0?{live:!0}:{}}}),c=typeof t.id=="string"&&yt.test(t.id.trim())?t.id.trim():$e("bp"),h=typeof t.createdAt=="string"&&t.createdAt.trim()?t.createdAt.trim().slice(0,48):new Date().toISOString(),g=typeof t.description=="string"?t.description.trim().slice(0,360):"",f=typeof t.category=="string"&&t.category.trim()?t.category.trim().slice(0,48):void 0;return{kind:"tinking.blueprint",version:1,id:c,name:t.name.trim().slice(0,120),description:g,...f?{category:f}:{},createdAt:h,boxes:i,cards:s,wires:a}}var kt=[{kind:"tinking.blueprint",version:1,id:"starter-decision-scorecard",name:"Decision Scorecard",description:"Score competing options in a live /data table, compute weighted rankings, gate on a minimum threshold, and synthesize trade-offs with /ai.",category:"Strategy",createdAt:"2026-12-27T00:00:00.000Z",boxes:[{relId:"b1",title:"Decision Scorecard",dx:0,dy:0,w:1080,h:530,color:"sky",border:{fill:"soft"}}],cards:[{relId:"c1",boxRelId:"b1",dx:28,dy:56,w:332,h:220,color:"sky",text:["/data","| option | impact | confidence | effort |","| --- | --- | --- | --- |","| Local-first sync | 9 | 8 | 5 |","| Team blueprints | 8 | 9 | 3 |","| Mobile offline | 7 | 6 | 7 |","| Custom plugins | 6 | 5 | 8 |"].join(`
`)},{relId:"c2",boxRelId:"b1",dx:416,dy:56,w:316,h:170,color:"lavender",text:["/compute","map score = impact * 0.45 + confidence * 0.35 - effort * 0.2 | sort -score | filter score >= 5.5"].join(`
`)},{relId:"c3",boxRelId:"b1",dx:788,dy:56,w:256,h:120,color:"butter",text:"? count >= 1"},{relId:"c4",boxRelId:"b1",dx:416,dy:296,w:628,h:196,color:"peach",text:["/ai [wired]","Compare the top-ranked contenders that cleared the score bar against the full options table.","1. State a clear recommendation and why it wins on weighted value vs. effort.","2. Name the riskiest assumption to validate first and propose a 1-week milestone."].join(`
`)}],wires:[{fromRelId:"c1",toRelId:"c2",kind:"flow",label:"options",fromSide:"right",toSide:"left"},{fromRelId:"c2",toRelId:"c3",kind:"flow",label:"ranked",fromSide:"right",toSide:"left"},{fromRelId:"c3",toRelId:"c4",kind:"yes",label:"clears bar",fromSide:"bottom",toSide:"top"}]},{kind:"tinking.blueprint",version:1,id:"starter-scheduled-pulse-monitor",name:"Scheduled Pulse Monitor",description:"Run a recurring /every 30m heartbeat into a local /sh health probe and summarize anomalies or drift with /ai.",category:"Automation",createdAt:"2026-12-27T00:00:00.000Z",boxes:[{relId:"b1",title:"Scheduled Pulse Monitor",dx:0,dy:0,w:1100,h:356,color:"sage",border:{fill:"soft"}}],cards:[{relId:"c1",boxRelId:"b1",dx:28,dy:64,w:248,h:132,color:"butter",text:["/every 30m","Workspace & service health pulse"].join(`
`)},{relId:"c2",boxRelId:"b1",dx:332,dy:56,w:368,h:256,color:"sage",text:["/sh",'echo "=== Uptime ===" && uptime','echo "=== Disk ===" && df -h . | tail -n 1','echo "=== Git ===" && git status -sb 2>/dev/null || true'].join(`
`)},{relId:"c3",boxRelId:"b1",dx:756,dy:56,w:312,h:224,color:"peach",text:["/ai [wired]","Inspect the latest probe output for anomalies (high system load, low disk headroom, unexpected dirty state, or command errors).","Reply with a calm 2-line status verdict and any action required."].join(`
`)}],wires:[{fromRelId:"c1",toRelId:"c2",kind:"flow",label:"every 30m",fromSide:"right",toSide:"left"},{fromRelId:"c2",toRelId:"c3",kind:"flow",label:"probe log",fromSide:"right",toSide:"left"}]},{kind:"tinking.blueprint",version:1,id:"starter-story-conversion-funnel",name:"Story & Conversion Funnel",description:"Chain four product narrative stages into an /ai critique & copy synthesizer demonstrating transitive Sees: Wired across hops.",category:"Product & Copy",createdAt:"2026-12-27T00:00:00.000Z",boxes:[{relId:"b1",title:"Story & Conversion Funnel",dx:0,dy:0,w:1180,h:492,color:"butter",border:{fill:"soft"}}],cards:[{relId:"c1",boxRelId:"b1",dx:28,dy:56,w:248,h:164,color:"paper",text:["**1. Hook & Arrival**","Who arrives and what immediate tension brought them?","- Audience: Builders juggling scattered docs & tabs","- Headline: Think, wire, and run on one calm canvas"].join(`
`)},{relId:"c2",boxRelId:"b1",dx:320,dy:56,w:248,h:164,color:"sky",text:["**2. First Aha (30s)**","What tactile win happens before any setup?","- Drop two Tinks, pull one wire, see live structure","- Zero sign-up gate before real value"].join(`
`)},{relId:"c3",boxRelId:"b1",dx:612,dy:56,w:248,h:164,color:"butter",text:["**3. Proof & Trust**","Why trust it with serious daily work?","- Plain-text JSON files you own locally","- Deterministic tables & gates before AI runs"].join(`
`)},{relId:"c4",boxRelId:"b1",dx:904,dy:56,w:248,h:164,color:"sage",text:["**4. Commit & CTA**","What clear next step closes the loop?","- Primary CTA: Start a fresh Thought","- Secondary CTA: Stamp a Starter Blueprint"].join(`
`)},{relId:"c5",boxRelId:"b1",dx:612,dy:268,w:540,h:190,color:"peach",text:["/ai [wired]","Read all 4 upstream funnel stages through the connected wire chain.","1. Diagnose the sharpest narrative drop-off or objection left unanswered.","2. Write crisp, high-conviction headline + subcopy pairs for Stages 1 to 4."].join(`
`)}],wires:[{fromRelId:"c1",toRelId:"c2",kind:"flow",label:"curiosity",fromSide:"right",toSide:"left"},{fromRelId:"c2",toRelId:"c3",kind:"flow",label:"aha",fromSide:"right",toSide:"left"},{fromRelId:"c3",toRelId:"c4",kind:"flow",label:"trust",fromSide:"right",toSide:"left"},{fromRelId:"c4",toRelId:"c5",kind:"flow",label:"full chain",fromSide:"bottom",toSide:"top"}]},{kind:"tinking.blueprint",version:1,id:"starter-three-angle-critique",name:"Three-Angle Critique",description:"Wire one Idea or Draft Tink into three parallel /ai lenses (Skeptic, User Psychology, Simplifier) and converge them into a final Synthesis.",category:"Thinking",createdAt:"2026-12-27T00:00:00.000Z",boxes:[{relId:"b1",title:"Three-Angle Critique",dx:0,dy:0,w:1180,h:640,color:"lavender",border:{fill:"soft"}}],cards:[{relId:"c1",boxRelId:"b1",dx:28,dy:224,w:284,h:184,color:"paper",text:["**Idea / Draft**","Replace this Tink with your product pitch, design spec, essay draft, or architecture proposal.","","Core thesis: Reusable spatial tools let teams share how they think, not just static docs."].join(`
`)},{relId:"c2",boxRelId:"b1",dx:380,dy:56,w:364,h:168,color:"peach",text:["/ai [wired]","**Lens 1: Skeptic**","Steelman the toughest critique of this draft. Expose hidden assumptions, edge cases, operational risks, and reasons it could fail."].join(`
`)},{relId:"c3",boxRelId:"b1",dx:380,dy:248,w:364,h:168,color:"sky",text:["/ai [wired]","**Lens 2: User Psychology**","Evaluate how a real person feels encountering this for the first time. Where is the cognitive friction, hesitation, or moment of delight?"].join(`
`)},{relId:"c4",boxRelId:"b1",dx:380,dy:440,w:364,h:168,color:"sage",text:["/ai [wired]","**Lens 3: Simplifier**","Cut 40% of scope, steps, or jargon while making the core value twice as clear. Propose the smallest version worth shipping now."].join(`
`)},{relId:"c5",boxRelId:"b1",dx:812,dy:212,w:340,h:216,color:"lavender",text:["/ai [wired]","**Synthesis**","Weigh the Skeptic, User Psychology, and Simplifier lenses alongside the original draft. Resolve trade-offs into a decisive revision and 3 next steps."].join(`
`)}],wires:[{fromRelId:"c1",toRelId:"c2",kind:"flow",label:"draft",fromSide:"right",toSide:"left"},{fromRelId:"c1",toRelId:"c3",kind:"flow",label:"draft",fromSide:"right",toSide:"left"},{fromRelId:"c1",toRelId:"c4",kind:"flow",label:"draft",fromSide:"right",toSide:"left"},{fromRelId:"c2",toRelId:"c5",kind:"flow",label:"skeptic",fromSide:"right",toSide:"left"},{fromRelId:"c3",toRelId:"c5",kind:"flow",label:"psychology",fromSide:"right",toSide:"left"},{fromRelId:"c4",toRelId:"c5",kind:"flow",label:"simplifier",fromSide:"right",toSide:"left"}]}];function Ct(e){if(e!==void 0)return e;try{return globalThis.localStorage??null}catch{return null}}function he(e){let t=Ct(e);if(!t)return[];try{let o=t.getItem(Le);if(!o)return[];let n=JSON.parse(o);if(!Array.isArray(n))return[];let r=[];for(let i of n)try{r.push(ge(i))}catch{}return r}catch{return[]}}function Me(e,t){let o=ge(e),n=Ct(t),r=he(n).filter(s=>s.id!==o.id),i=[o,...r].slice(0,200);if(n)try{n.setItem(Le,JSON.stringify(i))}catch{}return i}function Et(e,t){let o=Ct(t),n=he(o).filter(r=>r.id!==e);if(o)try{o.setItem(Le,JSON.stringify(n))}catch{}return n}function Ve(e){let t=ze(e.name),o=new Blob([JSON.stringify(e,null,2)+`
`],{type:"application/json"}),n=URL.createObjectURL(o),r=l("a",{href:n,download:t});return document.body.append(r),r.click(),r.remove(),window.setTimeout(()=>URL.revokeObjectURL(n),2500),t}function It(e,t,o,n){let i=[];for(let u of e.boxes)i.push({x:u.x,y:u.y,w:u.w||420,h:u.h||280});for(let u of e.cards)i.push({x:u.x,y:u.y,w:u.w||248,h:u.h||120});let s=t.w>=o,a=Math.round(s?t.x+(t.w-o)/2:t.x+16),c=Math.round(t.h>=n?t.y+(t.h-n)/2:t.y+16),h=(u,b)=>{for(let m=0;m<i.length;m++){let p=i[m];if(p.x<u+o+44&&p.x+p.w>u-44&&p.y<b+n+44&&p.y+p.h>b-44)return!1}return!0};if(h(a,c))return{x:a,y:c};let g=Math.max(180,Math.round(o*.55)+44),f=Math.max(160,Math.round(n*.55)+44),d=[[0,n+44+12],[o+44+12,0],[0,-(n+44+12)],[-(o+44+12),0]];for(let[u,b]of d)if(h(a+u,c+b))return{x:a+u,y:c+b};for(let u=1;u<=18;u++)for(let b=-u;b<=u;b++)for(let m=-u;m<=u;m++){if(Math.max(Math.abs(m),Math.abs(b))!==u)continue;let p=a+m*g,x=c+b*f;if(h(p,x))return{x:p,y:x}}return{x:a,y:c+n+44+12}}async function je(e,t,o){let n=e.doc(),r=n.revision??0,i=Ue(t),s=o??It(n,e.viewWorldRect(),i.w,i.h),a={x:Math.round(s.x-i.minX),y:Math.round(s.y-i.minY)},c=vt(t,a),h=0;for(let g of c.boxes)await e.sync({action:"put_box",box:g}),h++;for(let g of c.cards){let f=Wo(g.text);await e.sync({action:"put_card",card:g,...f?{holdRun:!0}:{}}),h++}for(let g of c.wires)await e.sync({action:"put_wire",wire:g}),h++;return h>1&&e.recordUndoGroup(h,r),e.selectStamped(c.boxes.map(g=>g.id),c.cards.map(g=>g.id)),e.toast(`Dropped \u201C${t.name}\u201D`),c}var Uo=`
dialog.fw-dialog.bp-dialog{width:min(720px,calc(100vw - 24px));max-width:none;height:min(740px,85vh,calc(100dvh - 28px));max-height:min(85vh,calc(100dvh - 28px));display:flex;flex-direction:column;overflow:hidden}
dialog.fw-dialog.bp-save-dialog{width:min(460px,calc(100vw - 24px));max-width:none}
.bp-head-right{display:flex;align-items:center;gap:8px}
.bp-kbd{font:500 11px var(--font-mono);color:var(--text-secondary);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px}
.bp-toolbar{padding:12px 16px 10px;border-bottom:1px solid var(--rule);display:flex;flex-direction:column;gap:8px;background:var(--void)}
.bp-toolbar .srch{display:flex;width:100%}
.bp-toolbar .dialog-input{padding:8px 30px 8px 11px;font-size:13px}
.bp-scroll{padding:14px 16px 20px;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:18px;flex:1 1 auto;min-height:0}
.bp-sec{display:flex;flex-direction:column;gap:10px}
.bp-sec-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.bp-sec-title{display:flex;align-items:center;gap:7px;font:700 11.5px/1.2 var(--font-mono);letter-spacing:.05em;text-transform:uppercase;color:var(--text-muted)}
.bp-count{font:600 10.5px/1 var(--font-mono);padding:2px 6px;border-radius:999px;background:var(--chrome-hover);color:var(--text-secondary)}
.bp-sec-acts{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.bp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:10px}
.bp-card{position:relative;display:flex;flex-direction:column;justify-content:space-between;gap:10px;padding:12px 13px 12px 15px;border-radius:13px;border:1px solid var(--border-subtle);background:var(--bg-surface);color:var(--text-primary);box-shadow:var(--shadow-pill);transition:border-color .14s ease,transform .14s ease}
.bp-card:hover{border-color:var(--border-strong)}
.bp-card::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:3.5px;border-radius:0 4px 4px 0;background:var(--bp-accent,var(--border-strong))}
.bp-card[data-color="sky"]{--bp-accent:var(--wash-sky-border)}
.bp-card[data-color="butter"]{--bp-accent:var(--wash-butter-border)}
.bp-card[data-color="sage"]{--bp-accent:var(--wash-sage-border)}
.bp-card[data-color="peach"]{--bp-accent:var(--wash-peach-border)}
.bp-card[data-color="lavender"]{--bp-accent:var(--wash-lavender-border)}
.bp-card-top{display:flex;flex-direction:column;gap:5px}
.bp-card-title-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.bp-card-title{font:700 13.5px/1.3 var(--font-sans);color:var(--text-primary)}
.bp-cat{font:600 10px/1.2 var(--font-mono);padding:2px 6px;border-radius:5px;background:var(--bg-subtle);color:var(--text-secondary);white-space:nowrap}
.bp-card-desc{font:400 12.2px/1.42 var(--font-sans);color:var(--text-secondary);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.bp-pills{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-top:2px}
.bp-pill{font:600 10.5px/1.2 var(--font-mono);padding:2px 6.5px;border-radius:6px;background:var(--bg-subtle);color:var(--text-secondary)}
.bp-pill.cmd{background:var(--accent-soft);color:var(--accent-text)}
.bp-card-acts{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--border-subtle)}
.bp-card-acts-sub{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.bp-empty{padding:14px 16px;border-radius:12px;border:1px dashed var(--border-strong);background:var(--bg-subtle);color:var(--text-secondary);font-size:12.5px;line-height:1.45;display:flex;flex-direction:column;gap:8px}
.bp-save-meta{padding:8px 10px;border-radius:9px;background:var(--bg-subtle);color:var(--text-secondary);font:500 11.5px/1.4 var(--font-mono)}
.bp-save-acts{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:4px}
.bp-save-acts-right{display:flex;align-items:center;gap:8px;margin-left:auto;flex-wrap:wrap}
#bp-register-offer{position:fixed;bottom:calc(96px + var(--sb,0px));left:50%;transform:translateX(-50%);z-index:92;display:flex;align-items:center;gap:8px;padding:7px 10px 7px 14px;border-radius:999px;background:var(--bg-elevated);color:var(--text-primary);border:1px solid var(--border-strong);box-shadow:var(--shadow-float);font:600 12px/1.3 var(--font-sans);max-width:calc(100vw - 24px)}
#bp-register-offer span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:640px){
  dialog.fw-dialog.bp-dialog{width:calc(100vw - 12px);max-width:calc(100vw - 12px);height:calc(100dvh - 16px - var(--st,0px) - var(--sb,0px));max-height:calc(100dvh - 16px - var(--st,0px) - var(--sb,0px))}
  dialog.fw-dialog.bp-save-dialog{width:calc(100vw - 16px);max-width:calc(100vw - 16px)}
  .bp-kbd{display:none}
  .bp-grid{grid-template-columns:1fr}
  .bp-card-acts .btn,.bp-sec-acts .btn{min-height:40px}
}
`;function St(){document.getElementById("blueprints-css")||document.head.append(l("style",{id:"blueprints-css",text:Uo}))}function Vo(e){return e.boxes[0]&&e.boxes[0].color!=="paper"?e.boxes[0].color:e.cards.find(o=>o.color!=="paper")?.color??e.boxes[0]?.color??"paper"}function jo(e){let t=[],o=new Set,n=r=>{o.has(r)||(o.add(r),t.push(r))};for(let r of e.cards){let i=(r.text||"").trimStart().split(`
`)[0]?.trim()??"";/^\/(?:data|records|types|table|csv|sheet)(?:\s|\(|\[|$)/i.test(i)?n("/data"):/^\/compute(?:\s|$)/i.test(i)||/```compute\b/i.test(r.text)?n("/compute"):/^(?:\?|\/if)(?:\s|$)/i.test(i)?n("?"):/^\/(?:every|trigger|cron)(?:\s|$)/i.test(i)?n("/every"):/^\/(?:sh|term)(?:\s|\[|$)/i.test(i)?n("/sh"):/^\/chat(?:\s|\[|$)/i.test(i)?n("/chat"):/^\/(?:browser|preview|site|iframe)(?:\s|\[|$)/i.test(i)?n("/browser"):/^\/ask(?:\s|$)/i.test(i)?n("/ask"):/^\/(?:ai|agent|claude|claude-code|codex|openai-codex|agy|antigravity|gemini|gemini-cli)(?:\s|\[|$)/i.test(i)&&n("/ai")}return t.slice(0,5)}function Cn(e,t){if(!t)return!0;let o=[e.name,e.description,e.category??"",...e.boxes.map(n=>n.title),...e.cards.map(n=>n.text.slice(0,240))].join(" ").toLowerCase();return t.split(/\s+/).filter(Boolean).every(n=>o.includes(n))}function Go(e,t){if(t.boxId){let r=e.boxes.find(i=>i.id===t.boxId);if(r?.title&&!/^Box(?:\s+\d+)?$/i.test(r.title.trim()))return r.title.trim().slice(0,72)}let o=new Set(t.cardIds??[]),n=e.cards.find(r=>o.has(r.id))??(t.boxId?e.cards.find(r=>r.boxId===t.boxId):void 0);if(n){let r=(n.text||"").trim().split(`
`)[0]??"",s=(r.match(/\*\*([^*]+)\*\*/)?.[1]??r).replace(/^#+\s*/,"").replace(/^\/[a-zA-Z0-9_-]+(?:\s*\[[^\]]*\])*\s*/,"").trim();if(s)return s.slice(0,64)}return t.boxId?"Box Blueprint":"Custom Blueprint"}function $t(e,t,o){St(),document.getElementById("bp-save-dialog")?.remove();let n=e.doc(),r=e.selection(),i={boxId:t?.boxId??(t?.cardIds?.length?void 0:r.boxId??void 0),cardIds:t?.cardIds??r.cardIds},s;try{s=We(n,{boxId:i.boxId,cardIds:i.cardIds,name:"Preview"})}catch(y){e.toast(X(y));return}let a=document.activeElement,c=l("dialog",{id:"bp-save-dialog",class:"fw-dialog bp-save-dialog","aria-labelledby":"bp-save-title"}),h=l("button",{type:"button",class:"btn",text:"\u2715","aria-label":"Close"});h.addEventListener("click",()=>c.close());let g=l("input",{type:"text",class:"dialog-input",placeholder:"e.g. Weekly Release Scorecard","aria-label":"Blueprint name",autocomplete:"off"});g.value=Go(n,i);let f=l("input",{type:"text",class:"dialog-input",placeholder:"Optional 1-line description of what it does","aria-label":"Blueprint description",autocomplete:"off"}),d=[];s.boxes.length>0&&d.push(`${s.boxes.length} Box${s.boxes.length===1?"":"es"}`),d.push(`${s.cards.length} Tink${s.cards.length===1?"":"s"}`),d.push(`${s.wires.length} Wire${s.wires.length===1?"":"s"}`);let u=l("div",{class:"bp-save-meta",text:`${d.join(" \xB7 ")} \xB7 Sanitized (fresh AI sessions, no outputs or local paths)`}),b=l("p",{class:"dialog-error",role:"alert"});b.hidden=!0;let m=()=>{let y=g.value.trim();if(!y)return b.textContent="Enter a name for this Blueprint.",b.hidden=!1,g.focus(),null;try{return We(e.doc(),{boxId:i.boxId,cardIds:i.cardIds,name:y,description:f.value.trim()})}catch(k){return b.textContent=X(k),b.hidden=!1,null}};g.addEventListener("input",()=>{b.hidden||(b.hidden=!0)});let p=l("button",{type:"button",class:"btn",text:"Cancel"});p.addEventListener("click",()=>c.close());let x=l("button",{type:"button",class:"btn",text:"Download .blueprint.json"});x.addEventListener("click",()=>{let y=m();if(!y)return;let k=Ve(y);c.close(),e.toast(`Downloaded ${k}`)});let v=l("button",{type:"submit",class:"btn primary",text:"Save to Library"}),S=l("form",{method:"dialog"},l("div",{class:"dialog-head"},l("span",{id:"bp-save-title",text:"Save as Blueprint"}),h),l("div",{class:"dialog-body"},u,l("label",{class:"dialog-section"},l("span",{class:"dialog-label",text:"Name"}),g),l("label",{class:"dialog-section"},l("span",{class:"dialog-label",text:"Description (optional)"}),f),b,l("div",{class:"bp-save-acts"},p,l("div",{class:"bp-save-acts-right"},x,v))));S.addEventListener("submit",y=>{y.preventDefault();let k=m();k&&(Me(k),c.close(),o?.(),e.toast(`Saved \u201C${k.name}\u201D to Your Blueprints`))}),c.append(S),c.addEventListener("click",y=>y.target===c&&c.close()),c.addEventListener("keydown",y=>y.stopPropagation()),c.addEventListener("close",()=>{c.remove(),a?.focus?.()}),document.body.append(c),c.showModal(),g.focus(),g.select()}function En(e,t){let o=l("div",{class:"bp-pills"});e.boxes.length>0&&o.append(l("span",{class:"bp-pill",text:`${e.boxes.length} Box${e.boxes.length===1?"":"es"}`})),o.append(l("span",{class:"bp-pill",text:`${e.cards.length} Tink${e.cards.length===1?"":"s"}`}),l("span",{class:"bp-pill",text:`${e.wires.length} Wire${e.wires.length===1?"":"s"}`}));for(let h of jo(e))o.append(l("span",{class:"bp-pill cmd",text:h}));let n=l("button",{type:"button",class:"btn primary",text:t.starter?"Drop onto Thought":"Drop here"});n.addEventListener("click",()=>{n.disabled=!0,t.onDrop(e)});let r=l("button",{type:"button",class:"btn",text:"Export",title:`Download ${ze(e.name)}`}),i=null;r.addEventListener("click",()=>{t.onExport(e),r.textContent="Exported \u2713",i!==null&&window.clearTimeout(i),i=window.setTimeout(()=>{i=null,r.textContent="Export"},1400)});let s=l("button",{type:"button",class:"btn",text:"Copy",title:"Copy Blueprint JSON to clipboard"}),a=null;s.addEventListener("click",()=>{let h=JSON.stringify(e,null,2)+`
`,g=()=>{s.textContent="Copied \u2713",a!==null&&window.clearTimeout(a),a=window.setTimeout(()=>{a=null,s.textContent="Copy"},1400)};if(navigator.clipboard?.writeText)navigator.clipboard.writeText(h).then(g,()=>{});else{let f=document.createElement("textarea");f.value=h,f.style.cssText="position:fixed;opacity:0",document.body.append(f),f.select();try{document.execCommand("copy")}catch{}f.remove(),g()}});let c=l("div",{class:"bp-card-acts-sub"},s,r);if(t.onDelete){let h=l("button",{type:"button",class:"btn danger",text:"Delete","aria-label":`Delete ${e.name}`});h.addEventListener("click",()=>t.onDelete(e)),c.append(h)}return l("article",{class:"bp-card","data-color":Vo(e),"data-bp-id":e.id},l("div",{class:"bp-card-top"},l("div",{class:"bp-card-title-row"},l("span",{class:"bp-card-title",text:e.name}),e.category?l("span",{class:"bp-cat",text:e.category}):null),e.description?l("p",{class:"bp-card-desc",text:e.description}):null,o),l("div",{class:"bp-card-acts"},c,n))}function In(e){let t=document.getElementById("blueprints-dialog");if(t?.open){t.close();return}t?.remove(),St();let o=document.activeElement,n=l("dialog",{id:"blueprints-dialog",class:"fw-dialog bp-dialog","aria-labelledby":"bp-title"}),r=l("button",{type:"button",class:"btn",text:"Done"});r.addEventListener("click",()=>n.close());let i=l("div",{class:"dialog-head"},l("span",{id:"bp-title",text:"Blueprints & Starter Recipes"}),l("div",{class:"bp-head-right"},l("kbd",{class:"bp-kbd",text:"Shift B"}),r)),s=l("input",{type:"search",class:"dialog-input",placeholder:"Filter blueprints, starter recipes, or commands (/data, /ai, /browser, /sh)\u2026","aria-label":"Filter blueprints and starter recipes"}),a=l("div",{class:"bp-toolbar"},te(s)),c=l("div",{class:"bp-scroll"}),h=e.selection(),g=!!(h.boxId||h.cardIds.length>=2),f=b=>{n.close(),je(e,b).catch(m=>e.toast(X(m)))},d=b=>{let m=Ve(b);e.toast(`Exported ${m}`)},u=()=>{let b=s.value.trim().toLowerCase(),p=he().filter(E=>Cn(E,b)),x=kt.filter(E=>Cn(E,b)),v=l("div",{class:"bp-sec-acts"});if(g){let E=l("button",{type:"button",class:"btn primary",text:"+ Save current selection"});E.addEventListener("click",()=>{$t(e,void 0,u)}),v.append(E)}let S=l("button",{type:"button",class:"btn",text:"Import .blueprint.json"});S.addEventListener("click",()=>{e.chooseFile(E=>{E.text().then($=>{try{let T=ge($);Me(T),u(),e.toast(`Imported \u201C${T.name}\u201D`)}catch(T){e.toast(X(T))}},$=>e.toast(X($)))},".blueprint.json,.json,application/json")}),v.append(S);let y=l("section",{class:"bp-sec","aria-label":"Your Blueprints"},l("div",{class:"bp-sec-head"},l("div",{class:"bp-sec-title"},l("span",{text:"Your Blueprints"}),l("span",{class:"bp-count",text:String(p.length)})),v));if(p.length===0)y.append(l("div",{class:"bp-empty"},l("span",{text:b?`No saved Blueprints match \u201C${s.value.trim()}\u201D.`:"No custom Blueprints saved yet. Select any Box or multi-Tink workflow to save it here, or import a .blueprint.json file."})));else{let E=l("div",{class:"bp-grid"});for(let $ of p)E.append(En($,{starter:!1,onDrop:f,onExport:d,onDelete:T=>{Et(T.id),u(),e.toast(`Deleted \u201C${T.name}\u201D`)}}));y.append(E)}let k=l("section",{class:"bp-sec","aria-label":"Starter Recipes"},l("div",{class:"bp-sec-head"},l("div",{class:"bp-sec-title"},l("span",{text:"Starter Recipes"}),l("span",{class:"bp-count",text:String(x.length)}))));if(x.length===0)k.append(l("div",{class:"bp-empty"},l("span",{text:`No Starter Recipes match \u201C${s.value.trim()}\u201D.`})));else{let E=l("div",{class:"bp-grid"});for(let $ of x)E.append(En($,{starter:!0,onDrop:f,onExport:d}));k.append(E)}c.replaceChildren(y,k)};s.addEventListener("input",u),u(),n.append(i,a,c),n.addEventListener("click",b=>b.target===n&&n.close()),n.addEventListener("keydown",b=>b.stopPropagation()),n.addEventListener("close",()=>{n.remove(),o?.focus?.()}),document.body.append(n),n.showModal(),s.focus()}function qo(e,t){if(he().some(c=>c.id===t.id&&c.name===t.name))return;St(),document.getElementById("bp-register-offer")?.remove();let n=null,r=()=>{n!==null&&window.clearTimeout(n),a.remove()},i=l("button",{type:"button",class:"btn primary",text:"Save to Your Blueprints"});i.addEventListener("click",()=>{Me(t),r(),e.toast(`Saved \u201C${t.name}\u201D to Your Blueprints`)});let s=l("button",{type:"button",class:"btn",text:"\u2715","aria-label":"Dismiss"});s.addEventListener("click",r);let a=l("div",{id:"bp-register-offer",role:"status"},l("span",{text:`Add \u201C${t.name}\u201D to Your Blueprints?`}),i,s);document.body.append(a),n=window.setTimeout(r,9500)}async function Sn(e,t,o){let n;try{n=ge(t)}catch(r){return e.toast(X(r)),!1}try{return await je(e,n,o),qo(e,n),!0}catch(r){return e.toast(X(r)),!1}}var Ko=60,Ae=new Set(ie),Z=e=>typeof e=="number"&&Number.isFinite(e)?e:0;function Lt(e,t){return Z(e.y)-Z(t.y)||Z(e.x)-Z(t.x)||(e.id<t.id?-1:e.id>t.id?1:0)}function Tt(e){let t=[...e].sort(Lt),o=[],n=[],r=0,i=()=>{n.sort((s,a)=>Z(s.x)-Z(a.x)||Z(s.y)-Z(a.y)||(s.id<a.id?-1:s.id>a.id?1:0)),o.push(...n),n=[]};for(let s of t)n.length>0&&Z(s.y)-r>Ko&&i(),n.length===0&&(r=Z(s.y)),n.push(s);return i(),o}function Mt(e,t){if(!e)return"";let o=(t||"").trimStart().split(`
`,1)[0]||"";switch(e.kind){case"data":return`/${oe(o)?.word||"data"}${e.dataDepth==="shallow"?" (shallow)":""}`;case"compute":return"/compute";case"condition":return"? if";case"trigger":return e.triggerSpec?.paused?"\u23F8 paused":"\u23F1 every";case"shell":return"/sh";case"chat":return"/chat";case"agent":return`/${oe(o)?.word||e.role||"ai"}`;case"ask":return"/ask";case"result":return"\u2234 result";default:return/^\s*\/(?:browser|preview|site|iframe)(?:\s|\[|$)/i.test(o)?"/browser":""}}function se(e,t){let o=Ce(e);if(o.kind!=="empty"&&o.words&&o.words!=="Empty Tink")return o.words;let n=t?.title?.trim();return n?n.length>64?`${n.slice(0,63).trimEnd()}\u2026`:n:e.id?`Tink ${e.id.slice(-6)}`:"Untitled Tink"}function be(e,t,o={}){if(e.length<=1)return[...e];let n=Tt(e),r=new Map,i=new Map;n.forEach((m,p)=>{r.set(m.id,p),i.set(m.id,m)});let s=o.pinFirstId&&i.has(o.pinFirstId)?o.pinFirstId:null,a=new Map,c=new Set,h=new Set;for(let m of n)a.set(m.id,new Set);for(let m of t){if(m.fromId===m.toId||!i.has(m.fromId)||!i.has(m.toId)||s&&m.toId===s)continue;let p=`${m.fromId}\0${m.toId}`;if(!h.has(p)){if(h.add(p),m.kind==="loop"){c.add(p);continue}a.get(m.fromId).add(m.toId)}}let g=new Map;for(let m of n)g.set(m.id,0);for(let m of a.values())for(let p of m)g.set(p,(g.get(p)??0)+1);let f=(m,p)=>{if(s){if(m===s&&p!==s)return-1;if(p===s&&m!==s)return 1}return(r.get(m)??0)-(r.get(p)??0)},d=new Set(n.map(m=>m.id)),u=[];if(o.bfsWaves){let m=[...d].filter(p=>(g.get(p)??0)===0).sort(f);for(;d.size>0;){m.length===0&&(m=[[...d].sort(f)[0]]);let p=[];for(let x of m){if(!d.has(x))continue;d.delete(x),u.push(i.get(x));let v=[...a.get(x)??[]].sort(f);for(let S of v){if(!d.has(S))continue;let y=(g.get(S)??1)-1;g.set(S,y),y<=0&&!p.includes(S)&&p.push(S)}}p.sort(f),m=p}return u}let b=null;for(;d.size>0;){let m=[...d].filter(x=>(g.get(x)??0)===0),p;m.length>0?(m.sort(f),p=(b?m.find(v=>a.get(b)?.has(v)):void 0)??m[0]):p=(b&&a.get(b)?[...a.get(b)].filter(v=>d.has(v)).sort(f)[0]:void 0)??[...d].sort(f)[0],d.delete(p),u.push(i.get(p)),b=p;for(let x of a.get(p)??[])d.has(x)&&g.set(x,Math.max(0,(g.get(x)??1)-1))}return u}function Xo(e,t,o){let n=new Map,r=new Map;for(let a of e)if(n.set(a.id,a),a.boxId){let c=r.get(a.boxId)??[];c.push(a),r.set(a.boxId,c)}let i=new Set(t.map(a=>a.id));for(let[a,c]of r.entries())r.set(a,Tt(c));let s=[];for(let a of o)if(!(!a||!n.has(a.toId))){if(n.has(a.fromId))a.fromId!==a.toId&&s.push({wire:a,fromCardId:a.fromId,toCardId:a.toId});else if(i.has(a.fromId)){let c=r.get(a.fromId)??[];for(let h of c)h.id!==a.toId&&s.push({wire:a,fromCardId:h.id,toCardId:a.toId,viaBoxId:a.fromId})}}return s}function qe(e,t){let o=new Set,n=(e.cards??[]).filter(y=>y&&typeof y.id=="string"&&!o.has(y.id)&&!!o.add(y.id));if(n.length===0)return[];let r=e.boxes??[],i=e.wires??[],s=new Map(n.map(y=>[y.id,y])),a=new Map(r.map(y=>[y.id,y])),c=new Map,h=y=>{let k=t.parsed?.[y.id]??c.get(y.id);return k||(k=Je(y.text||""),c.set(y.id,k)),k},g=new Map;for(let y of n)g.set(y.id,se(y,h(y)));let f=Xo(n,r,i),d=(y,k=!0)=>{let E=[];for(let $ of f)y.has($.fromCardId)&&y.has($.toCardId)&&E.push({fromId:$.fromCardId,toId:$.toCardId,kind:$.wire.kind});if(k)for(let $ of y){let M=s.get($)?.meta?.sourceStepId;M&&M!==$&&y.has(M)&&E.push({fromId:M,toId:$,kind:"flow"})}return E},u=[],b=t.scope==="chain"?t.startCardId??null:null;if(t.scope==="box"){let y=t.boxId??null,k=y?n.filter($=>$.boxId===y):[],E=new Set(k.map($=>$.id));u=be(k,d(E))}else if(t.scope==="chain"){let y=b&&s.has(b)?s.get(b):n[0],k=new Map,E=new Map;for(let N of n)k.set(N.id,[]),E.set(N.id,[]);for(let N of f){let G=k.get(N.fromCardId);G.includes(N.toCardId)||G.push(N.toCardId);let z=E.get(N.toCardId);z.includes(N.fromCardId)||z.push(N.fromCardId)}let $=new Set([y.id]),T=[y.id];for(;T.length>0;){let N=T.shift(),G=[...k.get(N)??[]].sort((z,U)=>Lt(s.get(z),s.get(U)));for(let z of G)$.has(z)||($.add(z),T.push(z))}let M=new Set,I=[y.id],C=new Set([y.id]);for(;I.length>0;){let N=I.shift(),G=[...E.get(N)??[]].sort((z,U)=>Lt(s.get(z),s.get(U)));for(let z of G)C.has(z)||(C.add(z),$.has(z)||M.add(z),I.push(z))}let L=[...M].map(N=>s.get(N)),B=[...$].map(N=>s.get(N)),F=be(L,d(M,!1),{bfsWaves:!0}),H=be(B,d($,!1),{bfsWaves:!0,pinFirstId:y.id});u=[...F,...H]}else{let y=new Map,k=[];for(let I of n)if(I.boxId&&a.has(I.boxId)){let C=y.get(I.boxId)??[];C.push(I),y.set(I.boxId,C)}else k.push(I);let E=r.filter(I=>(y.get(I.id)?.length??0)>0),$=new Set(E.map(I=>I.id)),T=[];for(let I of f){let C=I.viaBoxId??s.get(I.fromCardId)?.boxId??null,L=s.get(I.toCardId)?.boxId??null;C&&L&&C!==L&&$.has(C)&&$.has(L)&&T.push({fromId:C,toId:L,kind:I.wire.kind})}let M=be(E,T);for(let I of M){let C=y.get(I.id)??[],L=new Set(C.map(B=>B.id));u.push(...be(C,d(L)))}if(k.length>0){let I=new Set(k.map(C=>C.id));u.push(...be(k,d(I)))}}let m=new Map;for(let y of u)y.boxId&&m.set(y.boxId,y);for(let y of Tt(n))y.boxId&&!m.has(y.boxId)&&m.set(y.boxId,y);let p=new Map,x=new Map;for(let y of u)p.set(y.id,[]),x.set(y.id,[]);for(let y of i){if(!y||!s.has(y.toId))continue;let k,E;if(s.has(y.fromId)?k=s.get(y.fromId):a.has(y.fromId)&&(E=a.get(y.fromId),k=m.get(y.fromId)),!k||k.id===y.toId)continue;let $=g.get(y.toId)||se(s.get(y.toId)),T=E?`${E.title||"Box"}`:g.get(k.id)||se(k);if(x.has(k.id)){let M=x.get(k.id);M.some(I=>I.cardId===y.toId&&I.label===(y.label||"")&&I.kind===y.kind)||M.push({wireId:y.id,cardId:y.toId,cardTitle:$,kind:y.kind,label:y.label||"",...E?{viaBoxId:E.id}:{}})}if(p.has(y.toId)){let M=p.get(y.toId);M.some(I=>I.cardId===k.id&&I.label===(y.label||"")&&I.kind===y.kind)||M.push({wireId:y.id,cardId:k.id,cardTitle:T,kind:y.kind,label:y.label||"",...E?{viaBoxId:E.id}:{}})}}let v=new Map(u.map((y,k)=>[y.id,k])),S=y=>y.sort((k,E)=>(v.get(k.cardId)??999999)-(v.get(E.cardId)??999999));return u.map((y,k)=>{let E=h(y),$=y.boxId?a.get(y.boxId):void 0,T=S(p.get(y.id)??[]),M=S(x.get(y.id)??[]),I=k>0?u[k-1]:null,C=null;return I&&(C=T.find(L=>L.cardId===I.id||I.boxId&&L.viaBoxId===I.boxId)??(()=>{let L=f.find(B=>B.fromCardId===I.id&&B.toCardId===y.id);return L?{wireId:L.wire.id,cardId:I.id,cardTitle:g.get(I.id)||se(I),kind:L.wire.kind,label:L.wire.label||"",...L.viaBoxId?{viaBoxId:L.viaBoxId}:{}}:null})()),{card:y,parsed:E,kind:E.kind,kindPill:Mt(E,y.text),title:g.get(y.id)||se(y,E),boxId:$?$.id:null,boxTitle:$?$.title||"Box":null,boxColor:$?$.color||"paper":null,incoming:T,outgoing:M,prevWire:C,...b&&y.id===b?{isStartCard:!0}:{}}})}var Tn=/^\s*\[\[(?:file|asset):(?:assets\/)?([^\]]+)\]\]\s*$/i;function $n(e){if(e==null)return"";if(typeof e=="number")return Number.isInteger(e)?e.toLocaleString("en-US"):String(Number(e.toFixed(4)));if(typeof e=="boolean")return e?"yes":"no";if(typeof e=="string")return e.trim();if(Array.isArray(e)&&e.length>0&&typeof e[0]=="object"&&e[0]!==null&&!Array.isArray(e[0])){let t=e,o=Object.keys(t[0]).slice(0,16);if(o.length===0)return"";let n=a=>(a==null?"":typeof a=="object"?JSON.stringify(a):String(a)).replace(/\|/g,"\\|").replace(/\r?\n/g," "),r=`| ${o.map(n).join(" | ")} |`,i=`| ${o.map(()=>"---").join(" | ")} |`,s=t.slice(0,60).map(a=>`| ${o.map(c=>n(a?.[c])).join(" | ")} |`);return t.length>60&&s.push(`| _\u2026 ${t.length-60} more rows_ |${o.slice(1).map(()=>" |").join("")}`),[r,i,...s].join(`
`)}try{return`\`\`\`json
${JSON.stringify(e,null,2)}
\`\`\``}catch{return String(e)}}function Zo(e,t){let o=(e.text||"").replace(/\r\n/g,`
`).split(`
`),n=[];for(let i of o){let s=Tn.exec(i);if(s){let a=ke(s[1]);a&&n.push(`_[Attachment: ${a}]_`);continue}n.push(i)}let r=n.join(`
`).trim();if(t.kind==="chat"){let i=e.meta?.chatMessages??[],s=`### ${t.title||"Chat"}`;if(i.length===0)return`${s}

_(No messages yet)_`;let a=i.map(c=>`**${c.role==="assistant"?"AI":c.author?`@${c.author}`:"User"}:** ${c.text.trim()}`);return`${s}

${a.join(`

`)}`}if(t.kind==="shell"){let s=[`\`\`\`sh
$ ${(e.meta?.shell?.command||t.parsed.body||r.replace(/^\/sh\s*/i,"")).trim()}
\`\`\``],a=e.meta?.shell?.stdout?.trim()||(typeof e.lastOutput=="string"?e.lastOutput.trim():"");return a&&s.push(`\`\`\`text
${a}
\`\`\``),s.join(`

`)}if(t.kind==="agent"){let i=r.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*(?:\s*\[[^\]]*\])*\s*/,"").trim(),s=[];i&&s.push(`**Prompt (${t.kindPill||"/ai"}):** ${i}`);let a=typeof e.lastOutput=="string"&&!e.meta?.answerOnField?e.lastOutput.trim():"";if(a)s.push(a);else if(e.lastOutput&&typeof e.lastOutput=="object"&&!e.meta?.answerOnField){let c=$n(e.lastOutput);c&&s.push(c)}return s.join(`

`)||r}if(t.kind==="compute"||t.kind==="data"||t.kind==="result"){let i=r.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*\s*/,"").trim(),s=[];if(t.kind==="compute"?i&&s.push(`\`${i.replace(/\n+/g,"; ")}\``):i&&s.push(i),e.lastOutput!==null&&e.lastOutput!==void 0){let a=$n(e.lastOutput);a&&s.push(typeof e.lastOutput=="number"||typeof e.lastOutput=="boolean"?`**Result:** ${a}`:a)}return s.join(`

`)||r}if(t.kind==="condition"){let i=r.replace(/^\s*(?:\?|\/if)\s*/i,"").trim(),s=e.meta?.decision,a=s!==void 0?`**${s.result?"Yes":"No"}**${s.detail?` (${s.detail})`:""}`:typeof e.lastOutput=="boolean"?`**${e.lastOutput?"Yes":"No"}**`:"";return[i?`**Condition:** \`${i}\``:r,a].filter(Boolean).join(" \u2014 ")}return r||`_${t.title}_`}function At(e,t,o){let n=t??qe(e,o??{scope:"field"}),r=o?.scope??"field",i=lt({name:e.name||"thought",title:e.title,cards:e.cards??[],wires:e.wires??[]}),s=i||"Thought";if(r==="box"&&o?.boxId){let f=(e.boxes??[]).find(d=>d.id===o.boxId);f?.title&&(s=f.title)}else r==="chain"&&n.length>0&&(s=`${(n.find(d=>d.isStartCard)??n[0]).title} \u2014 Flow Brief`);let a=[`# ${s}`];if(r==="box"&&i&&i!==s&&a.push(`_${i} \xB7 ${n.length} ${n.length===1?"Tink":"Tinks"}_`),n.length===0)return a.push("_No Tinks in this scope._"),`${a.join(`

`)}
`;let c=r!=="box"&&n.some(f=>!!f.boxId),h=null,g=!1;return n.forEach((f,d)=>{if(c){let u=f.boxId?`box:${f.boxId}`:"unboxed";u!==h&&(h=u,f.boxId?(g=!0,a.push(`## ${f.boxTitle||"Box"}`)):g&&a.push("## Unboxed"))}if(d>0&&f.prevWire){let u=f.prevWire.label||(f.prevWire.kind!=="flow"&&f.prevWire.kind!=="context"?f.prevWire.kind:"");u&&a.push(`> \u2193 _${u}_`)}a.push(Zo(f.card,f))}),`${a.join(`

`)}
`}var Yo=`
#tk-present-overlay {
  position: fixed;
  inset: 0;
  z-index: 9500;
  display: flex;
  flex-direction: column;
  background: var(--bg-canvas, var(--ground, #f6f5f0));
  color: var(--text-primary);
  font-family: var(--font-sans);
  overflow: hidden;
  animation: tk-pres-fade 150ms cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes tk-pres-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  #tk-present-overlay, .tk-pres-slide-card { animation: none !important; transition: none !important; }
}
.tk-pres-progress {
  position: relative;
  width: 100%;
  height: 3px;
  background: var(--border-subtle);
  flex-shrink: 0;
}
.tk-pres-progress.is-hidden {
  visibility: hidden;
}
.tk-pres-progress-bar {
  height: 100%;
  background: var(--accent);
  width: 0%;
  transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
.tk-pres-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(10px + var(--st, 0px)) calc(18px + var(--sr, 0px)) 10px calc(18px + var(--sl, 0px));
  background: color-mix(in srgb, var(--bg-elevated) 88%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-subtle);
  flex-shrink: 0;
  flex-wrap: wrap;
}
.tk-pres-top-left, .tk-pres-top-center, .tk-pres-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tk-pres-top-left { flex: 1 1 200px; }
.tk-pres-top-center { flex: 0 0 auto; justify-content: center; }
.tk-pres-top-right { flex: 1 1 200px; justify-content: flex-end; }
.tk-pres-doc-title {
  font-weight: 700;
  font-size: 13.5px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 240px;
}
.tk-pres-seg {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: 999px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  gap: 2px;
}
.tk-pres-seg-btn {
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  font: 600 12px/1 var(--font-mono);
  padding: 6px 13px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, box-shadow 120ms ease;
  white-space: nowrap;
}
.tk-pres-seg-btn:hover {
  color: var(--text-primary);
}
.tk-pres-seg-btn[aria-pressed="true"] {
  background: var(--bg-surface);
  color: var(--text-primary);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
.tk-pres-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 30px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: 500 12px/1 var(--font-mono);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
  white-space: nowrap;
}
.tk-pres-action:hover {
  background: var(--bg-subtle);
  border-color: var(--border-strong);
}
.tk-pres-action:active { transform: scale(0.97); }
.tk-pres-close {
  width: 32px;
  height: 32px;
  padding: 0;
  font-size: 17px;
  line-height: 1;
}
.tk-pres-main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
}
/* ---- Deck View ---- */
.tk-pres-deck-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  max-width: 868px;
  margin: 0 auto;
  padding: 28px 24px calc(22px + var(--sb, 0px));
  gap: 20px;
}
.tk-pres-stage-center {
  flex: 1;
  width: 100%;
  max-width: 820px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.tk-pres-slide-card {
  --pres-accent: var(--border-strong);
  width: 100%;
  max-width: 820px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 18px;
  padding: 34px 42px 36px;
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.04);
  display: flex;
  flex-direction: column;
  gap: 18px;
  user-select: text;
  -webkit-user-select: text;
  animation: tk-pres-slide-in 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
:root[data-theme="dark"] .tk-pres-slide-card {
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.38), 0 1px 2px rgba(0, 0, 0, 0.28);
}
@keyframes tk-pres-slide-in {
  from { opacity: 0.45; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}
.tk-pres-slide-card[data-wash="sky"], .tk-pres-brief-item[data-wash="sky"] { --pres-accent: var(--wash-sky-border); }
.tk-pres-slide-card[data-wash="butter"], .tk-pres-brief-item[data-wash="butter"] { --pres-accent: var(--wash-butter-border); }
.tk-pres-slide-card[data-wash="sage"], .tk-pres-brief-item[data-wash="sage"] { --pres-accent: var(--wash-sage-border); }
.tk-pres-slide-card[data-wash="peach"], .tk-pres-brief-item[data-wash="peach"] { --pres-accent: var(--wash-peach-border); }
.tk-pres-slide-card[data-wash="lavender"], .tk-pres-brief-item[data-wash="lavender"] { --pres-accent: var(--wash-lavender-border); }
.tk-pres-slide-card[data-wash]:not([data-wash="paper"]) {
  background: color-mix(in srgb, var(--pres-accent) 6%, var(--bg-surface));
  border-color: color-mix(in srgb, var(--pres-accent) 30%, var(--border-subtle));
  box-shadow: inset 0 3px 0 0 var(--pres-accent), 0 12px 34px rgba(0, 0, 0, 0.06);
}
.tk-pres-slide-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  user-select: none;
}
.tk-pres-meta-left {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-width: 0;
}
.tk-pres-box-badge {
  --bx-dot: var(--text-muted);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 999px;
  font: 600 11.5px/1.2 var(--font-sans);
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
}
.tk-pres-box-badge[data-wash="sky"] { --bx-dot: var(--wash-sky-border); }
.tk-pres-box-badge[data-wash="butter"] { --bx-dot: var(--wash-butter-border); }
.tk-pres-box-badge[data-wash="sage"] { --bx-dot: var(--wash-sage-border); }
.tk-pres-box-badge[data-wash="peach"] { --bx-dot: var(--wash-peach-border); }
.tk-pres-box-badge[data-wash="lavender"] { --bx-dot: var(--wash-lavender-border); }
.tk-pres-box-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--bx-dot);
  flex-shrink: 0;
}
.tk-pres-focal-pill {
  font: 600 10.5px/1.2 var(--font-mono);
  padding: 2.5px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
}
.tk-pres-counter {
  font: 600 12px/1 var(--font-mono);
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
  margin-left: auto;
}
/* Rich body scaling inside Deck & Brief */
.tk-pres-body {
  font-size: 16.5px;
  line-height: 1.65;
  color: var(--text-primary);
  user-select: text;
  -webkit-user-select: text;
}
.tk-pres-seg-btn:focus-visible,
.tk-pres-action:focus-visible,
.tk-pres-nav-btn:focus-visible,
.tk-pres-wire-chip:focus-visible,
.tk-pres-toc-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.tk-pres-body .field-card.is-browser-card {
  height: min(56vh, 520px) !important;
  min-height: 320px !important;
  border: 1px solid var(--border-subtle) !important;
  border-radius: 10px;
  overflow: hidden;
}
.tk-pres-body .field-card {
  position: static !important;
  width: 100% !important;
  height: auto !important;
  min-height: 0 !important;
  border: 0 !important;
  background: transparent !important;
  box-shadow: none !important;
  padding: 0 !important;
  transform: none !important;
}
.tk-pres-body .field-card[data-color] {
  --text-primary: inherit;
}
.tk-pres-body .card-body {
  padding: 0 !important;
  font-size: inherit !important;
  line-height: inherit !important;
}
.tk-pres-body .card-text-scroll,
.tk-pres-body .card-answer,
.tk-pres-body .fw-text-preview,
.tk-pres-body .fw-doc-excerpt,
.tk-pres-body .agent-prompt-block,
.tk-pres-body .chat-transcript {
  max-height: none !important;
  overflow: visible !important;
}
.tk-pres-body .card-line {
  font-size: 16.5px;
  line-height: 1.65;
}
.tk-pres-body .card-line + .card-line {
  margin-top: 2px;
}
.tk-pres-body .card-line.is-heading.h1,
.tk-pres-body .chat-md h1 {
  font-size: 27px;
  line-height: 1.24;
  font-weight: 760;
  letter-spacing: -0.02em;
  margin: 2px 0 10px;
}
.tk-pres-body .card-line.is-heading.h2,
.tk-pres-body .chat-md h2 {
  font-size: 21px;
  line-height: 1.3;
  font-weight: 720;
  letter-spacing: -0.015em;
  margin: 8px 0 6px;
}
.tk-pres-body .card-line.is-heading.h3,
.tk-pres-body .chat-md h3 {
  font-size: 17.5px;
  line-height: 1.38;
  font-weight: 680;
  margin: 6px 0 4px;
}
.tk-pres-body .card-line.is-quote,
.tk-pres-body .chat-md blockquote {
  border-left: 3px solid var(--pres-accent, var(--border-strong));
  padding-left: 14px;
  color: var(--text-secondary);
  margin: 6px 0;
}
.tk-pres-body .chat-md {
  font-size: 16px;
  line-height: 1.65;
}
.tk-pres-body .card-todo {
  font-size: 16px;
  padding: 3px 0;
}
.tk-pres-body .fw-media-img,
.tk-pres-body .fw-media-video {
  max-height: 54vh !important;
  width: auto !important;
  max-width: 100% !important;
  margin: 0 auto;
  display: block;
  border-radius: 10px;
  cursor: zoom-in;
}
.tk-pres-body .fw-media-video {
  cursor: pointer;
}
.tk-pres-body .fw-table-scroll,
.tk-pres-body .chat-table-wrap {
  max-height: 440px !important;
  overflow: auto !important;
  touch-action: pan-x pan-y;
}
.tk-pres-body .fw-mini-table,
.tk-pres-body .chat-table-wrap table {
  width: 100%;
  font-size: 13.5px;
}
.tk-pres-body .fw-scalar {
  font-size: 38px;
  font-weight: 760;
  padding: 8px 0 2px;
}
.tk-pres-chat-title {
  font-size: 20px;
  font-weight: 730;
  margin-bottom: 10px;
  color: var(--text-primary);
}
/* Connected Wire Chips & Deck Footer */
.tk-pres-deck-foot {
  width: 100%;
  max-width: 820px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  user-select: none;
}
.tk-pres-wires {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.tk-pres-wire-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.tk-pres-wire-group.is-out {
  margin-left: auto;
  justify-content: flex-end;
}
.tk-pres-wire-chip {
  --wc: var(--wire-flow);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--wc) 34%, var(--border-subtle));
  background: color-mix(in srgb, var(--wc) 9%, var(--bg-surface));
  color: var(--text-primary);
  font: 500 12px/1.25 var(--font-mono);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tk-pres-wire-chip:hover {
  background: color-mix(in srgb, var(--wc) 18%, var(--bg-surface));
  border-color: var(--wc);
}
.tk-pres-wire-chip:active { transform: scale(0.97); }
.tk-pres-wire-chip[data-wkind="context"] { --wc: var(--wire-context); }
.tk-pres-wire-chip[data-wkind="dep"] { --wc: var(--wire-dep); }
.tk-pres-wire-chip[data-wkind="yes"] { --wc: var(--wire-yes); }
.tk-pres-wire-chip[data-wkind="no"] { --wc: var(--wire-no); }
.tk-pres-wire-chip[data-wkind="loop"] { --wc: var(--wire-loop); }
.tk-pres-wire-chip[data-wkind="watch"] { --wc: var(--wire-watch); }
.tk-pres-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.tk-pres-nav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  min-width: 118px;
  padding: 9px 20px;
  border-radius: 999px;
  border: 1px solid var(--border-strong);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: 600 13px/1 var(--font-mono);
  cursor: pointer;
  transition: background 120ms ease, transform 80ms ease, opacity 120ms ease;
}
.tk-pres-nav-btn:hover:not(:disabled) {
  background: var(--bg-subtle);
}
.tk-pres-nav-btn.is-next:not(:disabled) {
  background: var(--ink, var(--text-primary));
  color: var(--void, var(--bg-surface));
  border-color: transparent;
}
.tk-pres-nav-btn.is-next:hover:not(:disabled) {
  opacity: 0.9;
}
.tk-pres-nav-btn:active:not(:disabled) { transform: scale(0.97); }
.tk-pres-nav-btn:disabled {
  opacity: 0.36;
  cursor: default;
}
.tk-pres-nav-hint {
  font: 500 11.5px/1.2 var(--font-mono);
  color: var(--text-muted);
  text-align: center;
}
/* ---- Brief View (Continuous Editorial Document) ---- */
.tk-pres-brief-wrap {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  padding: 40px 24px calc(72px + var(--sb, 0px));
  display: flex;
  flex-direction: column;
  gap: 24px;
  user-select: text;
  -webkit-user-select: text;
}
.tk-pres-brief-head {
  border-bottom: 1px solid var(--border-subtle);
  padding-bottom: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tk-pres-brief-h1 {
  font-size: 32px;
  line-height: 1.18;
  font-weight: 780;
  letter-spacing: -0.025em;
  color: var(--text-primary);
}
.tk-pres-brief-sub {
  font: 500 12.5px/1.4 var(--font-mono);
  color: var(--text-muted);
}
.tk-pres-toc {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  user-select: none;
}
.tk-pres-toc-label {
  font: 600 11px/1 var(--font-mono);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
  margin-right: 4px;
}
.tk-pres-toc-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 11px;
  border-radius: 999px;
  border: 1px solid var(--border-subtle);
  background: var(--bg-canvas);
  color: var(--text-primary);
  font: 600 12px/1.2 var(--font-sans);
  cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease;
}
.tk-pres-toc-btn:hover {
  background: var(--bg-subtle);
  border-color: var(--border-strong);
}
.tk-pres-toc-count {
  font: 500 10.5px/1 var(--font-mono);
  color: var(--text-muted);
}
.tk-pres-sec-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
  padding-bottom: 8px;
  border-bottom: 1.5px solid var(--border-strong);
}
.tk-pres-sec-title {
  font-size: 20px;
  font-weight: 740;
  letter-spacing: -0.015em;
  color: var(--text-primary);
}
.tk-pres-sec-count {
  font: 500 11.5px/1 var(--font-mono);
  color: var(--text-muted);
  margin-left: auto;
}
.tk-pres-flow-conn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 18px;
  margin: -10px 0;
  font: 600 11.5px/1.2 var(--font-mono);
  color: var(--text-muted);
  user-select: none;
}
.tk-pres-brief-item {
  --pres-accent: transparent;
  position: relative;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  padding: 22px 26px;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}
.tk-pres-brief-item[data-wash]:not([data-wash="paper"]) {
  background: color-mix(in srgb, var(--pres-accent) 5%, var(--bg-surface));
  border-left: 3.5px solid var(--pres-accent);
}
.tk-pres-brief-item.is-active-brief {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border-subtle));
}
.tk-pres-brief-item-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  user-select: none;
}
.tk-pres-brief-item-bar:empty {
  display: none;
}
.tk-pres-brief-jump {
  opacity: 0;
  border: 0;
  background: transparent;
  color: var(--text-muted);
  font: 500 11px/1 var(--font-mono);
  padding: 3px 7px;
  border-radius: 6px;
  cursor: pointer;
  transition: opacity 120ms ease, background 120ms ease, color 120ms ease;
  margin-left: auto;
}
.tk-pres-brief-item:hover .tk-pres-brief-jump,
.tk-pres-brief-jump:focus-visible {
  opacity: 1;
}
.tk-pres-brief-jump:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.tk-pres-empty {
  margin: auto;
  text-align: center;
  padding: 48px 24px;
  color: var(--text-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
}
@media (max-width: 720px) {
  .tk-pres-top {
    padding: calc(8px + var(--st, 0px)) calc(12px + var(--sr, 0px)) 8px calc(12px + var(--sl, 0px));
    gap: 8px;
  }
  .tk-pres-top-left { flex: 1 1 auto; max-width: 100%; }
  .tk-pres-top-right { flex: 0 0 auto; max-width: 100%; }
  .tk-pres-doc-title { max-width: 150px; font-size: 12.5px; }
  .tk-pres-action { min-height: 40px; padding: 6px 12px; }
  .tk-pres-close { width: 40px; height: 40px; }
  .tk-pres-seg-btn { min-height: 36px; padding: 6px 12px; }
  .tk-pres-action span.tk-pres-hide-sm { display: none; }
  .tk-pres-deck-wrap { padding: 14px 12px calc(16px + var(--sb, 0px)); gap: 14px; }
  .tk-pres-slide-card { padding: 20px 18px 22px; border-radius: 14px; }
  .tk-pres-body, .tk-pres-body .card-line { font-size: 15.5px; }
  .tk-pres-body .card-line.is-heading.h1, .tk-pres-body .chat-md h1 { font-size: 22px; }
  .tk-pres-wire-chip { max-width: 100%; min-height: 38px; }
  .tk-pres-nav-hint { display: none; }
  .tk-pres-nav-btn { min-width: 108px; min-height: 44px; padding: 9px 15px; }
  .tk-pres-brief-wrap { padding: 24px 14px calc(56px + var(--sb, 0px)); }
  .tk-pres-brief-item { padding: 18px 16px; }
  .tk-pres-brief-h1 { font-size: 25px; }
  .tk-pres-brief-jump { opacity: 0.85; min-height: 32px; }
}
@media print {
  body > *:not(#tk-present-overlay) { display: none !important; }
  #tk-present-overlay { position: static !important; height: auto !important; overflow: visible !important; background: #fff !important; color: #000 !important; }
  .tk-pres-top, .tk-pres-progress, .tk-pres-deck-foot, .tk-pres-brief-jump { display: none !important; }
  .tk-pres-main { overflow: visible !important; }
  .tk-pres-brief-item { break-inside: avoid; box-shadow: none !important; }
}
`;function Jo(){document.getElementById("tk-present-css")||document.head.append(l("style",{id:"tk-present-css",text:Yo}))}function Qo(e){let t=l("div",{class:"card-body"}),o=(e.card.text||"").trim();if(o)for(let n of o.split(`
`)){if(Tn.test(n))continue;let r=/^\s*(#{1,3})\s+(.+)$/.exec(n);r?t.append(l("div",{class:`card-line is-heading h${r[1].length}`,text:r[2].trim()})):/^\s*>\s?/.test(n)?t.append(l("div",{class:"card-line is-quote",text:n.replace(/^\s*>\s?/,"")})):t.append(l("div",{class:"card-line",text:n||"\xA0"}))}if(e.card.lastOutput!==null&&e.card.lastOutput!==void 0){let n=l("pre",{style:"margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--bg-subtle);overflow:auto;font:500 13px/1.45 var(--font-mono)",text:typeof e.card.lastOutput=="string"?e.card.lastOutput:JSON.stringify(e.card.lastOutput,null,2)});t.append(n)}return t}function Ln(e){return navigator.clipboard&&typeof navigator.clipboard.writeText=="function"?navigator.clipboard.writeText(e):new Promise(t=>{let o=document.createElement("textarea");o.value=e,o.style.cssText="position:fixed;opacity:0",document.body.append(o),o.select();try{document.execCommand("copy")}catch{}o.remove(),t()})}var Ge=null;function Mn(e){Ge?.(),Jo();let t=document.activeElement,o=e.scope??"field",n=e.boxId??null,r=e.startCardId??null,i=o,s=e.initialView??"deck",a=[],c=0,h=w=>{let A=e.getDoc(),R=e.getParsed?.();if(a=qe(A,{scope:i,boxId:i==="box"?n:null,startCardId:i==="chain"?r:null,parsed:R}),w){let _=a.findIndex(O=>O.card.id===w);if(_>=0){c=_;return}}if(i==="chain"&&r){let _=a.findIndex(O=>O.card.id===r);c=_>=0?_:0}else c=0};h(e.initialCardId??(o==="chain"?r:null));let g=l("div",{id:"tk-present-overlay",role:"dialog","aria-modal":"true","aria-label":"Present Mode",tabindex:"-1"}),f=l("div",{class:"tk-pres-progress"}),d=l("div",{class:"tk-pres-progress-bar"});f.append(d);let u=l("span",{class:"tk-pres-doc-title"}),b=l("div",{class:"tk-pres-top-left"},u),m=null,p=null;if(o==="box"||o==="chain"){m=l("button",{type:"button",class:"tk-pres-seg-btn",text:o==="box"?"This Box":"This Chain"}),p=l("button",{type:"button",class:"tk-pres-seg-btn",text:"Whole Thought"});let A=l("div",{class:"tk-pres-seg",role:"group","aria-label":"Presentation scope"},m,p);m.addEventListener("click",()=>{if(i===o)return;let R=a[c]?.card.id??null;i=o,h(R),U(!0)}),p.addEventListener("click",()=>{if(i==="field")return;let R=a[c]?.card.id??null;i="field",h(R),U(!0)}),b.append(A)}let x=l("button",{type:"button",class:"tk-pres-seg-btn",title:"Slide-by-slide Deck view (B)",text:"Deck"}),v=l("button",{type:"button",class:"tk-pres-seg-btn",title:"Continuous linear Brief view (B)",text:"Brief"}),S=l("div",{class:"tk-pres-seg",role:"group","aria-label":"Presentation view"},x,v),y=l("div",{class:"tk-pres-top-center"},S),k=l("button",{type:"button",class:"tk-pres-action",title:"Copy clean Markdown brief to clipboard"},l("span",{text:"Copy"}),l("span",{class:"tk-pres-hide-sm",text:"Markdown"})),E=l("button",{type:"button",class:"tk-pres-action",title:"Close Present Mode and focus this Tink on the canvas"},l("span",{class:"tk-pres-hide-sm",text:"Show on"}),l("span",{text:"Canvas \u2197"})),$=l("button",{type:"button",class:"tk-pres-action tk-pres-close","aria-label":"Close Present Mode",title:"Close (Esc)",text:"\xD7"}),T=l("div",{class:"tk-pres-top-right"},k,E,$),M=l("header",{class:"tk-pres-top"},b,y,T),I=l("main",{class:"tk-pres-main"});g.append(f,M,I);let C=w=>{let A=l("div",{class:"tk-pres-body"});if(w.kind==="chat"&&w.parsed.title&&A.append(l("div",{class:"tk-pres-chat-title",text:w.parsed.title})),e.renderBody){let R=e.renderBody(w.card);if(R instanceof HTMLElement)return A.append(R),A;if(typeof R=="string")return A.innerHTML=R,A}return e.renderBodyHtml?(A.innerHTML=e.renderBodyHtml(w.card),A):(A.append(Qo(w)),A)},L=()=>{let w=e.getDoc(),A=lt({name:w.name||"thought",title:w.title,cards:w.cards??[],wires:w.wires??[]})||"Thought";if(i==="box"&&n)return{title:w.boxes.find(J=>J.id===n)?.title||"Box",subtitle:`${A} \xB7 ${a.length} ${a.length===1?"Tink":"Tinks"}`};if(i==="chain"){let O=a.find(V=>V.isStartCard)??a[0];return{title:O?O.title:A,subtitle:`Connected chain \xB7 ${a.length} ${a.length===1?"Tink":"Tinks"}`}}let R=new Set(a.map(O=>O.boxId).filter(Boolean)).size,_=[`${a.length} ${a.length===1?"Tink":"Tinks"}`];return R>0&&_.push(`${R} ${R===1?"Box":"Boxes"}`),{title:A,subtitle:_.join(" \xB7 ")}},B=()=>{let{title:w}=L();if(u.textContent=w,u.title=w,x.setAttribute("aria-pressed",String(s==="deck")),v.setAttribute("aria-pressed",String(s==="brief")),m&&p&&(m.setAttribute("aria-pressed",String(i===o)),p.setAttribute("aria-pressed",String(i==="field"))),E.disabled=a.length===0,s==="deck"&&a.length>0){f.classList.remove("is-hidden");let A=(c+1)/a.length*100;d.style.width=`${A.toFixed(2)}%`}else f.classList.add("is-hidden")},F=w=>{let A=a.findIndex(R=>R.card.id===w);if(A>=0){c=A,U(!1);return}i="field",h(w),U(!1)},H=w=>{if(a.length===0)return;let A=Math.max(0,Math.min(a.length-1,w));A!==c&&(c=A,U(!1))},N=(w,A=34)=>w.length>A?`${w.slice(0,A-1).trimEnd()}\u2026`:w,G=()=>{if(I.replaceChildren(),I.scrollTop=0,a.length===0){let D=l("button",{type:"button",class:"tk-pres-action",text:"Back to Canvas"});D.addEventListener("click",()=>ne()),I.append(l("div",{class:"tk-pres-empty"},l("p",{text:"No Tinks in this scope yet."}),D));return}let w=a[c],A=w.card.color&&w.card.color!=="paper"&&Ae.has(w.card.color)?w.card.color:w.boxColor&&w.boxColor!=="paper"&&Ae.has(w.boxColor)?w.boxColor:"paper",R=l("div",{class:"tk-pres-meta-left"});if(w.boxTitle){let D=l("span",{class:"tk-pres-box-badge","data-wash":w.boxColor||"paper"},l("span",{class:"tk-pres-box-dot","aria-hidden":"true"}),l("span",{text:w.boxTitle}));R.append(D)}w.kindPill&&R.append(l("span",{class:`kind-pill kind-${w.kind}`,text:w.kindPill})),w.card.meta?.appleNote&&R.append(l("span",{class:"kind-pill",text:"Apple Note"})),i==="chain"&&w.isStartCard&&a.length>1&&a[0]?.card.id!==w.card.id&&R.append(l("span",{class:"tk-pres-focal-pill",text:"Selected Tink"}));let _=l("span",{class:"tk-pres-counter",text:`${c+1} / ${a.length}`}),O=l("div",{class:"tk-pres-slide-meta"},R,_),V=l("article",{class:"tk-pres-slide-card","data-wash":A,"data-slide-card-id":w.card.id},O,C(w)),J=l("div",{class:"tk-pres-stage-center"},V),xe=l("footer",{class:"tk-pres-deck-foot"});if(w.incoming.length>0||w.outgoing.length>0){let D=l("div",{class:"tk-pres-wires"});if(w.incoming.length>0){let j=l("div",{class:"tk-pres-wire-group is-in"});for(let W of w.incoming){let q=W.label?` (${W.label})`:"",le=`\u2190 from: ${N(W.cardTitle)}${q}`,Q=l("button",{type:"button",class:"tk-pres-wire-chip","data-wkind":W.kind,title:`Jump to upstream Tink: ${W.cardTitle}`,text:le});Q.addEventListener("click",()=>F(W.cardId)),j.append(Q)}D.append(j)}if(w.outgoing.length>0){let j=l("div",{class:"tk-pres-wire-group is-out"});for(let W of w.outgoing){let q=W.label||(W.kind!=="flow"&&W.kind!=="context"?W.kind:""),le=q?`next (${q}): ${N(W.cardTitle)} \u2192`:`next: ${N(W.cardTitle)} \u2192`,Q=l("button",{type:"button",class:"tk-pres-wire-chip","data-wkind":W.kind,title:`Follow wire to: ${W.cardTitle}`,text:le});Q.addEventListener("click",()=>F(W.cardId)),j.append(Q)}D.append(j)}xe.append(D)}let ae=l("button",{type:"button",class:"tk-pres-nav-btn is-prev",text:"\u2190 Prev"});ae.disabled=c<=0,ae.addEventListener("click",()=>H(c-1));let ye=l("span",{class:"tk-pres-nav-hint",text:`${c+1} / ${a.length}  \xB7  \u2190 \u2192 Space  \xB7  B for Brief`}),P=l("button",{type:"button",class:"tk-pres-nav-btn is-next",text:"Next \u2192"});P.disabled=c>=a.length-1,P.addEventListener("click",()=>H(c+1)),xe.append(l("div",{class:"tk-pres-nav"},ae,ye,P)),I.append(l("div",{class:"tk-pres-deck-wrap"},J,xe))},z=w=>{if(I.replaceChildren(),a.length===0){let P=l("button",{type:"button",class:"tk-pres-action",text:"Back to Canvas"});P.addEventListener("click",()=>ne()),I.append(l("div",{class:"tk-pres-empty"},l("p",{text:"No Tinks in this scope yet."}),P));return}let{title:A,subtitle:R}=L(),_=l("div",{class:"tk-pres-brief-wrap"});_.append(l("header",{class:"tk-pres-brief-head"},l("h1",{class:"tk-pres-brief-h1",text:A}),l("p",{class:"tk-pres-brief-sub",text:R})));let O=[],V=i!=="box"&&a.some(P=>!!P.boxId);if(V){let P=new Map;for(let D of a){let j=D.boxId?`box:${D.boxId}`:"unboxed",W=P.get(j);if(W)W.count++;else{let q={key:j,idAttr:`tk-pres-sec-${O.length}`,title:D.boxId?D.boxTitle||"Box":"Unboxed",color:D.boxColor,count:1};P.set(j,q),O.push(q)}}}let J=O.filter(P=>P.key.startsWith("box:"));if(J.length>=2){let P=l("nav",{class:"tk-pres-toc","aria-label":"Table of contents"},l("span",{class:"tk-pres-toc-label",text:"Contents"}));for(let D of O){let j=D.color?l("span",{class:"tk-pres-box-dot",style:D.color!=="paper"&&Ae.has(D.color)?`background:var(--wash-${D.color}-border)`:""}):null,W=l("button",{type:"button",class:"tk-pres-toc-btn"},j,l("span",{text:D.title}),l("span",{class:"tk-pres-toc-count",text:String(D.count)}));W.addEventListener("click",()=>{g.querySelector(`#${D.idAttr}`)?.scrollIntoView({behavior:"smooth",block:"start"})}),P.append(W)}_.append(P)}let xe=new Map(O.map(P=>[P.key,P])),ae=null,ye=null;a.forEach((P,D)=>{let j=!1;if(V){let de=P.boxId?`box:${P.boxId}`:"unboxed";if(de!==ae){ae=de,j=!0;let ee=xe.get(de);if(ee&&(P.boxId||J.length>0)){let Bn=ee.color&&ee.color!=="paper"&&Ae.has(ee.color)?l("span",{class:"tk-pres-box-dot",style:`background:var(--wash-${ee.color}-border);width:9px;height:9px`}):null;_.append(l("div",{class:"tk-pres-sec-head",id:ee.idAttr},Bn,l("h2",{class:"tk-pres-sec-title",text:ee.title}),l("span",{class:"tk-pres-sec-count",text:`${ee.count} ${ee.count===1?"Tink":"Tinks"}`})))}}}if(D>0&&P.prevWire&&!j){let de=P.prevWire.label||(P.prevWire.kind!=="flow"&&P.prevWire.kind!=="context"?P.prevWire.kind:"");_.append(l("div",{class:"tk-pres-flow-conn"},l("span",{text:de?`\u2193 ${de}`:"\u2193"})))}let W=P.card.color&&P.card.color!=="paper"&&Ae.has(P.card.color)?P.card.color:"paper",q=l("div",{class:"tk-pres-brief-item-bar"});P.kindPill&&q.append(l("span",{class:`kind-pill kind-${P.kind}`,text:P.kindPill})),i==="chain"&&P.isStartCard&&a.length>1&&q.append(l("span",{class:"tk-pres-focal-pill",text:"Selected Tink"}));let le=l("button",{type:"button",class:"tk-pres-brief-jump",title:"Open this Tink in Deck slide view",text:`Slide ${D+1} \u2197`});le.addEventListener("click",()=>{c=D,s="deck",U(!1)}),q.append(le);let Q=l("article",{class:`tk-pres-brief-item${D===c?" is-active-brief":""}`,"data-wash":W,"data-brief-idx":String(D)},q,C(P));Q.addEventListener("click",()=>{c=D}),D===c&&(ye=Q),_.append(Q)}),I.append(_),w&&ye&&c>0?queueMicrotask(()=>ye.scrollIntoView({block:"center"})):I.scrollTop=0};I.addEventListener("scroll",()=>{if(s!=="brief"||a.length===0)return;let w=I.getBoundingClientRect().top+140,A=I.querySelectorAll(".tk-pres-brief-item"),R=c,_=1/0;A.forEach(O=>{let V=O.getBoundingClientRect(),J=Math.abs(V.top-w);V.bottom>w-40&&J<_&&(_=J,R=Number(O.dataset.briefIdx??0))}),c=R},{passive:!0});let U=w=>{B(),s==="deck"?G():z(w)};x.addEventListener("click",()=>{s!=="deck"&&(s="deck",U(!1))}),v.addEventListener("click",()=>{s!=="brief"&&(s="brief",U(!0))});let Re=null;k.addEventListener("click",()=>{let w=At(e.getDoc(),a,{scope:i,boxId:i==="box"?n:null,startCardId:i==="chain"?r:null});(e.copy??Ln)(w).then(()=>{e.toast?.("Copied Markdown brief");let R=k.querySelector("span");R&&(R.textContent="Copied \u2713",Re!==null&&window.clearTimeout(Re),Re=window.setTimeout(()=>{Re=null,R.textContent="Copy"},1400))},()=>e.toast?.("Could not copy Markdown brief"))}),E.addEventListener("click",()=>{let w=a[c]?.card.id;ne(!1),w&&e.onShowOnCanvas?.(w)}),$.addEventListener("click",()=>ne()),I.addEventListener("click",w=>{let A=w.target;if(!A)return;let R=A.closest(".chat-code-copy");if(R){w.stopPropagation(),(e.copy??Ln)(R.dataset.code||"").then(()=>{R.textContent="Copied",window.setTimeout(()=>R.textContent="Copy code",1400)});return}let _=A.closest("a[data-open-url]");if(_&&_.dataset.openUrl&&e.onOpenLink){w.preventDefault(),w.stopPropagation(),e.onOpenLink(_.dataset.openUrl);return}let O=A.closest("img.fw-media-img");if(O&&e.onOpenLightbox){let V=O.dataset.ps||O.currentSrc||O.getAttribute("src")||"";V&&(w.stopPropagation(),e.onOpenLightbox(V,O.alt||""))}});let Y=null;I.addEventListener("touchstart",w=>{if(s!=="deck"||w.touches.length!==1){Y=null;return}let R=w.target?.closest(".fw-table-scroll, .chat-table-wrap, pre, .fw-code-pre, .fw-math-block"),_=!!(R&&R.scrollWidth>R.clientWidth+2),O=w.touches[0];Y={x:O.clientX,y:O.clientY,t:Date.now(),ignore:_}},{passive:!0}),I.addEventListener("touchend",w=>{if(!Y||Y.ignore||s!=="deck"||w.changedTouches.length===0){Y=null;return}let A=w.changedTouches[0],R=A.clientX-Y.x,_=A.clientY-Y.y,O=Date.now()-Y.t;Y=null,O<750&&Math.abs(R)>=48&&Math.abs(R)>Math.abs(_)*1.3&&(R<0?H(c+1):H(c-1))},{passive:!0});let Bt=w=>{if(w.key==="Escape"){w.preventDefault(),w.stopPropagation(),ne();return}let A=w.target;if(A instanceof HTMLElement&&(A.tagName==="INPUT"||A.tagName==="TEXTAREA"||A.tagName==="SELECT"||A.isContentEditable)){w.stopPropagation();return}let _=!w.metaKey&&!w.ctrlKey&&!w.altKey;if(_&&!w.shiftKey&&w.key.toLowerCase()==="b"){w.preventDefault(),w.stopPropagation(),s=s==="deck"?"brief":"deck",U(s==="brief");return}if(s==="deck"&&_){if(w.key==="ArrowRight"||w.key==="ArrowDown"||w.key==="PageDown"){w.preventDefault(),w.stopPropagation(),H(c+1);return}if(w.key==="ArrowLeft"||w.key==="ArrowUp"||w.key==="PageUp"){w.preventDefault(),w.stopPropagation(),H(c-1);return}if(w.key===" "||w.code==="Space"){if(A?.tagName==="BUTTON"&&!A.classList.contains("tk-pres-nav-btn")){w.stopPropagation();return}w.preventDefault(),w.stopPropagation(),H(w.shiftKey?c-1:c+1);return}if(w.key==="Home"){w.preventDefault(),w.stopPropagation(),H(0);return}if(w.key==="End"){w.preventDefault(),w.stopPropagation(),H(a.length-1);return}}_&&w.key.length===1&&w.stopPropagation()},Rt=!1;function ne(w=!0){Rt||(Rt=!0,window.removeEventListener("keydown",Bt,!0),Ge===Pt&&(Ge=null),g.remove(),w&&t?.focus?.(),e.onClose?.())}let Pt=()=>ne(!1);return Ge=Pt,window.addEventListener("keydown",Bt,!0),document.body.append(g),U(!1),g.focus({preventScroll:!0}),{close:()=>ne(!0)}}var er=(...e)=>(Be(),wn(...e)),tr=(...e)=>(Be(),vn(...e)),nr=`dialog.fw-dialog.shortcuts{width:min(780px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 32px);margin:16px auto auto;overflow:auto;padding:18px 22px}
.keys-top{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;padding:8px 14px;margin:10px 0 14px;border-radius:12px;background:var(--chrome-hover)}
.keys-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 24px}
.keys-g h3{grid-column:1/-1;margin:6px 0 4px;font:500 11px var(--font-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.keys-r{display:flex;align-items:center;gap:10px;min-height:28px;font:500 12.5px var(--font-mono);color:var(--ink-soft)}
.keys-top .keys-r{min-height:38px;font-size:14px;color:var(--ink)}
.keys-r kbd{margin-left:auto;white-space:nowrap;font:500 11px var(--font-mono);color:var(--text-primary);background:var(--bg-subtle);border:1px solid var(--border-subtle);border-radius:5px;padding:2px 6px}
@media (max-width:560px){.keys-top{grid-template-columns:1fr}dialog.fw-dialog.shortcuts{padding:14px 16px}}
.menu-note{font:500 12px var(--font-mono);color:var(--text-muted)}
.menu-backdrop{display:flex;flex-direction:column;gap:6px;padding:6px 10px 8px}
#style-sheet{position:fixed;z-index:96;width:320px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px - var(--st) - var(--sb));overflow-y:auto;overscroll-behavior:contain;padding:8px 10px 10px;display:flex;flex-direction:column;gap:4px;color:var(--ink)}
#style-sheet.sheet{left:0;right:0;bottom:0;width:auto;max-width:none;max-height:min(68dvh,calc(var(--vvh,100dvh) - 48px));border-radius:20px 20px 0 0;padding:8px max(10px,var(--sr)) calc(10px + var(--sb)) max(10px,var(--sl))}
#style-sheet .ts-row{display:flex;align-items:flex-start;gap:4px}
#style-sheet .menu-seg-label{flex:0 0 52px;padding-top:8px;font-size:11px}
#style-sheet .ts-opts{display:flex;flex-wrap:wrap;gap:2px;flex:1;min-width:0}
#style-sheet .dialog-head{padding:2px 0 6px 2px}
#style-sheet .ts-btn:not(.swatch,.ts-sw){min-height:32px;padding:0 8px;border:0;border-radius:999px;background:none;color:var(--ink);font:500 12.5px var(--font-mono);cursor:pointer}
#style-sheet .ts-btn:not(.swatch,.ts-sw)[aria-pressed="true"]{background:var(--ink);color:var(--void)}
#style-sheet :is(.ts-sw,.swatch){width:44px;height:44px;padding:0;border:6px solid transparent;border-radius:50%;background-clip:padding-box;box-shadow:inset 0 0 0 1px var(--rule)}
#style-sheet .ts-sw{background-color:var(--sw)}
html:not(.phone) #style-sheet :is(.ts-sw,.swatch){width:38px;height:38px;border-width:5px}
#style-sheet :is(.ts-sw,.swatch)[aria-pressed="true"]{box-shadow:inset 0 0 0 3px var(--accent)}
#style-sheet .ts-color{width:32px;height:32px;margin:6px}
#style-sheet .ts-link{height:36px}
html.phone #style-sheet .ts-btn:not(.swatch,.ts-sw){min-height:44px;min-width:44px}
html.phone #style-sheet .ts-color{width:36px;height:36px;margin:4px}
#sketch-toolbar{position:fixed;top:calc(56px + var(--st));left:50%;transform:translateX(-50%);z-index:56;display:none;align-items:center;gap:7px;padding:6px 10px;border-radius:999px;background:var(--chrome-bg);border:1px solid var(--chrome-border);backdrop-filter:blur(12px);max-width:calc(100vw - 16px - var(--sl) - var(--sr));flex-wrap:wrap;justify-content:center}
#sketch-toolbar.open{display:flex}
.fw-sketch-colors,.fw-sketch-tools{display:flex;align-items:center;gap:4px}
.fw-sketch-swatch{width:19px;height:19px;border-radius:50%;border:2px solid rgba(0,0,0,0.2);cursor:pointer;padding:0;transition:transform 0.1s ease}
:root[data-theme="dark"] .fw-sketch-swatch{border-color:rgba(255,255,255,0.28)}
.fw-sketch-swatch[data-ink="#1e1e1c"]{background:#1e1e1c}
:root[data-theme="dark"] .fw-sketch-swatch[data-ink="#1e1e1c"]{background:#f2f1ec}
.fw-sketch-swatch.active{outline:2px solid var(--accent);outline-offset:1.5px;transform:scale(1.12)}
.fw-sketch-btn{border:1px solid var(--border-strong);background:var(--bg-surface);color:var(--text-primary);border-radius:999px;padding:3px 9px;font-family:var(--font-mono);font-size:11px;font-weight:700;cursor:pointer}
.fw-sketch-btn.active{border-color:var(--accent);background:var(--accent-soft);color:var(--accent-text)}
.fw-sketch-btn.done{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.fw-anote-picker-status{font-size:11.5px;color:var(--text-muted)}
/* local app only */
.fw-anote-picker-list{max-height:190px;overflow-y:auto;border:1px solid var(--border-subtle);border-radius:8px;background:var(--bg-surface);display:flex;flex-direction:column}
.fw-anote-picker-row{display:flex;align-items:center;gap:8px;padding:6px 9px;border-bottom:1px solid var(--border-subtle)}
.fw-anote-picker-row:last-child{border-bottom:0}
.fw-anote-picker-title{flex:1;min-width:0;font-size:12.5px;font-weight:600;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fw-anote-picker-date{font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted);flex-shrink:0}
/* end local app only */
.fw-anote-paste-area{font-family:var(--font-mono);font-size:12px;line-height:1.45;resize:vertical}`,Be=()=>document.getElementById("rare-css")||document.head.append(l("style",{id:"rare-css",text:nr}));function or(e,t){if(document.querySelector("dialog.shortcuts"))return;let o=document.activeElement;Be();let n=(a,c)=>l("div",{class:"keys-r"},l("span",{text:a}),l("kbd",{text:c})),r=(a,c,h="keys-g")=>l("div",{class:h},l("h3",{text:a}),...c.map(([g,f])=>n(g,f))),i=l("button",{type:"button",class:"btn",text:"Done"}),s=l("dialog",{class:"fw-dialog shortcuts","aria-labelledby":"keys-t"},l("div",{class:"dialog-head"},l("span",{id:"keys-t",text:"Keyboard shortcuts"}),i),r("A selected Tink",[["Re-tink","R"],["Go deeper","G"],["Wire it to another","W"],["Style","S"],["Copy its link",`${e} C`],["Its menu","Shift F10"],["Edit the selected Tink","Enter"],["Duplicate",`${e} D`]],"keys-g keys-top"),l("div",{class:"keys-cols"},r("Make",[["New Tink","N"],["New Tink there","Double-click"],["Re-tink a Tink here","P"],["New chat","C"],["Draw freehand","D"],["New box","B"],["Blueprints & recipes","Shift B"],["Commands in a Tink","/ on the first line"],["Save the Tink you are editing",`${e} Enter`],["Close without losing the draft","Esc"]]),r("Find and move",[["Search this thought and your others",`${e} K or /`],["Add a Tink to the selection","Shift click"],["Select an area","Shift drag"],["Connect Tinks","W"],["Fit everything in view","F"],["Pan around","Space + drag"],["Zoom in, out, 100%",`${e} + / ${e} \u2212 / ${e} 0`],["Move a selected drawing, or a Tink being placed","Arrows (Shift: further)"],["Present","Shift P"]]),r("Fix",[["Undo",`${e} Z`],["Redo",e==="\u2318"?"\u2318 Shift Z":"Ctrl Shift Z or Ctrl Y"],["Delete the selection","Delete"],["Lock or unlock the selected Tink","L"],["Tidy spacing","Shift T"],["Lay everything out again","Shift Alt T"],["A selected wire, pressed again: its settings","Click"],["Reverse the selected wire","R"],[t?"The menu, or leave a terminal":"Leave a terminal",`${e} .`],["These shortcuts","?"]])));i.addEventListener("click",()=>s.close()),s.addEventListener("keydown",a=>a.stopPropagation()),s.addEventListener("click",a=>a.target===s&&s.close()),s.addEventListener("close",()=>{s.remove(),o?.focus?.()}),document.body.append(s),s.showModal(),i.focus()}function ht(e,t){Be();let o=e.now(),n=o?.color??"",r=!!o?.assetId,i=l("div",{class:"menu-backdrop",role:"group","aria-label":"Background of this thought"}),s=l("div",{class:"backdrop-swatches"}),a=d=>s.querySelectorAll(".backdrop-swatch").forEach(u=>u.setAttribute("aria-pressed",String(u===d))),c=l("button",{type:"button",class:"backdrop-swatch is-default",title:"Default","aria-label":"Default backdrop","aria-pressed":String(!n&&!r)});c.addEventListener("click",()=>{e.set(null),a(c),f()}),s.append(c);for(let d of e.list){let u=l("button",{type:"button",class:"backdrop-swatch",title:d.label,"aria-label":`${d.label} backdrop`,"aria-pressed":String(!r&&n===d.color)});u.style.background=d.color,u.addEventListener("click",()=>{e.set(d.color),a(u),f()}),s.append(u)}let h=l("input",{type:"color",class:"backdrop-custom",title:"Any solid colour","aria-label":"Any solid colour",value:n||"#ebe6da"});h.addEventListener("input",()=>{e.set(h.value),a(h),f()}),s.append(h);let g=l("div",{class:"backdrop-actions"}),f=()=>{g.replaceChildren();let d=e.now(),u=l("button",{type:"button",class:"seg-btn",text:d?.assetId?"Change image\u2026":"Upload image\u2026"});if(u.addEventListener("click",()=>e.pick(t)),g.append(u),d?.assetId){let b=l("button",{type:"button",class:"seg-btn",text:"Clear image"});b.addEventListener("click",()=>{e.set(null),a(c),f()}),g.append(b);let m=l("div",{class:"menu-seg",role:"group","aria-label":"Show the picture"});for(let[p,x]of[["cover","Fill"],["contain","Fit"],["framed","Framed"],["tiled","Tiled"]]){let v=l("button",{type:"button",class:"seg-btn",text:x,"aria-pressed":String((d.fit??"cover")===p)});v.addEventListener("click",()=>{e.set({color:d.color,assetId:d.assetId,fit:p}),f()}),m.append(v)}g.append(m),e.still(d.assetId)&&g.append(l("p",{class:"menu-note",text:"Animated backgrounds stay still while your device asks for less motion."}))}};return f(),i.append(s,g),i}async function rr(e,t,o){try{let r=(await e.call({action:"get_apple_note",query:o}))?.note??null;if(!r)return;let i={title:r.title,folder:r.folder,modifiedAt:r.modifiedAt,noteId:r.id},s=tt(i,r.markdown);await e.put({id:t,text:s,meta:{appleNote:i}}),e.toast(`Imported Apple Note "${r.title}"`)}catch{}}async function An(e,t,o,n){let r={title:t.title||"Apple Note",...t.folder?{folder:t.folder}:{},...t.modifiedAt?{modifiedAt:t.modifiedAt}:{},...t.id?{noteId:t.id}:{}},i=tt(r,t.markdown),s=n??e.spot(340,220);await e.put(o?{id:o,text:i,meta:{appleNote:r}}:{text:i,x:s.x,y:s.y,w:340,h:200,color:"paper",meta:{appleNote:r}})}function ir(e,t=null,o){let n=document.activeElement;e.away(),Be(),document.getElementById("apple-notes-dialog")?.remove();let r=document.createElement("dialog");r.id="apple-notes-dialog",r.className="fw-dialog",r.setAttribute("aria-labelledby","apple-notes-t");let i=new Set,s=null,a=l("button",{type:"button",class:"btn","aria-label":"Close Apple Notes dialog",text:"\u2715"});a.addEventListener("click",()=>r.close());let c=l("div",{class:"dialog-head"},l("span",{id:"apple-notes-t",text:"Add Apple Notes"}),a),h=l("input",{type:"search",class:"dialog-input",placeholder:"Search your macOS Apple Notes by title\u2026","aria-label":"Search Apple Notes"}),g=l("div",{class:"fw-anote-picker-status",text:"Loading your Apple Notes\u2026"}),f=l("div",{class:"fw-anote-picker-list"}),d=l("button",{type:"button",class:"btn primary hidden",text:"Import selected"}),u=()=>{i.size>0?(d.classList.remove("hidden"),d.textContent=`Import ${i.size} selected note${i.size===1?"":"s"}`):d.classList.add("hidden")},b=async(k,E,$=0)=>{let M=(await e.call({action:"get_apple_note",query:k}))?.note??null;if(!M)return e.toast("Could not read that Apple Note"),!1;let I=o??e.spot(340,220),C=$===0?I:{x:I.x+$%3*364,y:I.y+Math.floor($/3)*250};return await An(e,M,$===0?E:null,C),!0};d.addEventListener("click",()=>{let k=[...i];k.length!==0&&(d.disabled=!0,d.textContent="Importing\u2026",(async()=>{let E=0;for(let $=0;$<k.length;$++)await b(k[$],$===0?t:null,$)&&E++;r.close(),E>0&&e.toast(`Added ${E} Apple Note${E===1?"":"s"} here`)})())});let m=async k=>{if(!e.local){S.hidden=!0;return}g.textContent=k?`Searching Apple Notes for "${k}"\u2026`:"Reading Apple Notes\u2026";try{let E=await e.call({action:"list_apple_notes",query:k,limit:40}),$=!!E?.supported,T=Array.isArray(E?.notes)?E.notes:[],M=typeof E?.error=="string"?E.error:"";if(f.replaceChildren(),!$){g.textContent=M||"Paste copied Apple Notes text or an iCloud Note link below.",f.classList.add("hidden"),h.classList.add("hidden");return}if(M){g.textContent=M,f.classList.add("hidden");return}f.classList.remove("hidden"),g.textContent=T.length===0?k?`No Apple Notes matched "${k}".`:"No notes found in Apple Notes.":`${T.length} recent Apple Note${T.length===1?"":"s"} \u2014 click + Add or select several`;for(let I of T){let C=document.createElement("input");C.type="checkbox",C.setAttribute("aria-label",`Select ${I.title}`),C.checked=i.has(I.id),C.addEventListener("change",()=>{C.checked?i.add(I.id):i.delete(I.id),u()});let L=I.modifiedAt?new Date(I.modifiedAt).toLocaleDateString(void 0,{month:"short",day:"numeric"}):"",B=l("button",{type:"button",class:"mini-btn",text:"+ Add"});B.addEventListener("click",()=>{B.disabled=!0,B.textContent="Adding\u2026",b(I.id,t,0).then(H=>{H?(r.close(),e.toast(`Added "${I.title}" from Apple Notes`)):(B.disabled=!1,B.textContent="+ Add")})});let F=l("div",{class:"fw-anote-picker-row"},C,l("span",{class:"fw-anote-picker-title",title:I.title,text:I.title}),l("span",{class:"fw-anote-picker-date",text:L}),B);f.appendChild(F)}}catch(E){g.textContent=`Could not query Apple Notes (${e.err(E)}). Paste below instead.`,f.classList.add("hidden")}};h.addEventListener("input",()=>{s!==null&&window.clearTimeout(s),s=window.setTimeout(()=>void m(h.value.trim()),160)});let p=l("input",{type:"text",class:"dialog-input",placeholder:"Note title (optional)","aria-label":"Apple Note title"}),x=l("textarea",{class:"dialog-input fw-anote-paste-area",rows:"5",placeholder:"Apple Note text or icloud.com/notes link","aria-label":"Paste Apple Note content or iCloud Note link"});x.addEventListener("paste",k=>{let E=k.clipboardData?.getData("text/html")||"",$=(k.clipboardData?.getData("text/plain")||"").trim();if(!(!E||nt($))&&(/<(?:h[1-6]|ul|ol|li|table|b|strong|i|em|input)\b/i.test(E)||/[☑☐✓]/.test($))){k.preventDefault();let T=Vt(E,p.value.trim()||"");!p.value.trim()&&T.title&&T.title!=="Apple Note"&&(p.value=T.title),x.value=T.markdown||$}});let v=l("button",{type:"button",class:"btn primary",text:"Add Apple Note Tink"});v.addEventListener("click",()=>{let k=x.value.trim(),E=p.value.trim();if(!k&&!E){x.focus();return}let $=e.url(k.split(/\s+/)[0]||""),T=k.split(/\r?\n/).length===1?nt($):null;if(T){let C=o??e.spot(340,200);e.put(t?{id:t,text:T.url}:{text:T.url,x:C.x,y:C.y,w:340,h:180,color:"paper"}).then(L=>L&&e.unfurl(T.url,L)),r.close(),e.toast("Added shared iCloud Apple Note");return}let M=E,I=k;if(!M){let C=k.split(/\r?\n/);M=(C[0]||"Apple Note").replace(/^#+\s*/,"").replace(/^\*\*|\*\*$/g,"").trim().slice(0,90)||"Apple Note",I=C.slice(1).join(`
`).trim()}An(e,{title:M,markdown:I,folder:"Notes"},t,o).then(()=>{r.close(),e.toast(`Added Apple Note "${M}"`)})}),x.addEventListener("keydown",k=>{(k.metaKey||k.ctrlKey)&&k.key==="Enter"&&(k.preventDefault(),v.click())});let S=l("div",{class:"dialog-section"},l("div",{style:"display:flex;align-items:center;justify-content:space-between;gap:8px"},l("span",{class:"dialog-label",text:"From macOS Apple Notes"}),d),te(h),g,f),y=l("div",{class:"dialog-body"},S,l("div",{class:"dialog-section"},l("span",{class:"dialog-label",text:e.local?"Or paste from Apple Notes / iCloud Note link":"Paste an Apple Note or shared iCloud Note link"}),p,x,...e.local?[]:[l("p",{class:"fw-anote-picker-status",text:"Tip: copy formatted text from Apple Notes or paste a shared icloud.com/notes link."})],l("div",{style:"display:flex;justify-content:flex-end;gap:8px"},v)));r.append(c,y),r.addEventListener("keydown",k=>k.stopPropagation()),r.addEventListener("click",k=>k.target===r&&r.close()),r.addEventListener("close",()=>{r.remove(),n?.focus?.()}),document.body.appendChild(r),r.showModal(),m(""),e.local||x.focus()}function sr(){return new Promise(e=>{if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder>"u"){e(null);return}let t=document.activeElement,o=!1,n=M=>{o||(o=!0,f(),g!==null&&window.clearInterval(g),c&&URL.revokeObjectURL(c),d.open&&d.close(),d.remove(),t?.focus?.(),e(M))},r=null,i=null,s=[],a=null,c="",h=0,g=null,f=()=>{if(r){for(let M of r.getTracks())M.stop();r=null}},d=l("dialog",{class:"fw-dialog","aria-label":"Record a video"}),u=l("button",{class:"btn",type:"button","aria-label":"Close video recorder",text:"\u2715"}),b=l("div",{class:"dialog-head"},l("span",{text:"Record a video"}),u),m=l("video",{playsinline:"",autoplay:"",muted:"",style:"width:100%;max-height:320px;border-radius:10px;background:#111;object-fit:cover;display:block"}),p=l("span",{style:"font-size:12px;color:var(--text-muted);font-variant-numeric:tabular-nums",text:"Starting camera\u2026"}),x=l("button",{class:"btn primary",type:"button",text:"Record"}),v=l("button",{class:"btn hidden",type:"button",text:"Redo"}),S=l("button",{class:"btn primary hidden",type:"button",text:"Keep"});x.disabled=!0;let y=l("div",{class:"dialog-row",style:"justify-content:space-between;align-items:center"},p,l("div",{style:"display:flex;gap:6px"},v,x,S)),k=l("div",{class:"dialog-body"},m,y);d.append(b,k);let E=M=>`${Math.floor(M/60)}:${String(Math.floor(M%60)).padStart(2,"0")}`,$=async()=>{a=null,c&&(URL.revokeObjectURL(c),c=""),m.controls=!1,m.muted=!0,m.src="",v.classList.add("hidden"),S.classList.add("hidden"),x.classList.remove("hidden"),x.textContent="Record",x.disabled=!0,p.style.color="var(--text-muted)",p.textContent="Starting camera\u2026";try{try{r=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user"},audio:!0})}catch{r=await navigator.mediaDevices.getUserMedia({video:!0})}m.srcObject=r,m.play().catch(()=>{}),x.disabled=!1,v.textContent="Redo",p.textContent="Ready"}catch(M){let I=/^(NotAllowed|Security)/.test(M?.name||"");p.style.color="var(--danger)",p.textContent=I?"Camera access was blocked. Allow it in your browser, then try again.":"Could not open the camera.",x.classList.add("hidden"),v.textContent="Try again",v.classList.remove("hidden")}},T=()=>{if(!r)return;let I=["video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(C=>MediaRecorder.isTypeSupported(C))||"";s=[],i=I?new MediaRecorder(r,{mimeType:I}):new MediaRecorder(r),i.addEventListener("dataavailable",C=>{C.data&&C.data.size>0&&s.push(C.data)}),i.addEventListener("stop",()=>{g!==null&&(window.clearInterval(g),g=null);let L=(i?.mimeType||I||"video/webm").split(";")[0].trim(),B=L.includes("mp4")?"mp4":"webm",F=new Blob(s,{type:L}),H=new Date().toTimeString().slice(0,8).replace(/:/g,"-");a=new File([F],`video-${H}.${B}`,{type:L}),f(),m.srcObject=null,c=URL.createObjectURL(F),m.src=c,m.muted=!1,m.controls=!0,x.classList.add("hidden"),v.classList.remove("hidden"),S.classList.remove("hidden"),p.style.color="var(--text-muted)",p.textContent=`Recorded (${E((performance.now()-h)/1e3)})`,S.focus()},{once:!0}),i.start(250),h=performance.now(),x.textContent="Stop",p.style.color="var(--danger)",p.textContent="\u25CF 0:00",g=window.setInterval(()=>{p.textContent=`\u25CF ${E((performance.now()-h)/1e3)}`},250)};x.addEventListener("click",()=>{i&&i.state==="recording"?(x.disabled=!0,i.stop()):T()}),v.addEventListener("click",()=>void $()),S.addEventListener("click",()=>n(a)),u.addEventListener("click",()=>n(null)),d.addEventListener("keydown",M=>M.stopPropagation()),d.addEventListener("click",M=>M.target===d&&n(null)),d.addEventListener("close",()=>n(null)),document.body.appendChild(d),d.showModal(),$()})}return Dn(ar);})();

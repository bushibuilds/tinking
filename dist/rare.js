"use strict";var __tinkRare=(()=>{var Ge=Object.defineProperty;var Mn=Object.getOwnPropertyDescriptor;var Bn=Object.getOwnPropertyNames;var Nn=Object.prototype.hasOwnProperty;var Pn=(e,t)=>{for(var o in t)Ge(e,o,{get:t[o],enumerable:!0})},Rn=(e,t,o,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let r of Bn(t))!Nn.call(e,r)&&r!==o&&Ge(e,r,{get:()=>t[r],enumerable:!(n=Mn(t,r))||n.enumerable});return e};var _n=e=>Rn(Ge({},"__esModule",{value:!0}),e);var tr={};Pn(tr,{BLUEPRINTS_STORAGE_KEY:()=>Le,STARTER_BLUEPRINTS:()=>wt,VoiceNoteRecorder:()=>Oe,backdropRow:()=>ft,blueprintBounds:()=>We,buildPresentationItems:()=>Ve,cardPresentTitle:()=>se,computeAudioWaveform:()=>ot,deleteUserBlueprint:()=>kt,downloadBlueprintJson:()=>ze,drawStyle:()=>xn,extractBlueprintFromSelection:()=>He,extractOfficePagesFromZip:()=>qt,findOpenBlueprintSpot:()=>Ct,formatPresentationMarkdown:()=>Tt,handleDroppedBlueprintText:()=>En,hydrateAppleNote:()=>Jo,instantiateBlueprint:()=>yt,loadSavedBlueprints:()=>he,openAppleNotes:()=>Qo,openBlueprintsSheet:()=>Cn,openKeys:()=>Yo,openPresentMode:()=>Ln,openSaveBlueprintDialog:()=>It,parseBlueprintJson:()=>ge,pickThought:()=>tn,presentKindPill:()=>Lt,receiptPop:()=>hn,recordLocalVideo:()=>er,retinkWall:()=>nn,sanitizeBlueprintCardText:()=>Te,saveUserBlueprint:()=>Ae,scopePop:()=>gn,sketchBar:()=>yn,slugifyBlueprintFilename:()=>Fe,stampBlueprint:()=>Ue,stampPop:()=>fn,thoughtMenu:()=>sn});var On=[{name:"data",aliases:["records","types"],kind:"data",primary:!0,summary:"Holds a table other Tinks can use",hint:"Holds a table. Paste rows, or point at a file.",skeleton:`/data
| item | qty |
| --- | --- |
| | |`,example:"/data  | item | qty |"},{name:"table",aliases:["csv","sheet"],kind:"data",primary:!0,summary:"CSV or spreadsheet rows as a live table",hint:"Holds a CSV or table ready to wire into /compute.",skeleton:`/table
item,qty
|`,example:"/table  item,qty"},{name:"compute",aliases:[],kind:"compute",primary:!0,needsInput:!0,summary:"Filters, sorts and adds up a table",hint:"Works on a table. Needs a data Tink wired in.",skeleton:"/compute |",example:"/compute filter qty > 2 | sum qty"},{name:"?",aliases:["if"],kind:"condition",primary:!0,needsInput:!0,summary:"A yes or no that picks a path",hint:"Answers yes or no, then follows the yes or no wire.",skeleton:"? |",example:"? count > 0"},{name:"every",aliases:["trigger","cron"],kind:"trigger",primary:!0,summary:"Fires wired Tinks on a schedule",hint:"Fires wired Tinks on a timer (/every 15m or /cron 0 9 * * 1-5).",skeleton:"/every |15m",example:"/every 15m"},{name:"ask",aliases:[],kind:"ask",primary:!0,summary:"Asks you, and waits for the answer",hint:"Stops and asks you. List choices as 1. 2. 3., or leave them out to type an answer.",skeleton:"/ask |",example:"/ask Ship it?  1. Yes  2. No"},{name:"ai",aliases:["agent"],kind:"agent",primary:!0,summary:"Asks an AI; can read & build on the thought",hint:"Asks your default AI (can also add Tinks, Boxes, Wires & images to the thought).",skeleton:"/ai |",example:"/ai Summarise this box"},{name:"chat",aliases:[],kind:"chat",primary:!0,summary:"A back-and-forth with an AI",hint:"A running conversation with an AI.",skeleton:"/chat |",example:"/chat Pricing ideas"},{name:"sh",aliases:["term"],kind:"shell",primary:!0,summary:"Runs a command on your computer",hint:"Runs a shell command on this computer when you save it, and again when you press Run.",skeleton:"/sh |",example:"/sh git status"},{name:"portal",aliases:["board","field","doorway"],kind:"rich",primary:!0,summary:"A door to another thought",hint:"Opens a portal to another thought (leave blank to pick one).",skeleton:"/portal |",example:"/portal ideas"},{name:"notes",aliases:["applenotes","applenote","anote"],kind:"rich",primary:!0,summary:"Apple Note \u2014 sync from Notes, paste iCloud link, or write",hint:"Save blank to pick from macOS Apple Notes, paste an icloud.com/notes link, or write a note.",skeleton:"/notes |",example:"/notes  (Save to browse Apple Notes)"},{name:"voice",aliases:["audio","mic","record"],kind:"rich",primary:!0,summary:"Record a voice note or attach audio",hint:"Save to record a voice note with waveform & transcript, or paste an audio link.",skeleton:"/voice |",example:"/voice  (Save to record)"},{name:"video",aliases:["cam","camera"],kind:"rich",primary:!0,summary:"Record a video or attach video",hint:"Save to record a video from your camera, or paste a video link.",skeleton:"/video |",example:"/video  (Save to record)"},{name:"sketch",aliases:["draw","whiteboard"],kind:"rich",primary:!0,summary:"Draw freehand ink on the thought",hint:"Save to start drawing freehand ink on the thought (or press D, or Create \u2192 Sketch).",skeleton:"/sketch|",example:"/sketch  (or press D to draw)"},{name:"3d",aliases:["glb","model","tink3d"],kind:"rich",primary:!0,summary:"Spinning 3D Tink or .glb model",hint:"Save to drop spinning 3D Tink, or type /glb to pick a .glb 3D model file.",skeleton:"/3d |",example:"/3d  (or /glb to upload)"},{name:"cite",aliases:["paper","arxiv","doi","pubmed"],kind:"rich",primary:!0,summary:"Paper card from DOI, arXiv or PubMed",hint:"Enter an arXiv ID, DOI, PubMed ID or paper link for authors, abstract & BibTeX.",skeleton:"/cite |",example:"/cite arxiv:1706.03762"},{name:"pdf",aliases:["quote"],kind:"rich",primary:!0,summary:"Inline PDF viewer with pull-out quotes",hint:"Save to pick a PDF file (with Highlight & Quote), or paste a PDF link.",skeleton:"/pdf |",example:"/pdf  (pick PDF or paste link)"},{name:"code",aliases:["snippet","github","gh"],kind:"rich",primary:!0,summary:"Syntax-highlighted code or GitHub card",hint:"Write syntax-highlighted code, or enter owner/repo or a GitHub PR/issue/file link.",skeleton:`/code ts
|`,example:"/code ts  or  /github owner/repo"},{name:"math",aliases:["latex","eq"],kind:"rich",primary:!0,summary:"LaTeX math equation rendered inline",hint:"Renders LaTeX math natively (write an equation after /math or inside $$ ... $$).",skeleton:"/math |",example:"/math e^{i\\pi} + 1 = 0"},{name:"map",aliases:["location","place","geo"],kind:"rich",primary:!0,summary:"Street map from coordinates or map link",hint:"Enter lat, lon (Label), a city/place, or a Google, Apple or OpenStreetMap link.",skeleton:"/map |",example:"/map 38.7223, -9.1393 (Lisbon)"},{name:"social",aliases:["post","tweet","bsky","reddit"],kind:"rich",primary:!0,summary:"Native X, Bluesky, Reddit, TikTok or IG post",hint:"Paste an X, Bluesky, Reddit, TikTok or Instagram link to render a post Tink.",skeleton:"/social |",example:"/social bsky.app/profile/..."},{name:"music",aliases:["podcast","spotify","soundcloud"],kind:"rich",primary:!0,summary:"Inline Spotify, SoundCloud or Podcast player",hint:"Paste a Spotify, SoundCloud or Apple Podcasts link to play inline.",skeleton:"/music |",example:"/music open.spotify.com/track/..."},{name:"slides",aliases:["deck","pptx","docx"],kind:"rich",primary:!0,summary:"Slide or doc strip (.pptx, .key, .docx, Docs)",hint:"Save to pick a .pptx, .key, .docx or .pages file, or paste a Google Docs/Slides link.",skeleton:"/slides |",example:"/slides  (pick deck or Docs link)"},{name:"web",aliases:["article","link"],kind:"rich",primary:!0,summary:"Web link card with AI-readable article text",hint:"Paste a web address to unfurl it and save the article's readable text for AI Tinks.",skeleton:"/web |",example:"/web en.wikipedia.org/wiki/..."},{name:"browser",aliases:["preview","site","iframe"],kind:"rich",primary:!0,summary:"Live in-app browser frame (Desktop, Mobile, localhost)",hint:"Enter any web address or localhost:PORT to interact with a live page right on the thought.",skeleton:"/browser |",example:"/browser localhost:3000"},{name:"button",aliases:["btn"],kind:"rich",primary:!0,summary:"A button that opens a link or a Tink",hint:"The label after /button; on the next line a web address, [[tink:id]] or [[field:name]].",skeleton:`/button |
https://`,example:"/button Sign up  https://\u2026"},{name:"claude",aliases:["claude-code"],kind:"agent",summary:"Asks Claude Code",hint:"Asks Claude Code.",skeleton:"/claude |",example:"/claude Review this plan"},{name:"codex",aliases:["openai-codex"],kind:"agent",summary:"Asks Codex",hint:"Asks Codex.",skeleton:"/codex |",example:"/codex Write the tests"},{name:"agy",aliases:["antigravity"],kind:"agent",summary:"Asks Antigravity",hint:"Asks Antigravity.",skeleton:"/agy |",example:"/agy Draft the page"},{name:"gemini",aliases:["gemini-cli"],kind:"agent",summary:"Asks Gemini CLI",hint:"Asks Gemini CLI.",skeleton:"/gemini |",example:"/gemini Brainstorm options"}],ce=new Map;for(let e of On){ce.set(e.name,e);for(let t of e.aliases)ce.set(t,e)}function Be(e){let t=ce.get(e.toLowerCase());return!t||t.kind!=="agent"?null:t.name==="claude"||t.name==="codex"||t.name==="agy"||t.name==="gemini"?t.name:null}function oe(e){let t=e.trimStart();if(/^\?(\s|$)/.test(t))return{word:"?",command:ce.get("?"),suggestion:null};let o=t.match(/^\/([a-zA-Z][a-zA-Z0-9_-]*|3[dD](?=\s|$))/);if(!o)return null;let n=o[1].toLowerCase(),r=ce.get(n)??null;return{word:n,command:r,suggestion:r?null:Dn(n)}}function Dn(e){let t=null,o=3;for(let n of ce.keys()){if(n==="?")continue;let r=Hn(e,n);r<o&&(o=r,t=n)}return t}function Hn(e,t){if(Math.abs(e.length-t.length)>2)return 3;let o=Array.from({length:t.length+1},(n,r)=>r);for(let n=1;n<=e.length;n++){let r=[n];for(let i=1;i<=t.length;i++)r[i]=Math.min(o[i]+1,r[i-1]+1,o[i-1]+(e[n-1]===t[i-1]?0:1));o=r}return o[t.length]}function qe(e){let t=e.trim();if(!t)return null;let o=t.match(/^(\d+)$/);if(o){let u=Number(o[1]);return Number.isFinite(u)&&u>0?u:null}let n=t.match(/^(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)$/i);if(!n)return null;let r=Number(n[1]),i=n[2].toLowerCase(),s=i==="ms"?1:i.startsWith("s")?1e3:i.startsWith("m")?6e4:i.startsWith("h")?36e5:864e5,a=Math.round(r*s);return Number.isFinite(a)&&a>0?a:null}function Pt(e){let t=e.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);if(!t)return null;let o=Number(t[1]),n=t[2]!==void 0?Number(t[2]):0,r=t[3]?.toLowerCase();if(n<0||n>59)return null;if(r){if(o<1||o>12)return null;r==="pm"&&o!==12&&(o+=12),r==="am"&&o===12&&(o=0)}else if(o<0||o>23)return null;return{hour:o,minute:n}}function Rt(e,t){return`${String(e).padStart(2,"0")}:${String(t).padStart(2,"0")}`}function we(e,t,o){let n=new Set;for(let r of e.split(",")){let i=r.trim();if(!i)return null;let[s,a]=i.split("/"),u=a!==void 0?Number(a):1;if(!Number.isInteger(u)||u<1)return null;let g=t,x=o;if(s!=="*")if(s.includes("-")){let[f,d]=s.split("-").map(Number);if(!Number.isInteger(f)||!Number.isInteger(d)||f<t||d>o||f>d)return null;g=f,x=d}else{let f=Number(s);if(!Number.isInteger(f)||f<t||f>o)return null;g=f,x=a!==void 0?o:f}for(let f=g;f<=x;f+=u)n.add(f)}return n.size>0?n:null}function Fn(e){let t=e.trim().split(/\s+/);if(t.length!==5)return null;let o=we(t[0],0,59),n=we(t[1],0,23),r=we(t[2],1,31),i=we(t[3],1,12),s=we(t[4],0,7);if(!o||!n||!r||!i||!s)return null;let a=new Set;for(let u of s)a.add(u===7?0:u);return{min:o,hour:n,dom:r,month:i,dow:a}}function _t(e){let t=e.trim(),o=t.match(/^\/(every|trigger|cron)(?:\s+([\s\S]*))?$/i),n=o?.[1]?.toLowerCase()??"every",r=(o?.[2]??"").trim(),i=!1;if(r=r.replace(/\[([^\]]+)\]/g,(d,c)=>(/\bpaused\b/i.test(c)&&(i=!0)," ")).replace(/\s+/g," ").trim(),!r)return{raw:t,kind:"interval",paused:i,label:"Every (unset)",error:"Add a schedule, e.g. /every 15m, /every day at 09:00, or /cron 0 9 * * 1-5."};let s=r.replace(/^cron\s+/i,"").trim();if(n==="cron"||s.split(/\s+/).length===5&&/^[\d*,/-]+$/.test(s.split(/\s+/)[0]))return Fn(s)?{raw:t,kind:"cron",cronExpr:s,paused:i,label:`Cron ${s}`}:{raw:t,kind:"cron",paused:i,label:`Cron ${s}`,error:`Invalid 5-field cron expression: "${s}".`};let a=r.match(/^(?:every\s+)?(\d+)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days)\b/i);if(a){let d=Number(a[1]),c=a[2].toLowerCase(),b=c.startsWith("s")?1e3:c.startsWith("m")?6e4:c.startsWith("h")?36e5:864e5,m=d*b;if(!Number.isFinite(m)||m<3e4)return{raw:t,kind:"interval",paused:i,label:`Every ${r}`,error:"Minimum interval is 30 seconds (e.g. /every 30s or /every 15m)."};let p=c.startsWith("s")?"s":c.startsWith("m")?"m":c.startsWith("h")?"h":"d";return{raw:t,kind:"interval",intervalMs:m,paused:i,label:`Every ${d}${p}`}}let u=r.match(/^(?:every\s+)?(?:day|daily)(?:\s+at)?\s+(\S+(?:\s*[ap]m)?)$/i);if(u){let d=Pt(u[1]);return d?{raw:t,kind:"daily",hour:d.hour,minute:d.minute,paused:i,label:`Daily at ${Rt(d.hour,d.minute)}`}:{raw:t,kind:"daily",paused:i,label:`Every ${r}`,error:`Could not read time "${u[1]}". Try 09:00 or 9am.`}}let g={sun:0,sunday:0,mon:1,monday:1,tue:2,tues:2,tuesday:2,wed:3,wednesday:3,thu:4,thur:4,thurs:4,thursday:4,fri:5,friday:5,sat:6,saturday:6,weekday:-1,weekdays:-1},x=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],f=r.match(/^(?:every\s+)?([a-z]+)(?:\s+at)?\s+(\S+(?:\s*[ap]m)?)$/i);if(f&&f[1].toLowerCase()in g){let d=f[1].toLowerCase(),c=g[d],b=Pt(f[2]);if(!b)return{raw:t,kind:"weekly",paused:i,label:`Every ${r}`,error:`Could not read time "${f[2]}". Try 09:00 or 9am.`};let m=c===-1?"Weekdays":x[c];return{raw:t,kind:"weekly",weekday:c,hour:b.hour,minute:b.minute,paused:i,label:`${m} at ${Rt(b.hour,b.minute)}`}}return{raw:t,kind:"interval",paused:i,label:`Every ${r}`,error:`Unrecognized schedule "${r}". Try /every 15m, /every day at 09:00, /every mon at 08:30, or /cron 0 9 * * 1-5.`}}var Wn=new Set(["claude","claude-code","agy","antigravity","codex","openai-codex","gemini","gemini-cli"]);function zn(e){if(!e)return null;let t=e.toLowerCase().trim();return Wn.has(t)?t:null}var Un=/^\/([a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/,jn=/[\r\u2028\u2029]/;function Ke(e,t,o){let n=e.replace(/[\r\u2028\u2029]/g," ").match(t);if(!n||n[0]===e)return n;let r=n.length-1,i=n[r]&&e.slice(-n[r].length);if(i&&jn.test(i))return null;for(let s=1;s<r;s++)n[s]!==void 0&&(o+=(n[s]=e.substr(o,n[s].length)).length);return i&&(n[r]=i),n[0]=e,n}function Ot(e){let t=e.match(/\*\*([^*]+)\*\*/);if(t?.[1])return t[1].trim().slice(0,60);let o=e.replace(/^#+\s*/,"").replace(/\s+/g," ").trim();return o.length<=60?o:`${o.slice(0,57)}...`}function Pe(e){let t={},o=/[\s,[]([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))/g,n;for(;(n=o.exec(e))!==null;){let s=n[1].toLowerCase(),a=(n[2]??n[3]??n[4]??"").trim(),u=n[4]!==void 0?a.replace(/,+$/,""):a;s&&u&&(t[s]=u)}if(!t.sees){for(let s of e.replace(o," ").toLowerCase().split(/[\s,\[\]]+/))if(s==="all"||s==="field"?t.sees="field":(s==="box"||s==="wired"||s==="none")&&(t.sees=s),t.sees)break}let r={rawAttrs:t};t.harness&&(r.harness=t.harness.toLowerCase()),t.model&&(r.model=t.model),t.effort&&(r.effort=t.effort.toLowerCase()),t.session==="resume"||t.session==="fresh"?r.sessionMode=t.session:(t.sessionmode==="resume"||t.sessionmode==="fresh")&&(r.sessionMode=t.sessionmode);let i=t.cwd||t.dir||t.repo;return i&&(r.cwd=i),(t.mode==="plan"||t.mode==="accept-edits"||t.mode==="auto")&&(r.mode=t.mode),r}var Vn=new Set(["after","when","timeout","retries","ttl","parent","tags"]);function Xe(e){let t={};if(e.after){let o=e.after.split(",").map(n=>n.trim()).filter(n=>/^[A-Za-z0-9_.:-]{1,80}$/.test(n));o.length>0&&(t.after=[...new Set(o)])}if(e.when&&(t.when=e.when.trim()),e.timeout){let o=qe(e.timeout);o!==null&&(t.timeoutMs=Math.min(o,36e5))}if(e.retries!==void 0){let o=Number(e.retries);Number.isInteger(o)&&o>=0&&(t.retries=Math.min(o,5))}if(e.ttl){let o=qe(e.ttl);o!==null&&(t.ttlMs=o)}if(e.parent&&/^[A-Za-z0-9_.:-]{1,80}$/.test(e.parent.trim())&&(t.parentId=e.parent.trim()),e.tags){let o=e.tags.split(",").map(n=>n.trim()).filter(Boolean);o.length>0&&(t.tags=[...new Set(o)])}return Object.keys(t).length>0?t:void 0}function Ne(e){let t=Pe(e);return Xe(t.rawAttrs??{})}function Dt(e){let t=Pe(e);return Object.keys(t.rawAttrs??{}).some(o=>Vn.has(o))}function Gn(e){return e.split(/\r?\n---\r?\n/).map((o,n)=>{let r=o.trim();return n===0?r:r.replace(/^>\s*/,"").trim()})}var Ht=65536,qn=16384,Kn=new Map,Xn=64,Zn=new Map;function Ze(e){let t=e.length>qn,o=t?Zn:Kn,n=o.get(e);if(n!==void 0)return n;let r=eo(e);if(t)o.size>=Xn&&o.delete(o.keys().next().value);else if(o.size>=Ht){let i=Ht>>1;for(let s of o.keys())if(o.delete(s),--i<=0)break}return o.set(e,r),r}function Yn(e){let t=[],o=-1,n=e.indexOf("[[");for(;n!==-1&&(o<n+2&&(o=e.indexOf("]",n+2)),o!==-1);)o>n+2&&e.charCodeAt(o+1)===93?(t.push(e.slice(n+2,o)),n=e.indexOf("[[",o+2)):n=e.indexOf("[[",n+1);return t}var Ft=e=>e===10||e===13||e===8232||e===8233;function Jn(e){let t=-1;for(let o=e.indexOf("\u2234");o!==-1;o=e.indexOf("\u2234",o+1)){if(t<o+1&&(t=e.indexOf(":",o+1)),t===-1)return null;if(t>o+1&&e.charCodeAt(t+1)===58){let n=t+2;for(;n<e.length&&!Ft(e.charCodeAt(n));)n++;if(n>t+2){let r=o+1;for(;r<t-1&&/\s/.test(e[r]);)r++;return[e.slice(r,t),e.slice(t+2,n)]}}}return null}function Qn(e){let t=-1;for(let o=e.indexOf("[");o!==-1;o=e.indexOf("[",o+1)){if(t<o+1&&(t=e.indexOf("]",o+1)),t===-1)return null;if(t>o+1)return e.slice(o,t+1)}return null}function eo(e){let t=e.trim(),o=e.includes(`
`),n=t.indexOf(`
`),r=(n===-1?t:t.slice(0,n)).trim(),i=n===-1?"":t.slice(n+1).trim(),s=[];if(e.includes("[")){let E=o?e.split(/\r?\n/):[e];for(let L=0;L<E.length;L++){let N=E[L];if(!N.includes("["))continue;let W=N.trimStart(),H=W.match(/^[-*]?\s*\[([ xX])\]/);if(H){let _=W.slice(H[0].length),G=_.length;for(;G--&&!Ft(_.charCodeAt(G)););G<_.length-1&&!_.slice(0,G+1).trim()&&s.push({checked:H[1].toLowerCase()==="x",text:_.trim(),lineIndex:L})}}}let a=[];if(e.includes("[[")){let E=new Set;for(let L of Yn(e)){let N=L.trim();N&&!E.has(N)&&(E.add(N),a.push(N))}}let u=[];if(e.includes("@")){let E=new Set,L=/(?:^|[\s(])@([a-zA-Z][a-zA-Z0-9_-]*)/g,N;for(;(N=L.exec(e))!==null;){let W=N[1];E.has(W)||(E.add(W),u.push(W))}}let g=[];if(e.includes("://")&&!/^\s*\/(?:button|btn)(?:\s|$)/i.test(e)){let E=new Set,L=/https?:\/\/[^\s)\]>]+/gi,N;for(;(N=L.exec(e))!==null;){let W=N[0],H=W.length;for(;H&&".,;:!?".includes(W[H-1]);)H--;let _=W.slice(0,H);_&&!E.has(_)&&(E.add(_),g.push(_))}}let x=[];if(e.includes("\u2234")){let E=o?e.split(/\r?\n/):[e];for(let L of E){if(!L.includes("\u2234"))continue;let N=Jn(L);N&&x.push({label:N[0].trim(),body:N[1].trim()})}}let f=Ot(r||"(empty)"),d="idea",c=!1,b,m,p,y,k,v=t,h,C,I,$=null,T=t.includes("```")?t.match(/```compute[^\S\n]*\n([\s\S]*?)```/i):null;if(T&&(T[1]=T[1].replace(/^\s*\n/,"")),r.startsWith("\u2234"))d="result",c=!1,v=t.slice(1).trim();else if(/^\/(?:data|records|types|table|csv|sheet)(?:\s|$|\(|\[)/i.test(r)){d="data",c=!0;let E=r.replace(/^\/(?:data|records|types|table|csv|sheet)\s*/i,"");h=E.match(/\((shallow|deep)\)/i)?.[1]?.toLowerCase()==="shallow"?"shallow":"deep";let N=E.match(/\bfile:([^\s\]]+)/i);N?.[1]&&(C=N[1].trim());let W=Qn(E),H=[];W&&H.push(W),i&&H.push(i),v=H.join(`
`).trim()}else if(/^\/compute(?:\s|$)/i.test(r)||T){d="compute",c=!0;let E=[];if(/^\/compute(?:\s|$)/i.test(r)){let L=r.replace(/^\/compute\s*/i,"").trim(),N=L.match(/^((?:\[[^\]]*\]\s*)+)(.*)$/);N&&Dt(N[1])&&(p=Ne(N[1]),L=(N[2]??"").trim()),L&&E.push(L),T?.[1]?E.push(T[1].trim()):i&&E.push(i)}else T?.[1]&&E.push(T[1].trim());v=E.join(`
`).trim()}else if(/^(?:\?|\/if)(?:\s+|$)/i.test(r)){d="condition",c=!0;let E=r.replace(/^(?:\?|\/if)\s*/i,"").trim(),L=E.match(/^((?:\[[^\]]*\]\s*)+)(.*)$/);L&&Dt(L[1])&&(p=Ne(L[1]),E=(L[2]??"").trim()),v=[E,i].filter(Boolean).join(" ").trim()}else if(/^\/(?:every|trigger|cron)(?:\s|$)/i.test(r)){d="trigger",c=!0,y=_t(r);let E=r.match(/\[[^\]]*\]/g);E&&(p=Ne(E.join(" "))),f=y.label,v=i}else if(/^\/(?:sh|term)(?:\s|$)/i.test(r)){d="shell",c=!0;let E=Ke(r,/^\/(?:sh|term)((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/i,1);E?.[1]&&(p=Ne(E[1])),v=[E?(E[2]??"").trim():r.replace(/^\/(?:sh|term)(?:\s*\[[^\]]*\])*\s*/i,"").trim(),i].filter(Boolean).join(`
`).trim()}else if(/^\/ask(?:\s|$)/i.test(r))d="ask",c=!1,v=[r.replace(/^\/ask\s*/i,"").trim(),i].filter(Boolean).join(`
`).trim();else if(/^\/chat(?:\s|$|\[)/i.test(r)){let E=Ke(r,/^\/chat((?:\s*\[[^\]]*\])*)(?:\s+(.*))?$/i,5);d="chat",b="chat",c=!0,E?.[1]&&(m=Pe(E[1]),p=Xe(m.rawAttrs??{}));let L=(E?.[2]??"").trim();f=L?Ot(L):"Live Chat",v=i}else{let E=Ke(r,Un,1),L=oe(r);if(E&&L?.command?.kind==="agent"){d="agent",c=!0,E[2]&&(m=Pe(E[2]),p=Xe(m.rawAttrs??{}));let N=E[1].toLowerCase();$=Be(N),b=m?.rawAttrs?.role?.toLowerCase()||N,v=[(E[3]??"").trim(),i].filter(Boolean).join(`
`).trim(),k=Gn(v)}else L&&L.word!=="?"&&!L.command?(d="idea",c=!1,v=t,I={word:L.word,suggestion:L.suggestion}):(d="idea",c=!1,v=t)}let M=d==="agent"||d==="chat",S=M?m?.harness?m.harness.toLowerCase():$:null;if(!S&&M)for(let E of u){let L=zn(E);if(L){S=L;break}}if(p?.tags?.length)for(let E of p.tags)a.includes(E)||a.push(E);return{kind:d,title:f,role:b,targetHarness:S,...m?{agentSpec:m}:{},...p?{runOptions:p}:{},...y?{triggerSpec:y}:{},...k?{turns:k}:{},body:v,dataDepth:h,dataFile:C,todos:s,tags:a,mentions:u,urls:g,foldedNotes:x,isActionable:c,...I?{unknownCommand:I}:{}}}function Ye(e,t,o=!0){let n=0,r=e.length;for(;o&&n<r&&t.includes(e[n]);)n++;for(;r>n&&t.includes(e[r-1]);)r--;return e.slice(n,r)}function Wt(e){return Math.max(e.lastIndexOf(`
`),e.lastIndexOf("\r"),e.lastIndexOf("\u2028"),e.lastIndexOf("\u2029"))}var zt=e=>Number.isFinite(e)&&e>0&&e<=1114111?String.fromCodePoint(e):"";function Je(e,t){let o=-1;for(let n of e.matchAll(new RegExp(`</(?:${t})>`,"gi")))o=n.index;return e.slice(0,o+1)+e.slice(o+1).replace(new RegExp(`<(?=(?:${t})\\b)`,"gi"),"<\uE000")}function ve(e){return e.replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&#x([0-9a-f]+);/gi,(t,o)=>zt(parseInt(o,16))).replace(/&#(\d+);/g,(t,o)=>zt(parseInt(o,10)))}function Ut(e,t="Apple Note"){if(!e||!e.trim())return{title:t,markdown:""};let o=e.replace(/\r\n/g,`
`),n=o.lastIndexOf(">");o=o.slice(0,n+1)+o.slice(n+1).replace(/</g,"&lt;");let r=g=>o=Je(o,g);r("head|style|script|noscript"),r("object"),o=o.replace(/<(?:head|style|script|noscript)\b[^<>]*>[\s\S]*?<\/(?:head|style|script|noscript)>/gi,"").replace(/<img\b[^<>]*alt=["']([^"'<>]+)["'][^>]*>/gi,(g,x)=>`[Image: ${x}]`).replace(/<img\b[^<>]*>/gi,"").replace(/<object\b[^<>]*>[\s\S]*?<\/object>/gi,"");for(let g of["b|strong","i|em","s|strike|del","code","a"])r(g);o=o.replace(/<(?:b|strong)\b[^<>]*>([\s\S]*?)<\/(?:b|strong)>/gi,(g,x)=>{let f=x.trim();return f?`**${f}**`:""}).replace(/<(?:i|em)\b[^<>]*>([\s\S]*?)<\/(?:i|em)>/gi,(g,x)=>{let f=x.trim();return f?`*${f}*`:""}).replace(/<(?:s|strike|del)\b[^<>]*>([\s\S]*?)<\/(?:s|strike|del)>/gi,(g,x)=>{let f=x.trim();return f?`~~${f}~~`:""}).replace(/<code\b[^<>]*>([\s\S]*?)<\/code>/gi,(g,x)=>`\`${x.trim()}\``).replace(/<a\b[^<>]*href=["']([^"'<>]+)["'][^>]*>([\s\S]*?)<\/a>/gi,(g,x,f)=>{let d=ve(f.replace(/<[^>]+>/g,"")).trim(),c=ve(x).trim();return!c||c.startsWith("javascript:")?d:d&&d!==c?`[${d}](${c})`:c});for(let g of["h1","h2","h3","h4|h5|h6","pre","table","li"])r(g);o=o.replace(/<h1\b[^<>]*>([\s\S]*?)<\/h1>/gi,`
# $1
`).replace(/<h2\b[^<>]*>([\s\S]*?)<\/h2>/gi,`
## $1
`).replace(/<h3\b[^<>]*>([\s\S]*?)<\/h3>/gi,`
### $1
`).replace(/<h[4-6]\b[^<>]*>([\s\S]*?)<\/h[4-6]>/gi,`
#### $1
`),o=o.replace(/<pre\b[^<>]*>([\s\S]*?)<\/pre>/gi,(g,x)=>`
\`\`\`
${ve(x.replace(/<br\s*\/?>/gi,`
`).replace(/<[^>]+>/g,"")).trimEnd()}
\`\`\`
`),o=o.replace(/<table\b[^<>]*>([\s\S]*?)<\/table>/gi,(g,x)=>{let f=[];for(let y of Je(x,"tr").matchAll(/<tr\b[^<>]*>([\s\S]*?)<\/tr>/gi)){let k=[...Je(y[1],"th|td").matchAll(/<t[hd]\b[^<>]*>([\s\S]*?)<\/t[hd]>/gi)].map(v=>ve(v[1].replace(/<[^>]+>/g," ")).replace(/\s+/g," ").trim());k.length>0&&f.push(k)}if(f.length===0)return"";let d=Math.max(...f.map(y=>y.length)),c=y=>Array.from({length:d},(k,v)=>(y[v]||"").replace(/\|/g,"\\|")),b=`| ${c(f[0]).join(" | ")} |`,m=`| ${Array.from({length:d},()=>"---").join(" | ")} |`,p=f.slice(1).map(y=>`| ${c(y).join(" | ")} |`);return`
${[b,m,...p].join(`
`)}
`}),o=o.replace(/<li\b([^<>]*)>([\s\S]*?)<\/li>/gi,(g,x,f)=>{let d=/<input\b[^<>]*type=["']checkbox["'][^>]*checked/i.test(f)||/checked/i.test(x),c=/<input\b[^<>]*type=["']checkbox["']/i.test(f),b=f.replace(/<input\b[^<>]*>/gi,"").trim();return d||/^[☑✓✔]/.test(b)?`
- [x] ${b.replace(/^[☑✓✔]\s*/,"")}
`:c||/^[☐□○]/.test(b)?`
- [ ] ${b.replace(/^[☐□○]\s*/,"")}
`:`
- ${b.replace(/^[•◦▪-]\s+/,"")}
`}),o=o.replace(/<br\s*\/?>/gi,`
`).replace(/<\/(?:div|p|ul|ol|blockquote|section|article|tr)>/gi,`
`).replace(/<[^>]+>/g,""),o=ve(o);let i=o.split(`
`).map(g=>Ye(g.replace(/\u00a0/g," ")," 	",!1).replace(/^\s*[☑✓✔]\s+/,"- [x] ").replace(/^\s*[☐□]\s+/,"- [ ] ").replace(/^\s*[•◦▪]\s+/,"- ")),s=[],a=0;for(let g of i)g.trim()?(a=0,s.push(g)):(a++,a<=1&&s.length>0&&s.push(""));for(;s.length>0&&!s[s.length-1].trim();)s.pop();let u=(t||"").trim();if(s.length>0){let g=s[0].replace(/^#+\s*/,"").replace(/^\*\*|\*\*$/g,"").trim();if((!u||u==="Apple Note")&&(u=g.slice(0,90)||"Apple Note"),g&&g.toLowerCase()===u.toLowerCase())for(s.shift();s.length>0&&!s[0].trim();)s.shift()}return{title:u||"Apple Note",markdown:s.join(`
`).trim()}}function Qe(e,t){let o=(e.title||"Apple Note").replace(/\r?\n/g," ").trim(),n=(t||"").trim();return n?`/notes ${o}
${n}`:`/notes ${o}`}function et(e){let t=(e||"").trim();if(!/^https?:\/\//i.test(t))return null;try{let o=new URL(t),n=o.hostname.toLowerCase().replace(/^www\./,""),r=o.pathname.split("/").filter(Boolean);if(n==="icloud.com"&&r[0]==="notes"&&r[1])return{url:t,token:r[1]}}catch{}return null}function l(e,t=null,...o){let n=document.createElement(e);if(t)for(let[r,i]of Object.entries(t))r==="class"?n.className=i:r==="text"?n.textContent=i:n.setAttribute(r,i);for(let r of o)r&&n.append(r);return n}var tt=null,jt=null,nt=null;function re(){nt?.(),nt=null,tt?.remove(),tt=null,jt=null}function Re(e,t,o){re();let n=l("div",{class:"pop",role:"dialog","aria-label":o});t(n),document.body.append(n),tt=n,jt=e;let r=e.getBoundingClientRect(),i=n.offsetWidth,s=n.offsetHeight,a=Math.max(8,Math.min(window.innerWidth-i-8,r.left)),u=r.bottom+6;n.style.left=`${a}px`,n.style.top=`${u+s>window.innerHeight-8?Math.max(8,r.top-s-6):u}px`;let g=f=>{let d=f.target;!n.contains(d)&&!e.contains(d)&&re()},x=f=>{f.key==="Escape"&&(f.stopPropagation(),re())};return document.addEventListener("pointerdown",g,!0),document.addEventListener("keydown",x,!0),nt=()=>{document.removeEventListener("pointerdown",g,!0),document.removeEventListener("keydown",x,!0)},n}function _e(e,t,o){if(o.key!=="ArrowDown"&&o.key!=="ArrowUp")return!1;let n=Array.from(e.querySelectorAll(t)).filter(s=>!s.disabled);if(n.length===0)return!1;let r=n.indexOf(document.activeElement),i=o.key==="ArrowDown"?(r+1)%n.length:r<=0?n.length-1:r-1;return n[i].focus(),o.preventDefault(),!0}function ee(e){let t=l("button",{type:"button",class:"srch-x",text:"\u2715","aria-label":"Clear search"}),o=()=>t.hidden=!e.value;return e.addEventListener("input",o),t.addEventListener("pointerdown",n=>n.preventDefault()),t.addEventListener("click",()=>{e.value="",e.dispatchEvent(new Event("input",{bubbles:!0})),e.focus()}),e.addEventListener("keydown",n=>{n.key!=="Escape"||!e.value||(n.preventDefault(),n.stopImmediatePropagation(),t.click())}),o(),queueMicrotask(o),l("span",{class:"srch"},e,t)}function te(e){let t=e instanceof Error?e.name:"",o=t?e.message:String(e??""),n=/^(\w*(?:Error|Exception)): ([\s\S]*)$/.exec(o);n&&(!t||t==="Error")&&([,t="",o=""]=n);try{let i=JSON.parse(o);typeof i?.error=="string"&&(o=i.error)}catch{}let r="That did not work. Try again.";return!t||t==="Error"?o.length>240||o[0]==="<"?r:o.trim():/^(?:NotAllowed|Security)/.test(t)?"This browser did not allow it.":t==="AbortError"?"":t==="TypeError"&&/fetch|network|load failed/i.test(o)?"Could not reach Tinking. Try again.":r}async function ot(e,t=44){let o=globalThis.AudioContext??globalThis.webkitAudioContext;if(o&&e.byteLength>0){let u=null;try{u=new o;let g=e.slice(0),x=await u.decodeAudioData(g),f=x.getChannelData(0),d=Math.max(1,Math.floor(f.length/t)),c=[],b=.001;for(let p=0;p<t;p++){let y=p*d,k=Math.min(f.length,y+d),v=0,h=0,C=Math.max(1,Math.floor((k-y)/256)),I=0;for(let M=y;M<k;M+=C){let S=Math.abs(f[M]||0);v+=S*S,S>h&&(h=S),I++}let T=(I>0?Math.sqrt(v/I):0)*.65+h*.35;c.push(T),T>b&&(b=T)}return{waveform:c.map(p=>Math.max(.1,Math.min(1,Math.round(p/b*1e3)/1e3))),durationSec:Math.round(x.duration*100)/100}}catch{}finally{u&&u.close().catch(()=>{})}}let n=new Uint8Array(e),r=[];if(n.length===0){for(let u=0;u<t;u++)r.push(.25+.4*Math.abs(Math.sin(u*.45)));return{waveform:r,durationSec:0}}let i=Math.max(1,Math.floor(n.length/t)),s=1,a=[];for(let u=0;u<t;u++){let g=Math.min(n.length-1,u*i),x=0,f=Math.min(32,n.length-g);for(let c=0;c<f;c++)x+=Math.abs((n[g+c]||128)-128);let d=f>0?x/f:16;a.push(d),d>s&&(s=d)}for(let u of a)r.push(Math.max(.12,Math.min(1,Math.round(u/s*1e3)/1e3)));return{waveform:r,durationSec:0}}var Oe=class{stream=null;recorder=null;chunks=[];recognition=null;finalTranscript="";interimTranscript="";startedAt=0;tickTimer=null;active=!1;async start(t){if(this.active)return;if(!navigator.mediaDevices?.getUserMedia)throw new Error("Microphone recording is not available in this browser.");this.stream=await navigator.mediaDevices.getUserMedia({audio:!0});let n=typeof MediaRecorder<"u"&&["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg;codecs=opus"].find(i=>MediaRecorder.isTypeSupported(i))||"";this.chunks=[],this.finalTranscript="",this.interimTranscript="",this.recorder=n?new MediaRecorder(this.stream,{mimeType:n}):new MediaRecorder(this.stream),this.recorder.addEventListener("dataavailable",i=>{i.data&&i.data.size>0&&this.chunks.push(i.data)}),this.recorder.start(200),this.startedAt=performance.now(),this.active=!0;let r=globalThis.SpeechRecognition||globalThis.webkitSpeechRecognition;if(r)try{let i=new r;i.continuous=!0,i.interimResults=!0,i.lang=navigator.language||"en-US",i.onresult=s=>{let a="",u="";for(let g=0;g<s.results.length;g++){let x=s.results[g],f=x?.[0]?.transcript||"";x.isFinal?a+=f+" ":u+=f}this.finalTranscript=a.trim(),this.interimTranscript=u.trim()},i.onerror=()=>{},i.start(),this.recognition=i}catch{this.recognition=null}t&&(this.tickTimer=window.setInterval(()=>{let i=(performance.now()-this.startedAt)/1e3,s=[this.finalTranscript,this.interimTranscript].filter(Boolean).join(" ").trim();t(i,s)},250))}async stop(){if(!this.active||!this.recorder)throw new Error("No active voice recording.");if(this.active=!1,this.tickTimer!==null&&(window.clearInterval(this.tickTimer),this.tickTimer=null),this.recognition){try{this.recognition.stop()}catch{}this.recognition=null}let t=this.recorder,o=Math.max(.4,(performance.now()-this.startedAt)/1e3),n=await new Promise(d=>{t.addEventListener("stop",()=>{d(new Blob(this.chunks,{type:t.mimeType||"audio/webm"}))},{once:!0});try{t.stop()}catch{d(new Blob(this.chunks,{type:"audio/webm"}))}});if(this.stream){for(let d of this.stream.getTracks())d.stop();this.stream=null}this.recorder=null;let r=await n.arrayBuffer(),{waveform:i,durationSec:s}=await ot(r,44),a=(n.type||"audio/webm").split(";")[0].trim(),u=a.includes("mp4")?"m4a":a.includes("ogg")?"ogg":"webm",g=new Date().toTimeString().slice(0,8).replace(/:/g,"-"),x=new File([n],`voice-note-${g}.${u}`,{type:a}),f=[this.finalTranscript,this.interimTranscript].filter(Boolean).join(" ").trim();return{file:x,transcript:f,waveform:i,durationSec:s>0?s:Math.round(o*10)/10}}cancel(){if(this.active=!1,this.tickTimer!==null&&(window.clearInterval(this.tickTimer),this.tickTimer=null),this.recognition){try{this.recognition.abort()}catch{}this.recognition=null}if(this.recorder&&this.recorder.state!=="inactive")try{this.recorder.stop()}catch{}if(this.stream){for(let t of this.stream.getTracks())t.stop();this.stream=null}this.recorder=null}};var Vt=(e,t)=>e.slice(0,e.lastIndexOf(`</${t}>`)+t.length+3);function Gt(e,t){let o=[],n=`</${t}>`;for(let r=0,i=-1,s=-1,a;(a=e.indexOf(`<${t}`,r))>=0&&(r=a+t.length+1,!(i<r&&(i=e.indexOf(">",r))<0||s<=i&&(s=e.indexOf(n,i+1))<0));)o.push(e.slice(i+1,s)),r=s+n.length;return o}async function no(e){let t=globalThis.DecompressionStream;if(!t)throw new Error("DecompressionStream unavailable");let o=new t("deflate-raw"),n=o.writable.getWriter();n.write(e),n.close();let r=await new Response(o.readable).arrayBuffer();return new Uint8Array(r)}async function qt(e,t){let o=new Uint8Array(e),n=new DataView(e),r=-1;for(let m=o.length-22;m>=Math.max(0,o.length-65558);m--)if(n.getUint32(m,!0)===101010256){r=m;break}if(r<0)return[];let i=n.getUint16(r+10,!0),s=n.getUint32(r+16,!0),a=new Map,u=s,g=new TextDecoder;for(let m=0;m<i&&u+46<=o.length&&n.getUint32(u,!0)===33639248;m++){let p=n.getUint16(u+10,!0),y=n.getUint32(u+20,!0),k=n.getUint16(u+28,!0),v=n.getUint16(u+30,!0),h=n.getUint16(u+32,!0),C=n.getUint32(u+42,!0),I=g.decode(o.subarray(u+46,u+46+k));a.set(I,{method:p,compSize:y,localOffset:C}),u+=46+k+v+h}let x=async m=>{let p=a.get(m);if(!p||p.localOffset+30>o.length||n.getUint32(p.localOffset,!0)!==67324752)return null;let y=n.getUint16(p.localOffset+26,!0),k=n.getUint16(p.localOffset+28,!0),v=p.localOffset+30+y+k;if(v+p.compSize>o.length)return null;let h=o.subarray(v,v+p.compSize);return p.method===0?h:p.method===8?no(h):null},f=m=>m.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&"),d=t.toLowerCase();if(d.endsWith(".pptx")){let m=[...a.keys()].filter(y=>/^ppt\/slides\/slide\d+\.xml$/i.test(y)).sort((y,k)=>Number(y.match(/\d+/)[0])-Number(k.match(/\d+/)[0])),p=[];for(let y=0;y<Math.min(m.length,40);y++){let k=await x(m[y]);if(!k)continue;let v=g.decode(k),h=[];for(let C of Vt(v,"a:p").matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)){let I=Gt(C[0],"a:t").map(f).join("").trim();I&&h.push(I)}p.push({index:y+1,title:h[0]||`Slide ${y+1}`,lines:h.slice(1,10)})}return p}if(d.endsWith(".docx")){let m=await x("word/document.xml");if(!m)return[];let p=g.decode(m),y=[];for(let C of Vt(p,"w:p").matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)){let I=Gt(C[0],"w:t").map(f).join("").trim();I&&y.push(I)}let k=[],v=[],h=0;for(let C of y)v.push(C),h+=C.length,h>=750&&k.length<30&&(k.push({index:k.length+1,title:v[0].slice(0,72),lines:v}),v=[],h=0);return v.length>0&&k.push({index:k.length+1,title:v[0].slice(0,72),lines:v}),k}let c=[...a.keys()].filter(m=>/\.(?:jpe?g|png)$/i.test(m)&&/preview|thumbnail/i.test(m.slice(Wt(m)+1))),b=[];for(let m=0;m<Math.min(c.length,12);m++){let p=await x(c[m]);if(!p)continue;let y=/\.png$/i.test(c[m])?"image/png":"image/jpeg",k=typeof URL.createObjectURL=="function"?URL.createObjectURL(new Blob([p],{type:y})):void 0;b.push({index:m+1,title:`${d.endsWith(".key")?"Slide":"Page"} ${m+1}`,lines:[],imageBlobUrl:k})}return b}var K=e=>typeof e=="number"&&Number.isFinite(e)?e:0,rt=(e,t)=>K(e.y)-K(t.y)||K(e.x)-K(t.x)||(e.id<t.id?-1:e.id>t.id?1:0);function oo(e){let t=[...e].sort(rt),o=[],n=[],r=0,i=()=>{n.sort((s,a)=>K(s.x)-K(a.x)||K(s.y)-K(a.y)||(s.id<a.id?-1:s.id>a.id?1:0)),o.push(...n),n=[]};for(let s of t)n.length&&K(s.y)-r>60&&i(),n.length||(r=K(s.y)),n.push(s);return i(),o}function Kt(e){let t=new Set,o=(e.cards??[]).filter(m=>typeof m?.id=="string"&&!t.has(m.id)&&!!t.add(m.id));if(!o.length)return[];let n=new Map(o.map(m=>[m.id,m])),r=oo(o),i=new Map(r.map((m,p)=>[m.id,p])),s=new Map;for(let m of o){let p=m.meta?.sourceStepId;if(typeof p=="string"&&p!==m.id&&n.has(p)){let y=s.get(p)??[];y.push(m),s.set(p,y)}}for(let m of s.values())m.sort((p,y)=>K(p.meta?.sourceTurn)-K(y.meta?.sourceTurn)||i.get(p.id)-i.get(y.id));let a=m=>{let p=m.meta?.sourceStepId;return typeof p=="string"&&p!==m.id&&n.has(p)},u=new Map;for(let m of e.wires??[]){let p=n.get(m?.toId);if(!p||!n.has(m.fromId)||m.fromId===m.toId)continue;let y=u.get(m.fromId)??[];y.includes(p)||y.push(p),u.set(m.fromId,y)}for(let m of u.values())m.sort(rt);let g=new Set,x=[],f=m=>{let p=[m];for(;p.length;){let y=p.pop();if(g.has(y))continue;g.add(y),x.push(y);let k=[...s.get(y)??[],...(u.get(y)??[]).filter(v=>!a(v)||v.meta.sourceStepId===y)];for(let v=k.length-1;v>=0;v--)g.has(k[v].id)||p.push(k[v].id)}},d=[...o].sort(rt).find(m=>/^# /.test((m.text??"").split(`
`,1)[0]??""));f((d??r.find(m=>!a(m))??r[0]).id);let c=0,b=0;for(;;){for(;c<r.length&&(g.has(r[c].id)||a(r[c]));)c++;for(;b<r.length&&g.has(r[b].id);)b++;let m=r[c]??r[b];if(!m)break;f(m.id)}return x}var ro=120;var Zt=1e3,io=200;function so(e){let t=[],o=0;for(;t.length<io&&o<=e.length;){let n=e.indexOf(`
`,o);n===-1&&(n=e.length),t.push(e.slice(o,Math.min(n,o+Zt))),o=n+1}return t}function it(e){return e.slice(0,Zt).trim().replace(/^#{1,6}\s+/,"").replace(/^>\s?/,"").replace(/^[-*+]\s+\[[ xX]\]\s+/,"").replace(/^[-*+]\s+/,"").replace(/^\d+[.)]\s+/,"").replace(/!?\[([^[\]]{0,500})\]\([^()\s]{0,2000}\)/g,"$1").replace(/\*\*|__|~~|[*`]/g,"").replace(/\s+/g," ").trim()}var ao=(e,t)=>e.length>t?`${e.slice(0,t-1).trimEnd()}\u2026`:e,Xt=e=>e.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,""),lo=/^#{1,6}\s+\S/;function co(e){let t=so(e).find(o=>o.trim())??"";return lo.test(t.trim())?it(t):null}function po(e,t,o){let n=(e.title??"").trim(),i=n&&Xt(n)!==Xt(e.name)?n:"";if(!i&&e.cards.some(s=>o(s)!==null))for(let s of typeof t=="function"?t():t){let a=o(s);if(a!==null){i=a;break}}return i||(i=n&&n!==e.name?n:e.name.replace(/-+/g," ")),ao(i,ro)}function st(e,t=o=>co(o.text)){return po(e,()=>{let o=new Map(e.cards.map(n=>[n.id,n]));return Kt({cards:e.cards,wires:e.wires}).map(n=>o.get(n)).filter(n=>!!n)},t)}var uo=/\[\[(?:file|asset|field)[^\]]{0,400}\]\]/gi,mo={image:"picture",audio:"sound",video:"video"};function ke(e){return String(e||"").replace(/[\u0000-\u001f\u007f]+/g,"").replace(/^.*[\\/]/,"").replace(/^[0-9a-f]{10}-/,"").replace(/\.[A-Za-z0-9]{1,5}$/,"").replace(/[_-]+/g," ").replace(/\s+/g," ").trim()}var Jt=/^(?:image|img|photo|picture|pic|pxl|dsc[nf]?|dcim|mvimg|vid|screenshot|screen ?shot|screen recording|pasted(?: image| file)?|clipboard|untitled|blob|file|download|audio|sound|recording|voice(?: memo| note)?|video|movie|clip|scan|document|doc|attachment|wa|signal|whatsapp image)?[\s\d_.:()+-]*(?:at[\s\d_.:apm-]*)?$/i;function fo(e){let t=ke(e);return Jt.test(t)?"":t}var Yt=(e,t=60)=>e.length>t?`${e.slice(0,t-1).trimEnd()}\u2026`:e;function go(e){for(let t of e.slice(0,4e3).split(`
`,40)){let o=it(t.replace(uo," "));if(o)return o.replace(/^[/?]\S+\s+(?=\S)/,"")}return""}function Ce(e){if(!e)return{kind:"empty",words:"Empty Tink"};let t=e.meta?.textStyle,o=(e.meta?.attachments??[]).filter(i=>i&&typeof i.assetId=="string"),n=o.find(i=>!i.missing)??o[0],r=go(String(e.text||""));if(n){let i=mo[n.kind||""]??(/^image\//.test(n.mimeType||"")?"picture":/^audio\//.test(n.mimeType||"")?"sound":/^video\//.test(n.mimeType||"")?"video":"file"),s=i==="picture"&&n.about?n.about.split(" \xB7 ")[0].trim():"",a=r&&[n.name,n.originalName].some(g=>g&&g.toLowerCase()===r.toLowerCase())?"":r,u=a&&!Jt.test(ke(a))?a:s||fo(n.originalName||n.name);return{kind:i,words:Yt(u||Qt[i]),...n.missing?{}:{assetId:n.assetId},...t?{textStyle:t}:{}}}return r?{kind:"text",words:Yt(r),...t?{textStyle:t}:{}}:String(e.text||"").trim()?{kind:"text",words:ho(e.id)}:{kind:"empty",words:"Empty Tink"}}var ho=e=>e?`Tink ${e.slice(-6)}`:"Tink",Qt={picture:"Picture",sound:"Sound",video:"Video",file:"File"};function pe(e,t={}){let o=Qt[e.kind],n=[o?`${o}: ${e.words}`:e.words];return t.by&&n.push(`by @${t.by.replace(/^@/,"")}`),t.tinks!==void 0&&n.push(`${t.tinks} Tink${t.tinks===1?"":"s"}`),t.retinks&&n.push(`re-tinked ${t.retinks} time${t.retinks===1?"":"s"}`),n.join(", ")}var at={picture:"\u25A3",sound:"\u266A",video:"\u25B6",file:"\u25A4"};function Ee(e,t,o="tk-face"){let n=e.textStyle?.preset,r=l("span",{class:`tk-face-w${n?` tsp-${n}`:""}`,text:e.words}),i=e.kind==="picture"&&t?l("img",{class:"tk-face-p",src:t,alt:"",loading:"lazy",decoding:"async"}):at[e.kind]?l("span",{class:"tk-face-m","aria-hidden":"true",text:at[e.kind]}):null;return i instanceof HTMLImageElement&&(i.onerror=()=>i.replaceWith(l("span",{class:"tk-face-m","aria-hidden":"true",text:at.picture}))),l("span",{class:o},i,r)}function en(e,t,o=!0){let n=document.activeElement,r=l("button",{type:"button",class:"btn","aria-label":"Close",text:"\u2715"}),i=l("input",{class:"dialog-input",type:"search",placeholder:t,"aria-label":t,autocomplete:"off"}),s=l("div",{class:"menu-list tk-pick",role:"list"}),a=l("dialog",{class:"fw-dialog","aria-label":e},l("div",{class:"dialog-head"},l("span",{text:e}),r),l("div",{class:"dialog-body"},ee(i),s)),u=()=>a.open&&a.close();return r.addEventListener("click",u),a.addEventListener("keydown",g=>{g.stopPropagation(),g.key==="ArrowDown"&&g.target===i?(g.preventDefault(),s.querySelector(".menu-row")?.focus()):_e(s,".menu-row",g)}),a.addEventListener("click",g=>g.target===a&&u()),a.addEventListener("close",()=>(a.remove(),n?.focus?.())),document.body.append(a),a.showModal(),o?i.focus():r.focus(),{dlg:a,input:i,list:s,close:u}}var lt=(e,t,o,n,r=pe(e))=>{let i=l("button",{type:"button",class:"menu-row tk-face-row",role:"listitem","aria-label":o?`${r}, ${o}`:r},Ee(e,t),o?l("span",{class:"tk-face-s",text:o}):null);return i.addEventListener("click",n),i};function tn(e,t,o,n){let{input:r,list:i,close:s}=en(t,"Search your thoughts"),a=()=>{let u=r.value.trim().toLowerCase(),g=e.faces(),x=(g??[]).filter(f=>f.id!==e.field()&&e.matches(f,u));i.replaceChildren(...n&&!u?[lt({kind:"text",words:"A new thought"},null,"",()=>(s(),n()))]:[],...x.slice(0,60).map(f=>lt(f.face,e.src(f.face),`${f.tinks} Tink${f.tinks===1?"":"s"}`,()=>(s(),o(f.id)),pe(f.face,{tinks:f.tinks})))),g&&!x.length&&!(n&&!u)&&i.append(l("div",{class:"menu-empty",text:u?"No thought with those words.":"You have no other thoughts yet."}))};r.addEventListener("input",a),a(),e.loadFaces().then(a)}function nn(e,t){let{input:o,list:n,close:r}=en("Re-tink a Tink here","Words, a file\u2019s name, \u201Cphoto\u201D",!e.coarse());n.classList.add("tk-wall");let i=l("div",{class:"tk-kinds",role:"group","aria-label":"Kind"});n.before(i);let s=null,a="",u={pictures:/^(photos?|pictures?|images?|pics?)$/,media:/^(voice|sounds?|audio|videos?|clips?)$/,files:/^(files?|pdfs?|documents?)$/,sketches:/^(sketch(es)?|drawings?)$/},g=()=>{let x=o.value.trim().toLowerCase(),f=(s??[]).filter(c=>(!a||c.kind===a)&&(!x||c.find.includes(x)||u[c.kind]?.test(x))),d=new Set((s??[]).map(c=>c.kind));if(i.replaceChildren(...[["","All"],["words","Words"],["pictures","Pictures"],["media","Voice and video"],["files","Files"],["sketches","Sketches"]].filter(([c])=>!c||d.has(c)||c===a).map(([c,b])=>{let m=l("button",{type:"button",class:"btn","aria-pressed":String(a===c),text:b});return m.addEventListener("click",()=>(a=c,g())),m})),i.hidden=i.childElementCount<3,n.replaceChildren(...f.slice(0,120).map(c=>lt(c.face,e.src(c.face),c.field===e.field()?"In this thought":c.title,()=>(r(),t({handle:"",field:c.field,cardId:c.card.id}))))),s&&!f.length){let c=l("button",{type:"button",class:"menu-row",text:x?"Clear the search":"Show all kinds"});c.addEventListener("click",()=>(o.value="",a="",g(),o.focus())),n.append(l("div",{class:"menu-empty",text:s.length?x?`Nothing matches \u201C${o.value.trim()}\u201D.`:"None of this kind yet.":"You have no Tinks yet."}),...s.length?[c]:[])}};o.addEventListener("input",g),g(),e.call({action:"wall",field:e.field(),limit:600}).then(x=>{s=[];for(let f of Array.isArray(x.tinks)?x.tinks:[]){let d=Ce(f.card);if(d.kind==="empty")continue;let c=(f.card.meta?.attachments??[]).map(m=>`${m.originalName??""} ${m.name}`).join(" "),b=d.kind==="picture"?"pictures":d.kind==="sound"||d.kind==="video"?"media":d.kind==="file"?"files":f.card.meta?.sketch?"sketches":"words";s.push({...f,face:d,kind:b,find:`${d.words}
${f.card.text}
${c}
${f.title}`.toLowerCase()})}g()},x=>e.toast(e.err(x)))}var ct={line:["solid","dashed","dotted","none"],weight:["thin","medium","thick"],corners:["rounded","square"],fill:["off","soft"]};function bo(e){let t={};if(e&&typeof e=="object"&&!Array.isArray(e))for(let[o,n]of Object.entries(ct)){let r=e[o];n.includes(r)&&(t[o]=r)}return t}function Ie(e){let t=bo(e);for(let[o,n]of Object.entries(ct))t[o]===n[0]&&delete t[o];return Object.keys(t).length?t:void 0}var rn=[{id:"white",label:"White",color:"#ffffff"},{id:"bone",label:"Bone",color:"#ebe6da"},{id:"fog",label:"Fog",color:"#d9dcde"},{id:"sky",label:"Sky",color:"#cfe1f2"},{id:"sage",label:"Sage",color:"#d3e0cf"},{id:"butter",label:"Butter",color:"#f6e7a6"},{id:"rose",label:"Rose",color:"#f3cfd3"},{id:"clay",label:"Clay",color:"#c9a27c"},{id:"blueprint",label:"Blueprint",color:"#1f4e8c"},{id:"forest",label:"Forest",color:"#22382c"},{id:"graphite",label:"Graphite",color:"#2b2b29"},{id:"black",label:"Black",color:"#0c0c0b"}];var pt=["classic","typewriter","strong","serif","neon","marker"],ut=["solid","soft","outline"],mt=["pill","rounded","square","circle"],on=/^#[0-9a-fA-F]{6}$/,dt=(e,t)=>e.includes(t)?t:void 0;function Se(e){if(!e||typeof e!="object")return;let t=e,o={};typeof t.size=="number"&&Number.isFinite(t.size)&&(o.size=Math.round(Math.min(96,Math.max(10,t.size)))),(t.font==="sans"||t.font==="serif"||t.font==="mono")&&(o.font=t.font),(t.weight==="normal"||t.weight==="bold")&&(o.weight=t.weight),typeof t.italic=="boolean"&&(o.italic=t.italic),(t.align==="left"||t.align==="center"||t.align==="right")&&(o.align=t.align),typeof t.color=="string"&&on.test(t.color)&&(o.color=t.color.toLowerCase());let n=dt(pt,t.preset);n&&(o.preset=n);let r=dt(ut,t.bg);r&&(o.bg=r),typeof t.fill=="string"&&on.test(t.fill)&&(o.fill=t.fill.toLowerCase());let i=dt(mt,t.shape);return i&&(o.shape=i),Object.keys(o).length?o:void 0}async function xo(e,t){try{if(typeof createImageBitmap!="function")return t;let o=await createImageBitmap(e),n=document.createElement("canvas");n.width=8,n.height=8;let r=n.getContext("2d");if(!r)return o.close(),t;r.drawImage(o,0,0,8,8),o.close();let i=r.getImageData(0,0,8,8).data,s=0,a=0,u=0,g=0;for(let f=0;f<i.length;f+=4)i[f+3]<32||(s+=i[f],a+=i[f+1],u+=i[f+2],g++);if(!g)return t;let x=f=>Math.round(f/g).toString(16).padStart(2,"0");return`#${x(s)}${x(a)}${x(u)}`}catch{return t}}function yo(e,t){e.choose(([o])=>{t?.(),(async()=>{let n=e.doc();try{e.toast("Uploading background\u2026");let r=await xo(o,n.backdrop?.color??"#111111");n.backdrop={color:r,...n.backdrop?.assetId?{assetId:n.backdrop.assetId}:{}},await e.transport.sync({action:"set_backdrop",field:e.field(),backdrop:r},{silent:!0}).catch(()=>{});let i=await e.base64(o);await e.transport.uploadAsset({field:e.field(),filename:o.name||"background.png",mimeType:o.type||"image/png",base64Data:i,backdrop:!0}),e.applyBackdrop(),e.toast("Background updated")}catch(r){e.toast(String(r))}})()},"image/png,image/jpeg,image/webp,image/gif,image/avif",1)}function wo(e){let t=new Blob([JSON.stringify(e.doc(),null,2)],{type:"application/json"}),o=l("a",{href:URL.createObjectURL(t),download:`${e.field()}.field.json`});document.body.append(o),o.click(),o.remove(),window.setTimeout(()=>URL.revokeObjectURL(o.href),2e3)}function sn(e){let t=e.fields(),o=l("div",{class:"menu field-menu",role:"group","aria-label":"Menu of this thought"}),n=l("div",{class:"menu-list"}),r=k=>{let v=e.faces(),h=(v??[]).filter(C=>e.matches(C,k));n.replaceChildren(...h.map(C=>{let I=C.id===e.field(),$=e.row("",()=>{I||e.go(C.id)},`tk-face-row${I?" current":""}`);return $.append(Ee(C.face,e.src(C.face))),$.setAttribute("aria-label",pe(C.face,{tinks:C.tinks})),I&&$.setAttribute("aria-current","true"),$})),v&&h.length===0&&n.append(l("div",{class:"menu-empty",text:"No thought with those words"}))},i=null,s=null;t.length>8&&(i=l("input",{class:"menu-filter",type:"search",placeholder:"Find a thought","aria-label":"Find a thought"}),i.addEventListener("input",()=>r(i.value.trim().toLowerCase())),s=ee(i)),r(""),e.loadFaces().then(()=>o.isConnected&&r(i?.value.trim().toLowerCase()??""));let a=()=>l("div",{class:"menu-sep",role:"separator"}),u=void 0,g=!0,x=e.face(),f=e.doc().cards.length,d="On this computer",c=u?.runner(e.close,e.computer()),b=l("p",{class:"menu-head-m"},`${d} \xB7 ${f} ${f===1?"Tink":"Tinks"}`,...c?[" \xB7 ",c]:[]),m=[],p=l("button",{type:"button",class:"menu-row menu-sub",text:"Background"});p.addEventListener("click",()=>{let k=l("button",{type:"button",class:"menu-row menu-back",text:"Background"});k.addEventListener("click",()=>(o.replaceChildren(...m),p.focus())),o.replaceChildren(k,ft({now:()=>e.doc().backdrop,set:e.setBackdrop,pick:v=>yo(e,v),list:rn,still:e.still},e.close)),k.focus()}),m.push(l("div",{class:"menu-head"},Ee(x,e.src(x),"tk-face menu-head-f"),b),...u?.storyRow?.(e.close)??[],...g?[p]:[],...e.present?[(()=>{let k=e.row("Present",e.present);return k.dataset.key="Shift P",k.setAttribute("aria-keyshortcuts","Shift+P"),k})()]:[],...g&&e.blueprints?[e.row("Blueprints",e.blueprints)]:[],e.row("Download",()=>wo(e)),a(),...s?[s]:[],n,e.row("New thought",e.newField),e.row("Duplicate",e.duplicate),e.row("Open a file\u2026",e.openFile),...e.publishRows(),...g?[a(),e.row("Delete this thought\u2026",e.del,"danger")]:[],l("p",{class:"menu-foot",text:"Saved on this computer in ~/.tinking."})),o.replaceChildren(...m),o.addEventListener("keydown",k=>{_e(o,".menu-row, .seg-btn, .menu-filter",k)||k.key==="Escape"&&(k.stopPropagation(),e.close(),e.btn.focus())}),document.body.append(o);let y=e.btn.getBoundingClientRect();o.style.left=`${Math.max(8,Math.min(window.innerWidth-o.offsetWidth-8,y.left))}px`,o.style.top=`${y.bottom+6}px`,o.style.maxHeight=`${window.innerHeight-y.bottom-18}px`,e.shown(o),(i??o.querySelector(".menu-row.current")??o.querySelector(".menu-row"))?.focus()}var ue=(e,t,o=`${t}s`)=>`${e} ${e===1?t:o}`;function vo(e){return e.pictures===void 0?"":e.picturesInScope&&e.picturesInScope>e.pictures?`${e.pictures} of ${ue(e.picturesInScope,"picture")}`:ue(e.pictures,"picture")}function gt(e){let t=vo(e);return e.mode==="none"?t?`Sees nothing else (${t})`:"Sees nothing else":e.mode==="wired"?`Sees ${ue(e.count,"wired Tink")}${t?` (${t})`:""}`:e.mode==="box"?`Sees this box (${ue(e.count,"Tink")}${t?`, ${t}`:""})`:`Sees everything here (${ue(e.count,"Tink")}${t?`, ${t}`:""})`}var ko="This Tink runs on your computer. Connect AI to run it.",Co="This came from someone else. It will not run until you adopt it.";function an(e,t,o){switch(e){case"needs_install":return{sentence:ko,action:{label:"Connect AI to run",id:"install"}};case"ready":return{sentence:"Ready: it runs on the next Run.",action:{label:"Run now",id:"run"}};case"queued":return{sentence:"Queued: waiting for its turn to run.",action:{label:"Cancel",id:"cancel"}};case"running":return{sentence:"Tinking: working on it now.",action:{label:"Stop",id:"stop"}};case"ran":return{sentence:"Ran: the result below is up to date.",action:{label:"Run again",id:"run"}};case"stale":return{sentence:"Out of date: something it depends on changed.",action:{label:"Run again",id:"run"}};case"blocked_trust":return{sentence:t==="imported"?Co:`${t} wrote this. It will not run until you adopt it.`,action:{label:"Adopt",id:"adopt"}};case"waiting_dep":return{sentence:"Waiting: a Tink wired into it by dep is not done."};case"waiting_ask":return{sentence:"Waiting for your answer on this Tink."};case"error":return{sentence:`It stopped with a problem${o?`: ${o.split(`
`)[0].slice(0,160)}`:"."}`,action:{label:"Run again",id:"run"}};case"skipped":return{sentence:"Skipped: the condition before it took the other path."};case"canceled":return{sentence:"Canceled before it finished.",action:{label:"Run again",id:"run"}};default:return{sentence:""}}}function ln(e){let t=[];return e.effort&&t.push(`Effort ${e.effort}.`),typeof e.sawCount=="number"&&t.push(`It saw ${ue(e.sawCount,"Tink")}${e.sawTruncated?", cut short to fit":""}.`),e.sessionId&&t.push(`Session ${e.sessionId.slice(0,8)}${e.resumed?", continued":""}.`),e.finishedAt&&t.push(`Finished ${new Date(e.finishedAt).toLocaleString()}.`),t.join(" ")||"No more detail recorded."}var zr={bytes:25*1024*1024,vertices:2e6,prims:4096,visits:1e4};var dn=["#1e1e1c","#2563eb","#dc2626","#16a34a","#d97706","#7c3aed"],cn=[{w:2.5,label:"S"},{w:4.5,label:"M"},{w:8.5,label:"L"}];var Io="tinking";var Kr=`ui://${Io}/canvas.html`,ie=["paper","sky","butter","sage","peach","lavender"],pn=["flow","context","dep","yes","no","loop","watch"];var Xr=20*1024*1024,Zr=600*1e3;var mn=null;var Ci=!!mn&&window.parent===window;var un=e=>e.split(" ").map(t=>`https://${t}`).join(" "),Ei=`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: ${un("*.tile.openstreetmap.org tile.openstreetmap.org i.ytimg.com")}; media-src 'self' blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src ${un("www.youtube-nocookie.com www.youtube.com open.spotify.com w.soundcloud.com embed.podcasts.apple.com www.openstreetmap.org player.vimeo.com www.loom.com")}; object-src 'none'; base-uri 'none'; form-action 'none'`;var $o=".chat-transcript, .chat-composer-input, .card-text-scroll, .fw-pdf-pages, .fw-pdf-page-text, .fw-audio-tr-text, .fw-social-text, .fw-doc-excerpt, .fw-unfurl-desc, .agent-prompt-block, .user-resized-h > .card-body, .user-resized-h .fw-social-card",Lo=".fw-code-pre, .fw-math-block",To=".chat-table-wrap, .chat-code-block pre, .fw-table-scroll, .fw-text-preview, .card-answer, .term-face",Ps=`${$o}, ${Lo}, ${To}`;function Ao(e,t){let o=e.si.boxById.get(t);if(o)return`Box: ${o.title||"Box"}`;let n=e.title(t)||e.si.cardById.get(t)?.text.split(`
`)[0]||t;return n.length>60?`${n.slice(0,59)}\u2026`:n}function fn(e,t,o){let n=e.si.cardById.get(t.dataset.stampCard||"");if(!n)return;let r=n.author==="imported"?"imported":n.author&&n.author!=="user"?e.who(n.author):"An agent",i=an(t.dataset.stamp,r,n.lastError);i.sentence&&(Re(t,s=>{s.append(l("p",{text:i.sentence}));let a=i.action;if(a){let u=l("button",{type:"button",class:"btn primary",text:a.label});u.addEventListener("click",()=>{re(),a.id==="run"?e.handlers.onRunCard(n.id):a.id==="adopt"?e.handlers.onAdoptCard(n):e.handlers.onCancelCard(n.id)}),s.append(u)}},"What this status means"),e.pinned(o))}function Mo(e,t,o){let n=[],r=0,i=s=>{s!==t.id&&(r++,n.length<50&&n.push(s))};if(o==="wired")for(let s of e.si.getIncidentWires(t.id))s.toId===t.id&&i(s.fromId);else if(o==="box"&&t.boxId)for(let s of e.si.membersByBoxId.get(t.boxId)??[])i(s);else if(o==="field")for(let s of e.si.cardById.keys()){if(n.length>=50){r=e.si.cardById.size-(e.si.cardById.has(t.id)?1:0);break}i(s)}return{ids:n,total:r}}function gn(e,t){let o=e.si.cardById.get(t.dataset.scopeCard||""),n=o?e.scope(o):void 0;if(!o||!n)return;let{ids:r,total:i}=Mo(e,o,n.mode);Re(t,s=>{if(s.append(l("p",{class:"pop-title",text:gt(n)})),r.length){let g=l("ul",{class:"pop-list"});for(let x of r)g.append(l("li",{text:Ao(e,x)}));i>r.length&&g.append(l("li",{class:"pop-more",text:`and ${i-r.length} more`})),s.append(g)}let a=l("div",{class:"pop-choices",role:"group","aria-label":"What it sees"}),u=[["none","Nothing else"],["wired","Wired Tinks"],["box","This box"],["field","Everything here"]];for(let[g,x]of u){let f=l("button",{type:"button",class:"seg-btn","aria-pressed":String(g===n.mode),text:x});g==="box"&&!o.boxId&&(f.disabled=!0,f.title="This Tink is not in a box"),f.addEventListener("click",()=>{re(),e.handlers.onAgentSpecChange(o,{sees:g})}),a.append(f)}s.append(a)},"What this Tink sees"),e.pinned(!0)}function hn(e,t){let o=e.si.cardById.get(t.dataset.receiptCard||""),n=o?.meta?.receipt;!o||!n||(Re(t,r=>{if(r.append(l("p",{text:ln(n)})),o.meta?.sessionId||n.sessionId){let i=l("button",{type:"button",class:"btn",text:"Start a new session"});i.title="The next run starts fresh instead of continuing this conversation",i.addEventListener("click",()=>{re(),e.handlers.onResetSession(o.id)}),r.append(i)}},"Run details"),e.pinned(!0))}var Bo=[["Ink","#141412"],["White","#ffffff"],["Yellow","#facc15"],["Red","#dc2626"],["Blue","#2563eb"],["Green","#16a34a"],["Purple","#7c3aed"]],ht=e=>e[0].toUpperCase()+e.slice(1),bn=(e,t,o)=>Math.max(t,Math.min(o,e));function xn(e){let t=e.src();if(!t)return;let o=e.sheet,n=t.ts()??{},r=t.button(),i=o.contains(document.activeElement)?[...o.querySelectorAll("button,input")].indexOf(document.activeElement):-1,s=(c,b)=>t.setTs(Se({...n,[c]:n[c]===b?void 0:b,...c==="preset"?{font:void 0}:{}})),a=(c,...b)=>l("div",{class:"ts-row",role:"group","aria-label":c},l("span",{class:"menu-seg-label",text:c}),l("div",{class:"ts-opts"},...b)),u=(c,b,m,p="",y="")=>{let k=l("button",{type:"button",class:`ts-btn ${p}`,text:c,"aria-pressed":String(b),...y?{"aria-label":y,title:y}:{}});return k.addEventListener("click",m),k},g=(c,b,m,p="")=>u(c,n[b]===m,()=>s(b,m),p),x=(c,b)=>{let m=l("input",{type:"color",class:"backdrop-custom ts-color",title:`${b}: any colour`,"aria-label":`${b}: any colour`,value:n[c]||"#141412"});return m.addEventListener("change",()=>t.setTs(Se({...n,[c]:m.value}))),a(b,...Bo.map(([p,y])=>{let k=u("",n[c]===y,()=>s(c,y),"ts-sw",`${b} ${p}`);return k.style.setProperty("--sw",y),k}),m)},f=l("button",{type:"button",class:"btn",text:"\u2715","aria-label":"Close Style"});f.addEventListener("click",()=>e.close(!0));let d=[l("div",{class:"dialog-head"},l("span",{text:"Style"}),f)];if(!r){let c=t.color();d.push(a("Colour",...ie.map(b=>{let m=u("",c===b,()=>(t.paint(b),e.redraw()),"swatch",`Colour ${b}`);return m.dataset.color=b,m})))}if(!t.plain)if(d.push(a("Font",...pt.map(c=>g(ht(c),"preset",c,`ts-pre tsp-${c}`)))),r||d.push(a("Behind",...[["None",void 0],...ut.map(c=>[ht(c),c])].map(([c,b])=>g(c,"bg",b)))),d.push(x("color",r?"Text":"Ink")),r){if(d.push(a("Shape",...mt.map(c=>g(ht(c),"shape",c==="pill"&&!n.shape?void 0:c)))),d.push(a("Size",...[["S",13],["M",16],["L",22]].map(([c,b])=>g(c,"size",b)))),d.push(x("fill","Fill")),r.setLink){let c=l("datalist",{id:"tk-btn-to"});for(let[m,p]of e.targets())c.append(l("option",{value:m,label:p}));let b=l("input",{type:"text",class:"ts-link",placeholder:"https://\u2026, a Tink or a thought","aria-label":"Link: a web address, a Tink or a thought",list:"tk-btn-to",value:r.link});b.addEventListener("change",()=>r.setLink(b.value.trim())),b.addEventListener("keydown",m=>m.key==="Enter"&&(m.preventDefault(),b.blur())),d.push(a("Link",b,c))}}else{let c=n.size??14,b=m=>t.setTs(Se({...n,size:m}));d.push(a("Size",u("A\u2212",!1,()=>b(bn(c-(c>24?4:2),10,96)),"","Smaller text"),u(`${Math.round(c)}`,!1,()=>b(void 0),"ts-num",`Text size ${Math.round(c)}: press for the usual size`),u("A+",!1,()=>b(bn(c+(c>=24?4:2),10,96)),"","Larger text"))),d.push(a("Align",...[["left","Left"],["center","Centre"],["right","Right"]].map(([m,p])=>u(p,(n.align??"left")===m,()=>t.setTs(Se({...n,align:m==="left"?void 0:m}))))))}o.replaceChildren(...d),i>=0&&o.querySelectorAll("button,input")[i]?.focus({preventScroll:!0})}function yn(e,t){let o=l("div",{class:"fw-sketch-colors"});for(let i of dn){let s=l("button",{type:"button",class:"fw-sketch-swatch","data-ink":i,"aria-label":`Ink ${i}`,title:`Ink colour ${i}`});i!=="#1e1e1c"&&(s.style.background=i),s.addEventListener("click",()=>t.ink(i)),o.appendChild(s)}let n=l("div",{class:"fw-sketch-tools"});for(let i of cn){let s=l("button",{type:"button",class:"fw-sketch-btn","data-w":String(i.w),title:`Pen size ${i.label}`,text:i.label});s.addEventListener("click",()=>t.width(i.w)),n.appendChild(s)}let r=(i,s,a={})=>{let u=l("button",{type:"button",class:"fw-sketch-btn",text:i,...a});return u.addEventListener("click",s),u};n.append(r("Select",t.select,{"data-sketch-select":"1"}),r("Erase",t.erase,{"data-sketch-erase":"1"}),r("\u21B6 Undo",t.undo,{title:"Undo last stroke (\u2318Z)"}),r("Clear",t.clear,{title:"Clear all freehand ink here"}),r("Done",t.done,{class:"fw-sketch-btn done",title:"Finish drawing (Esc)"})),e.append(o,n)}var Le="tinking:blueprints:v1",No=new Set(ie),Po={mint:"sage",green:"sage",rose:"peach",pink:"peach",coral:"peach",yellow:"butter",blue:"sky",purple:"lavender",default:"paper"},xt=new Set(pn),me=new Set(["top","right","bottom","left"]),Ro=new Set(["session","sessionid","session_id","sessionmode","cwd","dir","repo"]),_o=/^\s*\/(?:ai|agent|claude|claude-code|codex|openai-codex|agy|antigravity|gemini|gemini-cli|chat|sh|term|every|trigger|cron)(?:\s|\[|$)/i;function Oo(e){return _o.test(e)}var wn=0;function $e(e){let t=new Uint8Array(5);if(globalThis.crypto&&typeof globalThis.crypto.getRandomValues=="function")globalThis.crypto.getRandomValues(t);else{let r=(Date.now()^++wn*2654435761)>>>0;for(let i=0;i<t.length;i++)r=r*1664525+1013904223>>>0,t[i]=r&255}let o="";for(let r=0;r<t.length;r++)o+=t[r].toString(16).padStart(2,"0");let n=(++wn&255).toString(16).padStart(2,"0");return`${e}_${o}${n}`}function fe(e,t="paper"){if(typeof e!="string")return t;let o=e.trim().toLowerCase();return No.has(o)?o:Po[o]??t}function Do(e){let t=[],o=/([a-zA-Z_][a-zA-Z0-9_-]*)\s*([=:])\s*(?:"([^"]*)"|'([^']*)'|([^\s,\]]+))|([^\s,\]=:]+)/g,n;for(;(n=o.exec(e))!==null;)if(n[1]!==void 0){let r=n[1].toLowerCase();if(Ro.has(r))continue;let i=n[2]||"=";n[3]!==void 0?t.push(`${n[1]}${i}"${n[3]}"`):n[4]!==void 0?t.push(`${n[1]}${i}'${n[4]}'`):t.push(`${n[1]}${i}${n[5]??""}`)}else n[6]&&t.push(n[6]);return t.length>0?`[${t.join(" ")}]`:""}function Te(e,t){let o=String(e??"").replace(/\r\n/g,`
`);o.includes("[[file:")&&(o=o.replace(/^[ \t]*\[\[file:[^\][]+\]\][ \t]*(?:\n|$)/gm,"").replace(/[ \t]*\[\[file:[^\][]+\]\]/g,""));let n=o.split(`
`);if(n.length>0){let i=n[0].match(/^(\s*\/[a-zA-Z][a-zA-Z0-9_-]*)((?:\s*\[[^\]]*\])+)([\s\S]*)$/);if(i){let s=i[1],a=i[2],u=i[3]??"",g=[],x=/\[([^\]]*)\]/g,f;for(;(f=x.exec(a))!==null;){let b=Do(f[1]??"");b&&g.push(b)}let d=g.length>0?` ${g.join(" ")}`:"",c=u?/^\s/.test(u)?u:` ${u}`:"";n[0]=`${s}${d}${c}`}}return o=n.join(`
`).replace(/\n{3,}/g,`

`).trimEnd(),t&&t.size>0&&o.includes("[[tink:")&&(o=o.replace(/\[\[tink:([A-Za-z0-9_.:-]+)(\|[^\][]+)?\]\]/g,(r,i,s)=>{let a=t.get(i);return a?`[[tink:${a}${s??""}]]`:r})),o}function Fe(e){return`${String(e||"blueprint").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,56)||"blueprint"}.blueprint.json`}function He(e,t){let o=String(t.name??"").trim();if(!o)throw new Error("Blueprint name is required.");let n=new Set(t.cardIds??[]),r=new Map,i=new Map;if(t.boxId){let p=e.boxes.find(y=>y.id===t.boxId);if(p){r.set(p.id,p);for(let y of e.cards)y.boxId===p.id&&i.set(y.id,y)}}for(let p of e.cards)n.has(p.id)&&i.set(p.id,p);if(i.size>0)for(let p of e.boxes){if(r.has(p.id))continue;let y=e.cards.filter(k=>k.boxId===p.id);y.length>0&&y.every(k=>i.has(k.id))&&r.set(p.id,p)}let s=[...r.values()],a=[...i.values()];if(s.length===0&&a.length===0)throw new Error("Select a Box or at least one Tink to save as a Blueprint.");let u=1/0,g=1/0;for(let p of s)p.x<u&&(u=p.x),p.y<g&&(g=p.y);for(let p of a)p.x<u&&(u=p.x),p.y<g&&(g=p.y);Number.isFinite(u)||(u=0),Number.isFinite(g)||(g=0);let x=new Map,f=new Map,d=new Map;s.forEach((p,y)=>{let k=`b${y+1}`;x.set(p.id,k),d.set(p.id,k)}),a.forEach((p,y)=>{let k=`c${y+1}`;f.set(p.id,k),d.set(p.id,k)});let c=s.map(p=>{let y=Ie(p.border),k=p.collapsed&&p.expandedW?p.expandedW:p.w,v=p.collapsed&&p.expandedH?p.expandedH:p.h;return{relId:x.get(p.id),title:String(p.title||"Box").trim()||"Box",dx:Math.round(p.x-u),dy:Math.round(p.y-g),w:Math.max(140,Math.round(k||420)),h:Math.max(80,Math.round(v||280)),color:fe(p.color),...y?{border:y}:{}}}),b=a.map(p=>{let y=p.boxId&&x.has(p.boxId)?x.get(p.boxId):null;return{relId:f.get(p.id),text:Te(p.text,f),dx:Math.round(p.x-u),dy:Math.round(p.y-g),w:Math.max(140,Math.round(p.w||248)),h:Math.max(56,Math.round(p.h||98)),color:fe(p.color),boxRelId:y}}),m=[];for(let p of e.wires){let y=d.get(p.fromId),k=f.get(p.toId);!y||!k||m.push({fromRelId:y,toRelId:k,kind:xt.has(p.kind)?p.kind:"flow",label:String(p.label??""),...p.fromSide&&me.has(p.fromSide)?{fromSide:p.fromSide}:{},...p.toSide&&me.has(p.toSide)?{toSide:p.toSide}:{},...p.live?{live:!0}:{}})}return{kind:"tinking.blueprint",version:1,id:$e("bp"),name:o.slice(0,120),description:String(t.description??"").trim().slice(0,360),...t.category?{category:String(t.category).trim().slice(0,48)}:{},createdAt:new Date().toISOString(),boxes:c,cards:b,wires:m}}function We(e){let t=1/0,o=1/0,n=-1/0,r=-1/0;for(let i of e.boxes)i.dx<t&&(t=i.dx),i.dy<o&&(o=i.dy),i.dx+i.w>n&&(n=i.dx+i.w),i.dy+i.h>r&&(r=i.dy+i.h);for(let i of e.cards)i.dx<t&&(t=i.dx),i.dy<o&&(o=i.dy),i.dx+i.w>n&&(n=i.dx+i.w),i.dy+i.h>r&&(r=i.dy+i.h);return Number.isFinite(t)?{minX:t,minY:o,w:Math.max(140,Math.round(n-t)),h:Math.max(80,Math.round(r-o))}:{minX:0,minY:0,w:320,h:200}}function yt(e,t){let o=Math.round(Number(t.x)||0),n=Math.round(Number(t.y)||0),r=new Map,i=new Map,s=new Map;for(let d of e.boxes){let c=$e("box");r.set(d.relId,c),s.set(d.relId,c)}for(let d of e.cards){let c=$e("card");i.set(d.relId,c),s.set(d.relId,c)}let a=e.boxes.map(d=>{let c=Ie(d.border);return{id:r.get(d.relId),title:d.title||"Box",x:o+Math.round(d.dx),y:n+Math.round(d.dy),w:Math.round(d.w),h:Math.round(d.h),color:fe(d.color),...c?{border:c}:{}}}),u=e.cards.map(d=>{let c=d.boxRelId&&r.has(d.boxRelId)?r.get(d.boxRelId):null,b=Te(d.text,i);return{id:i.get(d.relId),text:b,x:o+Math.round(d.dx),y:n+Math.round(d.dy),w:Math.round(d.w),h:Math.round(d.h),color:fe(d.color),boxId:c}}),g=[];for(let d of e.wires){let c=s.get(d.fromRelId),b=i.get(d.toRelId);!c||!b||g.push({id:$e("wire"),fromId:c,toId:b,kind:xt.has(d.kind)?d.kind:"flow",label:String(d.label??""),...d.fromSide&&me.has(d.fromSide)?{fromSide:d.fromSide}:{},...d.toSide&&me.has(d.toSide)?{toSide:d.toSide}:{},...d.live?{live:!0}:{}})}let x=We(e),f={};for(let[d,c]of s.entries())f[d]=c;return{boxes:a,cards:u,wires:g,idMap:f,bounds:{x:o+Math.round(x.minX),y:n+Math.round(x.minY),w:x.w,h:x.h}}}function De(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}var bt=/^[A-Za-z0-9_.:-]{1,80}$/;function ge(e){let t=e;if(typeof e=="string"){if(e.length>2e6)throw new Error("Blueprint file is too large (over 2 MB).");try{t=JSON.parse(e)}catch{throw new Error("Invalid JSON in Blueprint file.")}}if(!De(t))throw new Error("Blueprint must be a JSON object.");if(t.kind!=="tinking.blueprint")throw new Error('Not a Tinking Blueprint (expected kind "tinking.blueprint").');if(t.version!==1)throw new Error(`Unsupported Blueprint version: ${String(t.version)}.`);if(typeof t.name!="string"||!t.name.trim())throw new Error("Blueprint must have a non-empty name.");if(!Array.isArray(t.boxes)||!Array.isArray(t.cards)||!Array.isArray(t.wires))throw new Error("Blueprint must include boxes, cards, and wires arrays.");if(t.boxes.length>100||t.cards.length>300||t.wires.length>600)throw new Error("Blueprint exceeds maximum item limits.");if(t.boxes.length===0&&t.cards.length===0)throw new Error("Blueprint cannot be empty (needs at least one Box or Tink).");let o=new Set,n=new Set,r=new Set,i=t.boxes.map((d,c)=>{if(!De(d))throw new Error(`Invalid box at index ${c}.`);let b=typeof d.relId=="string"?d.relId.trim():"";if(!bt.test(b))throw new Error(`Invalid box relId at index ${c}.`);if(o.has(b))throw new Error(`Duplicate relId "${b}" in Blueprint.`);o.add(b),n.add(b);let m=Number(d.dx),p=Number(d.dy),y=Number(d.w),k=Number(d.h);if(!Number.isFinite(m)||!Number.isFinite(p)||!Number.isFinite(y)||!Number.isFinite(k))throw new Error(`Box "${b}" has non-finite coordinates or dimensions.`);if(y<=0||k<=0||y>8e3||k>8e3||Math.abs(m)>1e5||Math.abs(p)>1e5)throw new Error(`Box "${b}" dimensions are out of bounds.`);let v=typeof d.title=="string"&&d.title.trim().slice(0,160)||"Box",h=Ie(d.border);return{relId:b,title:v,dx:Math.round(m),dy:Math.round(p),w:Math.max(120,Math.round(y)),h:Math.max(60,Math.round(k)),color:fe(d.color),...h?{border:h}:{}}}),s=t.cards.map((d,c)=>{if(!De(d))throw new Error(`Invalid card at index ${c}.`);let b=typeof d.relId=="string"?d.relId.trim():"";if(!bt.test(b))throw new Error(`Invalid card relId at index ${c}.`);if(o.has(b))throw new Error(`Duplicate relId "${b}" in Blueprint.`);if(o.add(b),r.add(b),typeof d.text!="string")throw new Error(`Card "${b}" is missing text.`);if(d.text.length>8e4)throw new Error(`Card "${b}" text is too long.`);let m=Number(d.dx),p=Number(d.dy),y=Number(d.w),k=Number(d.h);if(!Number.isFinite(m)||!Number.isFinite(p)||!Number.isFinite(y)||!Number.isFinite(k))throw new Error(`Card "${b}" has non-finite coordinates or dimensions.`);if(y<=0||k<=0||y>4e3||k>4e3||Math.abs(m)>1e5||Math.abs(p)>1e5)throw new Error(`Card "${b}" dimensions are out of bounds.`);let v=null;if(d.boxRelId!==void 0&&d.boxRelId!==null&&d.boxRelId!==""){if(typeof d.boxRelId!="string"||!n.has(d.boxRelId))throw new Error(`Card "${b}" references unknown boxRelId "${String(d.boxRelId)}".`);v=d.boxRelId}return{relId:b,text:Te(d.text),dx:Math.round(m),dy:Math.round(p),w:Math.max(120,Math.round(y)),h:Math.max(48,Math.round(k)),color:fe(d.color),boxRelId:v}}),a=t.wires.map((d,c)=>{if(!De(d))throw new Error(`Invalid wire at index ${c}.`);let b=typeof d.fromRelId=="string"?d.fromRelId.trim():"",m=typeof d.toRelId=="string"?d.toRelId.trim():"";if(!o.has(b))throw new Error(`Wire at index ${c} references unknown fromRelId "${b}".`);if(!r.has(m))throw new Error(`Wire at index ${c} must target a valid card toRelId ("${m}").`);let p=typeof d.kind=="string"?d.kind.trim().toLowerCase():"flow";if(!xt.has(p))throw new Error(`Wire at index ${c} has invalid kind "${String(d.kind)}".`);let y=p;if(b===m&&y!=="loop")throw new Error(`Self-wire on "${b}" is only allowed for loop wires.`);let k=typeof d.label=="string"?d.label.slice(0,140):"",v=typeof d.fromSide=="string"&&me.has(d.fromSide)?d.fromSide:void 0,h=typeof d.toSide=="string"&&me.has(d.toSide)?d.toSide:void 0;return{fromRelId:b,toRelId:m,kind:y,label:k,...v?{fromSide:v}:{},...h?{toSide:h}:{},...d.live===!0?{live:!0}:{}}}),u=typeof t.id=="string"&&bt.test(t.id.trim())?t.id.trim():$e("bp"),g=typeof t.createdAt=="string"&&t.createdAt.trim()?t.createdAt.trim().slice(0,48):new Date().toISOString(),x=typeof t.description=="string"?t.description.trim().slice(0,360):"",f=typeof t.category=="string"&&t.category.trim()?t.category.trim().slice(0,48):void 0;return{kind:"tinking.blueprint",version:1,id:u,name:t.name.trim().slice(0,120),description:x,...f?{category:f}:{},createdAt:g,boxes:i,cards:s,wires:a}}var wt=[{kind:"tinking.blueprint",version:1,id:"starter-decision-scorecard",name:"Decision Scorecard",description:"Score competing options in a live /data table, compute weighted rankings, gate on a minimum threshold, and synthesize trade-offs with /ai.",category:"Strategy",createdAt:"2026-12-27T00:00:00.000Z",boxes:[{relId:"b1",title:"Decision Scorecard",dx:0,dy:0,w:1080,h:530,color:"sky",border:{fill:"soft"}}],cards:[{relId:"c1",boxRelId:"b1",dx:28,dy:56,w:332,h:220,color:"sky",text:["/data","| option | impact | confidence | effort |","| --- | --- | --- | --- |","| Local-first sync | 9 | 8 | 5 |","| Team blueprints | 8 | 9 | 3 |","| Mobile offline | 7 | 6 | 7 |","| Custom plugins | 6 | 5 | 8 |"].join(`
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
`)}],wires:[{fromRelId:"c1",toRelId:"c2",kind:"flow",label:"draft",fromSide:"right",toSide:"left"},{fromRelId:"c1",toRelId:"c3",kind:"flow",label:"draft",fromSide:"right",toSide:"left"},{fromRelId:"c1",toRelId:"c4",kind:"flow",label:"draft",fromSide:"right",toSide:"left"},{fromRelId:"c2",toRelId:"c5",kind:"flow",label:"skeptic",fromSide:"right",toSide:"left"},{fromRelId:"c3",toRelId:"c5",kind:"flow",label:"psychology",fromSide:"right",toSide:"left"},{fromRelId:"c4",toRelId:"c5",kind:"flow",label:"simplifier",fromSide:"right",toSide:"left"}]}];function vt(e){if(e!==void 0)return e;try{return globalThis.localStorage??null}catch{return null}}function he(e){let t=vt(e);if(!t)return[];try{let o=t.getItem(Le);if(!o)return[];let n=JSON.parse(o);if(!Array.isArray(n))return[];let r=[];for(let i of n)try{r.push(ge(i))}catch{}return r}catch{return[]}}function Ae(e,t){let o=ge(e),n=vt(t),r=he(n).filter(s=>s.id!==o.id),i=[o,...r].slice(0,200);if(n)try{n.setItem(Le,JSON.stringify(i))}catch{}return i}function kt(e,t){let o=vt(t),n=he(o).filter(r=>r.id!==e);if(o)try{o.setItem(Le,JSON.stringify(n))}catch{}return n}function ze(e){let t=Fe(e.name),o=new Blob([JSON.stringify(e,null,2)+`
`],{type:"application/json"}),n=URL.createObjectURL(o),r=l("a",{href:n,download:t});return document.body.append(r),r.click(),r.remove(),window.setTimeout(()=>URL.revokeObjectURL(n),2500),t}function Ct(e,t,o,n){let i=[];for(let c of e.boxes)i.push({x:c.x,y:c.y,w:c.w||420,h:c.h||280});for(let c of e.cards)i.push({x:c.x,y:c.y,w:c.w||248,h:c.h||120});let s=t.w>=o,a=Math.round(s?t.x+(t.w-o)/2:t.x+16),u=Math.round(t.h>=n?t.y+(t.h-n)/2:t.y+16),g=(c,b)=>{for(let m=0;m<i.length;m++){let p=i[m];if(p.x<c+o+44&&p.x+p.w>c-44&&p.y<b+n+44&&p.y+p.h>b-44)return!1}return!0};if(g(a,u))return{x:a,y:u};let x=Math.max(180,Math.round(o*.55)+44),f=Math.max(160,Math.round(n*.55)+44),d=[[0,n+44+12],[o+44+12,0],[0,-(n+44+12)],[-(o+44+12),0]];for(let[c,b]of d)if(g(a+c,u+b))return{x:a+c,y:u+b};for(let c=1;c<=18;c++)for(let b=-c;b<=c;b++)for(let m=-c;m<=c;m++){if(Math.max(Math.abs(m),Math.abs(b))!==c)continue;let p=a+m*x,y=u+b*f;if(g(p,y))return{x:p,y}}return{x:a,y:u+n+44+12}}async function Ue(e,t,o){let n=e.doc(),r=n.revision??0,i=We(t),s=o??Ct(n,e.viewWorldRect(),i.w,i.h),a={x:Math.round(s.x-i.minX),y:Math.round(s.y-i.minY)},u=yt(t,a),g=0;for(let x of u.boxes)await e.sync({action:"put_box",box:x}),g++;for(let x of u.cards){let f=Oo(x.text);await e.sync({action:"put_card",card:x,...f?{holdRun:!0}:{}}),g++}for(let x of u.wires)await e.sync({action:"put_wire",wire:x}),g++;return g>1&&e.recordUndoGroup(g,r),e.selectStamped(u.boxes.map(x=>x.id),u.cards.map(x=>x.id)),e.toast(`Dropped \u201C${t.name}\u201D`),u}var Ho=`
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
.bp-card-acts{display:flex;align-items:center;justify-content:space-between;gap:6px;padding-top:4px;border-top:1px solid var(--border-subtle)}
.bp-card-acts-sub{display:flex;align-items:center;gap:5px}
.bp-empty{padding:14px 16px;border-radius:12px;border:1px dashed var(--border-strong);background:var(--bg-subtle);color:var(--text-secondary);font-size:12.5px;line-height:1.45;display:flex;flex-direction:column;gap:8px}
.bp-save-meta{padding:8px 10px;border-radius:9px;background:var(--bg-subtle);color:var(--text-secondary);font:500 11.5px/1.4 var(--font-mono)}
.bp-save-acts{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding-top:4px}
.bp-save-acts-right{display:flex;align-items:center;gap:8px;margin-left:auto}
#bp-register-offer{position:fixed;bottom:calc(96px + var(--sb,0px));left:50%;transform:translateX(-50%);z-index:92;display:flex;align-items:center;gap:8px;padding:7px 10px 7px 14px;border-radius:999px;background:var(--bg-elevated);color:var(--text-primary);border:1px solid var(--border-strong);box-shadow:var(--shadow-float);font:600 12px/1.3 var(--font-sans);max-width:calc(100vw - 24px)}
#bp-register-offer span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:640px){
  dialog.fw-dialog.bp-dialog{width:calc(100vw - 12px);height:calc(100dvh - 16px);max-height:calc(100dvh - 16px)}
  .bp-grid{grid-template-columns:1fr}
}
`;function Et(){document.getElementById("blueprints-css")||document.head.append(l("style",{id:"blueprints-css",text:Ho}))}function Fo(e){return e.boxes[0]&&e.boxes[0].color!=="paper"?e.boxes[0].color:e.cards.find(o=>o.color!=="paper")?.color??e.boxes[0]?.color??"paper"}function Wo(e){let t=[],o=new Set,n=r=>{o.has(r)||(o.add(r),t.push(r))};for(let r of e.cards){let i=(r.text||"").trimStart().split(`
`)[0]?.trim()??"";/^\/(?:data|records|types|table|csv|sheet)(?:\s|\(|\[|$)/i.test(i)?n("/data"):/^\/compute(?:\s|$)/i.test(i)||/```compute\b/i.test(r.text)?n("/compute"):/^(?:\?|\/if)(?:\s|$)/i.test(i)?n("?"):/^\/(?:every|trigger|cron)(?:\s|$)/i.test(i)?n("/every"):/^\/(?:sh|term)(?:\s|\[|$)/i.test(i)?n("/sh"):/^\/chat(?:\s|\[|$)/i.test(i)?n("/chat"):/^\/ask(?:\s|$)/i.test(i)?n("/ask"):/^\/(?:ai|agent|claude|claude-code|codex|openai-codex|agy|antigravity|gemini|gemini-cli)(?:\s|\[|$)/i.test(i)&&n("/ai")}return t.slice(0,5)}function vn(e,t){if(!t)return!0;let o=[e.name,e.description,e.category??"",...e.boxes.map(n=>n.title),...e.cards.map(n=>n.text.slice(0,240))].join(" ").toLowerCase();return t.split(/\s+/).filter(Boolean).every(n=>o.includes(n))}function zo(e,t){if(t.boxId){let r=e.boxes.find(i=>i.id===t.boxId);if(r?.title&&!/^Box(?:\s+\d+)?$/i.test(r.title.trim()))return r.title.trim().slice(0,72)}let o=new Set(t.cardIds??[]),n=e.cards.find(r=>o.has(r.id))??(t.boxId?e.cards.find(r=>r.boxId===t.boxId):void 0);if(n){let r=(n.text||"").trim().split(`
`)[0]??"",s=(r.match(/\*\*([^*]+)\*\*/)?.[1]??r).replace(/^#+\s*/,"").replace(/^\/[a-zA-Z0-9_-]+(?:\s*\[[^\]]*\])*\s*/,"").trim();if(s)return s.slice(0,64)}return t.boxId?"Box Blueprint":"Custom Blueprint"}function It(e,t,o){Et(),document.getElementById("bp-save-dialog")?.remove();let n=e.doc(),r=e.selection(),i={boxId:t?.boxId??(t?.cardIds?.length?void 0:r.boxId??void 0),cardIds:t?.cardIds??r.cardIds},s;try{s=He(n,{boxId:i.boxId,cardIds:i.cardIds,name:"Preview"})}catch(v){e.toast(te(v));return}let a=l("dialog",{id:"bp-save-dialog",class:"fw-dialog bp-save-dialog","aria-labelledby":"bp-save-title"}),u=l("button",{type:"button",class:"btn",text:"\u2715","aria-label":"Close"});u.addEventListener("click",()=>a.close());let g=l("input",{type:"text",class:"dialog-input",placeholder:"e.g. Weekly Release Scorecard","aria-label":"Blueprint name",autocomplete:"off"});g.value=zo(n,i);let x=l("input",{type:"text",class:"dialog-input",placeholder:"Optional 1-line description of what it does","aria-label":"Blueprint description",autocomplete:"off"}),f=[];s.boxes.length>0&&f.push(`${s.boxes.length} Box${s.boxes.length===1?"":"es"}`),f.push(`${s.cards.length} Tink${s.cards.length===1?"":"s"}`),f.push(`${s.wires.length} Wire${s.wires.length===1?"":"s"}`);let d=l("div",{class:"bp-save-meta",text:`${f.join(" \xB7 ")} \xB7 Sanitized (fresh AI sessions, no outputs or local paths)`}),c=l("p",{class:"dialog-error",role:"alert"});c.hidden=!0;let b=()=>{let v=g.value.trim();if(!v)return c.textContent="Enter a name for this Blueprint.",c.hidden=!1,g.focus(),null;try{return He(e.doc(),{boxId:i.boxId,cardIds:i.cardIds,name:v,description:x.value.trim()})}catch(h){return c.textContent=te(h),c.hidden=!1,null}};g.addEventListener("input",()=>{c.hidden||(c.hidden=!0)});let m=l("button",{type:"button",class:"btn",text:"Cancel"});m.addEventListener("click",()=>a.close());let p=l("button",{type:"button",class:"btn",text:"Download .blueprint.json"});p.addEventListener("click",()=>{let v=b();if(!v)return;let h=ze(v);a.close(),e.toast(`Downloaded ${h}`)});let y=l("button",{type:"submit",class:"btn primary",text:"Save to Library"}),k=l("form",{method:"dialog"},l("div",{class:"dialog-head"},l("span",{id:"bp-save-title",text:"Save as Blueprint"}),u),l("div",{class:"dialog-body"},d,l("label",{class:"dialog-section"},l("span",{class:"dialog-label",text:"Name"}),g),l("label",{class:"dialog-section"},l("span",{class:"dialog-label",text:"Description (optional)"}),x),c,l("div",{class:"bp-save-acts"},m,l("div",{class:"bp-save-acts-right"},p,y))));k.addEventListener("submit",v=>{v.preventDefault();let h=b();h&&(Ae(h),a.close(),o?.(),e.toast(`Saved \u201C${h.name}\u201D to Your Blueprints`))}),a.append(k),a.addEventListener("click",v=>v.target===a&&a.close()),a.addEventListener("keydown",v=>v.stopPropagation()),a.addEventListener("close",()=>a.remove()),document.body.append(a),a.showModal(),g.focus(),g.select()}function kn(e,t){let o=l("div",{class:"bp-pills"});e.boxes.length>0&&o.append(l("span",{class:"bp-pill",text:`${e.boxes.length} Box${e.boxes.length===1?"":"es"}`})),o.append(l("span",{class:"bp-pill",text:`${e.cards.length} Tink${e.cards.length===1?"":"s"}`}),l("span",{class:"bp-pill",text:`${e.wires.length} Wire${e.wires.length===1?"":"s"}`}));for(let s of Wo(e))o.append(l("span",{class:"bp-pill cmd",text:s}));let n=l("button",{type:"button",class:"btn primary",text:t.starter?"Drop onto Thought":"Drop here"});n.addEventListener("click",()=>{n.disabled=!0,t.onDrop(e)});let r=l("button",{type:"button",class:"btn",text:"Export",title:`Download ${Fe(e.name)}`});r.addEventListener("click",()=>t.onExport(e));let i=l("div",{class:"bp-card-acts-sub"},r);if(t.onDelete){let s=l("button",{type:"button",class:"btn danger",text:"Delete","aria-label":`Delete ${e.name}`});s.addEventListener("click",()=>t.onDelete(e)),i.append(s)}return l("article",{class:"bp-card","data-color":Fo(e),"data-bp-id":e.id},l("div",{class:"bp-card-top"},l("div",{class:"bp-card-title-row"},l("span",{class:"bp-card-title",text:e.name}),e.category?l("span",{class:"bp-cat",text:e.category}):null),e.description?l("p",{class:"bp-card-desc",text:e.description}):null,o),l("div",{class:"bp-card-acts"},i,n))}function Cn(e){let t=document.getElementById("blueprints-dialog");if(t?.open){t.close();return}t?.remove(),Et();let o=l("dialog",{id:"blueprints-dialog",class:"fw-dialog bp-dialog","aria-labelledby":"bp-title"}),n=l("button",{type:"button",class:"btn",text:"Done"});n.addEventListener("click",()=>o.close());let r=l("div",{class:"dialog-head"},l("span",{id:"bp-title",text:"Blueprints & Starter Recipes"}),l("div",{class:"bp-head-right"},l("kbd",{class:"bp-kbd",text:"Shift B"}),n)),i=l("input",{type:"search",class:"dialog-input",placeholder:"Filter blueprints, starter recipes, or commands (/data, /ai, /sh)\u2026","aria-label":"Filter blueprints and starter recipes"}),s=l("div",{class:"bp-toolbar"},ee(i)),a=l("div",{class:"bp-scroll"}),u=e.selection(),g=!!(u.boxId||u.cardIds.length>=2),x=c=>{o.close(),Ue(e,c).catch(b=>e.toast(te(b)))},f=c=>{let b=ze(c);e.toast(`Exported ${b}`)},d=()=>{let c=i.value.trim().toLowerCase(),m=he().filter(C=>vn(C,c)),p=wt.filter(C=>vn(C,c)),y=l("div",{class:"bp-sec-acts"});if(g){let C=l("button",{type:"button",class:"btn primary",text:"+ Save current selection"});C.addEventListener("click",()=>{It(e,void 0,d)}),y.append(C)}let k=l("button",{type:"button",class:"btn",text:"Import .blueprint.json"});k.addEventListener("click",()=>{e.chooseFile(C=>{C.text().then(I=>{try{let $=ge(I);Ae($),d(),e.toast(`Imported \u201C${$.name}\u201D`)}catch($){e.toast(te($))}},I=>e.toast(te(I)))},".blueprint.json,.json,application/json")}),y.append(k);let v=l("section",{class:"bp-sec","aria-label":"Your Blueprints"},l("div",{class:"bp-sec-head"},l("div",{class:"bp-sec-title"},l("span",{text:"Your Blueprints"}),l("span",{class:"bp-count",text:String(m.length)})),y));if(m.length===0)v.append(l("div",{class:"bp-empty"},l("span",{text:c?`No saved Blueprints match \u201C${i.value.trim()}\u201D.`:"No custom Blueprints saved yet. Select any Box or multi-Tink workflow to save it here, or import a .blueprint.json file."})));else{let C=l("div",{class:"bp-grid"});for(let I of m)C.append(kn(I,{starter:!1,onDrop:x,onExport:f,onDelete:$=>{kt($.id),d(),e.toast(`Deleted \u201C${$.name}\u201D`)}}));v.append(C)}let h=l("section",{class:"bp-sec","aria-label":"Starter Recipes"},l("div",{class:"bp-sec-head"},l("div",{class:"bp-sec-title"},l("span",{text:"Starter Recipes"}),l("span",{class:"bp-count",text:String(p.length)}))));if(p.length===0)h.append(l("div",{class:"bp-empty"},l("span",{text:`No Starter Recipes match \u201C${i.value.trim()}\u201D.`})));else{let C=l("div",{class:"bp-grid"});for(let I of p)C.append(kn(I,{starter:!0,onDrop:x,onExport:f}));h.append(C)}a.replaceChildren(v,h)};i.addEventListener("input",d),d(),o.append(r,s,a),o.addEventListener("click",c=>c.target===o&&o.close()),o.addEventListener("keydown",c=>c.stopPropagation()),o.addEventListener("close",()=>o.remove()),document.body.append(o),o.showModal(),i.focus()}function Uo(e,t){if(he().some(u=>u.id===t.id&&u.name===t.name))return;Et(),document.getElementById("bp-register-offer")?.remove();let n=null,r=()=>{n!==null&&window.clearTimeout(n),a.remove()},i=l("button",{type:"button",class:"btn primary",text:"Save to Your Blueprints"});i.addEventListener("click",()=>{Ae(t),r(),e.toast(`Saved \u201C${t.name}\u201D to Your Blueprints`)});let s=l("button",{type:"button",class:"btn",text:"\u2715","aria-label":"Dismiss"});s.addEventListener("click",r);let a=l("div",{id:"bp-register-offer",role:"status"},l("span",{text:`Add \u201C${t.name}\u201D to Your Blueprints?`}),i,s);document.body.append(a),n=window.setTimeout(r,9500)}async function En(e,t,o){let n;try{n=ge(t)}catch(r){return e.toast(te(r)),!1}try{return await Ue(e,n,o),Uo(e,n),!0}catch(r){return e.toast(te(r)),!1}}var jo=60,Me=new Set(ie),X=e=>typeof e=="number"&&Number.isFinite(e)?e:0;function St(e,t){return X(e.y)-X(t.y)||X(e.x)-X(t.x)||(e.id<t.id?-1:e.id>t.id?1:0)}function $t(e){let t=[...e].sort(St),o=[],n=[],r=0,i=()=>{n.sort((s,a)=>X(s.x)-X(a.x)||X(s.y)-X(a.y)||(s.id<a.id?-1:s.id>a.id?1:0)),o.push(...n),n=[]};for(let s of t)n.length>0&&X(s.y)-r>jo&&i(),n.length===0&&(r=X(s.y)),n.push(s);return i(),o}function Lt(e,t){if(!e)return"";let o=(t||"").trimStart().split(`
`,1)[0]||"";switch(e.kind){case"data":return`/${oe(o)?.word||"data"}${e.dataDepth==="shallow"?" (shallow)":""}`;case"compute":return"/compute";case"condition":return"? if";case"trigger":return e.triggerSpec?.paused?"\u23F8 paused":"\u23F1 every";case"shell":return"/sh";case"chat":return"/chat";case"agent":return`/${oe(o)?.word||e.role||"ai"}`;case"ask":return"/ask";case"result":return"\u2234 result";default:return""}}function se(e,t){let o=Ce(e);if(o.kind!=="empty"&&o.words&&o.words!=="Empty Tink")return o.words;let n=t?.title?.trim();return n?n.length>64?`${n.slice(0,63).trimEnd()}\u2026`:n:e.id?`Tink ${e.id.slice(-6)}`:"Untitled Tink"}function be(e,t,o={}){if(e.length<=1)return[...e];let n=$t(e),r=new Map,i=new Map;n.forEach((m,p)=>{r.set(m.id,p),i.set(m.id,m)});let s=o.pinFirstId&&i.has(o.pinFirstId)?o.pinFirstId:null,a=new Map,u=new Set,g=new Set;for(let m of n)a.set(m.id,new Set);for(let m of t){if(m.fromId===m.toId||!i.has(m.fromId)||!i.has(m.toId)||s&&m.toId===s)continue;let p=`${m.fromId}\0${m.toId}`;if(!g.has(p)){if(g.add(p),m.kind==="loop"){u.add(p);continue}a.get(m.fromId).add(m.toId)}}let x=new Map;for(let m of n)x.set(m.id,0);for(let m of a.values())for(let p of m)x.set(p,(x.get(p)??0)+1);let f=(m,p)=>{if(s){if(m===s&&p!==s)return-1;if(p===s&&m!==s)return 1}return(r.get(m)??0)-(r.get(p)??0)},d=new Set(n.map(m=>m.id)),c=[];if(o.bfsWaves){let m=[...d].filter(p=>(x.get(p)??0)===0).sort(f);for(;d.size>0;){m.length===0&&(m=[[...d].sort(f)[0]]);let p=[];for(let y of m){if(!d.has(y))continue;d.delete(y),c.push(i.get(y));let k=[...a.get(y)??[]].sort(f);for(let v of k){if(!d.has(v))continue;let h=(x.get(v)??1)-1;x.set(v,h),h<=0&&!p.includes(v)&&p.push(v)}}p.sort(f),m=p}return c}let b=null;for(;d.size>0;){let m=[...d].filter(y=>(x.get(y)??0)===0),p;m.length>0?(m.sort(f),p=(b?m.find(k=>a.get(b)?.has(k)):void 0)??m[0]):p=(b&&a.get(b)?[...a.get(b)].filter(k=>d.has(k)).sort(f)[0]:void 0)??[...d].sort(f)[0],d.delete(p),c.push(i.get(p)),b=p;for(let y of a.get(p)??[])d.has(y)&&x.set(y,Math.max(0,(x.get(y)??1)-1))}return c}function Vo(e,t,o){let n=new Map,r=new Map;for(let a of e)if(n.set(a.id,a),a.boxId){let u=r.get(a.boxId)??[];u.push(a),r.set(a.boxId,u)}let i=new Set(t.map(a=>a.id));for(let[a,u]of r.entries())r.set(a,$t(u));let s=[];for(let a of o)if(!(!a||!n.has(a.toId))){if(n.has(a.fromId))a.fromId!==a.toId&&s.push({wire:a,fromCardId:a.fromId,toCardId:a.toId});else if(i.has(a.fromId)){let u=r.get(a.fromId)??[];for(let g of u)g.id!==a.toId&&s.push({wire:a,fromCardId:g.id,toCardId:a.toId,viaBoxId:a.fromId})}}return s}function Ve(e,t){let o=new Set,n=(e.cards??[]).filter(h=>h&&typeof h.id=="string"&&!o.has(h.id)&&!!o.add(h.id));if(n.length===0)return[];let r=e.boxes??[],i=e.wires??[],s=new Map(n.map(h=>[h.id,h])),a=new Map(r.map(h=>[h.id,h])),u=new Map,g=h=>{let C=t.parsed?.[h.id]??u.get(h.id);return C||(C=Ze(h.text||""),u.set(h.id,C)),C},x=new Map;for(let h of n)x.set(h.id,se(h,g(h)));let f=Vo(n,r,i),d=(h,C=!0)=>{let I=[];for(let $ of f)h.has($.fromCardId)&&h.has($.toCardId)&&I.push({fromId:$.fromCardId,toId:$.toCardId,kind:$.wire.kind});if(C)for(let $ of h){let M=s.get($)?.meta?.sourceStepId;M&&M!==$&&h.has(M)&&I.push({fromId:M,toId:$,kind:"flow"})}return I},c=[],b=t.scope==="chain"?t.startCardId??null:null;if(t.scope==="box"){let h=t.boxId??null,C=h?n.filter($=>$.boxId===h):[],I=new Set(C.map($=>$.id));c=be(C,d(I))}else if(t.scope==="chain"){let h=b&&s.has(b)?s.get(b):n[0],C=new Map,I=new Map;for(let _ of n)C.set(_.id,[]),I.set(_.id,[]);for(let _ of f){let G=C.get(_.fromCardId);G.includes(_.toCardId)||G.push(_.toCardId);let z=I.get(_.toCardId);z.includes(_.fromCardId)||z.push(_.fromCardId)}let $=new Set([h.id]),T=[h.id];for(;T.length>0;){let _=T.shift(),G=[...C.get(_)??[]].sort((z,U)=>St(s.get(z),s.get(U)));for(let z of G)$.has(z)||($.add(z),T.push(z))}let M=new Set,S=[h.id],E=new Set([h.id]);for(;S.length>0;){let _=S.shift(),G=[...I.get(_)??[]].sort((z,U)=>St(s.get(z),s.get(U)));for(let z of G)E.has(z)||(E.add(z),$.has(z)||M.add(z),S.push(z))}let L=[...M].map(_=>s.get(_)),N=[...$].map(_=>s.get(_)),W=be(L,d(M,!1),{bfsWaves:!0}),H=be(N,d($,!1),{bfsWaves:!0,pinFirstId:h.id});c=[...W,...H]}else{let h=new Map,C=[];for(let S of n)if(S.boxId&&a.has(S.boxId)){let E=h.get(S.boxId)??[];E.push(S),h.set(S.boxId,E)}else C.push(S);let I=r.filter(S=>(h.get(S.id)?.length??0)>0),$=new Set(I.map(S=>S.id)),T=[];for(let S of f){let E=S.viaBoxId??s.get(S.fromCardId)?.boxId??null,L=s.get(S.toCardId)?.boxId??null;E&&L&&E!==L&&$.has(E)&&$.has(L)&&T.push({fromId:E,toId:L,kind:S.wire.kind})}let M=be(I,T);for(let S of M){let E=h.get(S.id)??[],L=new Set(E.map(N=>N.id));c.push(...be(E,d(L)))}if(C.length>0){let S=new Set(C.map(E=>E.id));c.push(...be(C,d(S)))}}let m=new Map;for(let h of c)h.boxId&&m.set(h.boxId,h);for(let h of $t(n))h.boxId&&!m.has(h.boxId)&&m.set(h.boxId,h);let p=new Map,y=new Map;for(let h of c)p.set(h.id,[]),y.set(h.id,[]);for(let h of i){if(!h||!s.has(h.toId))continue;let C,I;if(s.has(h.fromId)?C=s.get(h.fromId):a.has(h.fromId)&&(I=a.get(h.fromId),C=m.get(h.fromId)),!C||C.id===h.toId)continue;let $=x.get(h.toId)||se(s.get(h.toId)),T=I?`${I.title||"Box"}`:x.get(C.id)||se(C);if(y.has(C.id)){let M=y.get(C.id);M.some(S=>S.cardId===h.toId&&S.label===(h.label||"")&&S.kind===h.kind)||M.push({wireId:h.id,cardId:h.toId,cardTitle:$,kind:h.kind,label:h.label||"",...I?{viaBoxId:I.id}:{}})}if(p.has(h.toId)){let M=p.get(h.toId);M.some(S=>S.cardId===C.id&&S.label===(h.label||"")&&S.kind===h.kind)||M.push({wireId:h.id,cardId:C.id,cardTitle:T,kind:h.kind,label:h.label||"",...I?{viaBoxId:I.id}:{}})}}let k=new Map(c.map((h,C)=>[h.id,C])),v=h=>h.sort((C,I)=>(k.get(C.cardId)??999999)-(k.get(I.cardId)??999999));return c.map((h,C)=>{let I=g(h),$=h.boxId?a.get(h.boxId):void 0,T=v(p.get(h.id)??[]),M=v(y.get(h.id)??[]),S=C>0?c[C-1]:null,E=null;return S&&(E=T.find(L=>L.cardId===S.id||S.boxId&&L.viaBoxId===S.boxId)??(()=>{let L=f.find(N=>N.fromCardId===S.id&&N.toCardId===h.id);return L?{wireId:L.wire.id,cardId:S.id,cardTitle:x.get(S.id)||se(S),kind:L.wire.kind,label:L.wire.label||"",...L.viaBoxId?{viaBoxId:L.viaBoxId}:{}}:null})()),{card:h,parsed:I,kind:I.kind,kindPill:Lt(I,h.text),title:x.get(h.id)||se(h,I),boxId:$?$.id:null,boxTitle:$?$.title||"Box":null,boxColor:$?$.color||"paper":null,incoming:T,outgoing:M,prevWire:E,...b&&h.id===b?{isStartCard:!0}:{}}})}var $n=/^\s*\[\[(?:file|asset):(?:assets\/)?([^\]]+)\]\]\s*$/i;function In(e){if(e==null)return"";if(typeof e=="number")return Number.isInteger(e)?e.toLocaleString("en-US"):String(Number(e.toFixed(4)));if(typeof e=="boolean")return e?"yes":"no";if(typeof e=="string")return e.trim();if(Array.isArray(e)&&e.length>0&&typeof e[0]=="object"&&e[0]!==null&&!Array.isArray(e[0])){let t=e,o=Object.keys(t[0]).slice(0,16);if(o.length===0)return"";let n=a=>(a==null?"":typeof a=="object"?JSON.stringify(a):String(a)).replace(/\|/g,"\\|").replace(/\r?\n/g," "),r=`| ${o.map(n).join(" | ")} |`,i=`| ${o.map(()=>"---").join(" | ")} |`,s=t.slice(0,60).map(a=>`| ${o.map(u=>n(a?.[u])).join(" | ")} |`);return t.length>60&&s.push(`| _\u2026 ${t.length-60} more rows_ |${o.slice(1).map(()=>" |").join("")}`),[r,i,...s].join(`
`)}try{return`\`\`\`json
${JSON.stringify(e,null,2)}
\`\`\``}catch{return String(e)}}function Go(e,t){let o=(e.text||"").replace(/\r\n/g,`
`).split(`
`),n=[];for(let i of o){let s=$n.exec(i);if(s){let a=ke(s[1]);a&&n.push(`_[Attachment: ${a}]_`);continue}n.push(i)}let r=n.join(`
`).trim();if(t.kind==="chat"){let i=e.meta?.chatMessages??[],s=`### ${t.title||"Chat"}`;if(i.length===0)return`${s}

_(No messages yet)_`;let a=i.map(u=>`**${u.role==="assistant"?"AI":u.author?`@${u.author}`:"User"}:** ${u.text.trim()}`);return`${s}

${a.join(`

`)}`}if(t.kind==="shell"){let s=[`\`\`\`sh
$ ${(e.meta?.shell?.command||t.parsed.body||r.replace(/^\/sh\s*/i,"")).trim()}
\`\`\``],a=e.meta?.shell?.stdout?.trim()||(typeof e.lastOutput=="string"?e.lastOutput.trim():"");return a&&s.push(`\`\`\`text
${a}
\`\`\``),s.join(`

`)}if(t.kind==="agent"){let i=r.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*(?:\s*\[[^\]]*\])*\s*/,"").trim(),s=[];i&&s.push(`**Prompt (${t.kindPill||"/ai"}):** ${i}`);let a=typeof e.lastOutput=="string"&&!e.meta?.answerOnField?e.lastOutput.trim():"";if(a)s.push(a);else if(e.lastOutput&&typeof e.lastOutput=="object"&&!e.meta?.answerOnField){let u=In(e.lastOutput);u&&s.push(u)}return s.join(`

`)||r}if(t.kind==="compute"||t.kind==="data"||t.kind==="result"){let i=r.replace(/^\s*\/[a-zA-Z][a-zA-Z0-9_-]*\s*/,"").trim(),s=[];if(t.kind==="compute"?i&&s.push(`\`${i.replace(/\n+/g,"; ")}\``):i&&s.push(i),e.lastOutput!==null&&e.lastOutput!==void 0){let a=In(e.lastOutput);a&&s.push(typeof e.lastOutput=="number"||typeof e.lastOutput=="boolean"?`**Result:** ${a}`:a)}return s.join(`

`)||r}if(t.kind==="condition"){let i=r.replace(/^\s*(?:\?|\/if)\s*/i,"").trim(),s=e.meta?.decision,a=s!==void 0?`**${s.result?"Yes":"No"}**${s.detail?` (${s.detail})`:""}`:typeof e.lastOutput=="boolean"?`**${e.lastOutput?"Yes":"No"}**`:"";return[i?`**Condition:** \`${i}\``:r,a].filter(Boolean).join(" \u2014 ")}return r||`_${t.title}_`}function Tt(e,t,o){let n=t??Ve(e,o??{scope:"field"}),r=o?.scope??"field",i=st({name:e.name||"thought",title:e.title,cards:e.cards??[],wires:e.wires??[]}),s=i||"Thought";if(r==="box"&&o?.boxId){let f=(e.boxes??[]).find(d=>d.id===o.boxId);f?.title&&(s=f.title)}else r==="chain"&&n.length>0&&(s=`${(n.find(d=>d.isStartCard)??n[0]).title} \u2014 Flow Brief`);let a=[`# ${s}`];if(r==="box"&&i&&i!==s&&a.push(`_${i} \xB7 ${n.length} ${n.length===1?"Tink":"Tinks"}_`),n.length===0)return a.push("_No Tinks in this scope._"),`${a.join(`

`)}
`;let u=r!=="box"&&n.some(f=>!!f.boxId),g=null,x=!1;return n.forEach((f,d)=>{if(u){let c=f.boxId?`box:${f.boxId}`:"unboxed";c!==g&&(g=c,f.boxId?(x=!0,a.push(`## ${f.boxTitle||"Box"}`)):x&&a.push("## Unboxed"))}if(d>0&&f.prevWire){let c=f.prevWire.label||(f.prevWire.kind!=="flow"&&f.prevWire.kind!=="context"?f.prevWire.kind:"");c&&a.push(`> \u2193 _${c}_`)}a.push(Go(f.card,f))}),`${a.join(`

`)}
`}var qo=`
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
    padding: calc(8px + var(--st, 0px)) 12px 8px;
    gap: 8px;
  }
  .tk-pres-top-left { flex: 1 1 auto; }
  .tk-pres-top-right { flex: 0 0 auto; }
  .tk-pres-doc-title { max-width: 150px; font-size: 12.5px; }
  .tk-pres-action span.tk-pres-hide-sm { display: none; }
  .tk-pres-deck-wrap { padding: 14px 12px calc(16px + var(--sb, 0px)); gap: 14px; }
  .tk-pres-slide-card { padding: 20px 18px 22px; border-radius: 14px; }
  .tk-pres-body, .tk-pres-body .card-line { font-size: 15.5px; }
  .tk-pres-body .card-line.is-heading.h1, .tk-pres-body .chat-md h1 { font-size: 22px; }
  .tk-pres-nav-hint { display: none; }
  .tk-pres-nav-btn { min-width: 100px; padding: 9px 15px; }
  .tk-pres-brief-wrap { padding: 24px 14px calc(56px + var(--sb, 0px)); }
  .tk-pres-brief-item { padding: 18px 16px; }
  .tk-pres-brief-h1 { font-size: 25px; }
  .tk-pres-brief-jump { opacity: 0.85; }
}
@media print {
  body > *:not(#tk-present-overlay) { display: none !important; }
  #tk-present-overlay { position: static !important; height: auto !important; overflow: visible !important; background: #fff !important; color: #000 !important; }
  .tk-pres-top, .tk-pres-progress, .tk-pres-deck-foot, .tk-pres-brief-jump { display: none !important; }
  .tk-pres-main { overflow: visible !important; }
  .tk-pres-brief-item { break-inside: avoid; box-shadow: none !important; }
}
`;function Ko(){document.getElementById("tk-present-css")||document.head.append(l("style",{id:"tk-present-css",text:qo}))}function Xo(e){let t=l("div",{class:"card-body"}),o=(e.card.text||"").trim();if(o)for(let n of o.split(`
`)){if($n.test(n))continue;let r=/^\s*(#{1,3})\s+(.+)$/.exec(n);r?t.append(l("div",{class:`card-line is-heading h${r[1].length}`,text:r[2].trim()})):/^\s*>\s?/.test(n)?t.append(l("div",{class:"card-line is-quote",text:n.replace(/^\s*>\s?/,"")})):t.append(l("div",{class:"card-line",text:n||"\xA0"}))}if(e.card.lastOutput!==null&&e.card.lastOutput!==void 0){let n=l("pre",{style:"margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--bg-subtle);overflow:auto;font:500 13px/1.45 var(--font-mono)",text:typeof e.card.lastOutput=="string"?e.card.lastOutput:JSON.stringify(e.card.lastOutput,null,2)});t.append(n)}return t}function Sn(e){return navigator.clipboard&&typeof navigator.clipboard.writeText=="function"?navigator.clipboard.writeText(e):new Promise(t=>{let o=document.createElement("textarea");o.value=e,o.style.cssText="position:fixed;opacity:0",document.body.append(o),o.select();try{document.execCommand("copy")}catch{}o.remove(),t()})}var je=null;function Ln(e){je?.(),Ko();let t=document.activeElement,o=e.scope??"field",n=e.boxId??null,r=e.startCardId??null,i=o,s=e.initialView??"deck",a=[],u=0,g=w=>{let A=e.getDoc(),B=e.getParsed?.();if(a=Ve(A,{scope:i,boxId:i==="box"?n:null,startCardId:i==="chain"?r:null,parsed:B}),w){let R=a.findIndex(O=>O.card.id===w);if(R>=0){u=R;return}}if(i==="chain"&&r){let R=a.findIndex(O=>O.card.id===r);u=R>=0?R:0}else u=0};g(e.initialCardId??(o==="chain"?r:null));let x=l("div",{id:"tk-present-overlay",role:"dialog","aria-modal":"true","aria-label":"Present Mode",tabindex:"-1"}),f=l("div",{class:"tk-pres-progress"}),d=l("div",{class:"tk-pres-progress-bar"});f.append(d);let c=l("span",{class:"tk-pres-doc-title"}),b=l("div",{class:"tk-pres-top-left"},c),m=null,p=null;if(o==="box"||o==="chain"){m=l("button",{type:"button",class:"tk-pres-seg-btn",text:o==="box"?"This Box":"This Chain"}),p=l("button",{type:"button",class:"tk-pres-seg-btn",text:"Whole Thought"});let A=l("div",{class:"tk-pres-seg",role:"group","aria-label":"Presentation scope"},m,p);m.addEventListener("click",()=>{if(i===o)return;let B=a[u]?.card.id??null;i=o,g(B),U(!0)}),p.addEventListener("click",()=>{if(i==="field")return;let B=a[u]?.card.id??null;i="field",g(B),U(!0)}),b.append(A)}let y=l("button",{type:"button",class:"tk-pres-seg-btn",title:"Slide-by-slide Deck view (B)",text:"Deck"}),k=l("button",{type:"button",class:"tk-pres-seg-btn",title:"Continuous linear Brief view (B)",text:"Brief"}),v=l("div",{class:"tk-pres-seg",role:"group","aria-label":"Presentation view"},y,k),h=l("div",{class:"tk-pres-top-center"},v),C=l("button",{type:"button",class:"tk-pres-action",title:"Copy clean Markdown brief to clipboard"},l("span",{text:"Copy"}),l("span",{class:"tk-pres-hide-sm",text:"Markdown"})),I=l("button",{type:"button",class:"tk-pres-action",title:"Close Present Mode and focus this Tink on the canvas"},l("span",{class:"tk-pres-hide-sm",text:"Show on"}),l("span",{text:"Canvas \u2197"})),$=l("button",{type:"button",class:"tk-pres-action tk-pres-close","aria-label":"Close Present Mode",title:"Close (Esc)",text:"\xD7"}),T=l("div",{class:"tk-pres-top-right"},C,I,$),M=l("header",{class:"tk-pres-top"},b,h,T),S=l("main",{class:"tk-pres-main"});x.append(f,M,S);let E=w=>{let A=l("div",{class:"tk-pres-body"});if(w.kind==="chat"&&w.parsed.title&&A.append(l("div",{class:"tk-pres-chat-title",text:w.parsed.title})),e.renderBody){let B=e.renderBody(w.card);if(B instanceof HTMLElement)return A.append(B),A;if(typeof B=="string")return A.innerHTML=B,A}return e.renderBodyHtml?(A.innerHTML=e.renderBodyHtml(w.card),A):(A.append(Xo(w)),A)},L=()=>{let w=e.getDoc(),A=st({name:w.name||"thought",title:w.title,cards:w.cards??[],wires:w.wires??[]})||"Thought";if(i==="box"&&n)return{title:w.boxes.find(Y=>Y.id===n)?.title||"Box",subtitle:`${A} \xB7 ${a.length} ${a.length===1?"Tink":"Tinks"}`};if(i==="chain"){let O=a.find(j=>j.isStartCard)??a[0];return{title:O?O.title:A,subtitle:`Connected chain \xB7 ${a.length} ${a.length===1?"Tink":"Tinks"}`}}let B=new Set(a.map(O=>O.boxId).filter(Boolean)).size,R=[`${a.length} ${a.length===1?"Tink":"Tinks"}`];return B>0&&R.push(`${B} ${B===1?"Box":"Boxes"}`),{title:A,subtitle:R.join(" \xB7 ")}},N=()=>{let{title:w}=L();if(c.textContent=w,c.title=w,y.setAttribute("aria-pressed",String(s==="deck")),k.setAttribute("aria-pressed",String(s==="brief")),m&&p&&(m.setAttribute("aria-pressed",String(i===o)),p.setAttribute("aria-pressed",String(i==="field"))),I.disabled=a.length===0,s==="deck"&&a.length>0){f.classList.remove("is-hidden");let A=(u+1)/a.length*100;d.style.width=`${A.toFixed(2)}%`}else f.classList.add("is-hidden")},W=w=>{let A=a.findIndex(B=>B.card.id===w);if(A>=0){u=A,U(!1);return}i="field",g(w),U(!1)},H=w=>{if(a.length===0)return;let A=Math.max(0,Math.min(a.length-1,w));A!==u&&(u=A,U(!1))},_=(w,A=34)=>w.length>A?`${w.slice(0,A-1).trimEnd()}\u2026`:w,G=()=>{if(S.replaceChildren(),S.scrollTop=0,a.length===0){let D=l("button",{type:"button",class:"tk-pres-action",text:"Back to Canvas"});D.addEventListener("click",()=>ne()),S.append(l("div",{class:"tk-pres-empty"},l("p",{text:"No Tinks in this scope yet."}),D));return}let w=a[u],A=w.card.color&&w.card.color!=="paper"&&Me.has(w.card.color)?w.card.color:w.boxColor&&w.boxColor!=="paper"&&Me.has(w.boxColor)?w.boxColor:"paper",B=l("div",{class:"tk-pres-meta-left"});if(w.boxTitle){let D=l("span",{class:"tk-pres-box-badge","data-wash":w.boxColor||"paper"},l("span",{class:"tk-pres-box-dot","aria-hidden":"true"}),l("span",{text:w.boxTitle}));B.append(D)}w.kindPill&&B.append(l("span",{class:`kind-pill kind-${w.kind}`,text:w.kindPill})),w.card.meta?.appleNote&&B.append(l("span",{class:"kind-pill",text:"Apple Note"})),i==="chain"&&w.isStartCard&&a.length>1&&a[0]?.card.id!==w.card.id&&B.append(l("span",{class:"tk-pres-focal-pill",text:"Selected Tink"}));let R=l("span",{class:"tk-pres-counter",text:`${u+1} / ${a.length}`}),O=l("div",{class:"tk-pres-slide-meta"},B,R),j=l("article",{class:"tk-pres-slide-card","data-wash":A,"data-slide-card-id":w.card.id},O,E(w)),Y=l("div",{class:"tk-pres-stage-center"},j),xe=l("footer",{class:"tk-pres-deck-foot"});if(w.incoming.length>0||w.outgoing.length>0){let D=l("div",{class:"tk-pres-wires"});if(w.incoming.length>0){let V=l("div",{class:"tk-pres-wire-group is-in"});for(let F of w.incoming){let q=F.label?` (${F.label})`:"",le=`\u2190 from: ${_(F.cardTitle)}${q}`,J=l("button",{type:"button",class:"tk-pres-wire-chip","data-wkind":F.kind,title:`Jump to upstream Tink: ${F.cardTitle}`,text:le});J.addEventListener("click",()=>W(F.cardId)),V.append(J)}D.append(V)}if(w.outgoing.length>0){let V=l("div",{class:"tk-pres-wire-group is-out"});for(let F of w.outgoing){let q=F.label||(F.kind!=="flow"&&F.kind!=="context"?F.kind:""),le=q?`next (${q}): ${_(F.cardTitle)} \u2192`:`next: ${_(F.cardTitle)} \u2192`,J=l("button",{type:"button",class:"tk-pres-wire-chip","data-wkind":F.kind,title:`Follow wire to: ${F.cardTitle}`,text:le});J.addEventListener("click",()=>W(F.cardId)),V.append(J)}D.append(V)}xe.append(D)}let ae=l("button",{type:"button",class:"tk-pres-nav-btn is-prev",text:"\u2190 Prev"});ae.disabled=u<=0,ae.addEventListener("click",()=>H(u-1));let ye=l("span",{class:"tk-pres-nav-hint",text:`${u+1} / ${a.length}  \xB7  \u2190 \u2192 Space  \xB7  B for Brief`}),P=l("button",{type:"button",class:"tk-pres-nav-btn is-next",text:"Next \u2192"});P.disabled=u>=a.length-1,P.addEventListener("click",()=>H(u+1)),xe.append(l("div",{class:"tk-pres-nav"},ae,ye,P)),S.append(l("div",{class:"tk-pres-deck-wrap"},Y,xe))},z=w=>{if(S.replaceChildren(),a.length===0){let P=l("button",{type:"button",class:"tk-pres-action",text:"Back to Canvas"});P.addEventListener("click",()=>ne()),S.append(l("div",{class:"tk-pres-empty"},l("p",{text:"No Tinks in this scope yet."}),P));return}let{title:A,subtitle:B}=L(),R=l("div",{class:"tk-pres-brief-wrap"});R.append(l("header",{class:"tk-pres-brief-head"},l("h1",{class:"tk-pres-brief-h1",text:A}),l("p",{class:"tk-pres-brief-sub",text:B})));let O=[],j=i!=="box"&&a.some(P=>!!P.boxId);if(j){let P=new Map;for(let D of a){let V=D.boxId?`box:${D.boxId}`:"unboxed",F=P.get(V);if(F)F.count++;else{let q={key:V,idAttr:`tk-pres-sec-${O.length}`,title:D.boxId?D.boxTitle||"Box":"Unboxed",color:D.boxColor,count:1};P.set(V,q),O.push(q)}}}let Y=O.filter(P=>P.key.startsWith("box:"));if(Y.length>=2){let P=l("nav",{class:"tk-pres-toc","aria-label":"Table of contents"},l("span",{class:"tk-pres-toc-label",text:"Contents"}));for(let D of O){let V=D.color?l("span",{class:"tk-pres-box-dot",style:D.color!=="paper"&&Me.has(D.color)?`background:var(--wash-${D.color}-border)`:""}):null,F=l("button",{type:"button",class:"tk-pres-toc-btn"},V,l("span",{text:D.title}),l("span",{class:"tk-pres-toc-count",text:String(D.count)}));F.addEventListener("click",()=>{x.querySelector(`#${D.idAttr}`)?.scrollIntoView({behavior:"smooth",block:"start"})}),P.append(F)}R.append(P)}let xe=new Map(O.map(P=>[P.key,P])),ae=null,ye=null;a.forEach((P,D)=>{let V=!1;if(j){let de=P.boxId?`box:${P.boxId}`:"unboxed";if(de!==ae){ae=de,V=!0;let Q=xe.get(de);if(Q&&(P.boxId||Y.length>0)){let An=Q.color&&Q.color!=="paper"&&Me.has(Q.color)?l("span",{class:"tk-pres-box-dot",style:`background:var(--wash-${Q.color}-border);width:9px;height:9px`}):null;R.append(l("div",{class:"tk-pres-sec-head",id:Q.idAttr},An,l("h2",{class:"tk-pres-sec-title",text:Q.title}),l("span",{class:"tk-pres-sec-count",text:`${Q.count} ${Q.count===1?"Tink":"Tinks"}`})))}}}if(D>0&&P.prevWire&&!V){let de=P.prevWire.label||(P.prevWire.kind!=="flow"&&P.prevWire.kind!=="context"?P.prevWire.kind:"");R.append(l("div",{class:"tk-pres-flow-conn"},l("span",{text:de?`\u2193 ${de}`:"\u2193"})))}let F=P.card.color&&P.card.color!=="paper"&&Me.has(P.card.color)?P.card.color:"paper",q=l("div",{class:"tk-pres-brief-item-bar"});P.kindPill&&q.append(l("span",{class:`kind-pill kind-${P.kind}`,text:P.kindPill})),i==="chain"&&P.isStartCard&&a.length>1&&q.append(l("span",{class:"tk-pres-focal-pill",text:"Selected Tink"}));let le=l("button",{type:"button",class:"tk-pres-brief-jump",title:"Open this Tink in Deck slide view",text:`Slide ${D+1} \u2197`});le.addEventListener("click",()=>{u=D,s="deck",U(!1)}),q.append(le);let J=l("article",{class:`tk-pres-brief-item${D===u?" is-active-brief":""}`,"data-wash":F,"data-brief-idx":String(D)},q,E(P));J.addEventListener("click",()=>{u=D}),D===u&&(ye=J),R.append(J)}),S.append(R),w&&ye&&u>0?queueMicrotask(()=>ye.scrollIntoView({block:"center"})):S.scrollTop=0};S.addEventListener("scroll",()=>{if(s!=="brief"||a.length===0)return;let w=S.getBoundingClientRect().top+140,A=S.querySelectorAll(".tk-pres-brief-item"),B=u,R=1/0;A.forEach(O=>{let j=O.getBoundingClientRect(),Y=Math.abs(j.top-w);j.bottom>w-40&&Y<R&&(R=Y,B=Number(O.dataset.briefIdx??0))}),u=B},{passive:!0});let U=w=>{N(),s==="deck"?G():z(w)};y.addEventListener("click",()=>{s!=="deck"&&(s="deck",U(!1))}),k.addEventListener("click",()=>{s!=="brief"&&(s="brief",U(!0))}),C.addEventListener("click",()=>{let w=Tt(e.getDoc(),a,{scope:i,boxId:i==="box"?n:null,startCardId:i==="chain"?r:null});(e.copy??Sn)(w).then(()=>{e.toast?.("Copied Markdown brief");let B=C.querySelector("span");if(B){let R=B.textContent;B.textContent="Copied \u2713",window.setTimeout(()=>B.textContent=R,1400)}},()=>e.toast?.("Could not copy Markdown brief"))}),I.addEventListener("click",()=>{let w=a[u]?.card.id;ne(!1),w&&e.onShowOnCanvas?.(w)}),$.addEventListener("click",()=>ne()),S.addEventListener("click",w=>{let A=w.target;if(!A)return;let B=A.closest(".chat-code-copy");if(B){w.stopPropagation(),(e.copy??Sn)(B.dataset.code||"").then(()=>{B.textContent="Copied",window.setTimeout(()=>B.textContent="Copy code",1400)});return}let R=A.closest("a[data-open-url]");if(R&&R.dataset.openUrl&&e.onOpenLink){w.preventDefault(),w.stopPropagation(),e.onOpenLink(R.dataset.openUrl);return}let O=A.closest("img.fw-media-img");if(O&&e.onOpenLightbox){let j=O.dataset.ps||O.currentSrc||O.getAttribute("src")||"";j&&(w.stopPropagation(),e.onOpenLightbox(j,O.alt||""))}});let Z=null;S.addEventListener("touchstart",w=>{if(s!=="deck"||w.touches.length!==1){Z=null;return}let B=w.target?.closest(".fw-table-scroll, .chat-table-wrap, pre, .fw-code-pre, .fw-math-block"),R=!!(B&&B.scrollWidth>B.clientWidth+2),O=w.touches[0];Z={x:O.clientX,y:O.clientY,t:Date.now(),ignore:R}},{passive:!0}),S.addEventListener("touchend",w=>{if(!Z||Z.ignore||s!=="deck"||w.changedTouches.length===0){Z=null;return}let A=w.changedTouches[0],B=A.clientX-Z.x,R=A.clientY-Z.y,O=Date.now()-Z.t;Z=null,O<750&&Math.abs(B)>=48&&Math.abs(B)>Math.abs(R)*1.3&&(B<0?H(u+1):H(u-1))},{passive:!0});let Mt=w=>{if(w.key==="Escape"){w.preventDefault(),w.stopPropagation(),ne();return}let A=w.target;if(A instanceof HTMLElement&&(A.tagName==="INPUT"||A.tagName==="TEXTAREA"||A.tagName==="SELECT"||A.isContentEditable)){w.stopPropagation();return}let R=!w.metaKey&&!w.ctrlKey&&!w.altKey;if(R&&!w.shiftKey&&w.key.toLowerCase()==="b"){w.preventDefault(),w.stopPropagation(),s=s==="deck"?"brief":"deck",U(s==="brief");return}if(s==="deck"&&R){if(w.key==="ArrowRight"||w.key==="ArrowDown"){w.preventDefault(),w.stopPropagation(),H(u+1);return}if(w.key==="ArrowLeft"||w.key==="ArrowUp"){w.preventDefault(),w.stopPropagation(),H(u-1);return}if(w.key===" "||w.code==="Space"){if(A?.tagName==="BUTTON"&&!A.classList.contains("tk-pres-nav-btn")){w.stopPropagation();return}w.preventDefault(),w.stopPropagation(),H(w.shiftKey?u-1:u+1);return}if(w.key==="Home"){w.preventDefault(),w.stopPropagation(),H(0);return}if(w.key==="End"){w.preventDefault(),w.stopPropagation(),H(a.length-1);return}}R&&w.key.length===1&&w.stopPropagation()},Bt=!1;function ne(w=!0){Bt||(Bt=!0,window.removeEventListener("keydown",Mt,!0),je===Nt&&(je=null),x.remove(),w&&t?.focus?.(),e.onClose?.())}let Nt=()=>ne(!1);return je=Nt,window.addEventListener("keydown",Mt,!0),document.body.append(x),U(!1),x.focus({preventScroll:!0}),{close:()=>ne(!0)}}var Zo=`dialog.fw-dialog.shortcuts{width:min(780px,calc(100vw - 24px));max-width:none;max-height:calc(100vh - 32px);margin:16px auto auto;overflow:auto;padding:18px 22px}
.keys-top{display:grid;grid-template-columns:1fr 1fr;column-gap:28px;padding:8px 14px;margin:10px 0 14px;border-radius:12px;background:var(--chrome-hover)}
.keys-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 24px}
.keys-g h3{grid-column:1/-1;margin:6px 0 4px;font:500 11px var(--font-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.keys-r{display:flex;align-items:center;gap:10px;min-height:28px;font:500 12.5px var(--font-mono);color:var(--ink-soft)}
.keys-top .keys-r{min-height:38px;font-size:14px;color:var(--ink)}
.keys-r kbd{margin-left:auto;white-space:nowrap;font:500 11px var(--font-mono);color:var(--text-secondary);border:1px solid var(--border-subtle);border-radius:5px;padding:1px 6px}
.menu-note{font:500 12px var(--font-mono);color:var(--text-muted)}
.menu-backdrop{display:flex;flex-direction:column;gap:6px;padding:6px 10px 8px}
.backdrop-swatches{display:grid;grid-template-columns:repeat(7,22px);gap:6px}
.backdrop-swatch{width:22px;height:22px;padding:0;border-radius:50%;border:1px solid var(--border-strong);cursor:pointer;background:var(--bg-canvas)}
.backdrop-swatch.is-default{background:var(--field-bg)}
.backdrop-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.backdrop-actions .menu-seg{padding:0}
.fw-anote-picker-status{font-size:11.5px;color:var(--text-muted)}
/* local app only */
.fw-anote-picker-list{max-height:190px;overflow-y:auto;border:1px solid var(--border-subtle);border-radius:8px;background:var(--bg-surface);display:flex;flex-direction:column}
.fw-anote-picker-row{display:flex;align-items:center;gap:8px;padding:6px 9px;border-bottom:1px solid var(--border-subtle)}
.fw-anote-picker-row:last-child{border-bottom:0}
.fw-anote-picker-title{flex:1;min-width:0;font-size:12.5px;font-weight:600;color:var(--text-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fw-anote-picker-date{font-family:var(--font-mono);font-size:10.5px;color:var(--text-muted);flex-shrink:0}
/* end local app only */
.fw-anote-paste-area{font-family:var(--font-mono);font-size:12px;line-height:1.45;resize:vertical}`,At=()=>document.getElementById("rare-css")||document.head.append(l("style",{id:"rare-css",text:Zo}));function Yo(e,t){if(document.querySelector("dialog.shortcuts"))return;At();let o=(s,a)=>l("div",{class:"keys-r"},l("span",{text:s}),l("kbd",{text:a})),n=(s,a,u="keys-g")=>l("div",{class:u},l("h3",{text:s}),...a.map(([g,x])=>o(g,x))),r=l("button",{type:"button",class:"btn",text:"Done"}),i=l("dialog",{class:"fw-dialog shortcuts","aria-labelledby":"keys-t"},l("div",{class:"dialog-head"},l("span",{id:"keys-t",text:"Keyboard shortcuts"}),r),n("A selected Tink",[["Re-tink","R"],["Go deeper","G"],["Wire it to another","W"],["Style","S"],["Copy its link",`${e} C`],["Its menu","Shift F10"],["Edit the selected Tink","Enter"],["Duplicate",`${e} D`]],"keys-g keys-top"),l("div",{class:"keys-cols"},n("Make",[["New Tink","N"],["New Tink there","Double-click"],["Re-tink a Tink here","P"],["New chat","C"],["Draw freehand","D"],["New box","B"],["Blueprints & recipes","Shift B"],["Commands in a Tink","/ on the first line"],["Save the Tink you are editing",`${e} Enter`],["Close without losing the draft","Esc"]]),n("Find and move",[["Search this thought and your others",`${e} K or /`],["Add a Tink to the selection","Shift click"],["Select an area","Shift drag"],["Connect Tinks","W"],["Fit everything in view","F"],["Pan around","Space + drag"],["Zoom in, out, 100%",`${e} + / ${e} \u2212 / ${e} 0`],["Move a selected drawing, or a Tink being placed","Arrows (Shift: further)"],["Present","Shift P"]]),n("Fix",[["Undo",`${e} Z`],["Redo",e==="\u2318"?"\u2318 Shift Z":"Ctrl Shift Z or Ctrl Y"],["Delete the selection","Delete"],["Lock or unlock the selected Tink","L"],["Tidy spacing","Shift T"],["Lay everything out again","Shift Alt T"],["A selected wire, pressed again: its settings","Click"],["Reverse the selected wire","R"],[t?"The menu, or leave a terminal":"Leave a terminal",`${e} .`],["These shortcuts","?"]])));r.addEventListener("click",()=>i.close()),i.addEventListener("click",s=>s.target===i&&i.close()),i.addEventListener("close",()=>i.remove()),document.body.append(i),i.showModal(),r.focus()}function ft(e,t){At();let o=e.now(),n=o?.color??"",r=!!o?.assetId,i=l("div",{class:"menu-backdrop",role:"group","aria-label":"Background of this thought"}),s=l("div",{class:"backdrop-swatches"}),a=d=>s.querySelectorAll(".backdrop-swatch").forEach(c=>c.setAttribute("aria-pressed",String(c===d))),u=l("button",{type:"button",class:"backdrop-swatch is-default",title:"Default","aria-label":"Default backdrop","aria-pressed":String(!n&&!r)});u.addEventListener("click",()=>{e.set(null),a(u),f()}),s.append(u);for(let d of e.list){let c=l("button",{type:"button",class:"backdrop-swatch",title:d.label,"aria-label":`${d.label} backdrop`,"aria-pressed":String(!r&&n===d.color)});c.style.background=d.color,c.addEventListener("click",()=>{e.set(d.color),a(c),f()}),s.append(c)}let g=l("input",{type:"color",class:"backdrop-custom",title:"Any solid colour","aria-label":"Any solid colour",value:n||"#ebe6da"});g.addEventListener("input",()=>{e.set(g.value),a(g),f()}),s.append(g);let x=l("div",{class:"backdrop-actions"}),f=()=>{x.replaceChildren();let d=e.now(),c=l("button",{type:"button",class:"seg-btn",text:d?.assetId?"Change image\u2026":"Upload image\u2026"});if(c.addEventListener("click",()=>e.pick(t)),x.append(c),d?.assetId){let b=l("button",{type:"button",class:"seg-btn",text:"Clear image"});b.addEventListener("click",()=>{e.set(null),a(u),f()}),x.append(b);let m=l("div",{class:"menu-seg",role:"group","aria-label":"Show the picture"});for(let[p,y]of[["cover","Fill"],["contain","Fit"],["framed","Framed"],["tiled","Tiled"]]){let k=l("button",{type:"button",class:"seg-btn",text:y,"aria-pressed":String((d.fit??"cover")===p)});k.addEventListener("click",()=>{e.set({color:d.color,assetId:d.assetId,fit:p}),f()}),m.append(k)}x.append(m),e.still(d.assetId)&&x.append(l("p",{class:"menu-note",text:"Animated backgrounds stay still while your device asks for less motion."}))}};return f(),i.append(s,x),i}async function Jo(e,t,o){try{let r=(await e.call({action:"get_apple_note",query:o}))?.note??null;if(!r)return;let i={title:r.title,folder:r.folder,modifiedAt:r.modifiedAt,noteId:r.id},s=Qe(i,r.markdown);await e.put({id:t,text:s,meta:{appleNote:i}}),e.toast(`Imported Apple Note "${r.title}"`)}catch{}}async function Tn(e,t,o,n){let r={title:t.title||"Apple Note",...t.folder?{folder:t.folder}:{},...t.modifiedAt?{modifiedAt:t.modifiedAt}:{},...t.id?{noteId:t.id}:{}},i=Qe(r,t.markdown),s=n??e.spot(340,220);await e.put(o?{id:o,text:i,meta:{appleNote:r}}:{text:i,x:s.x,y:s.y,w:340,h:200,color:"paper",meta:{appleNote:r}})}function Qo(e,t=null,o){e.away(),At(),document.getElementById("apple-notes-dialog")?.remove();let n=document.createElement("dialog");n.id="apple-notes-dialog",n.className="fw-dialog",n.setAttribute("aria-label","Add Apple Notes");let r=new Set,i=null,s=l("button",{type:"button",class:"btn","aria-label":"Close Apple Notes dialog",text:"\u2715"});s.addEventListener("click",()=>n.close());let a=l("div",{class:"dialog-head"},l("span",{text:"\u{1F4DD} Add Apple Notes"}),s),u=l("input",{type:"search",class:"dialog-input",placeholder:"Search your macOS Apple Notes by title\u2026","aria-label":"Search Apple Notes"}),g=l("div",{class:"fw-anote-picker-status",text:"Loading your Apple Notes\u2026"}),x=l("div",{class:"fw-anote-picker-list"}),f=l("button",{type:"button",class:"btn primary hidden",text:"Import selected"}),d=()=>{r.size>0?(f.classList.remove("hidden"),f.textContent=`Import ${r.size} selected note${r.size===1?"":"s"}`):f.classList.add("hidden")},c=async(v,h,C=0)=>{let $=(await e.call({action:"get_apple_note",query:v}))?.note??null;if(!$)return e.toast("Could not read that Apple Note"),!1;let T=o??e.spot(340,220),M=C===0?T:{x:T.x+C%3*364,y:T.y+Math.floor(C/3)*250};return await Tn(e,$,C===0?h:null,M),!0};f.addEventListener("click",()=>{let v=[...r];v.length!==0&&(f.disabled=!0,f.textContent="Importing\u2026",(async()=>{let h=0;for(let C=0;C<v.length;C++)await c(v[C],C===0?t:null,C)&&h++;n.close(),h>0&&e.toast(`Added ${h} Apple Note${h===1?"":"s"} here`)})())});let b=async v=>{if(!e.local){g.textContent="Paste copied Apple Notes content or a shared icloud.com/notes link below (run `npx -y https://tinking.app/tinking.tgz web` on Mac to browse Apple Notes directly).",x.classList.add("hidden"),u.classList.add("hidden");return}g.textContent=v?`Searching Apple Notes for "${v}"\u2026`:"Reading Apple Notes\u2026";try{let h=await e.call({action:"list_apple_notes",query:v,limit:40}),C=!!h?.supported,I=Array.isArray(h?.notes)?h.notes:[],$=typeof h?.error=="string"?h.error:"";if(x.replaceChildren(),!C){g.textContent=$||"Paste copied Apple Notes text or an iCloud Note link below.",x.classList.add("hidden"),u.classList.add("hidden");return}if($){g.textContent=$,x.classList.add("hidden");return}x.classList.remove("hidden"),g.textContent=I.length===0?v?`No Apple Notes matched "${v}".`:"No notes found in Apple Notes.":`${I.length} recent Apple Note${I.length===1?"":"s"} \u2014 click + Add or select several`;for(let T of I){let M=document.createElement("input");M.type="checkbox",M.checked=r.has(T.id),M.addEventListener("change",()=>{M.checked?r.add(T.id):r.delete(T.id),d()});let S=T.modifiedAt?new Date(T.modifiedAt).toLocaleDateString(void 0,{month:"short",day:"numeric"}):"",E=l("button",{type:"button",class:"mini-btn",text:"+ Add"});E.addEventListener("click",()=>{E.disabled=!0,E.textContent="Adding\u2026",c(T.id,t,0).then(N=>{N?(n.close(),e.toast(`Added "${T.title}" from Apple Notes`)):(E.disabled=!1,E.textContent="+ Add")})});let L=l("div",{class:"fw-anote-picker-row"},M,l("span",{class:"fw-anote-picker-title",title:T.title,text:T.title}),l("span",{class:"fw-anote-picker-date",text:S}),E);x.appendChild(L)}}catch(h){g.textContent=`Could not query Apple Notes (${e.err(h)}). Paste below instead.`,x.classList.add("hidden")}};u.addEventListener("input",()=>{i!==null&&window.clearTimeout(i),i=window.setTimeout(()=>void b(u.value.trim()),160)});let m=l("input",{type:"text",class:"dialog-input",placeholder:"Note title (optional)","aria-label":"Apple Note title"}),p=l("textarea",{class:"dialog-input fw-anote-paste-area",rows:"5",placeholder:"Apple Note text or icloud.com/notes link","aria-label":"Paste Apple Note content or iCloud Note link"});p.addEventListener("paste",v=>{let h=v.clipboardData?.getData("text/html")||"",C=(v.clipboardData?.getData("text/plain")||"").trim();if(!(!h||et(C))&&(/<(?:h[1-6]|ul|ol|li|table|b|strong|i|em|input)\b/i.test(h)||/[☑☐✓]/.test(C))){v.preventDefault();let I=Ut(h,m.value.trim()||"");!m.value.trim()&&I.title&&I.title!=="Apple Note"&&(m.value=I.title),p.value=I.markdown||C}});let y=l("button",{type:"button",class:"btn primary",text:"Add Apple Note Tink"});y.addEventListener("click",()=>{let v=p.value.trim(),h=m.value.trim();if(!v&&!h){p.focus();return}let C=e.url(v.split(/\s+/)[0]||""),I=v.split(/\r?\n/).length===1?et(C):null;if(I){let M=o??e.spot(340,200);e.put(t?{id:t,text:I.url}:{text:I.url,x:M.x,y:M.y,w:340,h:180,color:"paper"}).then(S=>S&&e.unfurl(I.url,S)),n.close(),e.toast("Added shared iCloud Apple Note");return}let $=h,T=v;if(!$){let M=v.split(/\r?\n/);$=(M[0]||"Apple Note").replace(/^#+\s*/,"").replace(/^\*\*|\*\*$/g,"").trim().slice(0,90)||"Apple Note",T=M.slice(1).join(`
`).trim()}Tn(e,{title:$,markdown:T,folder:"Notes"},t,o).then(()=>{n.close(),e.toast(`Added Apple Note "${$}"`)})});let k=l("div",{class:"dialog-body"},l("div",{class:"dialog-section"},l("div",{style:"display:flex;align-items:center;justify-content:space-between;gap:8px"},l("span",{class:"dialog-label",text:"From macOS Apple Notes"}),f),ee(u),g,x),l("div",{class:"dialog-section"},l("span",{class:"dialog-label",text:"Or paste from Apple Notes / iCloud Note link"}),m,p,l("div",{style:"display:flex;justify-content:flex-end;gap:8px"},y)));n.append(a,k),n.addEventListener("close",()=>n.remove()),document.body.appendChild(n),n.showModal(),b("")}function er(){return new Promise(e=>{if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder>"u"){e(null);return}let t=!1,o=T=>{t||(t=!0,x(),g!==null&&window.clearInterval(g),a&&URL.revokeObjectURL(a),f.open&&f.close(),f.remove(),e(T))},n=null,r=null,i=[],s=null,a="",u=0,g=null,x=()=>{if(n){for(let T of n.getTracks())T.stop();n=null}},f=l("dialog",{class:"fw-dialog","aria-label":"Record a video"}),d=l("button",{class:"btn",type:"button","aria-label":"Close video recorder",text:"\u2715"}),c=l("div",{class:"dialog-head"},l("span",{text:"Record a video"}),d),b=l("video",{playsinline:"",autoplay:"",muted:"",style:"width:100%;max-height:320px;border-radius:10px;background:#111;object-fit:cover;display:block"}),m=l("span",{style:"font-size:12px;color:var(--text-muted);font-variant-numeric:tabular-nums",text:"Starting camera\u2026"}),p=l("button",{class:"btn primary",type:"button",text:"Record"}),y=l("button",{class:"btn hidden",type:"button",text:"Redo"}),k=l("button",{class:"btn primary hidden",type:"button",text:"Keep"});p.disabled=!0;let v=l("div",{class:"dialog-row",style:"justify-content:space-between;align-items:center"},m,l("div",{style:"display:flex;gap:6px"},y,p,k)),h=l("div",{class:"dialog-body"},b,v);f.append(c,h);let C=T=>`${Math.floor(T/60)}:${String(Math.floor(T%60)).padStart(2,"0")}`,I=async()=>{s=null,a&&(URL.revokeObjectURL(a),a=""),b.controls=!1,b.muted=!0,b.src="",y.classList.add("hidden"),k.classList.add("hidden"),p.classList.remove("hidden"),p.textContent="Record",p.disabled=!0,m.textContent="Starting camera\u2026";try{try{n=await navigator.mediaDevices.getUserMedia({video:{facingMode:"user"},audio:!0})}catch{n=await navigator.mediaDevices.getUserMedia({video:!0})}b.srcObject=n,b.play().catch(()=>{}),p.disabled=!1,m.textContent="Ready"}catch(T){let M=/^(NotAllowed|Security)/.test(T?.name||"");m.textContent=M?"Tinking may not use the camera.":"Could not open the camera."}},$=()=>{if(!n)return;let M=["video/mp4","video/webm;codecs=vp9,opus","video/webm;codecs=vp8,opus","video/webm"].find(S=>MediaRecorder.isTypeSupported(S))||"";i=[],r=M?new MediaRecorder(n,{mimeType:M}):new MediaRecorder(n),r.addEventListener("dataavailable",S=>{S.data&&S.data.size>0&&i.push(S.data)}),r.addEventListener("stop",()=>{g!==null&&(window.clearInterval(g),g=null);let E=(r?.mimeType||M||"video/webm").split(";")[0].trim(),L=E.includes("mp4")?"mp4":"webm",N=new Blob(i,{type:E}),W=new Date().toTimeString().slice(0,8).replace(/:/g,"-");s=new File([N],`video-${W}.${L}`,{type:E}),x(),b.srcObject=null,a=URL.createObjectURL(N),b.src=a,b.muted=!1,b.controls=!0,p.classList.add("hidden"),y.classList.remove("hidden"),k.classList.remove("hidden"),m.textContent=`Recorded (${C((performance.now()-u)/1e3)})`,k.focus()},{once:!0}),r.start(250),u=performance.now(),p.textContent="Stop",m.textContent="\u25CF 0:00",g=window.setInterval(()=>{m.textContent=`\u25CF ${C((performance.now()-u)/1e3)}`},250)};p.addEventListener("click",()=>{r&&r.state==="recording"?(p.disabled=!0,r.stop()):$()}),y.addEventListener("click",()=>void I()),k.addEventListener("click",()=>o(s)),d.addEventListener("click",()=>o(null)),f.addEventListener("close",()=>o(null)),document.body.appendChild(f),f.showModal(),I()})}return _n(tr);})();

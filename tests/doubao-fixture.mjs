// Executed only by the isolated acceptance run, never by the production service.
import { chromium } from "playwright-core";
import { basename } from "node:path";
import { appendFileSync, readFileSync } from "node:fs";
const launch = chromium.launchPersistentContext.bind(chromium);
chromium.launchPersistentContext = async (dir, opts) => {
  const ctx = await launch(dir, { ...opts, headless: true });
  const id = basename(dir);
  await ctx.route("**/*", (route) => {
    const url = route.request().url();
    if (url !== "https://www.doubao.com/chat/") return route.abort();
    return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: `<!DOCTYPE html><meta charset="utf-8"><div data-testid="chat_input">
   <div data-testid="chat_input_input"><div contenteditable="true"></div></div>
   <button data-testid="skill_bar_button_3">图片生成</button>
   <button data-testid="chat_input_send_button">发送</button><button id="makeVideo">视频生成</button><input type="file" accept="image/*" multiple></div>
<button id="clock" hidden>自动 · 10s</button><div id="settings" hidden><input type="range" role="slider" min="0" max="11" value="6" aria-valuemin="0" aria-valuemax="11" aria-valuenow="6" id="lengthSelector"><button id="wide">16:9</button></div>
   <button data-testid="sidebar_footer_setting_entry">设置</button>
   <button data-testid="chat_header_auto_tts_button" aria-label="开启自动播报"></button>
   <dialog data-testid="settings_modal">
    <button data-testid="settings-category-general">通用</button>
    <div class="setting-block-item__row"><span id="chooseVoice">声音选择</span><span id="activeVoice"></span></div>
    <div id="voiceOptions" hidden></div>
    <button id="okay" hidden>确定</button><button id="exitSettings" data-testid="setting-modal-close">关闭</button>
   </dialog>
   <script>
   const dialog=document.querySelector('dialog')
   let voice=Number(localStorage.mockVoice||0)
   const speakers=[["温柔桃子","女","青年","温柔"],["磁性俊宇（升级版）","男","青年","帅气"],["温柔桃子（经典版）","女","青年","温柔"]]
   function render(){
     voiceOptions.innerHTML=speakers.map(([name,...tags],i)=>'<div class="speaker-item-row" data-n="'+i+'"><div class="speaker-name-text">'+name+'</div><div class="speaker-tags-group">'+tags.join('<br>')+'</div>'+(voice===i?'<i class="selected-icon-current">✓</i>':'')+'</div>').join('')
   }
   document.querySelector('[data-testid="sidebar_footer_setting_entry"]').onclick=()=>{dialog.showModal();activeVoice.textContent=speakers[voice][0]}
   chooseVoice.onclick=()=>{render();voiceOptions.hidden=okay.hidden=false}
   voiceOptions.onclick=e=>{voice=Number(e.target.closest('[data-n]').dataset.n);render();voiceOptions.querySelectorAll('i').forEach(el=>el.remove())}
   okay.onclick=()=>{voiceOptions.hidden=okay.hidden=true;activeVoice.textContent=speakers[voice][0];localStorage.mockVoice=voice}
   exitSettings.onclick=()=>dialog.close()

   const id=localStorage.testAccount ||= "${id}"
   const [skill,send]=document.querySelectorAll('button')
let picked=false
 document.querySelector("#makeVideo").onclick=()=>{picked="video";clock.hidden=false}
 clock.onclick=()=>settings.hidden=false
 lengthSelector.oninput=()=>lengthSelector.setAttribute("aria-valuenow",lengthSelector.value)
 wide.onclick=()=>{clock.textContent="16:9 · "+(4+Number(lengthSelector.value))+"s";settings.hidden=true}
 const input=document.querySelector('input')
 input.onchange=()=>{for(const f of input.files){const img=new Image();img.src=URL.createObjectURL(f);img.width=128;input.parentNode.appendChild(img)}}
   skill.onclick=()=>picked=true
   send.onclick=async()=>{
     const text=document.querySelector('[contenteditable]').innerText

     document.querySelector('[contenteditable]').textContent=''
     await eventLog({id,text,phase:"start",video:picked==="video",attached:input.files.length})
     if(text.includes("模拟失败")){const e=document.createElement("p");e.textContent="生成失败";document.body.appendChild(e);return}
if(text.startsWith("请只逐字回复以下台词原文")){
 const line=text.split("\\n\\n").slice(1).join("\\n\\n")
 const reply=document.createElement("div");reply.dataset.testid="receive_message"
 reply.innerHTML='<div data-testid="message_content"></div><button aria-label="朗读">朗读</button>'
 reply.firstChild.innerText=line.includes("错词")?"错误回复":line
 document.body.appendChild(reply)
 reply.lastChild.onclick=async()=>{
  await eventLog({id,phase:"read",line,voice:speakers[voice][0]})
  const ctx=new AudioContext()
  await ctx.resume()
  const tone=ctx.createOscillator()
  tone.frequency.value=330+voice*100
  tone.connect(ctx.destination);tone.start();tone.stop(ctx.currentTime+.65)
  tone.onended=()=>eventLog({id,phase:"end",line})
 }
 return
}
if(!picked){
 const user=document.createElement("div");user.dataset.testid="message_content";user.innerText=text;document.body.appendChild(user)
 const reply=document.createElement("div");reply.dataset.testid="receive_message";reply.innerHTML='<div data-testid="message_content">正在生成…</div>';document.body.appendChild(reply)
 const stop=document.createElement("button");stop.innerText="停止生成";document.body.appendChild(stop)
 setTimeout(async()=>{
 reply.firstChild.innerText=text.includes("短剧导演")?JSON.stringify({shots:[{title:"灯塔",description:"镜头掠过水面",duration:4,kind:"远景",dialogue:""},{title:"船票",description:"车票背后浮现字迹",duration:3,kind:"特写",dialogue:"我回来了"}]}):text.includes("美术指导")?"海雾笼罩的站台，日光穿过了栏杆。":"让汽笛声先于列车入画。"
 stop.remove()
 await eventLog({id,text,phase:"end"})
 },1200)
 return
 }
 setTimeout(async()=>{
if(picked==="video"){
 if(text.includes("固定机位一镜到底")){
  const gate=document.createElement("div"); gate.textContent="拖拽到这里";document.body.appendChild(gate)
  await new Promise(resolve=>setTimeout(resolve,5200));gate.remove()
 }
 const v=document.createElement("video");v.width=320;v.height=180;v.controls=true
 v.src=URL.createObjectURL(new Blob([Uint8Array.from(atob(await testMovie(text)),c=>c.charCodeAt(0))],{type:"video/mp4"}))
 document.body.appendChild(v)
 await eventLog({id,text,phase:"end"})
 return
 }
 const canvas=document.createElement("canvas")
       canvas.width=500;canvas.height=320
       const c=canvas.getContext("2d")
       c.fillStyle=text.includes("海岸初晨")?"red":text.includes("海风的信")?"blue":"green"
       c.fillRect(0,0,500,320)
       const image=new Image();image.src=canvas.toDataURL()
       document.body.appendChild(image)
       await eventLog({id,text,phase:"end"})
     },text.includes("海岸初晨")?3100:340)
   }
   </script>`,
    });
  });
  await ctx.exposeFunction("testMovie", (text) => {
    if (process.env.FF_TEST_DIALOGUE && text.includes("固定机位一镜到底"))
      return readFileSync(process.env.FF_TEST_DIALOGUE).toString("base64");
    const clip = /^预览测试 [023]$/.test(text)
      ? "./preview-" + text.at(-1) + ".mp4"
      : "./clip.mp4";
    return readFileSync(new URL(clip, import.meta.url)).toString("base64");
  });
  await ctx.exposeFunction("eventLog", (record) =>
    appendFileSync(
      "events.jsonl",
      JSON.stringify({ ...record, at: Date.now() }) + "\n",
    ),
  );
  return ctx;
};

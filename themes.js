"use strict";
/* =====================================================================
   Color themes, each with a Light and a Dark version.
   Every theme is designed in one "native" mode; the other mode is derived
   from it (same hues, re-balanced for a white or near-black background,
   with every text color pushed until it reads at 4.5:1 or better).
   Pride ships hand-tuned versions of both.
   ===================================================================== */
const TBG_THEME_ORDER=['midnight','grove','ember','arcane','frost','parchment','abyss','bloodmoon','synthwave','obsidian','moss','sakura','skylight','pride','waxseal','treasure'];
const PRIDE_STRIPE='linear-gradient(90deg,#ffffff 0 9.09%,#f5a9b8 9.09% 18.18%,#5bcefa 18.18% 27.27%,#613915 27.27% 36.36%,#000000 36.36% 45.45%,#e40303 45.45% 54.54%,#ff8c00 54.54% 63.63%,#ffed00 63.63% 72.72%,#008026 72.72% 81.81%,#24408e 81.81% 90.9%,#732982 90.9% 100%)';
const TBG_THEMES={
  midnight:{name:'Midnight',native:'dark',panel:'18,20,34',bg:'#14162a',text:'#e8ebff',muted:'#9aa0c7',border:'rgba(255,255,255,.09)',panel2:'rgba(255,255,255,.06)',menu:'#1a1c2e',accent:'#6c8cff',accent2:'#4ade80',where:'#fbbf24',steps:'#60a5fa',refs:'#c084fc'},
  grove:{name:'Grove',native:'dark',panel:'14,28,22',bg:'#10201a',text:'#e4f3e6',muted:'#93b59c',border:'rgba(190,255,200,.10)',panel2:'rgba(190,255,200,.06)',menu:'#16291f',accent:'#5fbf54',accent2:'#a3e635',where:'#facc15',steps:'#38bdf8',refs:'#e879f9'},
  ember:{name:'Ember',native:'dark',panel:'30,20,16',bg:'#22160f',text:'#fbeee4',muted:'#c7a693',border:'rgba(255,200,160,.10)',panel2:'rgba(255,200,160,.06)',menu:'#2b1c14',accent:'#f59e0b',accent2:'#84cc16',where:'#fde047',steps:'#5eead4',refs:'#f9a8d4'},
  arcane:{name:'Arcane',native:'dark',panel:'26,16,40',bg:'#1d1230',text:'#efe7ff',muted:'#a99cc9',border:'rgba(220,200,255,.10)',panel2:'rgba(220,200,255,.06)',menu:'#241739',accent:'#a78bfa',accent2:'#34d399',where:'#fbbf24',steps:'#67e8f9',refs:'#f472b6'},
  frost:{name:'Frost',native:'light',panel:'238,243,250',bg:'#eef3fa',text:'#1b2433',muted:'#5d6a80',border:'rgba(20,40,80,.14)',panel2:'rgba(20,40,80,.05)',inset:'rgba(20,40,80,.06)',menu:'#ffffff',accent:'#2563eb',accent2:'#16a34a',where:'#b45309',steps:'#2563eb',refs:'#7c3aed'},
  parchment:{name:'Parchment',native:'light',panel:'242,233,212',bg:'#f2e9d4',text:'#3a2e1f',muted:'#7a6850',border:'rgba(90,60,20,.18)',panel2:'rgba(90,60,20,.06)',inset:'rgba(90,60,20,.07)',menu:'#fbf5e6',accent:'#8b5a2b',accent2:'#4d7c0f',where:'#b45309',steps:'#1f6f8b',refs:'#7e3f98'},
  abyss:{name:'Abyss',native:'dark',panel:'8,24,32',bg:'#0b2a30',text:'#e0f7fa',muted:'#8fb8c0',border:'rgba(150,230,240,.12)',panel2:'rgba(150,230,240,.06)',menu:'#0f2a33',accent:'#22d3ee',accent2:'#a3e635',where:'#fbbf24',steps:'#a3e635',refs:'#f0abfc'},
  bloodmoon:{name:'Blood Moon',native:'dark',panel:'28,10,14',bg:'#1c0a0e',text:'#fde8ea',muted:'#c99aa2',border:'rgba(255,170,180,.12)',panel2:'rgba(255,170,180,.06)',menu:'#2a1015',accent:'#f43f5e',accent2:'#4ade80',where:'#fbbf24',steps:'#60a5fa',refs:'#c084fc'},
  synthwave:{name:'Synthwave',native:'dark',panel:'22,12,42',bg:'#160c2a',text:'#f5e9ff',muted:'#b39bd6',border:'rgba(255,120,230,.18)',panel2:'rgba(255,120,230,.07)',menu:'#22143d',accent:'#ff4fd8',accent2:'#3be8ff',where:'#ffd166',steps:'#3be8ff',refs:'#ff8fab'},
  obsidian:{name:'Obsidian',native:'dark',panel:'0,0,0',bg:'#000000',text:'#f2f2f2',muted:'#9a9a9a',border:'rgba(229,184,92,.22)',panel2:'rgba(255,255,255,.05)',menu:'#141414',accent:'#e5b85c',accent2:'#4ade80',where:'#f59e0b',steps:'#5ab0ff',refs:'#c9a0ff'},
  moss:{name:'Moss & Stone',native:'dark',panel:'34,38,34',bg:'#222622',text:'#e9ede4',muted:'#a7ae9f',border:'rgba(220,230,210,.12)',panel2:'rgba(220,230,210,.06)',menu:'#2b302b',accent:'#a3b18a',accent2:'#8ecae6',where:'#e9c46a',steps:'#8ecae6',refs:'#cdb4db'},
  sakura:{name:'Sakura',native:'light',panel:'253,236,241',bg:'#fdecf1',text:'#3b1a28',muted:'#7d4f61',border:'rgba(120,30,70,.16)',panel2:'rgba(120,30,70,.06)',inset:'rgba(120,30,70,.07)',menu:'#ffffff',accent:'#db2777',accent2:'#16a34a',where:'#b45309',steps:'#2563eb',refs:'#7c3aed'},
  skylight:{name:'Skylight',native:'light',panel:'255,255,255',bg:'#ffffff',text:'#12324a',muted:'#4f6b84',border:'rgba(30,110,180,.16)',panel2:'rgba(56,160,235,.08)',inset:'rgba(30,110,180,.06)',menu:'#ffffff',accent:'#5bb4f0',accent2:'#16a34a',where:'#b45309',steps:'#1a6fb0',refs:'#7c3aed'},
  waxseal:{name:'Wax Seal',native:'dark',panel:'33,16,15',bg:'#1e0e0d',text:'#f3e6d0',muted:'#c3a898',border:'rgba(243,230,208,.12)',panel2:'rgba(243,230,208,.06)',menu:'#2c1513',accent:'#d4453a',accent2:'#e0a64b',where:'#e8b04b',steps:'#8fbfd6',refs:'#d7a6e0'},
  treasure:{name:'Treasure Map',native:'light',panel:'236,220,180',bg:'#ecdcb4',text:'#3b2a1a',muted:'#6b5236',border:'rgba(90,60,20,.22)',panel2:'rgba(90,60,20,.07)',inset:'rgba(90,60,20,.08)',menu:'#f6ead0',accent:'#9b2c1f',accent2:'#2f6b4f',where:'#a4501a',steps:'#1f5f7a',refs:'#5b3a7a'},
  pride:{name:'Pride',native:'light',stripe:PRIDE_STRIPE,variants:{
    light:{panel:'255,255,255',bg:'#ffffff',text:'#231a33',muted:'#5f5675',border:'rgba(60,30,90,.14)',panel2:'rgba(60,30,90,.05)',inset:'rgba(60,30,90,.06)',menu:'#ffffff',accent:'#d63a72',accent2:'#7e3fa8',where:'#b85600',steps:'#15803d',refs:'#2a52c9'},
    dark:{panel:'22,19,29',bg:'#16131d',text:'#f7f4ff',muted:'#b3abc6',border:'rgba(255,255,255,.12)',panel2:'rgba(255,255,255,.06)',menu:'#221d2c',accent:'#f5a9b8',accent2:'#b57edc',where:'#ff9d2e',steps:'#4cd964',refs:'#7aa2ff'}}},
};

/* ---------- color math ---------- */
function tbgHexToRgb(h){h=h.replace('#','');if(h.length===3)h=h.split('').map(c=>c+c).join('');const n=parseInt(h,16);return [(n>>16)&255,(n>>8)&255,n&255];}
function tbgRgbToHex(r,g,b){return '#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');}
function tbgRgbToHsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0,s=0;const l=(mx+mn)/2;
  if(mx!==mn){const d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60;}return [h,s*100,l*100];}
function tbgHslToHex(h,s,l){s/=100;l/=100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l),f=n=>l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1)));
  return tbgRgbToHex(f(0)*255,f(8)*255,f(4)*255);}
function tbgLum(hex){return tbgHexToRgb(hex).map(c=>{c/=255;return c<=.03928?c/12.92:Math.pow((c+.055)/1.055,2.4);}).reduce((a,c,i)=>a+c*[.2126,.7152,.0722][i],0);}
function tbgContrast(a,b){const x=tbgLum(a),y=tbgLum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
/* move a color's lightness until it reads against bg at `min` contrast */
function tbgReadable(hex,bg,min){let [h,s,l]=tbgRgbToHsl(...tbgHexToRgb(hex));const up=tbgLum(bg)<.2;let out=hex;
  for(let i=0;i<60&&tbgContrast(out,bg)<min;i++){l+=up?1.5:-1.5;l=Math.max(0,Math.min(100,l));out=tbgHslToHex(h,s,l);}return out;}
function tbgRgba(hex,a){const [r,g,b]=tbgHexToRgb(hex);return `rgba(${r},${g},${b},${a})`;}

/* ---------- build the palette for a theme in a mode ---------- */
function deriveTheme(id,mode){
  const base=TBG_THEMES[id]||TBG_THEMES.midnight;mode=mode==='light'||mode==='dark'?mode:base.native;
  let t;
  if(base.variants&&base.variants[mode])t={...base.variants[mode]};
  else if(mode===base.native)t={...base};
  else{
    const [h,s]=tbgRgbToHsl(...tbgHexToRgb(base.accent));const sat=Math.min(45,Math.max(12,s*.5));
    if(mode==='light'){
      const panel=tbgHslToHex(h,sat,97),text=tbgHslToHex(h,Math.min(45,sat+10),15);
      t={panel:tbgHexToRgb(panel).join(','),bg:panel,text,muted:tbgReadable(tbgHslToHex(h,14,42),panel,4.6),border:tbgRgba(text,.14),panel2:tbgRgba(text,.05),inset:tbgRgba(text,.06),menu:'#ffffff'};
    }else{
      const panel=tbgHslToHex(h,sat,9),text=tbgHslToHex(h,Math.min(40,sat),94);
      t={panel:tbgHexToRgb(panel).join(','),bg:tbgHslToHex(h,sat,11),text,muted:tbgReadable(tbgHslToHex(h,14,66),panel,4.6),border:tbgRgba(text,.11),panel2:tbgRgba(text,.06),menu:tbgHslToHex(h,sat,14)};
    }
    const bgc=t.bg;
    for(const k of ['accent','accent2','where','steps','refs'])t[k]=tbgReadable(base[k],bgc,k==='accent'||k==='accent2'?3.2:4.5);
  }
  const dark=mode==='dark';
  // guarantee readable labels on this background (vivid on dark, solid on light)
  const pbg=tbgRgbToHex(...t.panel.split(',').map(Number));
  t.muted=tbgReadable(t.muted,pbg,4.6);
  for(const k of ['where','steps','refs'])t[k]=tbgReadable(t[k],pbg,dark?6:4.6);
  return {name:base.name,id:TBG_THEMES[id]?id:'midnight',native:base.native,mode,stripe:base.stripe||'',
    inset:dark?'rgba(0,0,0,.25)':'rgba(0,0,0,.05)',danger:dark?'#f87171':'#dc2626',onDanger:dark?'#2a0d0d':'#ffffff',...t};
}
if(typeof module!=='undefined')module.exports={TBG_THEMES,TBG_THEME_ORDER,deriveTheme,tbgContrast};

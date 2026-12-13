// Shared sprites can also appear on the map. Only recolour the small UI copy.
// Preserve per-pixel relative brightness so shaded folds stay legible at 1x.
export function paperPicture(source:HTMLCanvasElement):string {
  const canvas=document.createElement('canvas');
  canvas.width=source.width;
  canvas.height=source.height;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(source,0,0);
  warmPanel(canvas);
  return canvas.toDataURL();
}
const ramp=(a:number[],b:number[],c:number[])=>Array.from({length:256},(_,i)=>{
  const [from,to,t]=i<128?[a,b,i/128]:[b,c,(i-128)/127];
  return from.map((v,k)=>Math.round(v*(1-t)+to[k]*t));
});
const water=ramp([39,24,58],[102,130,219],[242,235,255]);
const fabric=ramp([56,17,42],[213,78,52],[255,227,159]);
export function warmPanel(canvas:HTMLCanvasElement) {
  const ctx=canvas.getContext('2d')!;
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height), ink=pixels.data;
  for(let i=0;i<ink.length;i+=4) {
    const r=ink[i],g=ink[i+1],b=ink[i+2];
    if(!ink[i+3]||g<=r||g-r<(b-r)*.45) continue;
    const l=Math.round((r*2+g*7+b)/10);
    // Blue highlights on water, red-to-apricot on fabric, foliage and markings.
    const color=(b>g*.9&&b>r?water:fabric)[l];
    ink[i]=color[0];ink[i+1]=color[1];ink[i+2]=color[2];
  }
  ctx.putImageData(pixels,0,0);
  return canvas;
}

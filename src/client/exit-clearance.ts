type Rect={left:number;right:number;top:number;bottom:number};
const empty={x:0,y:0};

// Work with the unshifted sign. Reusing the shifted bounds makes a sign
// oscillate on alternate frames as soon as it clears the traveller.
export function clearExit(sign:Rect,person:Rect,room:Rect,alongSide:boolean){
  if(sign.right<=person.left || sign.left>=person.right || sign.top>=person.bottom || sign.bottom<=person.top)return empty;
  const across=[{x:Math.floor(person.left-sign.right),y:0},{x:Math.ceil(person.right-sign.left),y:0}];
  const along=[{x:0,y:Math.floor(person.top-sign.bottom)},{x:0,y:Math.ceil(person.bottom-sign.top)}];
  const fits=({x,y}:typeof empty)=>sign.left+x>=room.left && sign.right+x<=room.right &&
    sign.top+y>=room.top && sign.bottom+y<=room.bottom;
  for(const choices of alongSide?[along,across]:[across,along]){
    const best=choices.filter(fits).sort((a,b)=>Math.abs(a.x+a.y)-Math.abs(b.x+b.y))[0];
    if(best)return best;
  }
  return empty;
}

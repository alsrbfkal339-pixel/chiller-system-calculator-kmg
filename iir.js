// Reference offsets in SI, evaluated on the same engine/grid as the cycle.
// Keep the shared WASM instance and the raw mixture grids unchanged.
export function iir(engine,fluid){
  const raw=(o,a,v,b,w)=>engine.PropsSI(o,a,v,b,w,fluid);
  const p=raw('P','T',273.15,'Q',0);
  const h=raw('H','P',p,'Q',0);
  const s=raw('S','P',p,'H',h);
  if(![p,h,s].every(v=>Number.isFinite(v)&&Math.abs(v)<1e100)||p<=0)
    throw Error(fluid+' IIR 기준 상태를 계산할 수 없습니다.');
  const shift=k=>k==='H'?h-200000:k==='S'?s-1000:0;
  return {
    envelope:engine.rows?.map(([pressure,t])=>[(t[0][0]-shift('H'))/1000,(t.at(-1)[0]-shift('H'))/1000,pressure/1e5]),
    PropsSI(o,a,v,b,w){
      return raw(o,a,v+shift(a),b,w+shift(b))-shift(o);
    }
  };
}

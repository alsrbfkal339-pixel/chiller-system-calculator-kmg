// CoolProp 8.1 HEOS, SI units. Interpolate relative to the local bubble/dew endpoints.
function interpolate(rows,x,key,value,label){
  const i=rows.findIndex(r=>key(r)>=x);
  if(i<0||x<key(rows[0])) throw Error(label+' · 혼합냉매 DB 범위를 벗어났습니다. 운전 조건을 확인하세요.');
  if(!i)return value(rows[0]);
  const a=rows[i-1],b=rows[i],f=(x-key(a))/(key(b)-key(a));
  return value(a)*(1-f)+value(b)*f;
}
export function blend(rows){
  const cache=new Map();
  function states(p){
    if(cache.has(p))return cache.get(p);
    const l=Math.log(p), at=fn=>interpolate(rows,l,r=>Math.log(r[0]),fn,'압력');
    const grid=k=>rows[0][k].map((row,i)=>row.map((_,j)=>at(r=>r[k][i][j])));
    const tie=grid(1);
    const branch=(k,t,sign)=>grid(k).slice(1).map(([h,s],i)=>[h,t+sign*2*(i+1),s]);
    const all=[...branch(2,tie[0][1],-1).reverse(),...tie,...branch(3,tie.at(-1)[1],1)];
    cache.set(p,all);
    return all;
  }
  return {rows,PropsSI(out,a,v,b,w){
    if(out==='P')return Math.exp(interpolate(rows,v,r=>r[1].at(w?-1:0)[1],r=>Math.log(r[0]),w?'증발 이슬점':'응축 기포점'));
    if(b==='Q')return interpolate(rows,Math.log(v),r=>Math.log(r[0]),r=>r[1].at(w?-1:0)[0],'포화압력');
    const idx={H:0,T:1,S:2};
    return interpolate(states(v),w,r=>r[idx[b]],r=>r[idx[out]],{T:'온도',H:'엔탈피',S:'엔트로피'}[b]);
  }};
}

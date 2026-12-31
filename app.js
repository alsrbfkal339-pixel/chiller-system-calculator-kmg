import {iir} from './iir.js';
import {blend} from './blends.js';
import {PIPE_ID_DATA as pipes,VOLUME_PIPE_ID_DATA as vpipes,fluid_options as fluids,refrigerant_options as refs,mixtureVersions} from './data.js?v=3c0c95f-1';
import {properties,pressure,volume,cycle} from './model.js?v=7b14769-1';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], str=id=>$('#'+id).value, chk=id=>$('#'+id).checked;
function val(id) {
  const el = document.getElementById(id);
  const number = el.valueAsNumber;
  if (!Number.isFinite(number)) {
    const label = el.labels?.[0]?.querySelector('span')?.textContent || el.getAttribute('aria-label') || '입력값';
    throw Error(label + ' 항목에 숫자를 입력하세요.');
  }
  return number;
}

// Read first, before appending any row. Invalid margins must never change the list.
function margin(id) {
  const input = document.getElementById(id);
  const sf = input.valueAsNumber;
  const valid = Number.isFinite(sf) && sf >= 1;
  input.setAttribute('aria-invalid', String(!valid));
  document.getElementById(id+'Error').hidden = valid;
  document.getElementById(id==='dpSF' ? 'csvDP' : 'csvVol').disabled = !valid;
  return valid ? sf : null;
}
function validMargin(id) {
  if (margin(id) === null) throw Error('안전율은 1 이상이어야 합니다.');
}
const fmt=(v,n=3)=>Number(v).toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n}), opt=(arr,sel)=>arr.map(x=>`<option ${x===sel?'selected':''}>${x}</option>`).join('');
const field=(id,label,v,step='any',min='',max='')=>`<label class="field"><span>${label}</span><input id="${id}" type="number" value="${v}" step="${step}" ${min!==''?`min="${min}"`:''} ${max!==''?`max="${max}"`:''} required></label>`;
const select=(id,label,arr,sel)=>`<label class="field"><span>${label}</span><select id="${id}">${opt(arr,sel)}</select></label>`;
const card=(num,title,body,extra='')=>`<section class="card ${extra}"><div class="cardhead"><span class="num">${num}</span>${title}</div><div class="body">${body}</div></section>`;
const head=(title,desc)=>`<div class="sectionhead"><div><h2>${title}</h2><p>${desc}</p></div><span class="step">ENGINEERING TOOLS / ${tab==='dp'?'01':tab==='vol'?'02':tab==='ph'?'03':'04'}</span></div><div id="error" role="alert"></div>`;
const detail=(a,b)=>`<div class="detailrow"><span>${a}</span><strong>${b}</strong></div>`;
let tab='dp', dp=[],vol=[],selected=-1,CP=null,cpPromise=null;
function fail(e){$('#error').innerHTML=`<div class="error">${String(e.message||e).replace(/[<>&]/g,'')}</div>`;$('#error').scrollIntoView({block:'nearest',behavior:'smooth'});}
function safe(fn){try{$('#error').innerHTML='';fn();}catch(e){fail(e);}}
function wire(id,event,fn){$('#'+id).addEventListener(event,fn);}
function fluidForm(p){return `<div class="grid">${select(p+'Fluid','유체 종류',fluids,'Water')}${field(p+'Temp','유체 온도 (°C)',20)}</div><label class="check"><input type="checkbox" id="${p}Manual">${p==='d'?'물성치':'밀도'} 수동 입력 · 제조사 데이터 사용</label><div id="${p}ManualFields" class="grid hidden" style="margin-top:18px">${field(p+'Rho','밀도 (kg/m³)',1000,'any',.001)}${p==='d'?field(p+'Nu','동점성계수 (cSt)',1,'any',.0001):''}</div><div id="${p}Props" class="subtle"></div>`;}
function getProps(p){const temperature=val(p+'Temp');if(chk(p+'Manual')){const rho=val(p+'Rho'),nu=p==='d'?val(p+'Nu')*1e-6:1e-6;if(rho<=0||nu<=0||!Number.isFinite(rho)||!Number.isFinite(nu))throw Error('물성치는 0보다 큰 값을 입력하세요.');return {rho,nu};}return properties(str(p+'Fluid'),temperature);}
function bindFluid(p){const change=()=>safe(()=>{$('#'+p+'ManualFields').classList.toggle('hidden',!chk(p+'Manual'));$('#'+p+'Props').textContent='';const {rho,nu}=getProps(p);$('#'+p+'Props').textContent=`적용 물성  ·  밀도 ${fmt(rho,1)} kg/m³${p==='d'?'  /  동점성 '+fmt(nu*1e6,4)+' cSt':''}${chk(p+'Manual')?'  [수동 입력]':'  [원본 근사식]'}`;});[p+'Fluid',p+'Temp',p+'Manual',p+'Rho',...(p==='d'?[p+'Nu']:[])].forEach(id=>wire(id,'change',change));change();}
function pipeForm(p,data,defaultType){return `<div class="grid">${select(p+'Type','배관 종류',Object.keys(data),defaultType)}${select(p+'Size','배관 규격',Object.keys(data[defaultType]),'1/2"')}${field(p+'Diameter','직접 입력 내경 (mm)',25,'any',.001)}${field(p+'Length','배관 길이 (m)',p==='d'?10:1,'any',.001)}</div><label class="check"><input type="checkbox" id="${p}Custom">내경 직접 입력</label><div id="${p}Dimension" class="subtle"></div>`;}
function diameter(p,data){return chk(p+'Custom')?val(p+'Diameter'):data[str(p+'Type')][str(p+'Size')];}
function bindPipe(p,data){const update=()=>{$('#'+p+'Diameter').disabled=!chk(p+'Custom');$('#'+p+'Size').disabled=chk(p+'Custom');$('#'+p+'Dimension').textContent='';if(chk(p+'Custom')&&!Number.isFinite($('#'+p+'Diameter').valueAsNumber))return;$('#'+p+'Dimension').textContent=`적용 내경  ${diameter(p,data)} mm${p==='d'&&str(p+'Type').includes('Flexible')?'  ·  마찰손실 가중치 1.5 적용':''}`;};wire(p+'Type','change',()=>{$('#'+p+'Size').innerHTML=opt(Object.keys(data[str(p+'Type')]),'1/2"');update();});[p+'Size',p+'Custom',p+'Diameter'].forEach(id=>wire(id,'change',update));update();}
const table=(heads,rows)=>`<div class="tablewrap"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
function showDP(){$('#workspace').innerHTML=head('배관 차압 계산기','구간별 손실을 합산하여 전체 시스템의 설계 차압을 확인합니다.')+`<div class="layout"><div>${card('01','유체 조건',fluidForm('d'))}${card('02','배관 및 운전 조건',pipeForm('d',pipes,'Tube')+`<div class="grid" style="margin-top:20px">${field('dFlow','체적 유량 (L/min)',50,'any',.001)}${field('dRough','절대 거칠기 (mm)',.015,'any',0)}${field('dHeight','위치 수두 (m) · 상승 + / 하강 −',0)}${field('dK','부차적 손실계수 ΣK',0,'any',0)}</div><details><summary>부속품 수량으로 K 계산하기</summary><div class="fittings grid">${[['90° Elbow',.75],['45° Elbow',.35],['Tee 분기',1],['Ball Valve',.05],['Globe Valve',10],['Check Valve',2.5]].map(([s,k],i)=>field('k'+i,s+' · K='+k,0,1,0)).join('')}</div><div class="buttons"><button class="btn" id="applyK">K 합계 적용</button><button class="btn" id="clearK">K 초기화</button></div></details><div class="buttons"><button class="btn primary" id="addDP">＋ 배관 목록에 추가</button><button class="btn" id="clearDP">목록 초기화</button></div>`)}</div><div>${card('Σ','설계 차압',`<div class="metriclabel">최종 설계 차압</div><div class="bigvalue"><span id="dpTotal">0</span><small>bar</small></div><div class="statrow"><span>안전율 적용 전</span><strong id="dpRaw">0 bar</strong></div><div class="statrow"><span>전체 차압 안전율</span><input aria-label="전체 차압 안전율" id="dpSF" type="number" min="1" step="0.1" value="1.2" required aria-describedby="dpSFError"></div><div class="margin-error" role="alert" id="dpSFError" hidden>안전율은 1 이상이어야 합니다.</div><div class="statrow"><span>등록된 구간</span><strong id="dpCount">0개</strong></div>`,'summary')}<div id="dpDetails"></div>${card('fx','계산 기준',`<div class="subtle" style="margin:0">Darcy–Weisbach 압력손실 + 위치 수두 + 부차적 손실<br>Re &lt; 2,300: f = 64/Re<br>Re ≥ 2,300: Haaland 식 (원본 기준)<br>Flexible: 마찰손실 × 1.5 (원본 가정)<br>선택한 각 구간의 차압을 단순 합산합니다.</div>`)}</div></div><section class="card"><div class="cardhead">배관 차압 목록 <span class="pill" id="dpBadge">0 SEGMENTS</span><button class="btn" id="csvDP">CSV 내보내기</button></div><div id="dpTable"></div></section>`;
bindFluid('d');bindPipe('d',pipes);wire('addDP','click',()=>safe(()=>{validMargin('dpSF');dp.push(pressure({Dmm:diameter('d',pipes),Q:val('dFlow'),L:val('dLength'),z:val('dHeight'),k:val('dK'),eps:val('dRough'),...getProps('d'),type:str('dType'),size:chk('dCustom')?'직접 입력':str('dSize'),fluid:str('dFluid'),temp:val('dTemp'),manual:chk('dManual')}));selected=dp.length-1;renderDP();}));wire('clearDP','click',()=>{dp=[];selected=-1;renderDP();});wire('applyK','click',()=>safe(()=>{const ks=[.75,.35,1,.05,10,2.5];if(ks.some((_,i)=>!Number.isInteger(val('k'+i))||val('k'+i)<0))throw Error('부속품 수량은 0 이상의 정수를 입력하세요.');$('#dK').value=ks.reduce((s,k,i)=>s+k*val('k'+i),0);}));wire('clearK','click',()=>{$('#dK').value=0;for(let i=0;i<6;i++)$('#k'+i).value=0;});wire('dpSF','input',()=>safe(renderDP));wire('csvDP','click',()=>download('pressure-drop.csv',['No','종류','규격','내경 mm','유량 LPM','길이 m','수두 m','K','차압 bar'],dp.map((x,i)=>[i+1,x.type,x.size,x.Dmm,x.Q,x.L,x.z,x.k,x.total])));renderDP();}
// Keep numeric inputs and CSV precision independent of the displayed results.
function displayResult(value, hasRows = true) {
  if (!hasRows) return '0';
  const result = fmt(value, 1);
  return result === '-0.0' ? '0.0' : result;
}
function renderDP(){const sf=margin('dpSF');const total=dp.reduce((s,x)=>s+x.total,0);$('#dpTotal').textContent=sf===null?'—':displayResult(total*sf, dp.length > 0);$('#dpRaw').textContent=displayResult(total, dp.length > 0)+' bar';$('#dpCount').textContent=dp.length+'개';$('#dpBadge').textContent=dp.length+' SEGMENTS';$('#dpTable').innerHTML=dp.length?table(['No.','종류 / 규격','내경 mm','LPM','길이 m','수두 m','ΣK','차압 bar',''],dp.map((x,i)=>`<tr data-row="${i}" class="${selected===i?'selected':''}"><td>${String(i+1).padStart(2,'0')}</td><td>${x.type} ${x.size}</td><td>${x.Dmm}</td><td>${x.Q}</td><td>${x.L}</td><td>${x.z}</td><td>${fmt(x.k,2)}</td><td><b>${displayResult(x.total)}</b></td><td><button class="btn" data-delete="${i}" aria-label="${i+1}번 구간 삭제">×</button></td></tr>`).join('')):'<div class="empty">등록된 배관이 없습니다.<br>유체와 배관 조건을 설정한 후 목록에 추가하세요.</div>';$$('[data-row]').forEach(el=>el.onclick=()=>{selected=+el.dataset.row;renderDP();});$$('[data-delete]').forEach(el=>el.onclick=e=>{e.stopPropagation();dp.splice(+el.dataset.delete,1);selected=dp.length-1;renderDP();});const x=dp[selected];$('#dpDetails').innerHTML=x?card('↗',`구간 ${selected+1} 상세 결과`,detail('유체 / 온도',x.fluid+' / '+x.temp+' °C'+(x.manual?' [수동]':''))+detail('밀도 / 동점성',fmt(x.rho,1)+' kg/m³ / '+fmt(x.nu*1e6,4)+' cSt')+detail('단면적',x.area.toExponential(1)+' m²')+detail('평균 유속',displayResult(x.v)+' m/s')+detail('Reynolds 수',fmt(x.Re,0))+detail('Darcy 마찰계수',x.f.toExponential(1))+detail('마찰 손실',displayResult(x.friction)+' bar')+detail('위치 수두',displayResult(x.height)+' bar')+detail('부차적 손실',displayResult(x.minor)+' bar')):'';}
function showVol(){$('#workspace').innerHTML=head('Reservoir 체적 계산기','배관 내부 체적과 기타 체적을 합산하여 필요한 유체량을 확인합니다.')+`<div class="layout"><div>${card('01','유체 조건',fluidForm('v'))}${card('02','배관 추가',pipeForm('v',vpipes,'Pipe')+`<div style="margin-top:18px">${field('vQty','배관 수량 (EA)',1,1,1)}</div><div class="buttons"><button class="btn primary" id="addVol">＋ 배관 목록에 추가</button><button class="btn" id="clearVol">목록 초기화</button></div>`)}${card('03','기타 체적',field('vExtra','탱크 · 열교환기 등 추가 체적 (L)',10,'any',.001)+'<div class="buttons"><button class="btn" id="addExtra">＋ 기타 체적 추가</button></div>')}</div><div>${card('Σ','체적 및 질량',`<div class="metriclabel">안전율 적용 최종 체적</div><div class="bigvalue"><span id="vTotal">0</span><small>L</small></div><div class="statrow"><span>배관 및 기타 순수 체적</span><strong id="vRaw">0 L</strong></div><div class="statrow"><span>체적 안전율</span><input id="vSF" aria-label="체적 안전율" type="number" min="1" step="0.1" value="1" required aria-describedby="vSFError"></div><div class="margin-error" role="alert" id="vSFError" hidden>안전율은 1 이상이어야 합니다.</div><div class="statrow"><span>체적 가중 평균 밀도</span><strong id="vDensity"></strong></div><div class="statrow"><span>최종 유체 질량</span><strong id="vMass">0 kg</strong></div>`,'summary')}${card('fx','계산 기준','<div class="subtle" style="margin:0">V = πD²L × 수량 / 4<br>목록 체적은 수량을 포함합니다. 행별 질량(kg) = 체적(L) × 등록 시 밀도(kg/m³) / 1000<br>최종 질량 = 행별 질량 합계 × 안전율<br>Flexible 배관은 원본의 체적 계산용 내경을 적용하며 차압 계산용 내경과 다릅니다.</div>')}</div></div><section class="card"><div class="cardhead">체적 목록<span class="pill" id="vBadge"></span><button class="btn" id="csvVol">CSV 내보내기</button></div><div id="vTable"></div></section>`;bindPipe('v',vpipes);bindFluid('v');wire('addVol','click',()=>safe(()=>{validMargin('vSF');const D=diameter('v',vpipes),L=val('vLength'),qty=val('vQty');vol.push({fluid:str('vFluid'),rho:getProps('v').rho,type:chk('vCustom')?'직접 입력':str('vType'),size:chk('vCustom')?'—':str('vSize'),D,L,qty,V:volume(D,L,qty)});renderVol();}));wire('addExtra','click',()=>safe(()=>{validMargin('vSF');let V=val('vExtra');if(!Number.isFinite(V)||V<=0)throw Error('추가 체적은 0보다 커야 합니다.');vol.push({fluid:str('vFluid'),rho:getProps('v').rho,type:'기타 체적',size:'—',D:'—',L:'—',qty:'—',V});renderVol();}));wire('clearVol','click',()=>{vol=[];renderVol();});wire('vSF','input',()=>safe(renderVol));wire('csvVol','click',()=>download('volume.csv',volumeHeaders,vol.map(volumeRow)));renderVol();}
const volumeHeaders = ['No.', '종류', '규격', '내경 (mm)', '길이 (m)', '체적 (L)', 'Coolant', '밀도 (kg/m³)', '질량 (kg)'];
function volumeMass(item) {
  return item.V * item.rho / 1000;
}
function volumeRow(item, index) {
  return [index + 1, item.type, item.size, item.D, item.L, item.V, item.fluid, item.rho, volumeMass(item)];
}
function renderVol() {
  const sf = margin('vSF');
  const V = vol.reduce((total, item) => total + item.V, 0);
  const mass = vol.reduce((total, item) => total + volumeMass(item), 0);
  $('#vTotal').textContent = sf === null ? '—' : displayResult(V * sf, vol.length > 0);
  $('#vRaw').textContent = displayResult(V, vol.length > 0) + ' L';
  $('#vMass').textContent = sf === null ? '—' : displayResult(mass * sf, vol.length > 0) + ' kg';
  $('#vDensity').textContent = V ? fmt(1000 * mass / V, 1) + ' kg/m³' : '—';
  $('#vBadge').textContent = vol.length + ' ITEMS';
  const rows = vol.map((item, index) => {
    const cells = volumeRow(item, index);
    cells[0] += ' <button class="btn" data-vdel="' + index + '" aria-label="' + (index+1) + '번 체적 삭제">×</button>';
    cells[5] = displayResult(item.V);
    cells[7] = displayResult(item.rho);
    cells[8] = displayResult(volumeMass(item));
    return '<tr>' + cells.map(value => '<td>' + value + '</td>').join('') + '</tr>';
  });
  $('#vTable').innerHTML = rows.length ? table(volumeHeaders, rows.join('')) : '<div class="empty">등록된 배관 및 기타 체적이 없습니다.</div>';
  $$('[data-vdel]').forEach(el=>el.onclick=()=>{vol.splice(+el.dataset.vdel,1);renderVol();});}
async function loadCP(){if(CP)return CP;if(!cpPromise)cpPromise=import('./coolprop.js').then(m=>m.default()).then(m=>CP=m).catch(e=>{cpPromise=null;throw e;});return cpPromise;}
function showPH(){$('#workspace').innerHTML=head('P-h 선도 · 냉동 사이클','CoolProp으로 냉매 상태점과 사이클 성능을 계산합니다.')+`<div class="layout"><div>${card('01','냉동 사이클 운전 조건',`<div class="grid">${select('phFluid','냉매',refs,'R404A')}${field('phCap','목표 냉동능력 (kW)',10,'any',.1)}${field('phEvap','증발 온도 (°C) · 이슬점',-10)}${field('phCond','응축 온도 (°C) · 기포점',35)}${field('phSH','과열도 (K)',5,'any',0)}${field('phSC','과냉도 (K)',5,'any',0)}${field('phEta','압축기 등엔트로피 효율',.8,.0001,.1,1)}</div><div class="buttons"><button class="btn primary" id="calcPH">사이클 계산 및 선도 작성</button></div><div class="engine" id="engine">CoolProp 8.0.0 · 엔진 준비 중</div>`)}</div><div>${card('fx','모델 및 상태점 기준',`<div class="subtle" style="margin:0">1 → 2 압축 · 등엔트로피 효율 적용<br>2 → 3 응축 · 일정 압력<br>3 → 4 팽창 · 등엔탈피 과정<br>4 → 1 증발 · 일정 압력<br><br>압력은 절대압력 bar(a)입니다.<br>배관 압력손실·열손실은 포함하지 않습니다.<br>기준 상태 · 전 냉매 0°C 포화액에서 h = 200 kJ/kg, s = 1 kJ/(kg·K)<br>혼합냉매는 증발 이슬점(Q=1), 응축 기포점(Q=0)을 기준으로 합니다.</div>`)}</div></div><div id="phResults" aria-live="polite"></div>`;
  const button = $('#calcPH');
  const refresh = () => {
    button.pending?.abort();
    button.disabled = false;
    button.textContent = '사이클 계산 및 선도 작성';
    $('#error').replaceChildren();
    $('#phResults').replaceChildren();
    $('#engine').textContent = '운전 조건이 변경되었습니다. 다시 계산하세요.';
  };
  wire('calcPH','click',calcPH);
  for (const field of $$('#workspace input, #workspace select')) {
    field.addEventListener(field.tagName==='SELECT'?'change':'input', refresh);
  }
  // Restore saved fields before starting the first calculation.
  queueMicrotask(() => { if (button === $('#calcPH')) calcPH(); });
}
async function calcPH() {
  const button = $('#calcPH');
  button.pending?.abort();
  const request = new AbortController();
  button.pending = request;
  const current = () => !request.signal.aborted && button === $('#calcPH');
  button.disabled = true;
  button.textContent = '냉매 물성 계산 중…';
  $('#engine').textContent = '냉매 물성 계산 중…';
  $('#error').replaceChildren();
  $('#phResults').replaceChildren();
  try {
    const x={fluid:str('phFluid'),evap:val('phEvap'),cond:val('phCond'),sh:val('phSH'),sc:val('phSC'),eta:val('phEta'),capacity:val('phCap')};
    const mix = mixtureVersions[x.fluid];
    let raw;
    if (mix) {
      const response = await fetch('./'+x.fluid+'.json', {signal:request.signal});
      if (!response.ok) throw Error(x.fluid+' 물성표를 불러오지 못했습니다. 다시 계산하세요.');
      raw = blend(await response.json());
    } else {
      raw = await loadCP();
    }
    if (!current()) return;
    const cp = iir(raw,x.fluid);
    if (mix) {
      const first = raw.rows[0], last = raw.rows.at(-1);
      const range = (end) => {
        const min = Math.ceil((first[1].at(end)[1]-273.15)*10)/10;
        const max = Math.floor((last[1].at(end)[1]-273.15)*10)/10;
        return min+'~'+max+'°C';
      };
      const limits = '증발 이슬점 '+range(-1)+' · 응축 기포점 '+range(0);
      $('#engine').textContent = 'CoolProp '+mix+' · HEOS 보간 DB · 포화선 '+first[0]/1e5+'~'+last[0]/1e5+' bar(a) · '+limits+' · 과냉 40 K / 과열 180 K 이내';
      const outside = (t,end) => t+273.15<first[1].at(end)[1] || t+273.15>last[1].at(end)[1];
      if (outside(x.evap,-1) || outside(x.cond,0)) throw Error(x.fluid+' 물성표 범위를 확인하세요. '+limits);
    } else {
      $('#engine').textContent = 'CoolProp 8.0.0 · 물성 엔진 준비 완료';
    }
    const r=cycle(cp,x);$('#phResults').innerHTML=`<section class="card"><div class="cardhead">열교환기 필요 용량</div><div class="body"><div class="dutygrid"><div class="kpi"><small>증발기 필요 냉각능력</small><strong>${fmt(r.evaporatorKW,2)} kW</strong></div><div class="kpi"><small>응축기 필요 방열능력</small><strong>${fmt(r.condenserKW,2)} kW</strong></div></div><p class="subtle">증발기 부하는 입력한 목표 냉동능력과 같습니다. 응축기 부하는 여기에 냉매에 전달된 압축동력을 더한 값입니다. 두 값 모두 설계 여유율 적용 전입니다.</p></div></section><div class="kpis"><div class="kpi"><small>성적 계수 · COP</small><strong>${fmt(r.cop,2)}</strong></div><div class="kpi"><small>냉매 순환량 · kg/s</small><strong>${fmt(r.mass,4)}</strong><small>${fmt(r.mass*3600,1)} kg/h</small></div><div class="kpi"><small>팽창밸브 전후 차압 · bar</small><strong>${fmt(r.valve,2)}</strong></div></div><section class="card"><div class="cardhead">냉동 사이클 상태점 <span class="pill">${x.fluid}</span><button class="btn" id="csvPH">CSV 내보내기</button></div>${table(['지점','상태','압력 bar(a)','온도 °C','엔탈피 kJ/kg'],['압축기 흡입','압축기 토출','응축기 출구','팽창밸브 출구'].map((s,i)=>`<tr><td>${i+1}</td><td>${s}</td><td>${fmt((i===1||i===2?r.pc:r.pe)/1e5,2)}</td><td>${fmt(r['T'+(i+1)],2)}</td><td>${fmt(r['h'+(i+1)]/1000,2)}</td></tr>`).join(''))}</section><section class="card"><div class="cardhead">${x.fluid} P-h Diagram<span class="pill">${x.capacity} kW</span><button class="btn" id="svgPH">SVG 저장</button></div><div class="body" id="chart"></div></section>`;drawChart(cp,x,r);wire('csvPH','click',()=>download('cycle.csv',['상태점','압력 bar(a)','온도 C','엔탈피 kJ/kg'],[1,2,3,4].map(i=>[i,(i===2||i===3?r.pc:r.pe)/1e5,r['T'+i],r['h'+i]/1000]).concat([[],['열교환기','필요 용량 (kW)'],['증발기 필요 냉각능력',r.evaporatorKW],['응축기 필요 방열능력',r.condenserKW]])));wire('svgPH','click',()=>blobDownload('ph-diagram.svg',$('#chart').innerHTML,'image/svg+xml'));
  } catch(e) {
    if (current()) {
      $('#engine').textContent = '계산을 완료하지 못했습니다.';
      $('#phResults').replaceChildren();
      fail(e);
    }
  } finally {
    if (current()) {
      button.disabled = false;
      button.textContent = '사이클 계산 및 선도 작성';
    }
  }
}
function drawChart(cp,x,r){const prop=(o,a,v,b,w)=>cp.PropsSI(o,a,v,b,w,x.fluid);const crit=cp.envelope?cp.envelope.at(-1)[2]*1e5:prop('PCRIT','',0,'',0),pmin=cp.envelope?cp.envelope[0][2]*1e5:prop('PMIN','',0,'',0);let points=cp.envelope||[];const low=Math.min(pmin,r.pe*.8);if(!cp.envelope)for(let i=0;i<300;i++){let p=Math.exp(Math.log(low)+(Math.log(crit)-Math.log(low))*i/299);try{let hl=prop('H','P',p,'Q',0)/1000,hv=prop('H','P',p,'Q',1)/1000;if([hl,hv].every(Number.isFinite)&&Math.abs(hl)<1e10&&Math.abs(hv)<1e10)points.push([hl,hv,p/1e5]);}catch{}}const hs=[r.h1,r.h2,r.h3,r.h4].map(v=>v/1000),ps=[r.pe,r.pc,r.pc,r.pe].map(v=>v/1e5);if(!points.length)throw Error('포화 곡선을 생성할 수 없습니다.');const allh=[...hs,...points.flatMap(p=>p.slice(0,2))],xmin=Math.min(...allh),xmax=Math.max(...allh),dx=xmax-xmin,xlo=xmin-.08*dx,xhi=xmax+.08*dx,ylo=Math.log10(Math.min(...points.map(p=>p[2]),...ps))-.08,yhi=Math.log10(Math.max(crit/1e5,...ps))+.1;const X=h=>75+(h-xlo)/(xhi-xlo)*760,Y=p=>430-(Math.log10(p)-ylo)/(yhi-ylo)*385;let s=`<svg class="chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 490" role="img" aria-label="${x.fluid} P-h 선도"><rect width="880" height="490" fill="white"/>`;for(let j=0;j<=6;j++){let h=xlo+(xhi-xlo)*j/6,px=X(h);s+=`<path d="M${px} 45V430" stroke="#e5ebf3"/><text x="${px}" y="451" text-anchor="middle" font-family="Arial" font-size="11" fill="#7c8ca3">${fmt(h,0)}</text>`;}for(let pow=Math.floor(ylo);pow<=Math.ceil(yhi);pow++)for(const base of [1,2,5]){let p=base*10**pow,py=Y(p);if(py>=45&&py<=430)s+=`<path d="M75 ${py}H835" stroke="#e5ebf3"/><text x="65" y="${py+4}" text-anchor="end" font-family="Arial" font-size="11" fill="#7c8ca3">${p.toPrecision(2)*1}</text>`;}const path=arr=>arr.map((a,i)=>(i?'L':'M')+X(a[0])+','+Y(a[1])).join(' '),liquid=points.map(p=>[p[0],p[2]]),vapor=points.map(p=>[p[1],p[2]]);s+=`<path d="${path([...liquid,...vapor.toReversed()])}Z" fill="#eff3f8"/><path d="${path(liquid)}" fill="none" stroke="#90a2b9" stroke-width="2"/><path d="${path(vapor)}" fill="none" stroke="#90a2b9" stroke-width="2" stroke-dasharray="5 4"/><path d="${path([...hs.map((h,i)=>[h,ps[i]]),[hs[0],ps[0]]])}" fill="none" stroke="#275de9" stroke-width="3"/>`;hs.forEach((h,i)=>{s+=`<circle cx="${X(h)}" cy="${Y(ps[i])}" r="5" fill="#275de9" stroke="white" stroke-width="2"><title>${i+1}: ${fmt(h,2)} kJ/kg, ${fmt(ps[i],2)} bar(a)</title></circle><text x="${X(h)+11}" y="${Y(ps[i])-11}" font-family="Arial" font-size="13" font-weight="bold" fill="#20385b">${i+1}</text>`;});s+=`<rect x="75" y="45" width="760" height="385" fill="none" stroke="#bac7d7"/><text x="455" y="482" text-anchor="middle" font-family="Arial" font-size="12" fill="#61748d">Enthalpy [kJ/kg]</text><text transform="translate(18 240) rotate(-90)" text-anchor="middle" font-family="Arial" font-size="12" fill="#61748d">Pressure [bar(a)] · log scale</text><text x="75" y="24" font-family="Arial" font-size="11" fill="#90a2b9">Saturation envelope</text><text x="230" y="24" font-family="Arial" font-size="11" fill="#275de9">● Refrigeration cycle</text></svg>`;$('#chart').innerHTML=s;}
const units={압력:{bar:1,psi:.0689476,kPa:.01,MPa:10},체적:{L:1,'m³':1000,'US gal':3.78541},유량:{'L/min':1,'US GPM':3.78541,'m³/h':1000/60},냉동능력:{kW:1,'RT (US)':3.51685,'JRT (Japan)':3.861,'kcal/h':.001163},속도:{'m/s':1,'km/h':1/3.6,'ft/s':.3048},동점성계수:{cSt:1,'m²/s':1e6,St:100},역학점성계수:{cP:1,'Pa·s':1000,P:100}};
function showUnit(){$('#workspace').innerHTML=head('단위 변환기','압력·체적·유량·냉동능력·속도·점성계수를 변환합니다.')+`<div class="layout"><div>${card('01','변환할 값',select('uType','변환 항목',Object.keys(units),'압력')+`<div class="grid" style="margin-top:20px">${field('uValue','입력값',1)}${select('uFrom','기준 단위',Object.keys(units.압력),'bar')}</div>`)}</div><div>${card('↔','변환 결과','<div id="uResults"></div>')}</div></div>`;const calc=()=>safe(()=>{$('#uResults').replaceChildren();const n=val('uValue');let group=units[str('uType')],base=n*group[str('uFrom')];$('#uResults').innerHTML=Object.entries(group).map(([u,f])=>detail(u,Math.abs(base/f)<.0001&&base!==0?(base/f).toExponential(6):fmt(base/f,6))).join('');});wire('uType','change',()=>{$('#uFrom').innerHTML=opt(Object.keys(units[str('uType')]));calc();});wire('uFrom','change',calc);wire('uValue','input',calc);calc();}
function blobDownload(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const csvNumber = new Intl.NumberFormat('en-US', {
  useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2
});
function csvCell(value, column) {
  // Column zero holds row numbers, cycle state IDs or labels, never a measurement.
  const formatted = column !== 0 && typeof value === 'number'
    ? csvNumber.format(value).replace(/^-0\.00$/, '0.00')
    : String(value);
  return '"' + formatted.replaceAll('"', '""') + '"';
}
function download(name, heads, rows) {
  const csv = [heads, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
  blobDownload(name, '\ufeff' + csv, 'text/csv;charset=utf-8');
}
const savedForms={};function render(){window.scrollTo(0,0);({dp:showDP,vol:showVol,ph:showPH,unit:showUnit}[tab])();if(savedForms[tab]){for(const [id,v]of Object.entries(savedForms[tab])){const el=$('#'+id);if(!el)continue;if(el.type==='checkbox')el.checked=v;else el.value=v;}if(tab==='dp'){for(const id of ['dType','dCustom','dManual','dpSF'])$('#'+id).dispatchEvent(new Event('change'));if(savedForms.dp.dSize)$('#dSize').value=savedForms.dp.dSize;$('#dSize').dispatchEvent(new Event('change'));renderDP();}if(tab==='vol'){for(const id of ['vType','vCustom','vManual'])$('#'+id).dispatchEvent(new Event('change'));if(savedForms.vol.vSize)$('#vSize').value=savedForms.vol.vSize;$('#vSize').dispatchEvent(new Event('change'));renderVol();}if(tab==='unit'){$('#uType').dispatchEvent(new Event('change'));$('#uFrom').value=savedForms.unit.uFrom;$('#uValue').dispatchEvent(new Event('input'));}}}
$$('[data-tab]').forEach(b=>b.onclick=()=>{savedForms[tab]=Object.fromEntries($$('#workspace input,#workspace select').map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]));tab=b.dataset.tab;$$('[data-tab]').forEach(el=>el.classList.toggle('active',el===b));render();});render();

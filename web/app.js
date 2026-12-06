const pct=(x,d=2)=>x==null?"n/a":(x*100).toFixed(d)+"%", cls=x=>x==null?"":x>0?"pos":x<0?"neg":"";
const sign=x=>x==null?"n/a":(x>0?"▲ ":x<0?"▼ ":"")+pct(x);
(async()=>{
  let d;try{const r=await fetch("/api/v1/backtest");if(!r.ok)throw 0;d=await r.json()}catch{document.body.innerHTML="<p style='padding:20px'>UNAVAILABLE: no backtest data. Run <code>node scripts/run-backtest.ts</code></p>";return}
  document.getElementById("meta").textContent=`generated ${d.generatedAt.slice(0,16)}Z · ${d.tf} bars · fee ${d.costs.feeBps}bps + slip ${d.costs.slippageBps}bps per side`;
  document.getElementById("note").textContent=d.assumptions+" Parameters were chosen on the train segment only; the holdout was scored once. Small trade counts are not statistically significant.";
  const tabs=document.getElementById("tabs"),el=document.getElementById("chart");
  const chart=LightweightCharts.createChart(el,{layout:{background:{color:"#0a0d12"},textColor:"#8a97a8"},grid:{vertLines:{color:"#141a23"},horzLines:{color:"#141a23"}},timeScale:{timeVisible:true,borderColor:"#1f2733"},rightPriceScale:{borderColor:"#1f2733"},crosshair:{mode:0}});
  const series=chart.addCandlestickSeries({upColor:"#2ebd85",downColor:"#f6465d",wickUpColor:"#2ebd85",wickDownColor:"#f6465d",borderVisible:false});
  new ResizeObserver(()=>chart.applyOptions({width:el.clientWidth,height:el.clientHeight})).observe(el);
  const legend=document.getElementById("legend");
  chart.subscribeCrosshairMove(p=>{const c=p.seriesData?.get(series);legend.textContent=c?`O ${c.open}  H ${c.high}  L ${c.low}  C ${c.close}`:""});
  function show(sym){
    const a=d.assets[sym];[...tabs.children].forEach(b=>b.setAttribute("aria-selected",b.dataset.s===sym));
    series.setData(a.candles);
    const m=[{time:Date.parse(a.splitAt)/1000,position:"aboveBar",color:"#e0b84c",shape:"arrowDown",text:"holdout start"}];
    const st=a.strategies[0];for(const t of st.trades){m.push({time:t.t0/1000,position:"belowBar",color:"#2ebd85",shape:"arrowUp",text:"buy"},{time:t.t1/1000,position:"aboveBar",color:t.ret>0?"#2ebd85":"#f6465d",shape:"arrowDown",text:"sell "+pct(t.ret,1)})}
    series.setMarkers(m.sort((x,y)=>x.time-y.time));chart.timeScale().fitContent();
    const rows=[["cash",{netReturn:0,maxDrawdown:0,nTrades:0}],["buy & hold",a.baselines.buyHoldHoldout],...a.strategies.map(s=>[`${s.name}${JSON.stringify(s.chosenParams)} <small>(train ${pct(s.train.netReturn)}, grid ${s.gridSize})</small>`,s.holdout])];
    document.getElementById("res").innerHTML="<tr><th>strategy</th><th>net</th><th>maxDD</th><th>trades</th><th>PF</th></tr>"+rows.map(([n,r])=>`<tr><td>${n}</td><td class="${cls(r.netReturn)}">${sign(r.netReturn)}</td><td class="neg">${pct(r.maxDrawdown,1)}</td><td>${r.nTrades??"–"}</td><td>${r.profitFactor==null?"n/a":r.profitFactor.toFixed(2)}</td></tr>`).join("");
    const i=a.integrity,c=i.closeDiffBps;
    document.getElementById("integ").innerHTML=`<b>Data integrity</b><br>${a.bars} bars ${a.from.slice(0,10)} → ${a.to.slice(0,16)}Z · missing bars: ${i.missingBars}<br>Kraken cross-check (${i.krakenOverlap} bars): median ${c?c.median.toFixed(2):"n/a"} bps, p95 ${c?c.p95.toFixed(2):"n/a"} bps, max ${c?c.max.toFixed(1):"n/a"} bps`;
  }
  for(const s of Object.keys(d.assets)){const b=document.createElement("button");b.textContent=s+"-USD";b.dataset.s=s;b.role="tab";b.onclick=()=>show(s);tabs.append(b)}
  show(Object.keys(d.assets)[0]);
})();

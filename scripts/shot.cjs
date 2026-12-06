const { chromium } = require("playwright");
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1500,height:850},deviceScaleFactor:1});
const errs=[];p.on("console",m=>m.type()==="error"&&errs.push(m.text()));p.on("pageerror",e=>errs.push(String(e)));
await p.goto("http://localhost:8787");await p.waitForSelector("#res tr");await p.waitForTimeout(500);
await p.screenshot({path:"docs/screenshot-backtest-btc.png"});await p.click("nav button:nth-child(3)");await p.waitForTimeout(400);await p.screenshot({path:"docs/screenshot-backtest-sol.png"});
console.log("console errors:",errs);await b.close()})()

// history.mjs —— 从历史页取准确分数
//
// 提交后页面显示的分数可能滞后，历史页是权威数据源。
// EID 换成作文的 eid（历史页 URL 里能找到）。
const EID = "<作文eid>";

await page.goto('https://www.pigai.org/index.php?c=write&a=history&eid=' + EID,
  { timeout: 35000 });
await page.waitForTimeout(3000);

const rows = await page.evaluate(() => {
  const t = document.body.innerText;
  return [...t.matchAll(/(\d+)\s*人\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\s*([\d.]+)/g)]
    .map(m => ({ v: +m[1], time: m[2], score: m[3] }));
});
console.log(JSON.stringify(rows, null, 1));

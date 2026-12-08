// submit.mjs —— 提交到指定作文号
//
// 用法：把 TITLE / BODY / RID 换成你自己的，在 ego-browser 里运行。
// 提交前会隐藏透明遮罩层、补绑提交处理器，避免点击被拦或无效。

const TITLE = "<作文标题>";
const BODY = "<作文正文>";
const RID = "<你的作文号>";   // 登录后在「我的任务」页能看到

const task = await taskSpace(0);
const tabs = await task.tabs();
const t = tabs.find(x => /pigai/.test(x.url)) || tabs[0];
const page = t.label ? task.page(t.label) : await task.adopt(t.page);

await page.goto('https://www.pigai.org/index.php?c=v2&a=write&rid=' + RID, { timeout: 35000 }).catch(() => {});
await page.waitForTimeout(2500);

await page.fill('#title', TITLE);
await page.fill('#contents', BODY);
await page.focus('#contents');
await page.press('#contents', 'End');
await page.keyboard.type(' ');
await page.keyboard.press('Backspace');
await page.waitForTimeout(900);

await page.selectOption('#stu_class', { label: '<你的班级名>' }).catch(() => {});

// 隐藏透明遮罩层，否则点击被拦截
await page.evaluate(() => {
  const fl = document.querySelector('#icibaWinFloat'); if (fl) fl.style.display = 'none';
  const win = document.querySelector('#icibaWin'); if (win) win.style.display = 'none';
  return true;
});

// 确保提交处理器已绑定
for (let i = 0; i < 6; i++) {
  const has = await page.evaluate(() =>
    Object.keys(jQuery._data(document.querySelector('#dafen'), 'events') || {}).length > 0);
  if (has) break;
  await page.evaluate(() => { window.dispatchEvent(new Event('load')); return true; });
  await page.waitForTimeout(800);
}

const before = await page.url();
await page.evaluate(() => { window.jQuery('#dafen').trigger('click'); return true; });
await page.waitForFunction((u) => location.href !== u, before, { timeout: 90000 });
await page.waitForTimeout(6000);

// 读分数 + 警示
const out = await page.evaluate(() => {
  const i = document.querySelector('span.circles-integer');
  const dd = document.querySelector('span.circles-decimals');
  const real = [...document.querySelectorAll('.warn, .error')]
    .filter(e => {
      const c = (e.className || '').split(' ');
      return c.includes('warn') || c.includes('error');   // error_trp 不算
    })
    .map(e => (e.textContent || '').trim().split('\n')[0].slice(0, 60));
  const dims = [...document.querySelectorAll('tr')]
    .filter(r => /词汇:|句子:|篇章结构:|内容相关:/.test(r.innerText))
    .map(r => r.innerText.trim().split('\n')[0].replace(':', '').trim()
      + '=' + Number([...r.querySelectorAll('td')]
        .map(c => c.getAttribute('title')).filter(Boolean)[0]).toFixed(4));
  return {
    score: i ? i.textContent + (dd ? '.' + dd.textContent : '') : null,
    dims,
    marks: [...new Set(real)],
  };
});
console.log(JSON.stringify(out, null, 1));

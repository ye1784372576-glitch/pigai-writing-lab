# 自动化工具（附源码）

这段是实际操作批改网用的脚本，基于 ego-browser（一个可被 AI 控制的 Chromium 浏览器）。
留档备查——下学期如果还有同类作业，可以直接复用。

## 核心：沙盒测试 harness

作用：把任意一版作文提交到自测作文号（rid=10），读回四个维度和分数。

```js
// harness2.mjs —— 沙盒测试工具
export async function run(task, essay, pageLabel) {
  const page = task.page(pageLabel);
  const body = essay.paragraphs.join('\n\n');

  // 打自测页面
  await page.goto('https://www.pigai.org/?c=v2&a=write&rid=10', { timeout: 30000 }).catch(() => {});
  await page.waitForSelector('#dafen', { state: 'attached', timeout: 30000 });

  // 关键：提交处理器绑定在 window load，资源卡住时不会触发
  for (let i = 0; i < 6; i++) {
    const has = await page.evaluate(() =>
      Object.keys(jQuery._data(document.querySelector('#dafen'), 'events') || {}).length > 0);
    if (has) break;
    await page.evaluate(() => { window.dispatchEvent(new Event('load')); return true; });
    await page.waitForTimeout(800);
  }

  // 填内容
  await page.fill('#title', essay.title);
  await page.fill('#contents', body);
  await page.focus('#contents');
  await page.press('#contents', 'End');
  await page.keyboard.type(' ');      // 触发字数统计
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(500);

  // 提交
  const before = await page.url();
  await page.evaluate(() => { window.jQuery('#dafen').trigger('click'); return true; });
  await page.waitForFunction((u) => location.href !== u && /a=view/.test(location.href),
    before, { timeout: 90000 });
  await page.waitForTimeout(2000);

  // 读回结果
  return await page.evaluate(() => {
    const circ = document.querySelector('span.circles-integer');
    const dec = document.querySelector('span.circles-decimals');
    const rows = [...document.querySelectorAll('table tr')]
      .map(r => [...r.querySelectorAll('td')].map(c => c.innerText.trim().replace(/\s+/g, ' ')))
      .filter(r => r.length >= 4)
      .map(r => r.join(' | '));
    const dims = [...document.querySelectorAll('tr')]
      .filter(r => /词汇:|句子:|篇章结构:|内容相关:/.test(r.innerText))
      .map(r => ({
        label: r.innerText.trim().split('\n')[0].replace(':', ''),
        v: Number([...r.querySelectorAll('td')].map(c => c.getAttribute('title')).filter(Boolean)[0]),
      }));
    return {
      score: circ ? circ.textContent + (dec ? '.' + dec.textContent : '') : null,
      dims,
      metrics: rows,
    };
  });
}
```

## 提交到正式作文

```js
// submit.mjs —— 提交到指定作文号
const task = await taskSpace(0);
const tabs = await task.tabs();
const t = tabs.find(x => /pigai/.test(x.url)) || tabs[0];
const page = t.label ? task.page(t.label) : await task.adopt(t.page);

// rid 换成你自己的作文号（登录后在「我的任务」页能看到）
await page.goto('https://www.pigai.org/index.php?c=v2&a=write&rid=<你的作文号>', { timeout: 35000 }).catch(() => {});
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
```

## 查历史分数（权威数据源）

```js
// history.mjs —— 从历史页取准确分数
await page.goto('https://www.pigai.org/index.php?c=write&a=history&eid=<作文eid>',
  { timeout: 35000 });
await page.waitForTimeout(3000);

const rows = await page.evaluate(() => {
  const t = document.body.innerText;
  return [...t.matchAll(/(\d+)\s*人\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\s*([\d.]+)/g)]
    .map(m => ({ v: +m[1], time: m[2], score: m[3] }));
});
console.log(JSON.stringify(rows, null, 1));
```

## 踩过的坑（代码层面）

| 问题 | 现象 | 解决 |
|---|---|---|
| 分数漏小数 | 95.5 读成 95 | 同时读 `circles-integer` 和 `circles-decimals` |
| 提交后读数滞后 | 同维度两版分数不同 | 以历史页为准 |
| 点击无反应 | 遮罩层拦截 | 隐藏 `#icibaWinFloat` |
| 提交无效 | 处理器没绑 | dispatch `load` 事件 |
| 页面卡 90 秒 | 超过 300 词弹 VIP 窗 | 控制字数 ≤ 300 |
| 分数读不准 | 沙盒无题干 | 沙盒只看词汇/句子，内容相关看趋势 |

## 原始工作目录

全部实验脚本和截图放在你自己的工作目录里，命名随意，例如：

```
<你的工作目录>\pigai-<主题>-<时间>\
```

共 24 个文件夹，包含每次实验的变体 JSON、批次脚本、各阶段截图。

// harness.mjs —— 批改网沙盒测试 harness
//
// 把任意一版作文提交到自测作文号（rid=10），读回四个维度和分数。
// 沙盒不占老师名额，但字数上限 300 词，且没有题干（内容相关只能看趋势）。
//
// 依赖 ego-browser 提供的 taskSpace / Page API，不在本仓库内执行。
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

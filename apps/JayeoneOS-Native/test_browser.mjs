import puppeteer from 'puppeteer';
(async () => {
  const browser = await puppeteer.launch();
  const page = await browser.newPage();
  page.on('console', msg => console.log('BROWSER:', msg.text()));
  page.on('pageerror', err => console.log('ERROR:', err.message, err.stack));
  await page.goto('http://localhost:5173', { waitUntil: 'networkidle0' }).catch(() => {});
  await browser.close();
})();

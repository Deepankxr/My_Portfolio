// Run against the local preview with Playwright installed and its Chromium browser available.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const library = process.env.WORKFLOW_PREVIEW_URL || 'http://127.0.0.1:8774/workflows/';

async function graphIsVisible(page, graph) {
  const iframe = page.frameLocator('n8n-demo iframe');
  await iframe.locator('.vue-flow__node').first().waitFor({ timeout: 60000 });
  const editor = page.frames().find(frame => frame.url().startsWith('https://n8n-preview-service.internal.n8n.cloud/'));
  const expected = graph.nodes.map(node => node.id).sort();
  await editor.waitForFunction(ids => {
    const actual = [...document.querySelectorAll('.vue-flow__node')].map(node => node.dataset.id).sort();
    return actual.length === ids.length && actual.every((id, index) => id === ids[index]);
  }, expected, { timeout: 10000 });
}

async function check() {
  const catalog = JSON.parse(await fs.readFile(path.join(root, 'content/workflows.json')));
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
  try {
    const page = await browser.newPage();
    let editorLoads = 0;
    page.on('request', request => {
      if (request.resourceType() === 'document' && request.url().startsWith('https://n8n-preview-service.internal.n8n.cloud/workflows/demo')) editorLoads++;
    });
    await page.goto(library, { waitUntil: 'domcontentloaded' });
    for (const item of catalog) {
      await page.locator(`.wf-list a[href="#${item.slug}"]`).click();
      const file = path.join(root, 'workflows/files', item.slug + '.json');
      const graph = JSON.parse(await fs.readFile(file));
      await graphIsVisible(page, graph);
      const download = page.waitForEvent('download');
      await page.locator('a[download]:visible').click();
      const received = await download;
      assert.equal(received.suggestedFilename(), item.title + '.json');
      assert.deepEqual(JSON.parse(await fs.readFile(await received.path())), graph);
    }
    assert.equal(editorLoads, 1, 'The canvas should load once for the collection');
    assert.equal(await page.locator('.wf-layout img').count(), 0);
    for (const topic of new Set(catalog.map(item => item.stage))) {
      await page.locator('.wf-filter select').selectOption(topic);
      const first = catalog.find(item => item.stage === topic);
      const file = path.join(root, 'workflows/files', first.slug + '.json');
      await graphIsVisible(page, JSON.parse(await fs.readFile(file)));
    }
    assert.equal(editorLoads, 1, 'Changing a topic should reuse the same canvas');
    console.log(`Verified ${catalog.length} live graphs, named downloads and topic switching.`);
  } finally {
    await browser.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });

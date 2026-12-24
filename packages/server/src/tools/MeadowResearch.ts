import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';

const exec = promisify(execFile);
const appleDeveloper = 'https://developer.apple.com';
const guide = appleDeveloper + '/documentation/technologyoverviews/adopting-liquid-glass.md';
const materials = appleDeveloper + '/design/human-interface-guidelines/materials.md';
const performance = appleDeveloper + '/documentation/xcode/understanding-and-improving-swiftui-performance.md';
const showcase = 'https://www.apple.com/newsroom/2025/06/apple-introduces-a-delightful-and-elegant-new-software-design/';

export const wantsVisualEvidence = (task: string) =>
    !/\b(?:text[- ]only|no screenshots?|without screenshots?|do not use Playwright)\b/i.test(task) &&
    /\b(?:screenshots?|visual (?:references?|examples?|review|comparison|evidence|inspiration)|visually (?:compare|inspect)|look at (?:the )?(?:images|screens))\b/i.test(task);

async function readText(url: string) {
    const { stdout } = await exec('curl', [
        '--disable', '--fail', '--silent', '--show-error', '--proto', '=https',
        '--connect-timeout', '6', '--max-time', '14', '--max-filesize', '262144', '--', url
    ], { timeout: 16000, maxBuffer: 262144, env: { PATH: process.env.PATH } });
    return stdout
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/!\[([^\]]*)\]\([^\n]*?\)/g, '$1')
        .trim()
        .slice(0, 4400);
}

async function inspectVisual() {
    const browser = await chromium.launch({ executablePath: process.env.OFFICE_CHROMIUM || '/usr/bin/chromium',
        timeout: 15000, args: ['--disable-dev-shm-usage'] });
    try {
        const context = await browser.newContext({
            javaScriptEnabled: false, serviceWorkers: 'block', acceptDownloads: false,
            viewport: { width: 1024, height: 768 }
        });
        await context.route('**/*', async route => {
            const request = route.request();
            const url = new URL(request.url());
            const isShowcase = request.resourceType() === 'document' && url.href === showcase;
            const isAsset = ['image', 'stylesheet'].includes(request.resourceType()) &&
                url.hostname === 'www.apple.com';
            if (url.protocol !== 'https:' || url.port || request.method() !== 'GET' ||
                (!isShowcase && !isAsset)) {
                await route.abort();
                return;
            }
            try {
                const response = await route.fetch({ maxRedirects: 0, timeout: 9000 });
                if (response.ok()) await route.fulfill({ response });
                else await route.abort();
            } catch {
                await route.abort().catch(() => {});
            }
        });
        const page = await context.newPage();
        await page.goto(showcase, { waitUntil: 'domcontentloaded', timeout: 18000 });
        const image = page.locator('main picture img, main figure img').first();
        await image.scrollIntoViewIfNeeded({ timeout: 10000 });
        await page.waitForFunction(img => {
            const element = img as HTMLImageElement;
            return element.complete && element.naturalWidth > 100;
        }, await image.elementHandle(), { timeout: 10000 });
        return (await image.screenshot({ type: 'jpeg', quality: 70, timeout: 10000 })).toString('base64');
    } finally {
        await browser.close();
    }
}

export async function collectMeadowEvidence(task: string, progress: (stage: string) => void) {
    progress('Reading Apple documentation with curl');
    const results = await Promise.allSettled([
        guide,
        /\b(performance|profil\w+|latency|animation)\b/i.test(task) ? performance : materials
    ].map(async url => ({ url, text: await readText(url) })));
    const text = results.flatMap(result =>
        result.status === 'fulfilled' && result.value.text ? [result.value] : []);
    if (!text.length) throw Error('No text sources were retrieved');

    let image: string | undefined;
    if (wantsVisualEvidence(task)) {
        progress('Inspecting Apple’s visual example with Playwright');
        image = await inspectVisual();
    }
    return { text, visual: image && { url: showcase, image } };
}

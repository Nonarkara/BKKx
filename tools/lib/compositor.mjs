export async function compositorShot(ctx, page, timeout = 12000) {
  const session = await ctx.newCDPSession(page);
  let timer;
  try {
    // Capture the Chromium viewport without waiting on third-party fonts.
    const { data } = await Promise.race([
      session.send('Page.captureScreenshot', { format:'png', fromSurface:true }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Viewport compositor did not capture in ${timeout}ms`)), timeout);
      }),
    ]);
    return Buffer.from(data, 'base64');
  } finally {
    clearTimeout(timer);
    await session.detach().catch(() => {});
  }
}
// Use the host GPU on macOS; software WebGL remains available in Linux CI.
export const chromiumMapArgs = process.platform === 'darwin'
  ? ['--use-angle=metal']
  : ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'];

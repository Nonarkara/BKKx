import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const server = createServer(async (req, res) => {
  const url = req.url === '/' ? '/slop-fixture.html' : req.url;
  try {
    const filePath = join(__dirname, url);
    const content = await readFile(filePath);
    const ext = url.split('.').pop();
    const types = { html: 'text/html', css: 'text/css', js: 'application/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});
server.listen(8888, () => console.log('Fixture server on http://localhost:8888'));

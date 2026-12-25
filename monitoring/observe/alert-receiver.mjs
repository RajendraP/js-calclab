import { createServer } from 'node:http';

createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200).end('ok');
    return;
  }
  if (req.method !== 'POST' || req.url !== '/alerts') {
    res.writeHead(404).end('not found');
    return;
  }

  let body = '';
  req.setEncoding('utf8');
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 65536) {
      console.error('Alert notification exceeded the size limit');
      req.destroy();
    }
  });
  req.on('error', (error) =>
    console.error('Alert notification error:', error.message),
  );
  req.on('end', () => {
    try {
      const notification = JSON.parse(body);
      if (!Array.isArray(notification.alerts)) {
        throw new Error('Missing alerts array');
      }
      for (const alert of notification.alerts) {
        console.log(
          JSON.stringify({
            status: alert.status,
            alert: alert.labels.alertname,
          }),
        );
      }
      res.writeHead(200).end('ok');
    } catch (error) {
      console.error('Invalid alert notification:', error.message);
      res.writeHead(400).end('invalid notification');
    }
  });
}).listen(8080, '0.0.0.0', () =>
  console.log('Alert receiver listening on port 8080'),
);

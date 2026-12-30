#!/usr/bin/env node
// Windows-side LAN proxy for nonoed running inside WSL.
//
// WSL's localhost forwarding only listens on [::1] on Windows, so a phone on
// the same Wi-Fi cannot reach the editor. Run this script with Windows Node
// to listen on 0.0.0.0 and forward connections to the WSL relay on [::1].
//
// Usage (from Windows PowerShell/CMD):
//   node \\wsl.localhost\Ubuntu\home\assif\nonoed\tools\lan-proxy.js
//
// Optional environment variables:
//   PORT=3002            port to listen on and forward to
//   UPSTREAM_PORT=3002   port on the WSL side (defaults to PORT)
//   HOST=0.0.0.0         local bind address
//   UPSTREAM_HOST=::1    upstream host (WSL localhost relay)

const net = require('net');

const port = Number(process.env.PORT || process.argv[2] || 3002);
const upstreamPort = Number(process.env.UPSTREAM_PORT || port);
const host = process.env.HOST || '0.0.0.0';
const upstreamHost = process.env.UPSTREAM_HOST || '::1';

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error('Invalid port:', process.env.PORT || process.argv[2]);
  process.exit(1);
}

const server = net.createServer((client) => {
  const upstream = net.connect({ host: upstreamHost, port: upstreamPort });
  client.pipe(upstream);
  upstream.pipe(client);

  function closeBoth() {
    client.destroy();
    upstream.destroy();
  }
  client.on('error', closeBoth);
  upstream.on('error', closeBoth);
});

server.on('error', (err) => {
  console.error('LAN proxy error:', err.message);
  if (err.code === 'EADDRINUSE') {
    console.error('Port ' + port + ' is already in use on Windows.');
  }
  process.exit(1);
});

server.listen(port, host, () => {
  console.log('nonoed LAN proxy listening on ' + host + ':' + port +
    ' -> [' + upstreamHost + ']:' + upstreamPort);
  console.log('Make sure nonoed is running in WSL with: npm start');
  console.log('Open http://<this-PC-LAN-IP>:' + port + '/ from your phone.');
});

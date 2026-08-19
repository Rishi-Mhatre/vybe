const express = require('express')
const { createProxyMiddleware } = require('http-proxy-middleware')
const morgan = require('morgan')

const app = express()
app.use(morgan('dev'))

// Proxy API requests to Audius
app.use('/api', createProxyMiddleware({
  target: 'https://api.audius.co/v1',
  changeOrigin: true,
  pathRewrite: { '^/api': '' },
  logLevel: 'warn'
}))

// Proxy streams (preserve headers)
app.use('/stream', createProxyMiddleware({
  target: 'https://api.audius.co',
  changeOrigin: true,
  pathRewrite: { '^/stream': '' },
  logLevel: 'warn',
  onProxyReq: (proxyReq, req, res) => {
    // Forward range header for seeking
    if(req.headers.range) proxyReq.setHeader('range', req.headers.range)
  }
}))

const PORT = process.env.PORT || 3001
app.listen(PORT, ()=> console.log(`Proxy running on http://localhost:${PORT}`))

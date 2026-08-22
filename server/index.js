require('dotenv').config({ path: require('path').join(__dirname, '.env') })

const express = require('express')
const path = require('path')
const { createProxyMiddleware } = require('http-proxy-middleware')
const morgan = require('morgan')
const crypto = require('crypto')
const { MongoClient, ObjectId } = require('mongodb')

const app = express()

app.use(express.json())
app.use(morgan('dev'))

// ============================================================
// React frontend
// ============================================================

const frontendPath = path.join(__dirname, '../web-react/dist')

// Serve React production build
app.use(express.static(frontendPath))

// ============================================================
// MongoDB
// ============================================================

const mongoClient = new MongoClient(process.env.MONGODB_URI || '')

let usersCollection
let playlistsCollection

async function getUsersCollection() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured')
  }

  if (!usersCollection) {
    await mongoClient.connect()

    usersCollection = mongoClient
      .db('vybe')
      .collection('tbl_user')

    await usersCollection.createIndex(
      { username: 1 },
      { unique: true }
    )

    await usersCollection.createIndex(
      { deviceId: 1 },
      { unique: true }
    )
  }

  return usersCollection
}

async function getPlaylistsCollection() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not configured')
  }

  if (!playlistsCollection) {
    await mongoClient.connect()

    playlistsCollection = mongoClient
      .db('vybe')
      .collection('tbl_playlist')

    await playlistsCollection.createIndex({
      deviceId: 1,
      createdAt: -1
    })
  }

  return playlistsCollection
}

// ============================================================
// Authentication
// ============================================================

function createPasswordHash(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const hash = crypto
    .scryptSync(password, salt, 64)
    .toString('hex')

  return `${salt}:${hash}`
}

app.post('/auth/guest', async (req, res) => {
  try {
    const deviceId =
      typeof req.body?.deviceId === 'string'
        ? req.body.deviceId.slice(0, 200)
        : ''

    if (!deviceId) {
      return res.status(400).json({
        error: 'A device ID is required'
      })
    }

    const geo =
      req.body?.geo &&
      typeof req.body.geo === 'object'
        ? {
            latitude: Number(req.body.geo.latitude),
            longitude: Number(req.body.geo.longitude),
            accuracy: Number(req.body.geo.accuracy)
          }
        : null

    const collection = await getUsersCollection()

    const location =
      geo &&
      Number.isFinite(geo.latitude) &&
      Number.isFinite(geo.longitude)
        ? geo
        : null

    const existingUser = await collection.findOne(
      { deviceId },
      {
        projection: {
          name: 1,
          username: 1,
          profileDecision: 1,
          profileCompleted: 1,
          playlistRestricted: 1
        }
      }
    )

    if (existingUser) {
      const profileUpdate = {}

      if (req.body?.profileAction === 'accept') {
        const name =
          typeof req.body?.name === 'string'
            ? req.body.name.trim().slice(0, 80)
            : ''

        if (!name) {
          return res.status(400).json({
            error: 'Your name is required to create the profile'
          })
        }

        profileUpdate.name = name
        profileUpdate.profileDecision = 'accepted'
        profileUpdate.profileCompleted = true
        profileUpdate.playlistRestricted = false
      } else if (req.body?.profileAction === 'decline') {
        profileUpdate.profileDecision = 'declined'
        profileUpdate.profileCompleted = false
        profileUpdate.playlistRestricted = true
      }

      await collection.updateOne(
        { _id: existingUser._id },
        {
          $set: {
            ipAddress: req.ip,
            geoLocation: location,
            lastSeenAt: new Date(),
            ...profileUpdate
          }
        }
      )

      return res.json({
        name: profileUpdate.name || existingUser.name,
        username: existingUser.username,
        profileDecision:
          profileUpdate.profileDecision ||
          existingUser.profileDecision ||
          null,
        profileCompleted:
          profileUpdate.profileCompleted ??
          existingUser.profileCompleted ??
          false,
        playlistRestricted:
          profileUpdate.playlistRestricted ??
          existingUser.playlistRestricted ??
          true,
        existing: true
      })
    }

    const username = `guest_${crypto.randomBytes(5).toString('hex')}`

    const password = crypto
      .randomBytes(9)
      .toString('base64url')

    await collection.insertOne({
      name: 'Guest',
      username,
      password: createPasswordHash(password),
      deviceId,
      ipAddress: req.ip,
      geoLocation: location,
      createdAt: new Date(),
      lastSeenAt: new Date(),
      guest: true,
      profileDecision: null,
      profileCompleted: false,
      playlistRestricted: true
    })

    res.status(201).json({
      name: 'Guest',
      username,
      password,
      profileDecision: null,
      profileCompleted: false,
      playlistRestricted: true,
      existing: false
    })
  } catch (error) {
    console.error(
      'Guest login failed:',
      error.message
    )

    res.status(500).json({
      error: 'Unable to create a guest account'
    })
  }
})

// ============================================================
// Device ID helper
// ============================================================

function getDeviceId(req) {
  return typeof req.body?.deviceId === 'string'
    ? req.body.deviceId.slice(0, 200)
    : ''
}

// ============================================================
// Playlists
// ============================================================

app.get('/playlists', async (req, res) => {
  try {
    const deviceId =
      typeof req.query.deviceId === 'string'
        ? req.query.deviceId.slice(0, 200)
        : ''

    if (!deviceId) {
      return res.status(400).json({
        error: 'A device ID is required'
      })
    }

    const playlists = await (
      await getPlaylistsCollection()
    )
      .find({ deviceId })
      .sort({ createdAt: -1 })
      .toArray()

    res.json(playlists)
  } catch (error) {
    console.error(
      'Playlist fetch failed:',
      error.message
    )

    res.status(500).json({
      error: 'Unable to load playlists'
    })
  }
})

app.post('/playlists', async (req, res) => {
  try {
    const deviceId = getDeviceId(req)

    const name =
      typeof req.body?.name === 'string'
        ? req.body.name.trim().slice(0, 80)
        : ''

    if (!deviceId || !name) {
      return res.status(400).json({
        error: 'Device ID and playlist name are required'
      })
    }

    const playlist = {
      deviceId,
      name,
      tracks: [],
      createdAt: new Date(),
      updatedAt: new Date()
    }

    const result = await (
      await getPlaylistsCollection()
    ).insertOne(playlist)

    res.status(201).json({
      ...playlist,
      _id: result.insertedId
    })
  } catch (error) {
    console.error(
      'Playlist creation failed:',
      error.message
    )

    res.status(500).json({
      error: 'Unable to create playlist'
    })
  }
})

app.delete('/playlists/:playlistId', async (req, res) => {
  try {
    const deviceId =
      typeof req.body?.deviceId === 'string'
        ? req.body.deviceId.slice(0, 200)
        : ''

    const playlistId = ObjectId.isValid(
      req.params.playlistId
    )
      ? new ObjectId(req.params.playlistId)
      : null

    if (!deviceId || !playlistId) {
      return res.status(400).json({
        error: 'A valid playlist is required'
      })
    }

    const result = await (
      await getPlaylistsCollection()
    ).deleteOne({
      _id: playlistId,
      deviceId
    })

    if (!result.deletedCount) {
      return res.status(404).json({
        error: 'Playlist not found'
      })
    }

    res.status(204).end()
  } catch (error) {
    console.error(
      'Playlist deletion failed:',
      error.message
    )

    res.status(500).json({
      error: 'Unable to delete playlist'
    })
  }
})

app.post(
  '/playlists/:playlistId/tracks',
  async (req, res) => {
    try {
      const deviceId = getDeviceId(req)

      const playlistId = ObjectId.isValid(
        req.params.playlistId
      )
        ? new ObjectId(req.params.playlistId)
        : null

      const track = req.body?.track

      if (
        !deviceId ||
        !playlistId ||
        !track?.id
      ) {
        return res.status(400).json({
          error: 'A valid playlist and track are required'
        })
      }

      const savedTrack = {
        id: String(track.id),
        title: String(
          track.title || 'Untitled'
        ).slice(0, 200),
        artist: String(
          track.artist ||
          track.user?.name ||
          'OpenMusic'
        ).slice(0, 200),
        artwork:
          typeof track.artwork === 'string'
            ? track.artwork
            : (
                track.artwork?.['480x480'] ||
                track.artwork?.['150x150'] ||
                ''
              )
      }

      const collection =
        await getPlaylistsCollection()

      const result = await collection.updateOne(
        {
          _id: playlistId,
          deviceId,
          'tracks.id': {
            $ne: savedTrack.id
          }
        },
        {
          $push: {
            tracks: savedTrack
          },
          $set: {
            updatedAt: new Date()
          }
        }
      )

      if (!result.matchedCount) {
        return res.status(404).json({
          error:
            'Playlist not found or song already added'
        })
      }

      const playlist = await collection.findOne({
        _id: playlistId,
        deviceId
      })

      res.json(playlist)
    } catch (error) {
      console.error(
        'Playlist track add failed:',
        error.message
      )

      res.status(500).json({
        error: 'Unable to add song to playlist'
      })
    }
  }
)

app.delete(
  '/playlists/:playlistId/tracks/:trackId',
  async (req, res) => {
    try {
      const deviceId =
        typeof req.body?.deviceId === 'string'
          ? req.body.deviceId.slice(0, 200)
          : ''

      const playlistId = ObjectId.isValid(
        req.params.playlistId
      )
        ? new ObjectId(req.params.playlistId)
        : null

      if (
        !deviceId ||
        !playlistId ||
        !req.params.trackId
      ) {
        return res.status(400).json({
          error:
            'A valid playlist and track are required'
        })
      }

      const collection =
        await getPlaylistsCollection()

      const result = await collection.updateOne(
        {
          _id: playlistId,
          deviceId,
          'tracks.id': String(
            req.params.trackId
          )
        },
        {
          $pull: {
            tracks: {
              id: String(req.params.trackId)
            }
          },
          $set: {
            updatedAt: new Date()
          }
        }
      )

      if (!result.matchedCount) {
        return res.status(404).json({
          error:
            'Playlist or song not found'
        })
      }

      res.json(
        await collection.findOne({
          _id: playlistId,
          deviceId
        })
      )
    } catch (error) {
      console.error(
        'Playlist track removal failed:',
        error.message
      )

      res.status(500).json({
        error:
          'Unable to remove song from playlist'
      })
    }
  }
)

// ============================================================
// Audius API Proxy
// ============================================================

app.use(
  '/api',
  createProxyMiddleware({
    target: 'https://api.audius.co/v1',
    changeOrigin: true,
    pathRewrite: {
      '^/api': ''
    },
    logLevel: 'warn'
  })
)

// ============================================================
// Audius Stream Proxy
// ============================================================

app.use(
  '/stream',
  createProxyMiddleware({
    target: 'https://api.audius.co',
    changeOrigin: true,
    pathRewrite: {
      '^/stream': ''
    },
    logLevel: 'warn',

    onProxyReq: (proxyReq, req, res) => {
      // Forward range header for seeking
      if (req.headers.range) {
        proxyReq.setHeader(
          'range',
          req.headers.range
        )
      }
    }
  })
)

// ============================================================
// React SPA fallback
// ============================================================

// Express 5 compatible catch-all route.
// This allows React Router routes such as:
// /
// /search
// /playlist/123
// /settings
// etc. to load correctly.
app.get('/{*splat}', (req, res) => {
  res.sendFile(
    path.join(frontendPath, 'index.html')
  )
})

// ============================================================
// Start server
// ============================================================

const PORT = process.env.PORT || 3001

const server = app.listen(
  PORT,
  () => {
    console.log(
      `Server running on port ${PORT}`
    )
  }
)

// ============================================================
// Graceful shutdown
// ============================================================

async function shutdown() {
  server.close()

  await mongoClient.close()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
# Chirp

[![CI](https://github.com/NikhilAhir03/chirp-realtime/actions/workflows/ci.yml/badge.svg)](https://github.com/NikhilAhir03/chirp-realtime/actions/workflows/ci.yml)

A real-time microblogging app: short posts, replies, likes, follows, hashtags and mentions, with
new posts, like counts and notifications arriving live over WebSockets.

![Chirp home timeline](docs/screenshot.png)

**Stack:** Node.js, Express 5, Socket.io, MongoDB (Mongoose), React 19, TypeScript throughout.

## Features

- **Posts** up to 280 characters (emoji count as one), with clickable `@mentions`, `#hashtags` and links
- **Replies** as threaded conversations; **likes**; **follows**; per-hashtag feeds
- **Home timeline** of you and the people you follow, with cursor pagination
- **Live updates** over Socket.io:
  - new posts from people you follow appear behind a "Show N new posts" banner, so the page doesn't jump
  - like and reply counts update on every post currently on screen
  - notifications (likes, replies, follows, mentions) arrive instantly with an unread badge
- **Who to follow** suggestions, profiles with editable bios, demo seed data

## Design decisions

| Problem | Approach |
|---|---|
| Feed pages shifting as new posts arrive | Keyset pagination on `_id` (`?cursor=`) instead of `skip`/`limit` |
| Double likes or follows from double clicks or races | Unique compound indexes (`user+post`, `follower+followee`); a duplicate-key error means "already done", so the endpoints are idempotent |
| Counting likes, replies and followers cheaply | Denormalized counters updated with `$inc`, so no `count()` queries on read |
| Pushing posts to followers | Fan-out on write to connected followers' Socket.io rooms (`user:<id>`). The timeline itself is fan-out on read, so very large accounts still work. |
| Live counts without broadcasting everything | Clients join `post:<id>` rooms only for the posts on their screen (max 100) |
| Socket security | Sockets authenticate with the same JWT as the API, during the handshake |
| Hindi and other scripts in hashtags | Hashtag parsing uses Unicode letters **and** combining marks (`#हिंदी` stays whole) |

Scaling past one server would need the Socket.io Redis adapter, so events reach users connected to
other instances.

## Run it

```bash
docker compose up --build                        # http://localhost:8080
docker compose exec server npm run seed          # optional: demo users (password: password123)
```

### Development

```bash
# MongoDB on localhost:27017, then:
cd server && npm install && npm run dev          # API + sockets on :4000
cd web && npm install && npm run dev             # http://localhost:5173 (proxies /api and /socket.io)
```

## Tests

| Suite | What it covers |
|---|---|
| `server` unit | Mention and hashtag parsing (including Hindi), emoji-aware length, cursor validation |
| `server` integration (real MongoDB) | Auth, validation, the 280-character limit, idempotent likes and follows, threads and reply counts, timeline content, order and pagination, notifications, and **Socket.io**: auth, live posts to followers only, live like counts, live notifications |
| `web` unit | Post text tokenizing, relative times, character counting |
| `e2e` (Playwright, Docker) | Two users in two browsers: follow, live post banner, like count updating in the other browser, reply, notifications, hashtag page |

CI runs all of these on every push, the end-to-end test against the full Docker stack.

## API

| Method | Path | |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Returns a JWT |
| GET | `/api/auth/me` | Current user |
| GET | `/api/timeline?cursor=` | Home timeline |
| POST | `/api/posts` | `{ text, replyTo? }` |
| GET / DELETE | `/api/posts/:id` | |
| GET | `/api/posts/:id/replies?cursor=` | |
| POST / DELETE | `/api/posts/:id/like` | Idempotent |
| GET | `/api/users/:username`, `/api/users/:username/posts` | |
| POST / DELETE | `/api/users/:username/follow` | Idempotent |
| GET | `/api/users/suggestions` | Who to follow |
| PATCH | `/api/users/me` | `{ displayName?, bio? }` |
| GET | `/api/hashtags/:tag` | |
| GET | `/api/notifications` · POST `/api/notifications/read` | |

Socket.io events: `post:new`, `post:stats`, `notification:new` (server → client), and
`posts:watch` (client → server, with the ids of posts on screen).

## License

MIT

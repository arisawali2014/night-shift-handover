# Night-Shift Handover

A no-dependency Node.js service that turns hotel event feeds and free-text night logs into a grounded morning handover.

## Run

```sh
npm start
```

The service listens on port `3000`; set `PORT` to use another port. Open `http://localhost:3000` for the browser interface.

## API

`POST /handover` accepts JSON containing `hotel` (`id`, `name`, and an offset or IANA `timezone`), `events`, `proseText`, and `morningDate` (`YYYY-MM-DD`). Each event has `id`, ISO `timestamp` with offset, `type`, nullable `room` and `guest`, `description`, and a `status` of `resolved`, `unresolved`, or `pending`.

The response contains the selected `morningDate`, prioritized `items`, verbatim `sources` keyed by source ID, and `warnings`. Entries after 07:00 in the hotel's timezone are excluded. Event source IDs are preserved and prose IDs are assigned as `prose_1`, `prose_2`, and so on.

Example:

```sh
curl -s http://localhost:3000/handover \
  -H 'Content-Type: application/json' \
  -d '{
    "hotel":{"id":"demo","name":"Demo Hotel","timezone":"+08:00"},
    "events":[
      {"id":"evt-1","timestamp":"2026-05-30T01:15:00+08:00","type":"maintenance","room":"402","guest":null,"description":"Room 402 has a water leak.","status":"pending"}
    ],
    "proseText":"",
    "morningDate":"2026-05-30"
  }'
```

Run tests with `npm test`.

# Fetch

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/fetch)](https://marketplace.sdisk.us/@sandisk/fetch)

Fetch URLs from Scratch projects with control over methods, headers, bodies,
modes, credentials, caching, redirects, retries, timeouts and response formats.

## Requests

- `request [METHOD] [URL] body [BODY] with headers [HEADERS]` runs a request
  and stores the response in the last-response slots.
- `fetch [METHOD] [URL] body [BODY] with headers [HEADERS] as [FORMAT]` returns
  the body directly.
- `fetch [URL] as [FORMAT]` is the short GET form.
- `download [URL] as file [FILENAME]` saves the response as a file.

Methods are `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD` and `OPTIONS`.
Formats are `text`, `json`, `blob`, `arrayBuffer`, `dataURI`, `base64` and
`none`.

## Headers

Headers can be a JSON object such as `{"Authorization":"Bearer ..."}`, an
array of pairs, or `Name: Value` lines. Default headers apply to every request
until removed. Per-request headers are merged over the defaults.

- `set request header [NAME] to [VALUE]`
- `remove request header [NAME]` / `clear request headers`
- `headers from [PAIRS]` / `header [NAME] of [HEADERS]`

## Defaults

- mode: `cors`, `no-cors`, `same-origin`
- credentials: `omit`, `same-origin`, `include`
- cache: `default`, `no-store`, `reload`, `no-cache`, `force-cache`,
  `only-if-cached`
- redirect: `follow`, `error`, `manual`
- referrer policy: the standard browser values
- timeout in seconds and retry count
- `set maximum response size [MEGABYTES] MB (0 unlimited)` limits response
  bodies (default 256 MB)

## Limits and retries

Timeouts and `abort requests` apply until the response body has been fully
consumed or cancelled, not only until headers arrive. A body that exceeds the
response size limit is cancelled and the request fails with the size error; it
is never silently truncated. Retries run only for idempotent methods (`GET`,
`HEAD`, `PUT`, `DELETE`, `OPTIONS`, `TRACE`), never for `POST` or `PATCH`, and
aborted or oversized responses are not retried.

## Last response

After any request these reporters describe it: status, status text, ok,
headers, body text, body as a format, JSON at a path, URL, redirect state,
elapsed milliseconds and error text. `abort requests` cancels in-flight
requests and `requests running` reports how many are active.

## Utilities

URI encode/decode, URI component encode/decode, query strings from JSON,
JSON from query strings, base64 encode/decode and data URI construction.

## Build

    extend validate
    extend build
    extend dev

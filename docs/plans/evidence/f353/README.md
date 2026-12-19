# F-353 evidence

`proof.mjs` runs against the local scratch Postgres (port 5433) with locally started services and Vite; no server is touched. A branch in `Asia/Kolkata` has a HELD booking on a date; the owner opens Branch Settings, Special Hours, Add, Closed all day.

- `1-admin-special-hours-warning.png`: warning reads "1 existing or held booking falls on this date" (held counted).
- `2-admin-closed-date-saved.png`: the closed date saved.
- `f353-proof-results.json`: before close 2 windows shown; after close 0 shown, the other window hidden, a guest booking attempt returns 409 `DATE_CLOSED`, window rows and the existing HELD booking untouched.

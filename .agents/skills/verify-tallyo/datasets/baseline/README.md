`site.json` is the account, org, site and goal; `events.ndjson` is one event per line with
`day_offset` (days before today) and `minute` instead of a timestamp, so the fixture never goes
stale, and the loader turns the pair into the event's UTC timestamp.

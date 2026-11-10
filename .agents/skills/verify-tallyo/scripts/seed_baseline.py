#!/usr/bin/env python3
"""Load datasets/baseline into the instance named by TALLYO_INSTANCE.

The account, org and site go through the app's own sign-up and actions, because better-auth owns
password hashing and the app owns the site id that ClickHouse rows carry. The events go straight
into ClickHouse, so no ingest rule shapes what a report reads. Loading twice leaves the same state:
the site is reused when it already exists, and the site's event rows are deleted before the insert.
"""

import json
import os
import pathlib
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone

HERE = pathlib.Path(__file__).resolve().parent
SKILL = HERE.parent
SIGN_UP = "/_parlor/auth/sign-up/email"
SIGN_IN = "/_parlor/auth/sign-in/email"
EVENT_NS = uuid.UUID("6f1d0a2e-9c3b-4f27-9a61-5b0c7e8d4a10")


def instance():
    out = subprocess.run(["bash", "-c", f'. "{HERE}/instance.sh" && echo "$APP_URL" && echo "$CH_URL"'],
                         capture_output=True, text=True, check=True).stdout.split()
    return out[0], out[1]


def post(url, body, headers=None, cookie=None, tolerate=()):
    """(answer, set-cookie headers). A status in tolerate answers (None, []) instead of stopping."""
    request = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"content-type": "application/json", **(headers or {})})
    if cookie:
        request.add_header("cookie", cookie)
    try:
        with urllib.request.urlopen(request, timeout=60) as answer:
            return json.loads(answer.read() or b"null"), answer.headers.get_all("set-cookie") or []
    except urllib.error.HTTPError as e:
        if e.code in tolerate:
            return None, []
        raise SystemExit(f"seed: POST {url} answered {e.code}: {e.read().decode(errors='replace')[:400]}")


def clickhouse(url, sql, body=b""):
    request = urllib.request.Request(f"{url}/?query={urllib.parse.quote(sql)}", data=body, method="POST")
    with urllib.request.urlopen(request, timeout=300) as answer:
        return answer.read().decode()


def main():
    app, ch = instance()
    spec = json.loads((SKILL / "datasets" / "baseline" / "site.json").read_text())
    user, org, site, goal = spec["user"], spec["org"], spec["site"], spec["goal"]

    # 422 is "that account is already here", which a second load of this dataset expects.
    post(f"{app}{SIGN_UP}", {"email": user["email"], "password": user["password"], "name": user["name"]},
         tolerate=(422,))
    _, cookies = post(f"{app}{SIGN_IN}", {"email": user["email"], "password": user["password"]})
    cookie = "; ".join(c.split(";", 1)[0] for c in cookies)

    def action(name, body, org_id=None):
        headers = {"x-tallyo-org": org_id} if org_id else {}
        answer, _ = post(f"{app}/_parlor/actions/{name}", body, headers=headers, cookie=cookie)
        return answer["data"]

    mine = action("listMyOrgs", {})
    org_id = next((o["id"] for o in mine if o["name"] == org["name"]), None) or action("createOrg", {"name": org["name"]})["id"]
    sites = action("listSites", {}, org_id)
    found = next((s for s in sites if s["name"] == site["name"]), None)
    found = found or action("createSite", {**site}, org_id)
    site_id = found["id"]
    # The numeric site id ClickHouse rows carry is internal; the app projects it into site_policies
    # when it creates the site, and this dataset's org owns exactly one site.
    policies = clickhouse(ch, f"SELECT site_id FROM tallyo.site_policies WHERE org_id = '{org_id}' "
                              "ORDER BY version DESC LIMIT 1 FORMAT TSV").split()
    if len(policies) != 1:
        raise SystemExit(f"seed: org {org_id} has {len(policies)} rows in tallyo.site_policies, not the one site "
                         "this dataset makes; drop the instance and load it into a fresh one")
    ch_id = int(policies[0])
    if not any(g["name"] == goal["name"] for g in action("listGoals", {"siteId": site_id}, org_id)):
        action("createGoal", {"siteId": site_id, "name": goal["name"], "match": goal["match"]}, org_id)

    midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    lines = []
    for raw in (SKILL / "datasets" / "baseline" / "events.ndjson").read_text().splitlines():
        row = json.loads(raw)
        when = midnight - timedelta(days=row.pop("day_offset")) + timedelta(minutes=row.pop("minute"))
        stamp = when.strftime("%Y-%m-%d %H:%M:%S.000")
        lines.append(json.dumps({**row, "event_id": str(uuid.uuid5(EVENT_NS, raw)), "site_id": ch_id,
                                 "timestamp": stamp, "received_at": stamp, "source": "browser"}, ensure_ascii=False))
    # person_key is EPHEMERAL, so it only reaches person_id's DEFAULT when the insert names its
    # columns; without the list every row takes cityHash64('') and the site shows one visitor.
    columns = ", ".join(json.loads(lines[0]))
    clickhouse(ch, f"ALTER TABLE tallyo.events DELETE WHERE site_id = {ch_id}")
    clickhouse(ch, f"INSERT INTO tallyo.events ({columns}) FORMAT JSONEachRow",
               ("\n".join(lines) + "\n").encode())
    print(json.dumps({"orgId": org_id, "siteId": site_id, "chId": ch_id, "events": len(lines),
                      "route": f"{app}/sites/{site_id}"}))


if __name__ == "__main__":
    main()

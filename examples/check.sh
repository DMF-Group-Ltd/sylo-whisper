#!/usr/bin/env bash
# Checks a running demo site against a running fake-sylo. See README.md ("Trying it here").
#   DEMO_URL=http://localhost:3100 FAKE_SYLO_URL=http://127.0.0.1:4187 examples/check.sh
set -u
DEMO="${DEMO_URL:-http://localhost:3100}"
FAKE="${FAKE_SYLO_URL:-http://127.0.0.1:4187}"
SITE=00000000-0000-4000-8000-000000000001
fail=0

# The same fixed fake keys that fake-sylo uses: the name padded with underscores to 43 characters.
k() { local s="$1"; while [ ${#s} -lt 43 ]; do s="${s}_"; done; printf '%s' "${s:0:43}"; }
ok() { printf 'PASS  %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; fail=1; }
has() { # has <label> <haystack> <needle>
  if printf '%s' "$2" | grep -qiF -- "$3"; then ok "$1"; else bad "$1 (missing: $3)"; fi
}
clean() { sed 's/<!-- -->//g; s/&#x27;/'"'"'/g'; }

echo "== Preview pages: 200, banner words, headers"
check_state() { # name key words...
  local name="$1" key; key="$(k "$2")"; shift 2
  local head body
  head="$(curl -s -D - -o /dev/null "$DEMO/whisper-preview/$key/")"
  body="$(curl -s "$DEMO/whisper-preview/$key/" | clean)"
  printf '%s' "$head" | head -1 | grep -q ' 200' && ok "$name: 200" || bad "$name: not 200 ($(printf '%s' "$head" | head -1))"
  for w in "$@"; do has "$name: banner says '$w'" "$body" "$w"; done
  has "$name: X-Robots-Tag" "$head" 'x-robots-tag: noindex, nofollow'
  has "$name: Cache-Control" "$head" 'cache-control: private, no-store'
  has "$name: Referrer-Policy" "$head" 'referrer-policy: no-referrer'
  has "$name: frame-ancestors" "$head" "content-security-policy: frame-ancestors 'none'"
  has "$name: meta robots noindex" "$body" 'name="robots" content="noindex, nofollow"'
  has "$name: title" "$body" '<title>Preview: Tree surgeon in Altrincham</title>'
  has "$name: the site's own template" "$body" '<h1>Tree surgeon in Altrincham</h1>'
}
check_state "waiting (new page)" FakeWaitingNew "Preview, not live" "New page: Tree surgeon in Altrincham" "Only people with this link can see it. It is hidden from Google. Link expires" "Review in SYLO"
check_state "waiting (change)" FakeWaitingChange "Change to: Tree surgeon in Altrincham" "3 changes from the live page. Hidden from Google. Link expires" "Show what changed"
check_state "publishing" FakePublishing "Approved, publishing" "Approved by Jo Smith at" "The site is being updated. This usually takes a few minutes; this bar updates by itself."
check_state "failed" FakeFailed "Not published" "Approved, but it could not be published" "Nothing has changed on the live site. Open it in SYLO to see why." "Review in SYLO"

echo "== Not found: wrong key, 42 characters, expired key, a bad site"
check_404() { # label path
  local head body
  head="$(curl -s -D - -o /dev/null "$DEMO$2")"
  body="$(curl -s "$DEMO$2")"
  printf '%s' "$head" | head -1 | grep -q ' 404' && ok "$1: 404" || bad "$1: not 404 ($(printf '%s' "$head" | head -1))"
  has "$1: the site's own 404 page" "$body" 'Demo site: page not found'
  has "$1: no-store" "$head" 'cache-control: private, no-store'
  has "$1: noindex" "$head" 'x-robots-tag: noindex, nofollow'
}
check_404 "wrong key (43 characters)" "/whisper-preview/$(k Nope)/"
check_404 "42-character key" "/whisper-preview/$(k FakeWaitingNew | cut -c1-42)/"
check_404 "expired key" "/whisper-preview/$(k FakeExpired)/"
check_404 "43 characters with a dot in them" "/whisper-preview/$(k FakeWaitingNew | cut -c1-42)./"

echo "== Live key redirects to the live page"
live="$(curl -s -D - -o /dev/null "$DEMO/whisper-preview/$(k FakeLive)/")"
printf '%s' "$live" | head -1 | grep -Eq ' (307|308|302|303)' && ok "live: redirect status ($(printf '%s' "$live" | head -1 | tr -d '\r'))" || bad "live: not a redirect"
has "live: goes to the live page" "$live" 'location: /tree-surgeon-altrincham/'
code="$(curl -s -o /dev/null -w '%{http_code}' -L "$DEMO/whisper-preview/$(k FakeLive)/")"
[ "$code" = 200 ] && ok "live: the live page answers 200 after following" || bad "live: ended at $code"
# The Host header must not matter: a path is a path.
live2="$(curl -s -D - -o /dev/null -H 'Host: other.example' -H 'X-Forwarded-Host: other.example' "$DEMO/whisper-preview/$(k FakeLive)/")"
has "live: same path whatever the Host header says" "$live2" 'location: /tree-surgeon-altrincham/'
live3="$(curl -s -D - -o /dev/null "$DEMO/whisper-preview/$(k FakeLiveAbsolute)/")"
has "live: a full address from SYLO is cut down to its path and query" "$live3" 'location: /tree-surgeon-altrincham/?from=sylo'
printf '%s' "$live3" | grep -qi 'elsewhere.example' && bad "live: the other host leaked into the redirect" || ok "live: no other host in the redirect"

echo "== Address without the trailing slash goes to the slash form"
head="$(curl -s -D - -o /dev/null "$DEMO/whisper-preview/$(k FakeWaitingNew)")"
has "no slash: permanent redirect to slash form" "$head" "location: /whisper-preview/$(k FakeWaitingNew)/"

echo "== /api/whisper/health matches the protocol"
health="$(curl -sL "$DEMO/api/whisper/health")"
[ "$health" = '{"whisper":"node","version":"0.2.0","siteId":"00000000-0000-4000-8000-000000000001","types":["location"]}' ] && ok "health body: $health" || bad "health body: $health"
has "health: no-store" "$(curl -sL -D - -o /dev/null "$DEMO/api/whisper/health")" 'cache-control: no-store'

echo "== /api/whisper/status"
status_code() { curl -sL -o /dev/null -w '%{http_code}' -H "X-Whisper-Key: $1" "$DEMO/api/whisper/status"; }
st="$(curl -sL -H "X-Whisper-Key: $(k FakePublishing)" "$DEMO/api/whisper/status")"
has "status: publishing" "$st" '"status":"publishing"'
has "status: no-store" "$(curl -sL -D - -o /dev/null -H "X-Whisper-Key: $(k FakePublishing)" "$DEMO/api/whisper/status")" 'cache-control: no-store'
for key in "$(k FakeExpired)" "$(k Nope)" "short" ""; do
  c="$(status_code "$key")"
  [ "$c" = 404 ] && ok "status: 404 for key '${key:0:6}'" || bad "status: $c for key '${key:0:6}'"
done
c="$(curl -sL -o /dev/null -w '%{http_code}' -H "X-Whisper-Key: $(k FakePublishing)" "$DEMO/api/whisper/status?key=$(k FakePublishing)" -X GET)"
[ "$c" = 200 ] && ok "status: a stray ?key= is ignored, the header is what counts" || bad "status with stray ?key=: $c"
c="$(curl -sL -o /dev/null -w '%{http_code}' "$DEMO/api/whisper/status?key=$(k FakePublishing)")"
[ "$c" = 404 ] && ok "status: a key in the query string alone is 404" || bad "status with key only in the query: $c"
c="$(curl -sL -o /dev/null -w '%{http_code}' "$DEMO/api/whisper/other")"
[ "$c" = 404 ] && ok "other api path: 404" || bad "other api path: $c"

echo "== The key goes to SYLO in a header, never in the address"
fk="$(k FakePublishing)"
c="$(curl -s -o /dev/null -w '%{http_code}' -H "X-Whisper-Key: $fk" "$FAKE/api/whisper/v1/sites/$SITE/preview/status")"
[ "$c" = 200 ] && ok "fake-sylo: key in the header gives 200" || bad "fake-sylo: key in the header gave $c"
c="$(curl -s -o /dev/null -w '%{http_code}' "$FAKE/api/whisper/v1/sites/$SITE/preview/status")"
[ "$c" = 404 ] && ok "fake-sylo: no header gives 404" || bad "fake-sylo: no header gave $c"
for p in "previews/$fk" "preview/$fk" "preview/status/$fk"; do
  c="$(curl -s -o /dev/null -w '%{http_code}' -H "X-Whisper-Key: $fk" "$FAKE/api/whisper/v1/sites/$SITE/$p")"
  [ "$c" = 404 ] && ok "fake-sylo: key in the path ($p) gives 404" || bad "fake-sylo: key in the path ($p) gave $c"
done

echo "== A SYLO fault: status route 503, preview page the site's plain 404"
c="$(status_code "$(k FakeFault)")"
[ "$c" = 503 ] && ok "status route: 503 when SYLO answers 503" || bad "status route: $c when SYLO answers 503"
fh="$(curl -sL -D - -o /dev/null -H "X-Whisper-Key: $(k FakeFault)" "$DEMO/api/whisper/status")"
has "status 503: no-store" "$fh" 'cache-control: no-store'
has "status 503: body" "$(curl -sL -H "X-Whisper-Key: $(k FakeFault)" "$DEMO/api/whisper/status")" '{"error":"unavailable"}'
check_404 "SYLO fault on the preview page" "/whisper-preview/$(k FakeFault)/"

echo "== The approved page (content file), sitemap, robots"
page="$(curl -s -w '\n%{http_code}' "$DEMO/tree-surgeon-altrincham/")"
printf '%s' "$page" | tail -1 | grep -q 200 && ok "approved page: 200" || bad "approved page not served"
has "approved page: from the content file" "$page" 'This page was approved in SYLO and is now an ordinary file in the site'
has "approved page: JSON-LD" "$page" 'application/ld+json'
sm="$(curl -s "$DEMO/sitemap.xml")"
has "sitemap: has the approved page" "$sm" '/tree-surgeon-altrincham/'
printf '%s' "$sm" | grep -qi 'whisper-preview' && bad "sitemap lists a preview" || ok "sitemap: no previews"
has "robots.txt: disallows previews" "$(curl -s "$DEMO/robots.txt")" 'Disallow: /whisper-preview/'
code="$(curl -s -o /dev/null -w '%{http_code}' "$DEMO/tree-surgeon-nowhere/")"
[ "$code" = 404 ] && ok "unknown root page: 404" || bad "unknown root page: $code"

echo
[ "$fail" = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
exit "$fail"

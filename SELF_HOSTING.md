# BruFin self-hosting

BruFin runs as a dedicated private sync server by default. Its server console shows status, release version, connected devices and one-time pairing invitations; it does not load the finance dashboard. Android, iPhone (installed Home Screen PWA), and web clients can all share the same SQLite-backed workspace while keeping local working copies.

To also host the full finance dashboard at the container's root, set `BRUFIN_MODE=web` in the stack environment and recreate the container. The sync console remains available at `/server/` in both modes. Switching modes preserves the existing data volume and credentials. If you previously used the browser dashboard as your only copy, back it up or sync it before switching to server-only mode. The browser's local records are not automatically uploaded by the console.

This guide covers both Docker Compose from source and the prebuilt Docker Hub image in Portainer.

## Choose where BruFin runs

| Setup | Image/source | Persistent storage |
| --- | --- | --- |
| Docker Compose on a Mac or Linux host | Build from this repository | `./data/` beside `docker-compose.yml` |
| Portainer on a homelab | `diamachi/brufin:latest` by default; pin with `BRUFIN_IMAGE` (for example `diamachi/brufin:v0.9.6`, also `ghcr.io/diamachi/brufin:v0.9.6`) | Named Docker volume `brufin-data` |

In both setups, the container listens internally on port `8080` and publishes host port `8780` by default. You can choose another host port with `BRUFIN_HTTP_PORT`.

## Docker Compose from source

Requirements: Docker with the Compose plugin, and this repository checked out locally.

```sh
cp .env.example .env
mkdir -p data
chmod 700 data
docker compose up -d --build
```

The server creates a random API token on first start and stores it in `./data/api-token`. Keep the `data` directory private. If you prefer to set your own token, put a random value of at least 32 characters in `BRUFIN_API_TOKEN` in `.env` (for example, generate one with `openssl rand -hex 32`).

Open `http://<homelab-host>:8780` with the host's LAN or VPN address, not `localhost`. If the port is already used, set `BRUFIN_HTTP_PORT=8781` (or another free port) in `.env`, then recreate the service:

```sh
docker compose up -d
```

## Portainer with the Docker Hub image

Requirements: a homelab machine with Docker and Portainer, and host port `8780` available. If you use a private Docker Hub image, configure its registry credentials in Portainer first.

1. In Portainer, open **Stacks → Add stack** and name the stack `brufin`.
2. Open [`docker-compose.portainer.yml`](docker-compose.portainer.yml), copy its contents, and paste them into the Stack **Web editor**.
3. Under **Environment variables**, use these values (they are also the defaults in the Compose file):

   | Variable | Value | Purpose |
   | --- | --- | --- |
   | `BRUFIN_IMAGE` | `diamachi/brufin:latest` | Optional image override; the only value to change for updates |
   | `BRUFIN_BIND_ADDRESS` | `0.0.0.0` | Allow access from your LAN/VPN |
   | `BRUFIN_HTTP_PORT` | `8780` | Host port to open in the browser and app |
   | `BRUFIN_MODE` | `server` | Dedicated server console; use `web` for full finance dashboard plus sync console |
   | `BRUFIN_ALLOW_FIRST_RUN_PAIRING` | `false` | Enable one-time fresh-server setup |

   If only a reverse proxy on the Docker host should reach BruFin, set `BRUFIN_BIND_ADDRESS` to `127.0.0.1` instead. Set `BRUFIN_HTTP_PORT` to another unused port if `8780` is already taken.
4. Choose **Deploy the stack**. Open the BruFin container console and run `cat /data/api-token`.

Open the Docker address in a browser to access **BruFin Server**. Retrieve the token from the persistent volume and unlock the console. Click **Generate pairing invitation**; the console shows a one-use QR code and a copyable invitation for iPhone/web. Generate a new invitation for each additional client. Unlocking the console does not download or upload finance records.

New Compose deployments require the token by default. Existing stacks with `BRUFIN_ALLOW_FIRST_RUN_PAIRING=true` keep their explicit choice. This optional setting lets the first visitor claim an empty server. Only enable it temporarily on a network you control. Keep your token private. It grants full read and write access to this single-user server. Use the final server URL directly because sync requests reject redirects.

## Connect another client

1. Unlock the server console at your Docker address (or `/server/` in web mode). Enter a server address reachable by the client and generate an invitation.
2. **Android:** open the BruFin app → Settings → Sync & data (or select server sync during onboarding), enable trusted HTTP if needed, and scan the QR.
3. **iPhone:** install the Home Screen app from [BruFin's website](https://diamachi.github.io/brufin/app/?install=ios) in Safari. Open the installed app, go to Settings → Sync & data, paste the invitation and tap **Pair with invitation**.
4. **Web:** use the self-hosted dashboard in web mode, or an installed PWA from the BruFin website on a supported browser. Paste an invitation in Settings → Sync & data. The uninstalled public website demo is deliberately read-only with respect to personal sync.
5. For an existing shared workspace, choose **Use server data**. For an empty server, the first client initializes it with its current records. Export a backup first if both copies contain records you need to keep.

Each client appears in the console after authenticating against the API. All clients share one workspace: different changes are merged, simultaneous edits to the same record are flagged for review, and clients retry offline changes. A new invitation is required per device, not per app launch.

For manual setup, retrieve the generated token from Docker Compose:

```sh
docker compose exec brufin cat /data/api-token
```

In Portainer, open **Containers → brufin → Console**, select `/bin/sh`, and run:

```sh
cat /data/api-token
```

Treat the token like a password because it grants access to the finance database. The server uses one shared token for this single-user setup. Android, iPhone and web clients store their server URL and token locally. Anyone with this shared token can access and modify the same workspace; there are no separate user accounts or per-device permissions.

## Update and back up

For Portainer, change only the `BRUFIN_IMAGE` environment variable to the new image tag (or leave it unset to use `latest`), then redeploy with Re-pull image. Keep the current Compose file and volume; set `BRUFIN_MODE=web` when you want the full dashboard. If your existing Compose file does not pass that variable through, add it to the service environment. Keep the existing `brufin-data` volume selected. Replacing the container does not remove this volume, but deleting the volume does remove the SQLite database and token. This release does not require a database reset or data import.

For Compose from source, pull the source updates and run `docker compose up -d --build`. Keep the `./data` directory. To stop the local server without deleting its data, run `docker compose down`; do not add `-v` if you want to preserve named volumes.

### Keep existing phone and server records

- **Updating the Android app:** install the official signed APK over the existing BruFin app. The application ID and release signing key stay the same, so Android retains the local database, server address, pairing, and preferences. Do not uninstall the app or clear its storage as part of a routine update. Export a JSON backup first for extra protection.
- **Updating the server:** replace only the container/image and retain its data mount. Portainer must keep the existing `brufin-data` volume; Compose-from-source must keep `./data`. The SQLite database and API token are in that persistent storage. Do not remove the volume or data directory. No import is needed after this release.
- **Pairing a client with a server that already has data:** back up both copies first. Choose **Use server data** to keep the populated server and replace the phone's local copy. Choose **Upload this device** only when the phone is the copy you intend to keep; it replaces the server snapshot. Once paired, routine app updates retain the pairing, and ordinary sync resumes without repeating the initial choice.
- **Adding a new phone:** scan the server's pairing QR on Android, or paste a new invitation on iPhone/web, and choose **Use server data** so the existing shared records are loaded onto that phone.

Back up the database regularly. For a running server, use SQLite's online backup API or stop the service and copy the database and any `-wal`/`-shm` files together. Compose-from-source stores them in `./data/`; Portainer stores them in `brufin-data`. The API token is in the same persistent storage. Keep backups private and encrypted.

To rotate the token, set a new `BRUFIN_API_TOKEN` value in the container environment and redeploy, then reconnect each client with the new token. Preserve the existing database volume.

## Network and security

Port `8780` is the published host port by default; the container's internal port remains `8080`. For another host port, set `BRUFIN_HTTP_PORT`. Restrict access to your home network or VPN. For access away from home, use a private VPN such as Tailscale or WireGuard, or put the service behind an HTTPS reverse proxy. Do not expose the API directly to the public internet over plain HTTP. With a reverse proxy on the Docker host, bind to `127.0.0.1` and proxy to `127.0.0.1:8780` (or the host port you configured).

The Android app blocks HTTP by default. To pair with an HTTP server on your trusted home LAN or VPN, enable **Allow HTTP for trusted LAN/VPN** on the server setup screen or under **Settings → Self-hosted server**. HTTP does not encrypt the access token or finance data, so keep this off on public Wi-Fi and use HTTPS for remote access.

## iPhone and hosted web: HTTPS without buying a domain

The installed iPhone PWA and hosted web app run on HTTPS. Browsers normally block connections from an HTTPS page to a plain-HTTP server even if it is reachable through Tailscale. Choose one of these options.

### Option A — Tailscale Serve (no purchased domain)

1. Install and sign in to Tailscale on the Docker host (or run a private HTTPS proxy on a Tailscale node that can reach BruFin). Enable MagicDNS and HTTPS certificates in your tailnet if prompted.
2. On the Docker host, expose BruFin privately to Tailscale with `sudo tailscale serve --bg 8780` (replace the port if you changed it). Serve proxies the local port and provisions an HTTPS certificate for a `*.ts.net` address. Do not use Funnel for private finance data.
3. Connect the iPhone, Android phone and any web client to the same tailnet. Make sure access rules allow the service. If the browser requests permission to access your private network, allow it only for the trusted BruFin app. Open the HTTPS address reported by Tailscale, unlock the console, and generate invitations using that HTTPS origin.
4. On iPhone install BruFin from Safari, open it from the Home Screen and paste the invitation under Settings → Sync & data. Choose **Use server data** for an existing workspace.

A router acting only as a Tailscale subnet router can make the Docker host's LAN IP reachable but does not itself give that IP a trusted HTTPS certificate. Tailscale Serve should run on the service host or on a proxy node with a local proxy to the service. [Tailscale Serve documentation](https://tailscale.com/docs/features/tailscale-serve).

### Option B — Existing domain and HTTPS reverse proxy

1. Configure a trusted HTTPS host such as `https://brufin.example.com` on your reverse proxy (Caddy, Nginx or equivalent). Forward requests to the Docker host port `8780` including `/api/*` and `/server/*`; use the final HTTPS origin directly without an HTTP redirect on API requests.
2. Keep access private using your network/VPN and firewall wherever possible. Do not expose BruFin over plain HTTP to the internet.
3. For both options, allow `https://diamachi.github.io` in `BRUFIN_ALLOWED_ORIGINS` for the official hosted PWA. New Compose defaults include it. On older stacks with custom origin settings, append it to the existing comma-separated list (keep the Android origins), then recreate the container. If hosting the PWA on another origin, allow that exact origin instead.
4. Open your HTTPS console, generate a new invitation using the HTTPS origin, and paste it into the iPhone or web app.

For browser-only use without an installed PWA, set `BRUFIN_MODE=web` and open the Docker dashboard directly on your trusted LAN/VPN. A same-origin HTTP browser tab can sync, but HTTP does not provide transport encryption or the full secure-context PWA experience.

## Sync behavior

BruFin uses local IndexedDB as an offline working copy. It sends local edits when the server is available and checks for server changes at startup, when the app returns to the foreground or network, and when you request a sync, and every 30 seconds while the app is visible. iOS may suspend the PWA in the background; reopen it to resume sync. Revision checks prevent a stale device snapshot from silently overwriting newer server data. Same-record conflicts are shown for review.

On first connection, BruFin asks which data copy to use because it cannot safely assume whether an existing local database or the server should win. Back up the current app before connecting. For later devices, choose the server copy to populate the local cache.

## Troubleshooting

- **`PermissionError` on `/data/api-token`:** Older images ran the server as root and created the volume with root ownership; newer images run as UID 1000. Since v0.7.3 the container entrypoint fixes `/data` ownership automatically on startup, so updating the image and redeploying resolves it. If you run the container with an explicit non-root `user:` override, remove the override or update the mount ownership to UID 1000.
- **401:** Confirm that the client token matches `/data/api-token`, unless you configured `BRUFIN_API_TOKEN` yourself.
- **Cannot connect:** Check the host URL and port (default `8780`), container health, firewall, and LAN/VPN route.
- **Android cleartext error:** Enable **Allow HTTP for trusted LAN/VPN** only when connecting on a network you trust, or use HTTPS/a VPN-provided HTTPS hostname.
- **CORS error:** Add the Android origin shown in WebView logs or the exact hosted PWA origin (usually `https://diamachi.github.io`) to `BRUFIN_ALLOWED_ORIGINS`, then recreate the container.
- **Data conflict:** Review the choices in Settings. Export a JSON backup first if you are unsure.

Use backups and sample data while evaluating self-hosted sync before making the server your only copy.


## Optional Portainer auto-update

BruFin keeps routine releases compatible with the existing SQLite database and persistent Docker volume. Keep the volume named `brufin-data`; auto-updating an image does not back it up. Watchtower can check once a day and update only containers explicitly opted in.

Add this label under the BruFin service:

```yaml
labels:
  - com.centurylinklabs.watchtower.enable=true
```

Add this service to the same Portainer stack:

```yaml
  watchtower:
    image: containrrr/watchtower:latest
    container_name: brufin-watchtower
    restart: unless-stopped
    environment:
      WATCHTOWER_CLEANUP: "true"
      WATCHTOWER_LABEL_ENABLE: "true"
      WATCHTOWER_SCHEDULE: "0 0 4 * * *"
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
```

This checks daily at 04:00 host time and replaces the container when its image tag changes. Keep BruFin on `latest` only for compatible releases. For a release that requires a database reset, data import, or another manual migration, pin `BRUFIN_IMAGE` to the last compatible version and do not opt that stack into auto-update until you have backed up the data and followed the migration steps.

Before a major update, export a JSON backup from the web app and back up the SQLite data volume. Updates to the web app and Android APK do not automatically erase user data; install Android updates over the existing app, and keep the server's `/data` volume. The app's update check validates saved data before applying web updates.

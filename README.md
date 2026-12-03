# Window Measure

An offline-first, mobile-friendly web app for managing window measurements by project. It uses plain HTML, CSS, and JavaScript; project and window records are saved in IndexedDB on the device.

## Run locally

Service workers and IndexedDB require a secure context. Use `localhost` or HTTPS rather than opening `index.html` directly:

```sh
npx serve .
```

Then open the local address shown by the server in Chrome. After the first successful load, the app shell is cached and can be reopened offline. For an Android phone, serve the folder over HTTPS on a reachable host; the first visit must be online to cache the app.

## Features

- Create, edit, and delete projects with customer, location, and date details.
- Search projects instantly by name, customer, or location to keep larger job lists easy to manage.
- Add unlimited windows per project; window numbers are assigned automatically and remain stable when a measurement is edited.
- Supports Sliding, Casement, Fixed, and Ventilator window types.
- Validates whole-number dimensions from 1 to 10,000 mm.
- Calculates area in mm², m², and ft², with a proportional 2D preview.
- Stores data locally in IndexedDB; no account or application server is used.
- Exports a single project or the full dataset to a portable JSON backup and restores backups by merging. Exact duplicates are skipped; conflicting project IDs are imported as separate copies rather than overwriting local data.
- Caches the application shell with a service worker for offline use.

Browser storage is local to the browser/device. Use **Backup / Restore** on the projects screen to download a JSON backup and select it on another phone. Restore merges projects; it does not replace local records. Exact duplicates are skipped, and conflicting project IDs are added as separate copies. Clearing site data or uninstalling/clearing the browser profile may remove saved projects, so keep backups separately.

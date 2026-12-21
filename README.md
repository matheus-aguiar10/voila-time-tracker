# Voila Time Tracker (web app)

Simple hosted web app for the Voila Marketing time tracker. Employees open one link, sign in with the email registered in the **Employees** tab of the Google Sheet, and clock in / clock out.

- Pure static HTML/CSS/JS. No build step, no external dependencies.
- Uses the same Google Sheet and Apps Script v4 backend as the Chrome extension (same app token, same email + password login, same session tokens).
- Works on any modern browser, desktop or phone. Bookmark it or use **Add to Home Screen**.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page markup (sign-in + tracker views) |
| `app.js` | Login, session storage (`localStorage`), API calls, timer, entries |
| `style.css` | Styling (centered card on desktop, full width on mobile) |
| `manifest.webmanifest` | PWA manifest |
| `icons/`, `logo.png` | App icons and Voilà logo |

## Backend actions used

`auth_check`, `set_password`, `login`, `logout`, `status`, `start`, `stop`, `list`.

## Hosting

Served by GitHub Pages from the `main` branch, root folder.

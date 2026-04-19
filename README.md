# Daily Organizer

A simple browser to-do app: parts (sections), tasks with dates and times, calendar, and local-only storage (no server).

## Run locally

Open `index.html` in a browser, or use any static file server (e.g. VS Code Live Server).

## Publish to GitHub

1. Install [Git for Windows](https://git-scm.com/download/win) if you don’t have it. Restart the terminal after installing.

2. Create a new empty repository on [GitHub](https://github.com/new) (no README/license if you’ll push existing files).

3. In this project folder, run:

```bash
git init
git add .
git commit -m "Initial commit: Daily Organizer"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO_NAME.git
git push -u origin main
```

Replace `YOUR_USERNAME` and `YOUR_REPO_NAME` with your GitHub username and repository name.

4. **Optional — GitHub Pages:** In the repo on GitHub → **Settings → Pages**, set **Source** to **Deploy from a branch**, branch **main**, folder **/ (root)**. Your app will be at `https://YOUR_USERNAME.github.io/YOUR_REPO_NAME/`.

## Privacy

Data stays in the browser (`localStorage`) on your device.

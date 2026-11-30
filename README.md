# Our Money

A private expense, savings and debt tracker for the two of us, installable on both phones and usable on the web.

- **Daily expenses**: who paid, split 50/50, only one of us, or a custom %
- **Monthly salary**: one tap to add each salary; see what's left of the month
- **Split balance**: who owes whom on shared costs, with "Settle up"
- **Savings goals**: target, deadline, how much each of us has put in, and the monthly amount needed
- **Debts**: loans, cards and money borrowed; record payments until each one is **closed**
- **Plan & execute**: monthly budgets per category plus a checklist of bills, EMIs and savings. Ticking an item records the entry.
- **Budget alerts**: a warning (and a phone notification, if turned on) when a category reaches 80% of its budget and again when it goes over, whoever spent it.
- **Unspent budget**: at the start of a month, move last month's leftover into a savings goal or into another category's budget. During the month, move spare budget from one category to another (e.g. Food → Petrol).
- **Charts**: spending by category (pie), who paid, and the last 6 months of income, spending and savings.
- **Ask Claude** (optional): ask questions or say "next year our kid starts school, plan a budget". Claude Haiku proposes goals, budgets and plan items, and you tap **Apply**.
- Works offline. Export to CSV/JSON.

## How it's built (no third parties)

| Part | Where it lives |
|---|---|
| App (HTML/CSS/JS, no build, no dependencies) | Public GitHub repo → **GitHub Pages** on your personal account |
| Your data (`data.json`) | A **private** GitHub repo on your personal account |
| Each phone | Keeps its own copy (works offline) and syncs to the private repo |
| Claude assistant (optional) | Calls the Anthropic API directly from the phone with your own API key |

The app repo contains **no data**. All entries go to the private repo through the GitHub API, using a token that can access only that one repo.

## Setup (one time, about 10 minutes)

### 1. Publish the app (personal GitHub account)
1. Sign in to GitHub with your **personal** account.
2. Create a new **public** repository, e.g. `our-money`.
3. Push this folder to it (commands at the bottom).
4. Repo → **Settings → Pages** → *Deploy from a branch* → `main` / `(root)` → Save.
5. After about a minute the app is live at `https://<your-username>.github.io/our-money/`.

### 2. Create the private data repo
1. New repository → name `our-money-data` → **Private** → tick **Add a README** → Create.

### 3. Create a token that can only touch that repo
1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Repository access: **Only select repositories** → `our-money-data`.
3. Permissions → Repository permissions → **Contents: Read and write**. Leave everything else as is.
4. Pick an expiry (e.g. 1 year) and copy the token (`github_pat_…`).

### 4. Your phone
1. Open the app URL → fill in both names, salaries and currency → **Get started**.
2. ⚙️ Settings → *Sync between our phones*: your GitHub username, repo `our-money-data`, paste the token → **Save & sync**. The pill at the top should show **Synced**.
3. Install it: **Android/Chrome**: menu → *Add to Home screen / Install app*. **iPhone/Safari**: Share → *Add to Home Screen*.
4. For budget notifications: Plan → Edit budgets → **Turn on phone notifications**. On iPhone this works only in the Home Screen app (iOS 16.4+). Alerts appear when spending is added while the app is open, or the next time it's opened; there is no push server.

### 5. Your wife's phone
1. On your phone: Settings → **Copy setup code for (her name)** → send it to her privately (it contains the token).
2. On her phone: open the app URL → **I'm joining my partner** → paste the code → **Join & sync**. Her phone is set as Partner 2 automatically, so "paid by" defaults to her.
3. Add to Home Screen.

From then on, each of you enters expenses on your own phone. Changes sync within a few seconds when online, and offline entries sync when the phone reconnects. If you both edit at the same time, the edits are merged, not overwritten.

### 6. Claude assistant (optional)
1. Get an API key at console.anthropic.com → API keys.
2. Settings → *Claude assistant* → paste the key → Save. It's included in the partner setup code, so set it before step 5 or paste it on her phone too.
3. Tap ✨ at the top, or use the "Ask Claude…" box on Home.

When you ask something, a summary of your figures (totals, categories, goals, debts, plan items, recent entries) is sent to the Claude API (`claude-haiku-5-5`). Your GitHub token is never sent. Nothing is changed until you tap **Apply** on a suggestion.

## Pushing this folder to your personal GitHub

Your computer's global git identity is a work account, so set a **local** identity for this repo only:

```bash
cd C:\Users\DELL\Documents\Expense
git init -b main
git config user.name  "<your personal GitHub username>"
git config user.email "<your-id>+<username>@users.noreply.github.com"
git add .
git commit -m "Our Money app"
git remote add origin https://<username>@github.com/<username>/our-money.git
git push -u origin main
```

Putting `<username>@` in the remote URL makes Git Credential Manager ask for and remember the **personal** account's login, so it won't reuse the work account's saved login.

### 7. Username & password login (optional, recommended)
1. Create a **public** repo `our-money-login` (tick *Add a README*). It will only hold encrypted login files.
2. Edit the token (step 3): add `our-money-login` to its repositories (Contents: Read and write stays).
3. In the app: Settings → *Username & password login*. Make a login for each of you (password 10+ characters).
4. On any new phone: open the app → **Log in** with that username and password. The phone remembers you until *Log out*.

The sync token and Claude key are encrypted in the browser with your password (PBKDF2-SHA256, 600,000 rounds, AES-256-GCM) before being saved. The file names are hashes, so usernames aren't visible. Because the files are public, use a strong password you don't use elsewhere.

## Good to know
- **Backups**: the private repo keeps every version (each save is a commit). Settings → *Download backup* also saves a JSON file.
- **Token expired?** Make a new one (step 3), paste it in Settings on one phone, and send your wife a fresh setup code.
- **Updating the app**: edit files, commit and push. Phones pick up the new version the next time they open the app online.
- **Data model**: each record has an `id` and an `updatedAt`; sync merges per record (newest wins), and deletions are kept as tombstones so they sync too.

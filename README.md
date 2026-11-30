# Minutes Field

A playing-time planner for teen soccer coaches, built for iPad Safari. Plan each 10- or
12-minute block by dragging players onto the field, handle injuries and red cards during
the game, and keep a season record of everyone's minutes and positions.

**Stack:** React + TypeScript (Vite), a small Express API, Postgres (local Docker for
development, AWS RDS for hosting), Lucide icons, Barlow Condensed and Inter.

## Run it on your computer

You need Node 22 (`nvm use`) and Docker Desktop running.

```bash
npm install
npm run db:up      # starts Postgres in Docker
npm run db:setup   # creates tables and loads the sample season
npm run dev        # app at http://localhost:5173
```

`npm run db:reset` puts the sample season back. It erases all changes, so use it before a
demo, never on data you want to keep.

## See it on the iPad

1. Put the iPad and the computer on the same Wi-Fi network (a phone hotspot also works).
2. Run `npm run dev` and note the **Network** address it prints, such as
   `http://192.168.1.20:5173`.
3. Open that address in Safari on the iPad.
4. Optional: Share → **Add to Home Screen** for a full-screen app.

Campus and guest networks often block devices from seeing each other. If the page doesn't
load, use a hotspot.

While `npm run dev` is running, anyone on the same network can open and edit the app.

## Demo script (one per technical requirement)

Run `npm run db:reset` first.

| Requirement | Steps |
| --- | --- |
| Hello world | Open the app. "Hello world" is at the top of the Home screen. |
| Hello styles | Tap **Style guide** at the bottom of any screen. |
| Drag and drop | Home → Brookside FC → **Plan**. Drag a player from the squad onto a spot, move them to another spot, then drag them off the field. Drop a second player on a taken spot, or on open grass, to see it rejected. |
| Field and rings | Watch "total minutes" change while you drag. Switch team (top left) to **Northside FC U16** for 11-a-side, or change a team's format under **Roster → Team setup**. |
| Injury reflow | Home → Oakwood Rovers → **Plan** (10 players, 4 × 10 min). **Start match**, press **+** until the clock reads 20:00, drag **Jordan** onto **Injured**, then **Update plan**. Quinn takes blocks 3 and 4: Jordan goes 30 → 10 minutes, Quinn 20 → 40. |
| Saving and season | Reload the page: the injury is still there. **Full time** → **Finish match** → **View season report**. Tap a player for their zone breakdown, or open **Players**. |

## Features from feedback

| Feedback | Where it is |
| --- | --- |
| Bigger buttons and numbers on the season report | Season Report: large tappable cells |
| "Make it total minutes" | Report headline, column, and every ring label |
| Choose a player for a simpler report | **Players** screen |
| 7 or 11 players depending on the team | Team switcher and Team setup |
| Red cards | Drag a player onto **Red card**, then pick the shape for one fewer player |
| Profile pictures | Roster → tap a player → **Add photo** (camera or library) |
| Readable text | White or very light gray, 16px or larger |
| FIFA-style, less ordinary interactions | Squad cards; players glide between blocks; **Moves** draws who shifted; **Shape** lets you drag the positions themselves; per-block zone strips in the squad list |
| Players report how they feel | The coach records it on **Roster**. Players entering it themselves is future work (it needs player sign-ins). |

## Use AWS RDS

The setup script creates billable AWS resources and asks before doing anything.

```bash
bash infra/rds-setup.sh   # about 10 minutes; writes the connection details to .env
npm run db:setup          # creates the tables in RDS and loads the sample season
npm run dev
```

- The database only accepts connections from the IP address that ran the script. On a new
  network, run the script again to allow it.
- The connection is encrypted and checks Amazon's certificate (`DATABASE_CA`).
- Never commit `.env`.

To delete everything and stop charges:

```bash
aws rds modify-db-instance --db-instance-identifier minutes-field-db \
  --no-deletion-protection --apply-immediately
aws rds delete-db-instance --db-instance-identifier minutes-field-db \
  --skip-final-snapshot
aws rds wait db-instance-deleted --db-instance-identifier minutes-field-db
aws ec2 delete-security-group --group-name minutes-field-db-access
```

## Put it online with Vercel

The website and API deploy together; `vercel.json` sets this up. The database stays on RDS.

1. **Let Vercel reach the database.** Vercel's addresses change, so on its free plan the
   database has to accept connections from any address. The long database password and the
   encrypted connection still protect it. **Keep only made-up players in an open database.**
   Check that your AWS account's rules allow this.
   ```bash
   bash infra/rds-setup.sh --allow-any-address
   ```
2. **Add these in Vercel** → project → Settings → Environment Variables (Production):

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the line from `.env` |
   | `DATABASE_CA` | the text of Amazon's certificate bundle for your region: [us-east-1](https://truststore.pki.rds.amazonaws.com/us-east-1/us-east-1-bundle.pem) |
   | `APP_PASSCODE` | a long passphrase to share with your team |

3. **Deploy:** push to `main` (if the project is connected to GitHub) or run `npx vercel --prod`.

The hosted app refuses to show data until `APP_PASSCODE` is set. Everyone shares one
database, so a teammate's changes are visible to all.

To close the database again: `bash infra/rds-setup.sh --close-any-address`.
The hosted app stops loading until you reopen it.

## Game day

The app saves to the database as you go, so **the iPad needs a connection to the server**.
If it drops, the header shows "Offline: not saved yet, retrying" and the app sends the
changes when the connection returns. Keep the page open until it says **Saved**:
reloading while offline loses unsaved changes, and the page cannot load without the server.

For the sideline, use the hosted copy over mobile data, or bring a laptop running the app
with a hotspot. The hosted copy uses HTTPS, which also lets the app keep the iPad screen
awake during a match. Before storing real names or photos of minors, restrict database
access instead of leaving it open to any address.

## Tests

```bash
npm test               # plan, reflow and season rules
npx playwright install # once
npm run test:e2e       # every requirement in a real browser, on a separate test database
```

## Project layout

```
shared/   game rules used by both sides: formations, drops, minutes, reflow, sample season
server/   API, validation, SQL, database schema
api/      entry point for the API on Vercel
src/      React screens and components
e2e/      browser tests          tests/  rule tests
infra/    AWS RDS setup          design/ Figma exports the app follows
```

EmeraldDarling#Mirka - live dashboard for Windows

Extract this ZIP and double-click Start-Live-Tracker.cmd.
The tracker opens http://127.0.0.1:8765 in your default browser.
Keep the command window and dashboard open while you want updates.

Use Find a player by Riot ID to look up another account (GameName#Tag).
This dashboard retains the original challenge tables when you switch accounts.
If the website does not show a counter for a listed challenge, its progress
is left blank for the searched account.

This version uses Windows PowerShell and Microsoft Edge, with no npm or Node.js.
It reads your public Challenges.lol page in a separate temporary Edge session.
The dashboard checks every 10 minutes. Refresh now requests a new website check
at most once a minute. Match updates appear when Challenges.lol receives them.

Open the localhost address to use Refresh now. Opening index.html directly
shows the offline snapshot. If port 8765 is already in use, close any previous
tracker window, then start this version again.

If Windows marks the download as coming from the internet and PowerShell
refuses to open it, use Properties > Unblock on the ZIP before extracting it
again, if you trust this download.
